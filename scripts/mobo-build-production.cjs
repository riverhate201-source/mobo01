'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const {buildPublic} = require('./mobo-build-public.cjs');
// Public web identifiers from the reviewed main branch, not server credentials.
const CONFIG = "{\n            apiKey: \"AIzaSyBrbB-48ir6JbUO_JmIcxU_RO3bhWdm8cU\",\n            authDomain: \"mobo-web-2026.firebaseapp.com\",\n            projectId: \"mobo-web-2026\",\n            storageBucket: \"mobo-web-2026.firebasestorage.app\",\n            messagingSenderId: \"425510218840\",\n            appId: \"1:425510218840:web:9a9df828ff1b0f8318ee2d\"\n        }";
const VAPID = "\"BDMmgho7ZgFXV-RHkNTmrtNoQ7_EFS_o0yYdYn8N8xLplV9Wvvn_I4PYDyO6mj9WcLFnI94g_mDXYeq3lPdXegc\"";
const ORIGIN = 'https://resplendent-medovik-85b508.netlify.app/';

function one(s, re, value, label) {
    assert.equal([...s.matchAll(new RegExp(re.source, re.flags + 'g'))].length, 1, label);
    return s.replace(re, () => value);
}

function transform(index, worker, manifest) {
    index = index.replace(/\r\n/g, '\n');
    worker = worker.replace(/\r\n/g, '\n');
    const m = JSON.parse(manifest);
    assert.equal(m.name, '모보 QA');
    assert.equal(m.short_name, 'mobo QA');
    assert.equal(m.start_url, './index.html');
    m.name = '모보 mobo';
    m.short_name = 'mobo';
    for (const s of [index, worker]) assert.match(s, /projectId: "mobo-qa-2026"/);
    index = one(index, /const moboFirebaseConfig = \{[\s\S]*?\};/, 'const moboFirebaseConfig = ' + CONFIG + ';', 'page Firebase');
    index = one(index, /const MOBO_VAPID_KEY =\s*["'][A-Za-z0-9_-]+["'];/, 'const MOBO_VAPID_KEY = ' + VAPID + ';', 'VAPID');
    index = one(index, /<title>모아보기mobo-QA<\/title>/, '<title>모아보기mobo</title>', 'title');
    const analytics = /<!--\s*MOBO RELEASE-01[\s\S]*?(<script async src="https:\/\/www\.googletagmanager\.com\/gtag\/js\?id=G-DGKBKMNPYF"><\/script>[\s\S]*?<\/script>)\s*-->/;
    index = one(index, analytics, index.match(analytics)[1], 'analytics');
    index = one(index, /messaging\.onMessage\(async \(payload\) => \{[\s\S]*?\n            \}\);/, [
        'messaging.onMessage(async (payload) => {',
        '    if (!moboGetNotificationSettings().enabled ||',
        "        Notification.permission !== 'granted' || !payload.notification) return;",
        '    try {',
        '        const registration = await navigator.serviceWorker.ready;',
        "        await registration.showNotification(payload.notification.title || 'MoBo 알림', {",
        "            body: payload.notification.body || '새로운 알림이 도착했어요.',",
        "            icon: './icon.png', badge: './notification-badge.png',",
        '            data: { url: ' + JSON.stringify(ORIGIN) + ' }',
        '        });',
        '    } catch (error) {',
        "        console.error('모보 알림 표시 실패:', error);",
        '    }',
        '});'
    ].join('\n'), 'foreground handler');
    worker = one(worker, /function moboRecordPushArrival\([\s\S]*?(?=self\.addEventListener\('notificationclick')/, '', 'QA diagnostics');
    worker = one(worker, /firebase\.initializeApp\(\{[\s\S]*?\}\);/, 'firebase.initializeApp(' + CONFIG + ');', 'worker Firebase');
    worker = one(worker, /moboFirebaseMessaging\.onBackgroundMessage\(async payload => \{[\s\S]*?\n\}\);/, '// Production notification payloads are displayed by Firebase SDK.', 'QA background');
    worker = one(worker, /'https:\/\/staging--mobo-demo\.netlify\.app\/'/, JSON.stringify(ORIGIN), 'target');
    worker = worker.replaceAll('[MoBo QA]', '[MoBo]');
    const cache = /const CACHE_NAME = 'mobo-qa-cache-v(\d+)';/;
    worker = one(worker, cache, "const CACHE_NAME = 'mobo-cache-v" + Number(worker.match(cache)[1]) + "';", 'shell cache');
    worker = one(worker, /name\.match\(\/\^mobo-qa-cache-v/, 'name.match(/^mobo-cache-v', 'shell cleanup');
    assert.match(worker, /readCache\('mobo-dynamic-v4'\)/);
    assert.match(worker, /const DYNAMIC_CACHE = 'mobo-dynamic-v20'/);
    assert.match(worker, /const COVER_CACHE = 'mobo-cover-server-v1'/);
    for (const s of [index, worker]) {
        assert.match(s, /projectId: "mobo-web-2026"/);
        assert.doesNotMatch(s, /mobo-qa-2026|staging--mobo-demo\.netlify\.app|moboQaProbe|mobo-push-receive-qa|mobo-qa-cache-v/);
    }
    return {index, worker, manifest: JSON.stringify(m, null, 4) + '\n'};
}
function buildProduction(root) {
    buildPublic(root);
    const dist = path.join(root, 'dist');
    const read = p => fs.readFileSync(path.join(dist, p), 'utf8');
    try {
        const result = transform(read('index.html'), read('sw.js'), read('manifest.json'));
        fs.writeFileSync(path.join(dist, 'index.html'), result.index);
        fs.writeFileSync(path.join(dist, 'sw.js'), result.worker);
        fs.writeFileSync(path.join(dist, 'manifest.json'), result.manifest);
    } catch (error) {
        fs.rmSync(dist, {recursive: true, force: true});
        throw error;
    }
}
if (require.main === module) {
    try {
        buildProduction(path.resolve(__dirname, '..'));
        console.log('MOBO production public build PASS (no deploy)');
    } catch {
        console.error('MOBO production public build failed; output is not approved.');
        process.exitCode = 1;
    }
}
module.exports = {transform, buildProduction};
