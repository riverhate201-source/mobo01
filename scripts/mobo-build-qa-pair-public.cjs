'use strict';
// Server-only static output. Do not publish the staging PWA or repo root.
const fs=require('node:fs');
const path=require('node:path');
const root=fs.realpathSync(path.join(__dirname,'..'));
const output=path.join(root,'dist');
if(fs.readdirSync(root).includes('dist')){
    const stat=fs.lstatSync(output);
    if(!stat.isDirectory()||stat.isSymbolicLink())throw Error('Invalid dist');
    fs.rmSync(output,{recursive:true});
}
fs.mkdirSync(output);
fs.writeFileSync(path.join(output,'index.html'),'<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="robots" content="noindex,nofollow"><title>MoBo QA pair test</title><p>MoBo QA 알림 테스트 서버</p><a href="https://staging--mobo-demo.netlify.app/">QA 모보 열기</a></html>\n',{flag:'wx'});
fs.writeFileSync(path.join(output,'_headers'),'/*\n  X-Robots-Tag: noindex, nofollow\n  X-Content-Type-Options: nosniff\n',{flag:'wx'});
console.log('QA pair server public build complete');
