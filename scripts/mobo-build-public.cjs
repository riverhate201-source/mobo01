'use strict';

// Static MOBO build: copy only reviewed browser assets, never the repository
// root, server code, diagnostic pages, archives, dependencies or environment.
// Staging release candidate only; do not switch the live Netlify build yet.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const os = require('node:os');

const FILES = Object.freeze([
    'index.html', 'guide.html', 'privacy.html', 'manifest.json',
    'sw.js', 'update.json', '_headers', 'icon.png', 'notification-badge.png',
    'css/reset.css', 'css/style.css', 'css/guide.css',
    'css/mobo-onboarding.css', 'css/mobo-intro.css', 'css/mobo-mini-guide.css',
    'js/custom.js', 'js/mobo-onboarding.js', 'js/mobo-intro.js', 'js/mobo-mini-guide.js',
    'js/manifest.json', 'js/update.json',
    'images/bomtoon_bg.png', 'images/lezhin_bg.png',
    'images/mrblue_bg.png', 'images/ridi_bg.png',
    'images/intro/reader.png', 'images/intro/works-list.webp',
    'images/intro/works-home.webp', 'images/intro/schedule.webp',
    'images/intro/settlement-phone.webp', 'images/intro/settlement-card.webp',
    'images/intro/mobo-intro-logo.webp',
    'images/install/android-step1.webp', 'images/install/android-step2.webp',
    'images/install/android-step3.webp', 'images/install/ios-step1.webp',
    'images/install/ios-step2.webp', 'images/install/ios-step3.webp',
    'images/install/ios-step4.webp'
]);

function requireRegularFile(root, relative) {
    let current = root;
    const parts = relative.split('/');
    for (let i = 0; i < parts.length; i++) {
        current = path.join(current, parts[i]);
        const stat = fs.lstatSync(current);
        if (stat.isSymbolicLink() ||
            (i === parts.length - 1 ? !stat.isFile() : !stat.isDirectory())) {
            throw new Error('Unexpected public asset type: ' + relative);
        }
    }
    return current;
}

// RELEASE-03A: every mandatory service-worker pre-cache asset must be
// present in the reviewed public allowlist. Never copy arbitrary repo files
// to make a missing reference pass. The root './' resolves to index.html.
function assertPrecacheAssets(source) {
    const block = /const\s+urlsToCache\s*=\s*\[([\s\S]*?)\];/.exec(source);
    if (!block) throw new Error('Service worker precache manifest missing');
    const local = Array.from(block[1].matchAll(/['"]\.\/([^'"]*)['"]/g),
        match => match[1] || 'index.html');
    if (!local.includes('index.html') || !local.includes('js/custom.js')) {
        throw new Error('Service worker mandatory precache manifest incomplete');
    }
    for (const relative of local) {
        if (!FILES.includes(relative)) {
            throw new Error('Precache asset not in reviewed public allowlist: ' + relative);
        }
    }
}

function buildPublic(root) {
    root = fs.realpathSync(root);
    // Verify every required asset before modifying generated output.
    const sources = FILES.map(relative => {
        const source = requireRegularFile(root, relative);
        if (/\.(?:html|js|css|json)$/.test(relative) || relative === '_headers') {
            const text = fs.readFileSync(source, 'utf8');
            if (/-----BEGIN (?:RSA |EC |ENCRYPTED )?PRIVATE KEY-----|MOBO_PRODUCTION_READER_SA_JSON|MOBO_PRODUCTION_SENDER_SA_JSON|MOBO_QA_SEND_SA_JSON/.test(text)) {
                throw new Error('Server credential marker in public asset: ' + relative);
            }
        }
        return {relative, source};
    });
    assertPrecacheAssets(fs.readFileSync(path.join(root, 'sw.js'), 'utf8'));
    const output = path.join(root, 'dist');
    const temp = fs.mkdtempSync(path.join(root, '.mobo-public-'));
    try {
        for (const {relative, source} of sources) {
            const destination = path.join(temp, relative);
            fs.mkdirSync(path.dirname(destination), {recursive: true});
            fs.copyFileSync(source, destination, fs.constants.COPYFILE_EXCL);
        }
        // Never follow symlinks when replacing generated output.
        if (fs.existsSync(output) || fs.readdirSync(root).includes('dist')) {
            const stat = fs.lstatSync(output);
            if (!stat.isDirectory() || stat.isSymbolicLink()) {
                throw new Error('Unexpected dist directory type');
            }
            fs.rmSync(output, {recursive: true});
        }
        fs.renameSync(temp, output);
    } finally {
        fs.rmSync(temp, {recursive: true, force: true});
    }
    return FILES.length;
}

function runSelfTest() {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mobo-public-test-'));
    try {
        for (const relative of FILES) {
            const file = path.join(root, relative);
            fs.mkdirSync(path.dirname(file), {recursive: true});
            fs.writeFileSync(file, 'synthetic ' + relative);
        }
        const validWorker = 'const urlsToCache = ' + JSON.stringify(
            ['./', './js/custom.js', './css/mobo-intro.css',
                './images/intro/mobo-intro-logo.webp', './images/install/ios-step4.webp',
                'https://unpkg.com/lucide@latest']) + ';';
        fs.writeFileSync(path.join(root, 'sw.js'), validWorker);
        for (const name of ['scripts/secret.cjs', '.env', 'index.zip',
            'mobo-push-diagnostic.html', 'netlify/functions/private.mjs',
            'images/unreviewed.png', 'js/unreviewed.js']) {
            const file = path.join(root, name);
            fs.mkdirSync(path.dirname(file), {recursive: true});
            fs.writeFileSync(file, 'never publish');
        }
        fs.mkdirSync(path.join(root, 'dist'));
        fs.writeFileSync(path.join(root, 'dist', 'old.txt'), 'stale');
        assert.equal(buildPublic(root), FILES.length);
        const output = path.join(root, 'dist');
        function walk(dir) {
            return fs.readdirSync(dir, {withFileTypes: true}).flatMap(entry => {
                const full = path.join(dir, entry.name);
                return entry.isDirectory() ? walk(full) :
                    [path.relative(output, full).split(path.sep).join('/')];
            });
        }
        assert.deepEqual(walk(output).sort(), [...FILES].sort());
        for (const relative of FILES) {
            assert.deepEqual(fs.readFileSync(path.join(root, relative)),
                fs.readFileSync(path.join(output, relative)));
        }
        fs.writeFileSync(path.join(root, 'index.html'),
            'MOBO_PRODUCTION_READER_SA_JSON');
        assert.throws(() => buildPublic(root), /credential marker/);
        fs.writeFileSync(path.join(root, 'index.html'), 'synthetic index.html');
        fs.writeFileSync(path.join(root, 'sw.js'), validWorker.replace(
            './images/install/ios-step4.webp', './images/unreviewed.png'));
        assert.throws(() => buildPublic(root), /Precache asset not in reviewed public allowlist/);
        assert.deepEqual(walk(output).sort(), [...FILES].sort());
        fs.writeFileSync(path.join(root, 'sw.js'), 'const urlsToCache = [];');
        assert.throws(() => buildPublic(root), /mandatory precache manifest incomplete/);
        fs.unlinkSync(path.join(root, 'sw.js'));
        assert.throws(() => buildPublic(root));
        assert.deepEqual(walk(output).sort(), [...FILES].sort());
        console.log('MOBO public build allowlist self-test PASS');
    } finally {
        fs.rmSync(root, {recursive: true, force: true});
    }
}

if (require.main === module) {
    try {
        if (process.argv.includes('--self-test')) runSelfTest();
        else {
            const count = buildPublic(path.resolve(__dirname, '..'));
            console.log('MOBO public assets prepared: ' + count);
        }
    } catch {
        // Do not print environment values or raw error objects in build logs.
        console.error('MOBO public build failed; verify reviewed assets and output directory.');
        process.exitCode = 1;
    }
}
module.exports = {buildPublic};
