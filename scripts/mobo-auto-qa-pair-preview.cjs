'use strict';
// Read exactly two operator-selected QA subscriptions and schedules.
// Reuse the production planner, with today's simulated KST slots.
// No FCM imports, write operations, scans, tokens, titles or UID logs.
const assert = require('node:assert/strict');
const {moboReadScopedSources,moboAssertScopedUID} = require('./mobo-auto-source-scope.cjs');
const {moboPlanProductionCandidates} = require('./mobo-auto-production-candidates.cjs');
const {moboKSTDate} = require('./mobo-scheduler-clock.cjs');

function parseUIDs(raw) {
    if (typeof raw !== 'string') throw new Error('PAIR_NOT_CONFIGURED');
    const pair = raw.split(',').map(x=>x.trim());
    if (pair.length !== 2 || pair[0] === pair[1]) throw new Error('PAIR_INVALID');
    try {pair.forEach(moboAssertScopedUID);} catch {throw new Error('PAIR_INVALID');}
    return pair;
}
async function preview(db,pair,day) {
    pair = parseUIDs(pair.join(','));
    const at = time=>Date.parse(day+'T'+time+':00+09:00');
    if (!Number.isFinite(at('22:00')) || moboKSTDate(at('22:00'))!==day) throw new Error('DATE_INVALID');
    const results = await Promise.all(pair.map(uid=>moboReadScopedSources(db,uid)));
    const records=results.map((x,i)=>({uid:pair[i],sub:x.subscriptions.docs[0]?.data(),schedule:x.schedules.docs[0]?.data()}));
    if (records.some(x=>!x.sub || !x.schedule)) throw new Error('PAIR_DOCUMENT_MISSING');
    if (records.some(x=>typeof x.sub.token !== 'string' || x.sub.token.trim().length<20) ||
        records[0].sub.token.trim()===records[1].sub.token.trim()) throw new Error('PAIR_TOKEN_INVALID_OR_DUPLICATE');
    const summaries=records.map((x,i)=>{
        const expected=i===0?{serial:true,expire:false,attendance:true}:{serial:false,expire:true,attendance:false};
        const flagsMatch=x.sub.enabled===true && Object.entries(expected).every(([k,v])=>x.sub[k]===v);
        const planned=[...moboPlanProductionCandidates({...x,slot:'SERIAL_EXPIRE',now:at('22:00')}),
            ...moboPlanProductionCandidates({...x,slot:'ATTENDANCE',now:at('22:30')})];
        const kinds=planned.map(x=>x.kind);
        const matchesExpected=flagsMatch && kinds.length===(i===0?2:1) &&
            kinds.includes(i===0?'serial':'expire') && (i!==0||kinds.includes('attendance'));
        return {device:i===0?'GALAXY':'IPAD',flagsMatch,kinds,matchesExpected};
    });
    return {day,devices:summaries,passed:summaries.every(x=>x.matchesExpected)};
}
async function selfTest(){
    const day='2026-12-07',pair=['SyntheticGalaxy_A','SyntheticIPad_B'];
    const common={enabled:true,timezone:'Asia/Seoul',serialTime:'22:00',attendanceTime:'22:30',expireDays:1};
    const subs=[{...common,token:'SYNTHETIC_GALAXY_TOKEN_A',serial:true,expire:false,attendance:true,attendanceStatus:{date:day,lezhin:false,bomtoon:false}},
        {...common,token:'SYNTHETIC_IPAD_TOKEN_B_2',serial:false,expire:true,attendance:false}];
    const schedule={version:2,timezone:'Asia/Seoul',serialTime:'22:00',expireDays:1,days:[day+'~2~1']};
    let reads=0;
    const db={collection(name){assert.ok(['pushSubscriptions','pushSchedules'].includes(name));return {doc(id){
        const i=pair.indexOf(id);assert.ok(i>=0);
        return {async get(){reads++;return {id,exists:true,data:()=>name==='pushSubscriptions'?subs[i]:schedule};}};
    }};}};
    const result=await preview(db,pair,day);
    assert.equal(reads,4);
    assert.equal(result.passed,true);
    assert.deepEqual(result.devices.map(x=>x.kinds),[['serial','attendance'],['expire']]);
    assert.throws(()=>parseUIDs(pair[0]+','+pair[0]),/PAIR_INVALID/);
    subs[1].token=subs[0].token;
    await assert.rejects(()=>preview(db,pair,day),/PAIR_TOKEN_INVALID_OR_DUPLICATE/);
    console.log('QA pair preview offline PASS');
}
async function remote(){
    const env=process.env;
    if(env.GITHUB_REF!=='refs/heads/staging'||env.MOBO_QA_PAIR_MODE!=='READ_ONLY')throw new Error('QA_SCOPE_DENIED');
    if(!env.MOBO_QA_MULTI_TEST_UIDS){console.log('QA pair preview SKIPPED: pair not configured');return;}
    const pair=parseUIDs(env.MOBO_QA_MULTI_TEST_UIDS);
    let account;
    try{account=JSON.parse(env.MOBO_FIREBASE_SERVICE_ACCOUNT);}catch{throw new Error('QA_CREDENTIAL_MISSING_OR_INVALID');}
    if(account?.project_id!=='mobo-qa-2026'||account.type!=='service_account'||typeof account.private_key!=='string'||
        typeof account.client_email!=='string'||!account.client_email.endsWith('@mobo-qa-2026.iam.gserviceaccount.com')||
        account.client_email.startsWith('mobo-qa-sender@'))throw new Error('QA_CREDENTIAL_IDENTITY_DENIED');
    const {initializeApp,cert,deleteApp}=require('firebase-admin/app');
    const {getFirestore}=require('firebase-admin/firestore');
    const app=initializeApp({credential:cert(account),projectId:'mobo-qa-2026'},'qa-pair-preview');
    try{
        const result=await preview(getFirestore(app),pair,moboKSTDate(Date.now()));
        console.log('QA pair preview:',JSON.stringify(result));
        if(!result.passed)process.exitCode=1;
    }finally{await deleteApp(app);}
}
if(require.main===module)(process.argv.includes('--qa-read')?remote():selfTest()).catch(error=>{
    const allowed=['PAIR_NOT_CONFIGURED','PAIR_INVALID','PAIR_DOCUMENT_MISSING','PAIR_TOKEN_INVALID_OR_DUPLICATE','DATE_INVALID','QA_SCOPE_DENIED','QA_CREDENTIAL_MISSING_OR_INVALID','QA_CREDENTIAL_IDENTITY_DENIED'];
    const category=allowed.includes(error?.message)?error.message:({7:'PERMISSION_DENIED',16:'UNAUTHENTICATED',14:'UNAVAILABLE',4:'DEADLINE_EXCEEDED'}[error?.code]||'QA_READ_FAILED');
    console.error('QA pair preview failed:',category);
    process.exitCode=1;
});
