'use strict';

// Production candidate planner. Pure calculation only:
// no Firebase initialization, reads, writes, scheduler or FCM sends.
const assert = require('node:assert/strict');
const { moboIsEligibleSubscriber } =
    require('./mobo-auto-production-source.cjs');
const { moboKSTDate } = require('./mobo-scheduler-clock.cjs');
const {
    moboFixedSubscriptionReady,
    moboFixedSlotDue
} = require('./mobo-auto-fixed-time-policy.cjs');
const { moboCanSendSchedule } = require('./mobo-live-guard.cjs');

function isValidDate(date) {
    if (typeof date !== 'string' ||
        !/^20\d{2}-\d{2}-\d{2}$/.test(date)) return false;
    const parsed = new Date(date + 'T00:00:00Z');
    return Number.isFinite(parsed.getTime()) &&
        parsed.toISOString().slice(0, 10) === date;
}

function parseDay(entry) {
    if (typeof entry !== 'string') return null;
    const match = entry.match(
        /^(20\d{2}-\d{2}-\d{2})~(0|[1-9]\d{0,4})~([0-4])$/
    );
    if (!match || !isValidDate(match[1])) return null;
    const serial = Number(match[2]);
    const expire = Number(match[3]);
    if (serial > 10000 || (!serial && !expire)) return null;
    return { date: match[1], serial, expire };
}

function moboPlanProductionCandidates({ uid, sub, schedule, slot, now }) {
    if (!['SERIAL_EXPIRE', 'ATTENDANCE'].includes(slot)) {
        throw new Error('지원하지 않는 정식 알림 슬롯');
    }
    if (!Number.isFinite(now)) throw new Error('알림 시각 오류');

    if (typeof uid !== 'string' ||
        !/^[A-Za-z0-9_-]{8,128}$/.test(uid) ||
        !moboIsEligibleSubscriber(sub)) return [];

    const date = moboKSTDate(now);

    if (slot === 'ATTENDANCE') {
        if (!moboFixedSubscriptionReady('attendance', sub) ||
            !moboFixedSlotDue('attendance', now)) return [];

        const status = sub.attendanceStatus;
        if (!status || !isValidDate(status.date) ||
            status.date > date) return [];

        // Keep existing QA policy: an older valid record means
        // today's attendance has not been confirmed in MoBo.
        const older = status.date < date;
        if (!older && (typeof status.lezhin !== 'boolean' ||
            typeof status.bomtoon !== 'boolean')) return [];

        const missingLezhin = older || !status.lezhin;
        const missingBomtoon = older || !status.bomtoon;
        if (!missingLezhin && !missingBomtoon) return [];

        return [{
            uid, date, kind: 'attendance',
            missingLezhin, missingBomtoon
        }];
    }

    if (!moboFixedSlotDue('serial', now) ||
        !schedule || !Array.isArray(schedule.days) ||
        schedule.days.length > 14) return [];

    // Fail closed for malformed schedules or conflicting duplicate dates.
    // No guessing, merging or reusing the following day's entry.
    const entries = new Map();
    for (const raw of schedule.days) {
        const day = parseDay(raw);
        if (!day || entries.has(day.date)) return [];
        entries.set(day.date, { ...day, entry: raw });
    }

    const today = entries.get(date);
    if (!today) return [];

    const candidates = [];
    for (const kind of ['serial', 'expire']) {
        if (!today[kind]) continue;
        const item = {
            uid, date, kind, count: today[kind], entry: today.entry
        };
        if (moboCanSendSchedule(item, sub, schedule, now)) {
            candidates.push(item);
        }
    }
    return candidates;
}

function runSelfTest() {
    const uid = 'SyntheticUser_A';
    const date = '2026-12-06';
    const at = time => Date.parse(date + 'T' + time + ':00+09:00');
    const sub = {
        enabled: true, consentVersion: 1, timezone: 'Asia/Seoul',
        token: 'SYNTHETIC_TOKEN_TEST_ONLY',
        serial: true, expire: true, attendance: true,
        serialTime: '22:00', attendanceTime: '22:30', expireDays: 1,
        attendanceStatus: { date, lezhin: true, bomtoon: false }
    };
    const schedule = {
        version: 2, timezone: 'Asia/Seoul',
        serialTime: '22:00', expireDays: 1,
        days: [date + '~3~2', '2026-12-07~9~0']
    };
    const plan = (overrides = {}) => moboPlanProductionCandidates({
        uid, sub, schedule, slot: 'SERIAL_EXPIRE', now: at('22:00'),
        ...overrides
    });

    assert.deepEqual(plan().map(x => [x.kind, x.count, x.date]),
        [['serial', 3, date], ['expire', 2, date]]);
    assert.deepEqual(plan({ uid: 'SyntheticUser_B',
        sub: { ...sub, serial: false } }).map(x => [x.uid, x.kind]),
        [['SyntheticUser_B', 'expire']]);
    assert.deepEqual(plan({ sub: { ...sub, expire: false } })
        .map(x => x.kind), ['serial']);
    for (const time of ['21:59', '22:20', '22:30']) {
        assert.deepEqual(plan({ now: at(time) }), []);
    }
    assert.equal(plan({ now: at('22:19') }).length, 2);
    assert.deepEqual(plan({ sub: { ...sub, enabled: false } }), []);
    for (const version of [undefined, null, 0, '1', 2, true]) {
        assert.deepEqual(plan({ sub: { ...sub, consentVersion: version } }), []);
    }
    assert.deepEqual(plan({ sub: { ...sub, token: '' } }), []);
    assert.deepEqual(plan({ sub: { ...sub, timezone: 'UTC' } }), []);
    assert.deepEqual(plan({ uid: 'bad/uid' }), []);
    assert.deepEqual(plan({ schedule: null }), []);
    assert.deepEqual(plan({ schedule: { ...schedule, version: 1 } }), []);
    assert.deepEqual(plan({ schedule: { ...schedule, serialTime: '20:00' } }), []);
    assert.deepEqual(plan({ schedule: { ...schedule, expireDays: 3 } }), []);
    assert.deepEqual(plan({ schedule: { ...schedule, days: [
        '2026-12-07~9~0'
    ] } }), []);
    assert.deepEqual(plan({ schedule: { ...schedule, days: [
        date + '~3~2', date + '~4~2'
    ] } }), []);
    assert.deepEqual(plan({ schedule: { ...schedule, days: [
        date + '~10001~0'
    ] } }), []);
    assert.deepEqual(plan({ schedule: { ...schedule, days: [
        date + '~3~2', '2026-02-30~1~0'
    ] } }), []);
    assert.deepEqual(plan({ schedule: { ...schedule, days: [
        date + '~0~0'
    ] } }), []);

    const attend = (overrides = {}) => plan({
        slot: 'ATTENDANCE', now: at('22:30'), schedule: null,
        ...overrides
    });
    assert.deepEqual(attend(), [{
        uid, date, kind: 'attendance',
        missingLezhin: false, missingBomtoon: true
    }]);
    assert.deepEqual(attend({ sub: { ...sub, attendance: false } }), []);
    assert.deepEqual(attend({ sub: { ...sub, consentVersion: undefined } }), []);
    assert.deepEqual(attend({ sub: { ...sub, consentVersion: 0 } }), []);
    assert.deepEqual(attend({ sub: { ...sub, attendanceTime: '21:30' } }), []);
    assert.deepEqual(attend({ sub: { ...sub, attendanceStatus: null } }), []);
    assert.deepEqual(attend({ sub: { ...sub, attendanceStatus: {
        date, lezhin: true, bomtoon: true
    } } }), []);
    assert.deepEqual(attend({ sub: { ...sub, attendanceStatus: {
        date, lezhin: true
    } } }), []);
    assert.deepEqual(attend({ sub: { ...sub, attendanceStatus: {
        date: '2026-12-07', lezhin: false, bomtoon: false
    } } }), []);
    assert.deepEqual(attend({ sub: { ...sub, attendanceStatus: {
        date: '2026-12-05', lezhin: true, bomtoon: true
    } } }).map(x => [x.missingLezhin, x.missingBomtoon]), [[true, true]]);
    assert.deepEqual(attend({ now: at('22:29') }), []);
    assert.deepEqual(attend({ now: at('22:50') }), []);
    assert.equal(attend({ now: at('22:49') }).length, 1);
    assert.throws(() => plan({ slot: 'ALL' }), /슬롯/);
    assert.throws(() => plan({ now: NaN }), /시각/);

    console.log('MOBO production candidate planner V1 PASS');
    console.log('Firebase reads/writes: 0; FCM sends: 0');
}

if (require.main === module) runSelfTest();
module.exports = { moboPlanProductionCandidates };
