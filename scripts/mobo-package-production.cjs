'use strict';

// Assemble a separate release directory, outside QA and outside public assets.
// No network, credentials, deployment, or actual notification delivery.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const {buildProduction} = require('./mobo-build-production.cjs');

const RUNTIME_FILES = Object.freeze([
    'mobo-auto-production-runtime.cjs',
    'mobo-auto-fixed-scheduled-contract.cjs',
    'mobo-auto-production-dispatch.cjs',
    'mobo-auto-production-source.cjs',
    'mobo-auto-fixed-time-policy.cjs',
    'mobo-auto-production-candidates.cjs',
    'mobo-push-dedupe.cjs',
    'mobo-auto-send-result.cjs',
    'mobo-auto-notification-text.cjs',
    'mobo-scheduler-clock.cjs',
    'mobo-live-guard.cjs'
]);
const SCHEDULES = Object.freeze({
    'mobo-production-serial-expire.mjs': '0 13 * * *',
    'mobo-production-attendance.mjs': '30 13 * * *'
});
function packageProduction(root) {
    root = fs.realpathSync(root);
    buildProduction(root);
    const output = path.join(root, '.mobo-production-package');
    assert.equal(fs.existsSync(output), false, 'Release folder already exists');
    const temp = fs.mkdtempSync(path.join(root, '.mobo-package-temp-'));
    try {
        const copy = (source, dest) => {
            const src = path.join(root, source);
            const dst = path.join(temp, dest);
            assert.ok(fs.lstatSync(src).isFile(), 'Expected regular source');
            fs.mkdirSync(path.dirname(dst), {recursive: true});
            fs.copyFileSync(src, dst, fs.constants.COPYFILE_EXCL);
        };
        fs.cpSync(path.join(root, 'dist'), path.join(temp, 'dist'), {recursive: true});
        for (const file of RUNTIME_FILES) copy('scripts/' + file, 'scripts/' + file);
        for (const [file, cron] of Object.entries(SCHEDULES)) {
            copy('scripts/mobo-netlify-production-ready/' + file, 'netlify/functions/' + file);
            const source = fs.readFileSync(path.join(temp, 'netlify/functions', file), 'utf8');
            assert.ok(source.includes("schedule: '" + cron + "'"), 'Unexpected schedule');
            assert.ok(source.includes("../../scripts/mobo-auto-production-runtime.cjs"));
        }
        const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
        assert.equal(pkg.dependencies['firebase-admin'], '13.10.0');
        fs.writeFileSync(path.join(temp, 'package.json'), JSON.stringify({
            name: 'mobo-production-release',
            version: '1.0.0', private: true, type: 'commonjs',
            dependencies: {'firebase-admin': '13.10.0'}
        }, null, 2) + '\n');
        fs.writeFileSync(path.join(temp, 'netlify.toml'), [
            '[build]', 'publish = "dist"', '',
            '[functions]', 'directory = "netlify/functions"', 'node_bundler = "esbuild"', ''
        ].join('\n'));
        // Ensure the full local CommonJS dependency closure is explicitly included.
        for (const file of RUNTIME_FILES) {
            const source = fs.readFileSync(path.join(temp, 'scripts', file), 'utf8');
            for (const match of source.matchAll(/require\(['"]\.\/([^'"]+)['"]\)/g)) {
                assert.ok(RUNTIME_FILES.includes(match[1]), 'Unreviewed runtime dependency');
            }
        }
        const runtime = require(path.join(temp, 'scripts/mobo-auto-production-runtime.cjs'));
        assert.equal(typeof runtime.moboHandleProductionScheduled, 'function');
        assert.ok(!fs.existsSync(path.join(temp, 'dist', 'scripts')));
        assert.ok(!fs.existsSync(path.join(temp, 'dist', 'netlify')));
        fs.renameSync(temp, output);
        return output;
    } finally {
        fs.rmSync(temp, {recursive: true, force: true});
    }
}

if (require.main === module) {
    (async () => {
        const output = packageProduction(path.resolve(__dirname, '..'));
        const runtime = require(path.join(output, 'scripts/mobo-auto-production-runtime.cjs'));
        for (const slot of ['SERIAL_EXPIRE', 'ATTENDANCE']) {
            const disabled = await runtime.moboHandleProductionScheduled({
                slot, env: {MOBO_PRODUCTION_MODE: 'OFF'},
                openDb: () => {throw new Error('OFF opened database');},
                openPilot: () => {throw new Error('OFF opened sender');},
                dispatch: () => {throw new Error('OFF dispatched');}
            });
            assert.deepEqual(disabled, {status:'PRODUCTION_DISABLED', slot});
            await assert.rejects(runtime.moboHandleProductionScheduled({
                slot, env: {MOBO_PRODUCTION_MODE: 'LIVE'}
            }), /not installed or authorized/);
        }
        console.log('Production package PASS: two scheduled functions, OFF and LIVE lock verified. No deployment.');
    })().catch(() => {
        console.error('Production package failed; do not deploy.');
        process.exitCode = 1;
    });
}
module.exports = {packageProduction};
