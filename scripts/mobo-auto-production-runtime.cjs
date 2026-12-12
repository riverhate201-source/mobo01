'use strict';

// Production scheduler: OFF by default; CHECK and PREVIEW remain read-only.
// PILOT is a separately authorized single-device path. Broad LIVE is blocked.
// Deployment templates remain inactive until operator approval.
const assert = require('node:assert/strict');
const {moboPlanFixedScheduledPreview} =
    require('./mobo-auto-fixed-scheduled-contract.cjs');
const {moboRunProductionDispatch} =
    require('./mobo-auto-production-dispatch.cjs');
const {MAX_SUBSCRIBERS, DEFAULT_SUBSCRIBERS} =
    require('./mobo-auto-production-source.cjs');

const PROJECT = 'mobo-web-2026';
// Existing manually deployed production site; mobo-demo remains QA only.
const SITE_NAME = 'resplendent-medovik-85b508';
const SITE_ORIGIN = 'https://resplendent-medovik-85b508.netlify.app';
const PRODUCTION_SITE_ID = '665064ae-a9fc-4fb2-a722-92e749ff2e2c';
// Planned dedicated production reader; must be provisioned separately.
const READER = 'mobo-production-reader@mobo-web-2026.iam.gserviceaccount.com';
const SENDER = 'mobo-production-sender@mobo-web-2026.iam.gserviceaccount.com';
const UID_PATTERN = /^[A-Za-z0-9_-]{8,128}$/;
const PILOT_TARGETS = Object.freeze({
    link: SITE_ORIGIN + '/',
    icon: SITE_ORIGIN + '/icon.png',
    badge: SITE_ORIGIN + '/notification-badge.png'
});
const SITE_ID_PATTERN = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;

function assertProductionSite(env, context) {
    const expected = env.MOBO_PRODUCTION_SITE_ID;
    if (typeof expected !== 'string' || !SITE_ID_PATTERN.test(expected) ||
        expected !== PRODUCTION_SITE_ID ||
        context?.site?.id !== PRODUCTION_SITE_ID ||
        context?.site?.name !== SITE_NAME ||
        ![SITE_ORIGIN, SITE_ORIGIN + '/'].includes(context?.site?.url) ||
        context?.deploy?.context !== 'production' ||
        context?.deploy?.published !== true) {
        throw new Error('Production site or published deploy not verified');
    }
}

function readPreviewCredential(env) {
    let account;
    try {
        account = JSON.parse(env.MOBO_PRODUCTION_READER_SA_JSON);
    } catch {
        throw new Error('Production reader credential missing or malformed');
    }
    if (account?.type !== 'service_account' ||
        account.project_id !== PROJECT ||
        account.client_email !== READER ||
        typeof account.private_key !== 'string' ||
        !account.private_key.startsWith('-----BEGIN PRIVATE KEY-----\n') ||
        !account.private_key.includes('\n-----END PRIVATE KEY-----')) {
        throw new Error('Production reader credential identity mismatch');
    }
    return account;
}

async function openPreviewDb(account) {
    // Import only after verifying deployment, mode, timing and credentials.
    const {initializeApp, cert, getApps} = require('firebase-admin/app');
    const {getFirestore} = require('firebase-admin/firestore');
    const name = 'mobo-production-preview-reader';
    const app = getApps().find(x => x.name === name) ||
        initializeApp({credential: cert(account), projectId: PROJECT}, name);
    if (app.options.projectId !== PROJECT) {
        throw new Error('Production Firebase app mismatch');
    }
    return getFirestore(app);
}

// RELEASE-02B: never reuse the reader or the QA service account for sends.
function readPilotConfig(env) {
    if (env.MOBO_PRODUCTION_MODE !== 'PILOT' ||
        env.MOBO_PRODUCTION_PILOT_CONFIRM !== 'YES' ||
        typeof env.MOBO_PRODUCTION_PILOT_UID !== 'string' ||
        !UID_PATTERN.test(env.MOBO_PRODUCTION_PILOT_UID)) {
        throw new Error('Production pilot is not authorized');
    }
    let account;
    try {
        account = JSON.parse(env.MOBO_PRODUCTION_SENDER_SA_JSON);
    } catch {
        throw new Error('Production pilot sender credential missing or malformed');
    }
    if (account?.type !== 'service_account' ||
        account.project_id !== PROJECT || account.client_email !== SENDER ||
        typeof account.private_key !== 'string' ||
        !account.private_key.startsWith('-----BEGIN PRIVATE KEY-----\n') ||
        !account.private_key.includes('\n-----END PRIVATE KEY-----')) {
        throw new Error('Production pilot sender credential identity mismatch');
    }
    return {uid:env.MOBO_PRODUCTION_PILOT_UID, account};
}

async function openPilotTransport(account) {
    const {initializeApp, cert, getApps} = require('firebase-admin/app');
    const {getFirestore} = require('firebase-admin/firestore');
    const {getMessaging} = require('firebase-admin/messaging');
    const name = 'mobo-production-pilot-sender';
    const app = getApps().find(x => x.name === name) ||
        initializeApp({credential:cert(account), projectId:PROJECT}, name);
    if (app.options.projectId !== PROJECT) {
        throw new Error('Production pilot Firebase app mismatch');
    }
    return {db:getFirestore(app), send:message=>getMessaging(app).send(message)};
}

function isApprovedPilotSubscriber(uid, sub, approvedUid) {
    // Operator-selected own test device AND the device's saved opt-in.
    // The dispatcher separately rechecks per-kind flags, token and schedule.
    return uid === approvedUid && sub?.enabled === true &&
        (sub.serial === true || sub.expire === true || sub.attendance === true);
}

function previewLimit(env) {
    const raw = env.MOBO_PRODUCTION_PREVIEW_LIMIT ?? String(DEFAULT_SUBSCRIBERS);
    if (typeof raw !== 'string' || !/^[1-9]\d*$/.test(raw)) {
        throw new Error('Invalid production preview subscriber limit');
    }
    const limit = Number(raw);
    if (!Number.isSafeInteger(limit) || limit > MAX_SUBSCRIBERS) {
        throw new Error('Invalid production preview subscriber limit');
    }
    return limit;
}

function aggregate(stats, pilot = false) {
    // Explicit aggregate fields only. No UID, token, titles or error messages.
    const keys = ['scanned','eligible','skipped','ambiguousTokenUsers',
        'notApproved','candidates','errors'];
    if (pilot) keys.push('acceptedByFCM','alreadyClaimed','skippedAfterRecheck',
        'invalidRegistrations','retiredRegistrations','retirementErrors');
    const result = {};
    for (const key of keys) {
        if (!Number.isSafeInteger(stats?.[key]) || stats[key] < 0) {
            throw new Error('Invalid preview summary');
        }
        result[key] = stats[key];
    }
    return result;
}

async function moboHandleProductionScheduled({
    slot, request, context, env = process.env, clock = Date.now,
    openDb = openPreviewDb, openPilot = openPilotTransport,
    dispatch = moboRunProductionDispatch
} = {}) {
    if (!['SERIAL_EXPIRE', 'ATTENDANCE'].includes(slot)) {
        throw new Error('Invalid production slot');
    }
    const mode = env.MOBO_PRODUCTION_MODE || 'OFF';
    if (mode === 'OFF') return {status:'PRODUCTION_DISABLED', slot};
    if (!['CHECK', 'PREVIEW', 'PILOT'].includes(mode)) {
        throw new Error('Production LIVE is not installed or authorized');
    }
    assertProductionSite(env, context);
    // Scheduled functions cannot be invoked at a public URL. CHECK is for
    // an operator's Netlify Run now test (or the next scheduled invocation).
    // No schedule documents, tokens, user identifiers or writes are needed.
    if (mode === 'CHECK') {
        const db = await openDb(readPreviewCredential(env));
        const result = await db.collection('pushSubscriptions')
            .where('enabled', '==', true)
            .select('enabled').limit(1).get();
        if (!Number.isSafeInteger(result?.size) || result.size < 0 ||
            result.size > 1) throw new Error('Invalid connection check response');
        return {status:'PRODUCTION_READ_CONNECTION_OK', slot,
            activeSubscriptionExists:result.size === 1};
    }
    if (!request || typeof request.json !== 'function') {
        throw new Error('Invalid scheduled request');
    }
    const event = await request.json();
    const now = clock();
    const plan = moboPlanFixedScheduledPreview({slot, event, now});
    if (plan.status !== 'ON_TIME_PREVIEW') {
        return {status:plan.status, slot};
    }
    const limit = previewLimit(env);
    if (mode === 'PILOT') {
        // Validate site, schedule, limit, explicit single UID and dedicated
        // sender before initializing any write-capable SDK.
        const pilot = readPilotConfig(env);
        const transport = await openPilot(pilot.account);
        if (!transport?.db || typeof transport.send !== 'function') {
            throw new Error('Production pilot transport unavailable');
        }
        const stats = await dispatch({
            db:transport.db, slot, mode:'LIVE', maxSubscribers:limit,
            clock,
            authorizeLive:({slot:requestedSlot})=>requestedSlot === slot,
            isApprovedSubscriber:(uid, sub)=>
                isApprovedPilotSubscriber(uid, sub, pilot.uid),
            send:transport.send, targets:PILOT_TARGETS
        });
        const summary = aggregate(stats, true);
        if (summary.errors !== 0) {
            throw new Error('Production pilot reported errors; review delivery claims before retry');
        }
        return {status:'PRODUCTION_PILOT_COMPLETED', slot, ...summary};
    }
    const account = readPreviewCredential(env);
    const db = await openDb(account);
    const stats = await dispatch({
        db, slot, mode:'PREVIEW', maxSubscribers:limit,
        // Keep the preview anchored to the validated scheduled invocation.
        clock: () => now
    });
    const summary = aggregate(stats);
    if (summary.errors !== 0) {
        throw new Error('Production preview reported read or calculation errors');
    }
    return {status:'PRODUCTION_PREVIEW_COMPLETED', slot, ...summary};
}

// Pure tests with injected fake context/database; no Firebase SDK or FCM.
async function runSelfTest() {
    const id = PRODUCTION_SITE_ID;
    const context = {
        site:{id,name:SITE_NAME,url:SITE_ORIGIN},
        deploy:{context:'production',published:true}
    };
    const env = {
        MOBO_PRODUCTION_MODE:'PREVIEW',
        MOBO_PRODUCTION_SITE_ID:id,
        MOBO_PRODUCTION_READER_SA_JSON:JSON.stringify({
            type:'service_account',project_id:PROJECT,client_email:READER,
            private_key:'-----BEGIN PRIVATE KEY-----\nFAKE\n-----END PRIVATE KEY-----\n'
        })
    };
    // RELEASE-02A: preview only; no LIVE authority or SDK changes.
    assert.equal(previewLimit({}), DEFAULT_SUBSCRIBERS);
    for (const value of ['1', '50', '150', String(MAX_SUBSCRIBERS)]) {
        assert.equal(previewLimit({MOBO_PRODUCTION_PREVIEW_LIMIT:value}), Number(value));
    }
    for (const value of ['', '0', '01', '1.5', '1e2', ' 50', '9007199254740992', String(MAX_SUBSCRIBERS + 1)]) {
        assert.throws(() => previewLimit({MOBO_PRODUCTION_PREVIEW_LIMIT:value}), /limit/);
    }
    console.log('PASS: preview limit 1..300; default 50 and invalid inputs rejected');
    let opens = 0, runs = 0;
    const db = Object.freeze({fake:true});
    for (const [slot,time] of [
        ['SERIAL_EXPIRE','22:00'],['ATTENDANCE','22:30']
    ]) {
        const now = Date.parse('2026-12-06T'+time+':00+09:00');
        const input = {slot,context,env,clock:()=>now,
            request:{json:async()=>({
                next_run:new Date(now+86400000).toISOString()
            })},
            openDb:async account=>{
                assert.equal(account.project_id,PROJECT);
                opens++;return db;
            },
            dispatch:async args=>{
                runs++;
                assert.equal(args.db,db);
                assert.equal(args.mode,'PREVIEW');
                assert.equal(args.slot,slot);
                assert.equal(args.clock(),now);
                assert.equal(args.maxSubscribers,50);
                assert.equal(args.send,undefined);
                return {scanned:3,eligible:2,skipped:1,
                    ambiguousTokenUsers:0,notApproved:0,candidates:2,errors:0,
                    privateData:'must not appear'};
            }
        };
        const count = opens;
        assert.equal((await moboHandleProductionScheduled({
            ...input,env:{}
        })).status,'PRODUCTION_DISABLED');
        await assert.rejects(()=>moboHandleProductionScheduled({
            ...input,env:{...env,MOBO_PRODUCTION_MODE:'LIVE'}
        }),/LIVE/);
        await assert.rejects(()=>moboHandleProductionScheduled({
            ...input,context:{...context,deploy:{context:'branch-deploy',published:false}}
        }),/published deploy/);
        await assert.rejects(()=>moboHandleProductionScheduled({
            ...input,context:{...context,site:{...context.site,name:'mobo-push-qa'}}
        }),/site/);
        await assert.rejects(()=>moboHandleProductionScheduled({
            ...input,env:{...env,MOBO_PRODUCTION_SITE_ID:''}
        }),/site/);
        // A matching environment/context ID for any other site is insufficient.
        const otherId = '00000000-0000-4000-8000-000000000001';
        await assert.rejects(()=>moboHandleProductionScheduled({
            ...input,env:{...env,MOBO_PRODUCTION_SITE_ID:otherId},
            context:{...context,site:{...context.site,id:otherId}}
        }),/site/);
        await assert.rejects(()=>moboHandleProductionScheduled({
            ...input,context:{...context,site:{...context.site,
                name:'mobo-demo',url:'https://mobo-demo.netlify.app'}}
        }),/site/);
        await assert.rejects(()=>moboHandleProductionScheduled({
            ...input,env:{...env,MOBO_PRODUCTION_PREVIEW_LIMIT:String(MAX_SUBSCRIBERS + 1)}
        }),/limit/);
        await assert.rejects(()=>moboHandleProductionScheduled({
            ...input,env:{...env,MOBO_PRODUCTION_READER_SA_JSON:
                JSON.stringify({project_id:'mobo-qa-2026'})}
        }),/credential identity/);
        assert.equal((await moboHandleProductionScheduled({
            ...input,clock:()=>now-1
        })).status,'EARLY_SKIP');
        assert.equal((await moboHandleProductionScheduled({
            ...input,clock:()=>now+1200000
        })).status,'STALE_SKIP');
        await assert.rejects(()=>moboHandleProductionScheduled({
            ...input,request:{json:async()=>({
                next_run:new Date(now+86400000).toISOString(),mode:'LIVE'
            })}
        }),/next_run/);
        assert.equal(opens,count);
        const result=await moboHandleProductionScheduled(input);
        assert.equal(result.status,'PRODUCTION_PREVIEW_COMPLETED');
        assert.equal(result.candidates,2);
        assert.equal(result.privateData,undefined);
        assert.equal(opens,count+1);
    }
    const checkDb = {
        collection(name) {
            assert.equal(name, 'pushSubscriptions');
            return {where(field, op, val) {
                assert.deepEqual([field,op,val], ['enabled','==',true]);
                return {select(field) {
                    assert.equal(field,'enabled');
                    return {limit(n) {
                        assert.equal(n,1);
                        return {get:async()=>({size:1})};
                    }};
                }};
            }};
        }
    };
    const check = await moboHandleProductionScheduled({
        slot:'SERIAL_EXPIRE', context, env:{...env, MOBO_PRODUCTION_MODE:'CHECK'},
        openDb:async()=>checkDb,
        dispatch:async()=>{throw new Error('must not dispatch in CHECK');}
    });
    assert.deepEqual(check,{status:'PRODUCTION_READ_CONNECTION_OK',
        slot:'SERIAL_EXPIRE',activeSubscriptionExists:true});
    assert.equal(runs,2);

    // RELEASE-02B: injected transport only. Neither Firebase nor FCM is called.
    const pilotUid = 'SyntheticPilot_12345678';
    const sender = {type:'service_account',project_id:PROJECT,client_email:SENDER,
        private_key:'-----BEGIN PRIVATE KEY-----\nFAKE\n-----END PRIVATE KEY-----\n'};
    const pilotEnv = {...env, MOBO_PRODUCTION_MODE:'PILOT',
        MOBO_PRODUCTION_PILOT_CONFIRM:'YES', MOBO_PRODUCTION_PILOT_UID:pilotUid,
        MOBO_PRODUCTION_PREVIEW_LIMIT:'150',
        MOBO_PRODUCTION_SENDER_SA_JSON:JSON.stringify(sender)};
    let pilotOpens = 0, pilotRuns = 0, mockSends = 0;
    for (const [slot,time] of [['SERIAL_EXPIRE','22:00'],['ATTENDANCE','22:30']]) {
        const now = Date.parse('2026-12-06T'+time+':00+09:00');
        const input = {slot,context,env:pilotEnv,clock:()=>now,
            request:{json:async()=>({next_run:new Date(now+86400000).toISOString()})},
            openDb:async()=>{throw new Error('pilot must not use reader');},
            openPilot:async account=>{
                assert.equal(account.client_email,SENDER);
                pilotOpens++;
                return {db,send:async()=>{mockSends++;}};
            },
            dispatch:async args=>{
                pilotRuns++;
                assert.equal(args.mode,'LIVE');
                assert.equal(args.slot,slot);
                assert.equal(args.maxSubscribers,150);
                assert.equal(args.clock(),now);
                assert.equal(await args.authorizeLive({slot}),true);
                assert.equal(await args.authorizeLive({slot:'UNKNOWN'}),false);
                const enabled = {enabled:true,serial:true};
                assert.equal(args.isApprovedSubscriber(pilotUid,enabled),true);
                assert.equal(args.isApprovedSubscriber('OtherSyntheticUser',enabled),false);
                assert.equal(args.isApprovedSubscriber(pilotUid,{...enabled,enabled:false}),false);
                assert.equal(args.isApprovedSubscriber(pilotUid,{enabled:true}),false);
                assert.equal(args.targets.link,SITE_ORIGIN+'/');
                assert.equal(args.targets.icon,SITE_ORIGIN+'/icon.png');
                assert.equal(args.targets.badge,SITE_ORIGIN+'/notification-badge.png');
                assert.equal(typeof args.send,'function');
                return {scanned:2,eligible:2,skipped:0,ambiguousTokenUsers:0,
                    notApproved:1,candidates:1,errors:0,acceptedByFCM:0,
                    alreadyClaimed:0,skippedAfterRecheck:0,invalidRegistrations:0,
                    retiredRegistrations:0,retirementErrors:0,privateData:'redact'};
            }
        };
        const before = pilotOpens;
        for (const override of [
            {MOBO_PRODUCTION_MODE:'LIVE'},
            {MOBO_PRODUCTION_PILOT_CONFIRM:'NO'},
            {MOBO_PRODUCTION_PILOT_UID:''},
            {MOBO_PRODUCTION_PILOT_UID:'*'},
            {MOBO_PRODUCTION_PILOT_UID:'bad/uid'},
            {MOBO_PRODUCTION_SENDER_SA_JSON:env.MOBO_PRODUCTION_READER_SA_JSON},
            {MOBO_PRODUCTION_SENDER_SA_JSON:JSON.stringify({...sender,project_id:'mobo-qa-2026'})},
            {MOBO_PRODUCTION_SENDER_SA_JSON:''},
            {MOBO_PRODUCTION_PREVIEW_LIMIT:'301'}
        ]) {
            await assert.rejects(()=>moboHandleProductionScheduled({...input,
                env:{...pilotEnv,...override}}),/LIVE|pilot|limit/);
        }
        await assert.rejects(()=>moboHandleProductionScheduled({...input,
            context:{...context,deploy:{context:'branch-deploy',published:false}}}),/published deploy/);
        await assert.rejects(()=>moboHandleProductionScheduled({...input,
            request:{json:async()=>({next_run:new Date(now+86400000).toISOString(),
                uid:'OtherSyntheticUser'})}}),/next_run/);
        assert.equal((await moboHandleProductionScheduled({...input,
            clock:()=>now+1200000})).status,'STALE_SKIP');
        assert.equal(pilotOpens,before);
        const result = await moboHandleProductionScheduled(input);
        assert.equal(result.status,'PRODUCTION_PILOT_COMPLETED');
        assert.equal(result.notApproved,1);
        assert.equal(result.privateData,undefined);
        assert.equal(pilotOpens,before+1);
    }
    assert.equal(pilotRuns,2);
    assert.equal(mockSends,0);
    console.log('MOBO production scheduled runtime PREVIEW contract PASS');
    console.log('RELEASE-02B PASS: single-device pilot gates, production-only targets, aggregate-only results');
    console.log('RELEASE-03B PASS: existing production site identity and notification targets; QA sites rejected');
    console.log('Broad LIVE blocked; real Firebase and FCM calls: 0');
}

if (require.main===module) runSelfTest().catch(error=>{
    console.error('Production runtime offline test failed:',error.message);
    process.exitCode=1;
});
module.exports={moboHandleProductionScheduled};
