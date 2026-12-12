'use strict';

// MOBO production subscriber source V1.
// Independent of the existing QA single-device sender.
// No Firebase initialization, writes, or FCM sends in this module.
const assert = require('node:assert/strict');
// RELEASE-02A: bounded opt-in preview expansion; not a LIVE capacity guarantee.
const MAX_SUBSCRIBERS = 300;
const DEFAULT_SUBSCRIBERS = 50;

function moboIsEligibleSubscriber(sub) {
    return !!sub &&
        sub.enabled === true &&
        sub.timezone === 'Asia/Seoul' &&
        typeof sub.token === 'string' &&
        sub.token.trim().length >= 20 &&
        (sub.serial === true ||
            sub.expire === true ||
            sub.attendance === true);
}

async function moboReadProductionSubscribers(
    db,
    maxSubscribers = DEFAULT_SUBSCRIBERS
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

// In-memory self-test only. No remote Firebase or FCM access.
async function runSelfTest() {
    const base = {
        enabled: true,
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
    for (const limit of [0, MAX_SUBSCRIBERS + 1, 1.5, NaN]) {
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

    // RELEASE-02A: synthetic only. Verify default limit, >100, exact
    // expanded cap and fail-closed overflow. Never truncate subscribers.
    const addUsers = count => {
        for (let i = 0; i < count; i++) {
            const id = 'SyntheticUser_' + users.length;
            users.push({id, data: () => ({
                ...base, token: 'SYNTHETIC_TEST_TOKEN_' + id
            })});
        }
    };
    addUsers(120);
    const expanded = await moboReadProductionSubscribers(fakeDb, 150);
    assert.equal(expanded.scanned, 124);
    assert.equal(expanded.size, 122);
    await assert.rejects(() => moboReadProductionSubscribers(fakeDb),
        /안전 조회 한도/);
    await assert.rejects(() => moboReadProductionSubscribers(fakeDb, 100),
        /안전 조회 한도/);
    addUsers(MAX_SUBSCRIBERS - expanded.scanned);
    const atLimit = await moboReadProductionSubscribers(fakeDb, MAX_SUBSCRIBERS);
    assert.equal(atLimit.scanned, MAX_SUBSCRIBERS);
    assert.equal(atLimit.size, MAX_SUBSCRIBERS - 2);
    addUsers(1);
    await assert.rejects(() => moboReadProductionSubscribers(fakeDb, MAX_SUBSCRIBERS),
        /안전 조회 한도/);
    console.log('PASS: 124 active and 300 active synthetic subscriptions; default 50 and overflow guards retained');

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
    MAX_SUBSCRIBERS,
    DEFAULT_SUBSCRIBERS,
    moboIsEligibleSubscriber,
    moboReadProductionSubscribers
};
