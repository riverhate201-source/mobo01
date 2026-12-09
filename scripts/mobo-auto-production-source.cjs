'use strict';

// MOBO production subscriber source V1.
// Independent of the existing QA single-device sender.
// No Firebase initialization, writes, or FCM sends in this module.
const assert = require('node:assert/strict');
const MAX_SUBSCRIBERS = 50;
const REQUIRED_CONSENT_VERSION = 1;

function moboIsEligibleSubscriber(sub) {
    return !!sub &&
        sub.enabled === true &&
        sub.consentVersion === REQUIRED_CONSENT_VERSION &&
        sub.timezone === 'Asia/Seoul' &&
        typeof sub.token === 'string' &&
        sub.token.trim().length >= 20 &&
        (sub.serial === true ||
            sub.expire === true ||
            sub.attendance === true);
}

async function moboReadProductionSubscribers(
    db,
    maxSubscribers = MAX_SUBSCRIBERS
) {
    if (!db || typeof db.collection !== 'function') {
        throw new Error('Firestore 연결이 없습니다.');
    }
    if (!Number.isSafeInteger(maxSubscribers) ||
        maxSubscribers < 1 ||
        maxSubscribers > MAX_SUBSCRIBERS) {
        throw new Error('구독자 조회 제한 설정 오류');
    }

    // Fail closed rather than silently selecting a subset of users.
    const snapshot = await db.collection('pushSubscriptions')
        .where('enabled', '==', true)
        .limit(maxSubscribers + 1)
        .get();

    if (snapshot.size > maxSubscribers) {
        throw new Error('구독자 안전 조회 한도를 초과했습니다.');
    }

    const docs = snapshot.docs.filter(doc =>
        moboIsEligibleSubscriber(doc.data())
    );

    return {
        docs,
        size: docs.length,
        scanned: snapshot.size,
        skipped: snapshot.size - docs.length
    };
}

// Review-branch paged reader for the dispatch engine. The default remains
// 50; a trusted caller may explicitly request a bounded larger review run.
// No remote access occurs unless a caller supplies a real database adapter.
const MAX_PAGED_DISPATCH_REVIEW = 1000;
const DISPATCH_PAGE_SIZE = 100;
async function moboReadPagedProductionSubscribers(db, maxSubscribers = MAX_SUBSCRIBERS) {
    if (!db || typeof db.collection !== 'function') {
        throw new Error('Firestore 연결이 없습니다.');
    }
    if (!Number.isSafeInteger(maxSubscribers) || maxSubscribers < 1 ||
        maxSubscribers > MAX_PAGED_DISPATCH_REVIEW) {
        throw new Error('구독자 조회 제한 설정 오류');
    }
    const base = db.collection('pushSubscriptions')
        .where('enabled', '==', true).orderBy('__name__');
    const docs = [], seen = new Set(), tokenCounts = new Map();
    let scanned = 0, cursor = null;
    for (;;) {
        const limit = Math.min(DISPATCH_PAGE_SIZE, maxSubscribers - scanned + 1);
        const query = cursor ? base.startAfter(cursor) : base;
        const page = await query.limit(limit).get();
        if (!Array.isArray(page?.docs) || page.size !== page.docs.length ||
            page.size > limit) throw Error('Invalid dispatch page');
        scanned += page.size;
        if (scanned > maxSubscribers) throw Error('구독자 안전 조회 한도를 초과했습니다.');
        for (const doc of page.docs) {
            if (typeof doc.id !== 'string' || seen.has(doc.id) ||
                typeof doc.data !== 'function') throw Error('Invalid dispatch cursor');
            seen.add(doc.id);
            const sub = doc.data();
            // Compare all active registrations, even those lacking current consent.
            if (sub?.enabled === true && typeof sub.token === 'string' &&
                sub.token.trim().length >= 20) {
                const token = sub.token.trim();
                tokenCounts.set(token, (tokenCounts.get(token) || 0) + 1);
            }
            if (moboIsEligibleSubscriber(sub) &&
                /^[A-Za-z0-9_-]{8,128}$/.test(doc.id)) {
                docs.push({id: doc.id, data: () => sub});
            }
        }
        if (page.size < limit) break;
        cursor = page.docs[page.docs.length - 1];
    }
    return {docs, size: docs.length, scanned, skipped: scanned - docs.length, tokenCounts};
}

// In-memory self-test only. No remote Firebase or FCM access.
async function runSelfTest() {
    const base = {
        enabled: true,
        consentVersion: 1,
        timezone: 'Asia/Seoul',
        token: 'SYNTHETIC_TEST_TOKEN_ONLY',
        serial: true,
        expire: false,
        attendance: true
    };

    const users = [
        { id: 'test-user-A', data: () => ({ ...base }) },
        { id: 'test-user-B', data: () => ({ ...base, serial: false }) },
        { id: 'test-user-C', data: () => ({ ...base, enabled: false }) },
        { id: 'test-user-D', data: () => ({ ...base, token: '' }) },
        { id: 'test-user-E', data: () => ({
            ...base, serial: false, expire: false, attendance: false
        }) }
    ];

    const fakeDb = {
        collection(name) {
            assert.equal(name, 'pushSubscriptions');
            return {
                where(field, operator, value) {
                    assert.equal(field, 'enabled');
                    assert.equal(operator, '==');
                    assert.equal(value, true);
                    const active = users.filter(
                        doc => doc.data().enabled === true
                    );
                    return {
                        limit(count) {
                            return {
                                async get() {
                                    const docs = active.slice(0, count);
                                    return { docs, size: docs.length };
                                }
                            };
                        }
                    };
                }
            };
        }
    };

    const result = await moboReadProductionSubscribers(fakeDb);
    assert.equal(result.size, 2);
    assert.equal(result.scanned, 4);
    assert.equal(result.skipped, 2);
    assert.deepEqual(result.docs.map(doc => doc.id),
        ['test-user-A', 'test-user-B']);

    assert.equal(moboIsEligibleSubscriber(null), false);
    for (const version of [undefined, null, 0, '1', 2, true]) {
        assert.equal(moboIsEligibleSubscriber({...base, consentVersion: version}), false);
    }
    console.log('PASS: exact current consent version required');
    assert.equal(moboIsEligibleSubscriber({ ...base, timezone: 'UTC' }), false);
    assert.equal(moboIsEligibleSubscriber({ ...base, token: ' '.repeat(30) }), false);
    assert.equal(moboIsEligibleSubscriber({
        ...base, serial: false, attendance: false, expire: true
    }), true);

    console.log('PASS: 여러 구독자 조회');
    console.log('PASS: 알림 OFF 사용자 제외');
    console.log('PASS: 잘못된 토큰 형식 제외');
    console.log('PASS: 모든 개별 알림 OFF 제외');
    console.log('PASS: 지원 시간대 및 소멸 전용 구독 검사');

    await assert.rejects(
        () => moboReadProductionSubscribers(fakeDb, 1),
        /안전 조회 한도/
    );
    for (const limit of [0, 51, 1.5, NaN]) {
        await assert.rejects(
            () => moboReadProductionSubscribers(fakeDb, limit),
            /조회 제한 설정 오류/
        );
    }
    await assert.rejects(
        () => moboReadProductionSubscribers(null),
        /Firestore 연결/
    );
    console.log('PASS: 구독자 조회 한도 초과 차단');

    console.log('MOBO 정식 구독자 조회 V1 PASS');
    console.log('실제 Firebase 접근: 0건');
    console.log('실제 FCM 발송: 0건');
}

if (require.main === module) {
    runSelfTest().catch(error => {
        console.error('MOBO 구독자 조회 테스트 실패:', error.message);
        process.exitCode = 1;
    });
}

module.exports = {
    moboIsEligibleSubscriber,
    moboReadProductionSubscribers,
    moboReadPagedProductionSubscribers
};
