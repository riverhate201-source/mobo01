'use strict';

// This deployment is a scheduler, not the user-facing PWA.
// Never publish the repository, old frontend, environment or server code.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const assert = require('node:assert/strict');
const PAGE = '<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="robots" content="noindex,nofollow"><title>MOBO scheduler</title><p>MOBO 알림 서버입니다.</p><p><a href="https://resplendent-medovik-85b508.netlify.app/">모보 열기</a></p></html>\n';
const HEADERS = '/*\n  X-Robots-Tag: noindex, nofollow\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: no-referrer\n';

function build(root) {
    root = fs.realpathSync(root);
    const output = path.join(root, 'dist');
    if (fs.readdirSync(root).includes('dist')) {
        const stat = fs.lstatSync(output);
        if (!stat.isDirectory() || stat.isSymbolicLink()) {
            throw new Error('Unexpected output type');
        }
        fs.rmSync(output, {recursive:true});
    }
    fs.mkdirSync(output);
    fs.writeFileSync(path.join(output,'index.html'), PAGE, {flag:'wx'});
    fs.writeFileSync(path.join(output,'_headers'), HEADERS, {flag:'wx'});
}
function test() {
    const root = fs.mkdtempSync(path.join(os.tmpdir(),'mobo-scheduler-public-'));
    try {
        for (const name of ['index.html','sw.js','.env','index.zip']) {
            fs.writeFileSync(path.join(root,name),'must not publish');
        }
        fs.mkdirSync(path.join(root,'dist'));
        fs.writeFileSync(path.join(root,'dist','stale.js'),'must not publish');
        build(root);
        assert.deepEqual(fs.readdirSync(path.join(root,'dist')).sort(),['_headers','index.html']);
        assert.equal(fs.readFileSync(path.join(root,'dist','index.html'),'utf8'),PAGE);
        assert.ok(!PAGE.includes('must not publish'));
        console.log('MOBO scheduler public isolation PASS');
    } finally {
        fs.rmSync(root,{recursive:true,force:true});
    }
}
if (require.main === module) {
    try {
        if (process.argv.includes('--self-test')) test();
        else {build(path.resolve(__dirname,'..')); console.log('MOBO scheduler public build complete');}
    } catch {
        console.error('MOBO scheduler public build failed');
        process.exitCode=1;
    }
}
module.exports={build};
