'use strict';

// Multi-subscriber dispatch engine, not a Netlify Function.
// No Firebase initialization or automatic execution. LIVE requires a future
// trusted server-side authorization policy and explicit per-user consent.
const assert = require('node:assert/strict');
const {moboReadPagedProductionSubscribers, moboIsEligibleSubscriber} =
    require('./mobo-auto-production-source.cjs');
const {moboPlanProductionCandidates} =
    require('./mobo-auto-production-candidates.cjs');
const {moboFixedSlotDue} = require('./mobo-auto-fixed-time-policy.cjs');
const {claimDeliveryOnce} = require('./mobo-push-dedupe.cjs');
const {moboCompleteClaimedSend} = require('./mobo-auto-send-result.cjs');
const {moboBuildSerialNotificationBody} =
    require('./mobo-auto-notification-text.cjs');

const UID_PATTERN = /^[A-Za-z0-9_-]{8,128}$/;

// Only explicit token-specific Admin SDK errors prove a registration is invalid.
// Generic invalid-argument, quota, auth and network failures are NOT sufficient.
function isInvalidRegistration(error) {
    return [
        'messaging/registration-token-not-registered',
        'messaging/invalid-registration-token'
    ].includes(error?.code);
}

async function retireInvalidRegistration(db, uid, attemptedToken) {
    if (typeof uid !== 'string' || !UID_PATTERN.test(uid) ||
        typeof attemptedToken !== 'string' || !attemptedToken) {
        throw new Error('Invalid registration cleanup input');
    }
    const ref = db.collection('pushSubscriptions').doc(uid);
    // Compare inside a transaction: never overwrite a newer registration
    // or recreate a subscription the user has already removed.
    return db.runTransaction(async tx => {
        const snapshot = await tx.get(ref);
        if (!snapshot.exists || snapshot.id !== uid) return false;
        const current = snapshot.data();
        if (current?.token !== attemptedToken ||
            current.enabled !== true) return false;
        // Preserve preferences. Only invalidate the server-side subscription.
        // The client can re-register by saving notification settings again.
        tx.update(ref, {token: '', enabled: false});
        return true;
    });
}

function validateTargets(targets) {
    const urls = ['link', 'icon', 'badge'].map(key => {
        const url = new URL(targets?.[key]);
        if (url.protocol !== 'https:' || url.username || url.password) {
            throw new Error('Invalid production notification target');
        }
        return url;
    });
    if (urls.some(url => url.origin !== urls[0].origin)) {
        throw new Error('Notification targets must share one origin');
    }
    return {link: urls[0].href, icon: urls[1].href, badge: urls[2].href};
}

function buildMessage(item, sub, schedule, targets) {
    let title, body;
    if (item.kind === 'serial') {
        title = 'MoBo 연재 알림 📚';
        body = moboBuildSerialNotificationBody(
            item.count, item.date, sub, schedule);
    } else if (item.kind === 'expire') {
        title = 'MoBo 재화 소멸 알림 ⏰';
        body = item.count + '개 플랫폼의 재화 소멸 예정 내역을 확인해 주세요.';
    } else if (item.kind === 'attendance') {
        const missing = [];
        if (item.missingLezhin) missing.push('레진');
        if (item.missingBomtoon) missing.push('봄툰');
        title = 'MoBo 미출석 알림 ⏰';
        body = '모보에서 ' + missing.join('·') +
            ' 출석 확인이 아직 남아 있어요. 자정 전에 확인해 주세요.';
    } else {
        throw new Error('Unknown notification kind');
    }
    return {
        token: sub.token,
        notification: {title, body},
        webpush: {
            headers: {TTL: '600', Urgency: 'high'},
            notification: {icon: targets.icon, badge: targets.badge},
            fcmOptions: {link: targets.link}
        }
    };
}

async function readDoc(db, collection, uid) {
    const doc = await db.collection(collection).doc(uid).get();
    if (!doc || typeof doc.exists !== 'boolean' ||
        (doc.exists && (doc.id !== uid || typeof doc.data !== 'function'))) {
        throw new Error('Unexpected subscriber document');
    }
    return doc.exists ? doc.data() : null;
}

async function moboRunProductionDispatch({
    db, slot, mode = 'PREVIEW', clock = Date.now, maxSubscribers = 50,
    authorizeLive, isApprovedSubscriber, send, targets, concurrency = 1
} = {}) {
    if (!['SERIAL_EXPIRE', 'ATTENDANCE'].includes(slot) ||
        !['PREVIEW', 'LIVE'].includes(mode) || typeof clock !== 'function' ||
        !Number.isSafeInteger(concurrency) || concurrency < 1 || concurrency > 4) {
        throw new Error('Invalid production dispatch configuration');
    }
    // These policies must be supplied by trusted server code, never by an
    // HTTP request or client input. The actual runtime is not installed yet.
    if (mode === 'LIVE') {
        if (typeof authorizeLive !== 'function' ||
            typeof isApprovedSubscriber !== 'function' ||
            typeof send !== 'function' ||
            await authorizeLive({slot}) !== true) {
            throw new Error('Production LIVE dispatch not authorized');
        }
        targets = validateTargets(targets);
    }
    const approved = (uid, sub) => mode === 'PREVIEW' &&
        typeof isApprovedSubscriber !== 'function' ? true :
        isApprovedSubscriber(uid, sub) === true;
    const now = clock();
    const stats = {
        mode, slot, scanned: 0, eligible: 0, skipped: 0,
        ambiguousTokenUsers: 0, notApproved: 0, candidates: 0,
        skippedAfterRecheck: 0, alreadyClaimed: 0,
        acceptedByFCM: 0, errors: 0, outsideWindow: false,
        invalidRegistrations: 0, retiredRegistrations: 0,
        retirementSkipped: 0, retirementErrors: 0
    };
    const slotKind = slot === 'ATTENDANCE' ? 'attendance' : 'serial';
    if (!moboFixedSlotDue(slotKind, now)) {
        stats.outsideWindow = true;
        return stats;
    }
    const source = await moboReadPagedProductionSubscribers(db, maxSubscribers);
    stats.scanned = source.scanned;
    stats.eligible = source.size;
    stats.skipped = source.skipped;

    // Two UIDs sharing a token can disclose one user's notifications to
    // another. Defer both rather than choosing a winner arbitrarily.
    const records = source.docs.map(doc => ({uid: doc.id, sub: doc.data()}));
    const tokenCounts = source.tokenCounts;

    // A record remains sequential internally; only independent records may overlap.
    // Default is unchanged. The source limit and LIVE authorization stay intact.
    async function processRecord({uid, sub}) {
        if (!UID_PATTERN.test(uid)) { stats.skipped++; return; }
        if (tokenCounts.get(sub.token.trim()) !== 1) {
            stats.ambiguousTokenUsers++;
            return;
        }
        if (!approved(uid, sub)) { stats.notApproved++; return; }
        try {
            const schedule = slot === 'ATTENDANCE' ? null :
                await readDoc(db, 'pushSchedules', uid);
            const planned = moboPlanProductionCandidates({
                uid, sub, schedule, slot, now
            });
            stats.candidates += planned.length;
            if (mode === 'PREVIEW') return;

            for (const initial of planned) {
                // Record the direct send error only, never a Firestore
                // status-write failure that follows a successful send.
                let invalidRegistration = false;
                let attemptedToken;
                try {
                    // Fetch fresh data for each notification, including the
                    // second notification in the combined 22:00 slot.
                    const [latestSub, latestSchedule] = await Promise.all([
                        readDoc(db, 'pushSubscriptions', uid),
                        slot === 'ATTENDANCE' ? null :
                            readDoc(db, 'pushSchedules', uid)
                    ]);
                    if (!moboIsEligibleSubscriber(latestSub) || latestSub.token !== sub.token ||
                        !approved(uid, latestSub)) {
                        stats.skippedAfterRecheck++;
                        continue;
                    }
                    const latest = moboPlanProductionCandidates({
                        uid, sub: latestSub, schedule: latestSchedule,
                        slot, now: clock()
                    }).find(item => item.kind === initial.kind &&
                        item.date === initial.date);
                    if (!latest) {
                        stats.skippedAfterRecheck++;
                        continue;
                    }
                    const message = buildMessage(
                        latest, latestSub, latestSchedule, targets);
                    // Same claim namespace as the QA sender: never double
                    // send to the same UID/date/kind during a transition.
                    const claimed = await claimDeliveryOnce(
                        db, uid, latest.date, latest.kind);
                    if (!claimed) {
                        stats.alreadyClaimed++;
                        continue;
                    }
                    attemptedToken = message.token;
                    const outcome = await moboCompleteClaimedSend({
                        db, uid, date: latest.date, kind: latest.kind,
                        send: async () => {
                            try {
                                return await send(message);
                            } catch (error) {
                                invalidRegistration = isInvalidRegistration(error);
                                throw error;
                            }
                        }
                    });
                    if (outcome.fcmAccepted) stats.acceptedByFCM++;
                } catch (error) {
                    if (error?.fcmAccepted === true) stats.acceptedByFCM++;
                    stats.errors++;
                    // Never emit raw tokens, UID, titles or exception details.
                    if (invalidRegistration) {
                        stats.invalidRegistrations++;
                        try {
                            if (await retireInvalidRegistration(
                                db, uid, attemptedToken)) {
                                stats.retiredRegistrations++;
                            } else {
                                stats.retirementSkipped++;
                            }
                        } catch {
                            stats.retirementErrors++;
                        }
                        // Don't attempt a second notification using the
                        // invalid token, even if cleanup could not complete.
                        break;
                    }
                }
            }
        } catch {
            stats.errors++;
        }
    }
    let next = 0;
    const worker = async () => {
        for (;;) {
            const index = next++;
            if (index >= records.length) return;
            await processRecord(records[index]);
        }
    };
    await Promise.all(Array.from({length:Math.min(concurrency,records.length)},worker));
    return stats;
}

// Local in-memory regression tests, no real Firebase or FCM.
async function runSelfTest() {
    const date = '2026-12-06';
    const clock = () => Date.parse(date + 'T22:05:00+09:00');
    const base = {
        enabled: true, consentVersion: 1, timezone: 'Asia/Seoul',
        serial: true, expire: true, attendance: true, serialTitles: false,
        serialTime: '22:00', attendanceTime: '22:30', expireDays: 1,
        attendanceStatus: {date, lezhin: true, bomtoon: false},
        productionOptIn: true
    };
    const a = 'SyntheticUser_A', b = 'SyntheticUser_B';
    const subs = new Map([
        [a, {...base, token: 'SYNTHETIC_TOKEN_A_123456789'}],
        [b, {...base, token: 'SYNTHETIC_TOKEN_B_123456789', expire: false}]
    ]);
    const schedule = {
        version: 2, timezone: 'Asia/Seoul', serialTime: '22:00',
        expireDays: 1, days: [date + '~3~1'],
        serialTitlesByDate: {[date]: ['private fake title']}
    };
    const claims = new Map();
    let beforeRead = () => {};
    const db = {
        async runTransaction(callback) {
            return callback({
                get: ref => ref.get(),
                update: (ref, data) => ref.update(data)
            });
        },
        collection(name) {
            const table = name === 'pushSubscriptions' ? subs :
                name === 'pushSchedules' ? new Map([[a, schedule], [b, schedule]]) :
                    claims;
            return {
                where(field, op, value) {
                    assert.equal(name, 'pushSubscriptions');
                    assert.deepEqual([field, op, value], ['enabled', '==', true]);
                    const query = (after = null) => ({
                        startAfter(doc) {return query(doc.id);},
                        limit(n) {assert.ok(n <= 100); return {async get() {
                            const docs = [...subs].filter(([id,s]) => s.enabled && (after===null || id>after))
                                .sort(([a],[b])=>a<b?-1:a>b?1:0)
                                .slice(0,n).map(([id,s])=>({id,data:()=>s}));
                            return {size:docs.length,docs};
                        }};}
                    });
                    return {orderBy(field){assert.equal(field,'__name__');return query();}};
                },
                doc(id) {return {
                    async get() {
                        beforeRead(name, id);
                        return {id, exists: table.has(id), data: () => table.get(id)};
                    },
                    async create(data) {
                        assert.equal(name, 'pushDeliveryClaims');
                        if (claims.has(id)) {
                            const e = new Error('duplicate'); e.code = 6; throw e;
                        }
                        claims.set(id, {...data});
                    },
                    async update(data) {
                        assert.ok(['pushDeliveryClaims', 'pushSubscriptions'].includes(name));
                        assert.ok(table.has(id));
                        table.set(id, {...table.get(id), ...data});
                    }
                };}
            };
        }
    };
    const messages = [];
    const input = {db, slot: 'SERIAL_EXPIRE', clock};
    const live = {
        ...input, mode: 'LIVE', authorizeLive: () => true,
        isApprovedSubscriber: (uid, sub) => sub.productionOptIn === true,
        targets: {
            link: 'https://example.test/',
            icon: 'https://example.test/icon.png',
            badge: 'https://example.test/badge.png'
        },
        send: async message => { messages.push(message); }
    };
    const preview = await moboRunProductionDispatch({...input, send: live.send});
    assert.equal(preview.candidates, 3);
    assert.equal(messages.length, 0);
    assert.equal(claims.size, 0);
    await assert.rejects(() => moboRunProductionDispatch({
        ...live, authorizeLive: () => false
    }), /not authorized/);
    // Legacy registrations and revoked/malformed consent never reach send or claims.
    const initialA = subs.get(a), initialB = subs.get(b);
    for (const version of [undefined, 0, '1', 2]) {
        subs.set(a, {...initialA, consentVersion: version});
        subs.set(b, {...initialB, consentVersion: version});
        const denied = await moboRunProductionDispatch(live);
        assert.equal(denied.eligible, 0);
        assert.equal(denied.candidates, 0);
        assert.equal(messages.length, 0);
        assert.equal(claims.size, 0);
    }
    subs.set(a, initialA); subs.set(b, initialB);
    // Revoke after the initial query, before the individual fresh check.
    beforeRead = (collection, uid) => {
        if (collection === 'pushSubscriptions' && uid === a) {
            subs.set(a, {...initialA, consentVersion: 0});
        }
    };
    const revoked = await moboRunProductionDispatch(live);
    assert.equal(revoked.skippedAfterRecheck, 2);
    assert.equal(revoked.acceptedByFCM, 1);
    assert.equal(messages.length, 1);
    assert.equal(messages[0].token, initialB.token);
    assert.equal(claims.size, 1);
    beforeRead = () => {};
    subs.set(a, initialA); subs.set(b, initialB);
    claims.clear(); messages.length = 0;
    console.log('PASS: unconsented and revoked registrations excluded before claim/send');
    const sent = await moboRunProductionDispatch(live);
    assert.equal(sent.acceptedByFCM, 3);
    assert.equal(messages.length, 3);
    assert.ok(messages.every(m => !m.notification.body.includes('private fake title')));
    assert.equal(messages.filter(m => m.token === subs.get(b).token).length, 1);
    const repeated = await moboRunProductionDispatch(live);
    assert.equal(repeated.alreadyClaimed, 3);
    assert.equal(messages.length, 3);

    const oldB = subs.get(b);
    subs.set(b, {...oldB, token: subs.get(a).token});
    const duplicate = await moboRunProductionDispatch(live);
    assert.equal(duplicate.ambiguousTokenUsers, 2);
    assert.equal(duplicate.candidates, 0);
    subs.set(b, {...oldB, productionOptIn: false});
    const denied = await moboRunProductionDispatch(live);
    assert.equal(denied.notApproved, 1);
    assert.equal(denied.alreadyClaimed, 2);
    subs.set(b, oldB);

    const attendance = await moboRunProductionDispatch({
        ...live, slot: 'ATTENDANCE',
        clock: () => Date.parse(date + 'T22:35:00+09:00')
    });
    assert.equal(attendance.acceptedByFCM, 2);
    assert.ok(messages.slice(-2).every(m => m.notification.body.includes('봄툰')));
    const outside = await moboRunProductionDispatch({
        ...input, clock: () => Date.parse(date + 'T21:59:00+09:00')
    });
    assert.equal(outside.outsideWindow, true);
    assert.equal(outside.scanned, 0);

    // Test uncertainty with a new date/claim key; never automatically resend.
    claims.clear();
    const uncertain = await moboRunProductionDispatch({
        ...live, send: async () => { throw new Error('synthetic failure'); }
    });
    assert.equal(uncertain.errors, 3);
    assert.ok([...claims.values()].every(c => c.status === 'needs_review'));
    assert.equal((await moboRunProductionDispatch(live)).alreadyClaimed, 3);

    // Token-specific failure retires only that subscriber; other users continue.
    const tokenError = code => Object.assign(new Error('synthetic'), {code});
    const oldA = subs.get(a);
    claims.clear();
    let invalidAttempts = 0;
    const invalid = await moboRunProductionDispatch({
        ...live, send: async message => {
            if (message.token === oldA.token) {
                invalidAttempts++;
                throw tokenError('messaging/registration-token-not-registered');
            }
        }
    });
    assert.equal(invalidAttempts, 1);
    assert.equal(invalid.invalidRegistrations, 1);
    assert.equal(invalid.retiredRegistrations, 1);
    assert.equal(invalid.acceptedByFCM, 1);
    assert.equal(subs.get(a).token, '');
    assert.equal(subs.get(a).enabled, false);
    assert.equal(subs.get(a).serial, true);
    assert.deepEqual(subs.get(b), oldB);
    assert.equal((await moboRunProductionDispatch(live)).eligible, 1);

    // New registration while FCM request is in flight must survive.
    claims.clear();
    subs.set(a, oldA);
    const newToken = 'SYNTHETIC_REFRESHED_TOKEN_A';
    const refreshed = await moboRunProductionDispatch({
        ...live, send: async message => {
            if (message.token === oldA.token) {
                subs.set(a, {...oldA, token: newToken});
                throw tokenError('messaging/invalid-registration-token');
            }
        }
    });
    assert.equal(refreshed.retirementSkipped, 1);
    assert.equal(refreshed.retiredRegistrations, 0);
    assert.equal(subs.get(a).token, newToken);
    assert.equal(subs.get(a).enabled, true);

    // Generic API errors cannot retire registrations.
    claims.clear();
    const generic = await moboRunProductionDispatch({
        ...live, send: async () => {
            throw tokenError('messaging/invalid-argument');
        }
    });
    assert.equal(generic.invalidRegistrations, 0);
    assert.equal(subs.get(a).token, newToken);
    assert.deepEqual(subs.get(b), oldB);
    for (const code of ['messaging/server-unavailable',
        'messaging/authentication-error', 'messaging/quota-exceeded']) {
        assert.equal(isInvalidRegistration(tokenError(code)), false);
    }
    // Missing subscriptions must never be recreated by cleanup.
    subs.delete(a);
    assert.equal(await retireInvalidRegistration(db, a, newToken), false);
    assert.equal(subs.has(a), false);
    console.log('PASS: invalid token retirement, refreshed token protection, generic errors retained');

    // Exercise the real engine with a fake database and injected synthetic sender.
    // Attendance needs no schedule documents. The default 50-record guard remains.
    subs.clear(); claims.clear();
    for(let i=0;i<50;i++){
        subs.set('SyntheticScale_'+i,{...base,token:'SYNTHETIC_SCALE_TOKEN_'+i});
    }
    let inFlight=0, peak=0, attempts=0;
    const attempted=new Set();
    const scale={...live,slot:'ATTENDANCE',concurrency:4,
        clock:()=>Date.parse(date+'T22:35:00+09:00'),
        send:async message=>{
            assert.ok(!attempted.has(message.token));
            attempted.add(message.token);
            attempts++; inFlight++; peak=Math.max(peak,inFlight);
            try{await new Promise(resolve=>setImmediate(resolve));}
            finally{inFlight--;}
        }};
    const parallel=await moboRunProductionDispatch(scale);
    assert.equal(parallel.acceptedByFCM,50);
    assert.equal(parallel.errors,0);
    assert.equal(peak,4);
    assert.equal(attempts,50);
    assert.equal((await moboRunProductionDispatch(scale)).alreadyClaimed,50);
    assert.equal(attempts,50);
    for(const concurrency of [0,5,1.5,NaN]){
        await assert.rejects(()=>moboRunProductionDispatch({...scale,concurrency}),/configuration/);
    }
    subs.set('SyntheticScale_51',{...base,token:'SYNTHETIC_SCALE_TOKEN_51'});
    await assert.rejects(()=>moboRunProductionDispatch(scale),/안전 조회 한도/);
    assert.equal(attempts,50);
    console.log('PASS: bounded four-worker synthetic dispatch, replay and existing limit');
    // Larger runs require explicit bounded configuration. The scheduled
    // runtime still rejects LIVE and never invokes this path.
    for(let i=52;i<=1000;i++){
        subs.set('SyntheticScale_'+i,{...base,token:'SYNTHETIC_SCALE_TOKEN_'+i});
    }
    assert.equal(subs.size,1000);
    const larger=await moboRunProductionDispatch({...scale,maxSubscribers:1000});
    assert.equal(larger.scanned,1000);
    assert.equal(larger.acceptedByFCM,950);
    assert.equal(larger.alreadyClaimed,50);
    assert.equal(larger.errors,0);
    assert.equal(attempts,1000);
    assert.equal((await moboRunProductionDispatch({...scale,maxSubscribers:1000})).alreadyClaimed,1000);
    assert.equal(attempts,1000);
    // Collision across pages with a legacy registration: neither may send.
    claims.clear();attempted.clear();attempts=0;
    subs.set('SyntheticScale_1000',{...subs.get('SyntheticScale_1000'),
        consentVersion:0,token:subs.get('SyntheticScale_0').token});
    const collision=await moboRunProductionDispatch({...scale,maxSubscribers:1000});
    assert.equal(collision.eligible,999);
    assert.equal(collision.ambiguousTokenUsers,1);
    assert.equal(collision.acceptedByFCM,998);
    assert.equal(attempted.has(subs.get('SyntheticScale_0').token),false);
    assert.equal(attempts,998);
    await assert.rejects(()=>moboRunProductionDispatch({...scale,maxSubscribers:1001}),/제한 설정/);
    console.log('PASS: paged 1000-record synthetic dispatch, replay, legacy collision and review ceiling');
    // Connect actual synthetic dispatch claim records to queue reconciliation.
    // No production database adapter or real sender is installed.
    const {makeGroup,reconcileGroup,replaceIfCurrent}=require('./mobo-production-queue-state-review.cjs');
    const allTasks=[...subs].filter(([uid,sub])=>sub.consentVersion===1 &&
        uid!=='SyntheticScale_0').map(([uid])=>({uid,date,kind:'attendance'}));
    let groupCount=0,verified=0;
    for(let i=0;i<allTasks.length;i+=100){
        const tasks=allTasks.slice(i,i+100);
        const initial=makeGroup({date,slot:'ATTENDANCE',index:groupCount++,planned:tasks.length});
        const next=reconcileGroup(initial,{tasks,claims,now:scale.clock()});
        assert.equal(next.state,'complete');
        assert.equal(replaceIfCurrent(initial,0,next).applied,true);
        verified+=next.summary.sent;
    }
    assert.equal(groupCount,10);
    assert.equal(verified,998);
    // A failure in the actual claim path must never appear as a completed group.
    claims.clear();attempted.clear();attempts=0;
    const failed=await moboRunProductionDispatch({...scale,maxSubscribers:1000,
        send:async()=>{throw Error('synthetic uncertain delivery');}});
    assert.equal(failed.errors,998);
    const sample=allTasks.slice(0,100);
    const group=makeGroup({date,slot:'ATTENDANCE',index:0,planned:sample.length});
    const reviewed=reconcileGroup(group,{tasks:sample,claims,now:scale.clock()});
    assert.equal(reviewed.state,'review');
    assert.equal(reviewed.summary.unresolved,100);
    assert.equal(reviewed.summary.pending,0);
    assert.equal((await moboRunProductionDispatch({...scale,maxSubscribers:1000})).alreadyClaimed,998);
    assert.equal(attempts,0);
    console.log('PASS: dispatch-to-queue reconciliation, 10 groups, 998 synthetic claims, uncertain results never replayed');

    console.log('MOBO production dispatch V1 PASS (in-memory only)');
    console.log('Real Firebase reads/writes: 0; real FCM sends: 0');
}
if (require.main === module) {
    runSelfTest().catch(error => {
        console.error('MOBO production dispatch self-test failed:', error.message);
        process.exitCode = 1;
    });
}
module.exports = {moboRunProductionDispatch};
