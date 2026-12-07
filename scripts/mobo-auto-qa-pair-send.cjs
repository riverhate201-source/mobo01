'use strict';
// Explicit two-device QA-only one-shot delivery check. No production runtime.
// No collection scans, title disclosure, subscription updates or claim deletion.
const assert = require('node:assert/strict');
const {moboAssertScopedUID,moboReadScopedSources} = require('./mobo-auto-source-scope.cjs');
const {moboPlanProductionCandidates} = require('./mobo-auto-production-candidates.cjs');
const {moboKSTDate} = require('./mobo-scheduler-clock.cjs');
const {makeDeliveryKey,claimDeliveryOnce} = require('./mobo-push-dedupe.cjs');
const {moboCompleteClaimedSend} = require('./mobo-auto-send-result.cjs');
const {moboQAPushTargets} = require('./mobo-qa-push-targets.cjs');
const {moboAssertQANetlifyRuntimeIdentity} = require('./mobo-auto-netlify-runtime-identity.cjs');
const {moboSelectScopedQACredential} = require('./mobo-auto-qa-sender-policy.cjs');

const EXPECTED=[['serial','attendance'],['expire']];
const LABELS=['GALAXY','IPAD'];
const CLAIMS='qaPairTestClaims';
const ROUND2_CLAIMS='qaPairTestClaimsRound2';
const PROBE_CLAIMS=Object.freeze({'3':'qaGalaxyNotificationProbeClaims','4':'qaGalaxyDataProbeClaims'});
function validateRound(round){
    if(!['1','2','3','4'].includes(round))throw Error('PAIR_ROUND_INVALID');
    return round;
}
function pairFrom(raw){
    if(typeof raw!=='string')throw Error('PAIR_REQUIRED');
    const pair=raw.split(',').map(x=>x.trim());
    if(pair.length!==2||pair[0]===pair[1])throw Error('PAIR_INVALID');
    pair.forEach(moboAssertScopedUID);
    return pair;
}
function assertGate(env,now){
    moboAssertQANetlifyRuntimeIdentity(env);
    if(env.MOBO_QA_PAIR_SEND_MODE!=='ONE_SHOT'||
       env.MOBO_QA_PAIR_SEND_CONFIRM!=='YES'||
       env.MOBO_QA_PAIR_TEST_DATE!==moboKSTDate(now))throw Error('PAIR_SEND_NOT_AUTHORIZED');
    const pair=pairFrom(env.MOBO_QA_MULTI_TEST_UIDS);
    const account=moboSelectScopedQACredential(env,'LIVE');
    const round=validateRound(env.MOBO_QA_PAIR_TEST_ROUND??'1');
    return {pair,account,date:env.MOBO_QA_PAIR_TEST_DATE,round};
}
async function readPair(db,pair){
    const results=await Promise.all(pair.map(uid=>moboReadScopedSources(db,uid)));
    const records=results.map((x,i)=>({uid:pair[i],sub:x.subscriptions.docs[0]?.data(),schedule:x.schedules.docs[0]?.data()}));
    if(records.some(x=>!x.sub||!x.schedule||typeof x.sub.token!=='string'||x.sub.token.length<20||
        x.sub.token!==x.sub.token.trim()))throw Error('PAIR_RECORD_INVALID');
    if(records[0].sub.token===records[1].sub.token)throw Error('PAIR_TOKEN_DUPLICATE');
    return records;
}
function plan(record,date,i){
    const expected=EXPECTED[i];
    const flags=record.sub;
    if(flags.enabled!==true||['serial','expire','attendance'].some(k=>flags[k]!==expected.includes(k)))throw Error('PAIR_FLAGS_CHANGED');
    const at=t=>Date.parse(date+'T'+t+':00+09:00');
    const kinds=[...moboPlanProductionCandidates({...record,slot:'SERIAL_EXPIRE',now:at('22:00')}),
        ...moboPlanProductionCandidates({...record,slot:'ATTENDANCE',now:at('22:30')})].map(x=>x.kind);
    if(kinds.length!==expected.length||expected.some(k=>!kinds.includes(k)))throw Error('PAIR_PLAN_CHANGED');
    return kinds;
}
// Reuse persistent claim implementation, mapped only to a test collection.
function claimDB(db,round){
    validateRound(round);
    return {collection(name){
        if(name!=='pushDeliveryClaims')throw Error('CLAIM_SCOPE_DENIED');
        return db.collection(PROBE_CLAIMS[round]||(round==='2'?ROUND2_CLAIMS:CLAIMS));
    }};
}
function message(kind,token,round){
    const t=moboQAPushTargets();
    const names={serial:'연재',expire:'재화 소멸',attendance:'미출석'};
    if(!Object.hasOwn(names,kind))throw Error('PAIR_KIND_INVALID');
    return {token,notification:{title:'MoBo QA '+(round==='2'?'2차 ':'')+names[kind]+' 알림',body:round==='2'?'2차 잠금화면 수신 테스트입니다.':'두 기기 알림 분리 테스트입니다.'},
        webpush:{headers:{TTL:'600',Urgency:'high'},notification:{icon:t.icon,badge:t.badge},fcmOptions:{link:t.link}}};
}
// Separate single-message A/B transport probes. No scheduled candidate or
// production delivery claim is consumed. Only the approved Galaxy is sent to.
function probeMessage(token,round){
    const t=moboQAPushTargets();
    const common={token,webpush:{headers:{TTL:'600',Urgency:'high'}}};
    if(round==='3')return {...common,notification:{title:'MoBo QA 알림 방식 테스트',body:'잠금화면 알림 수신 확인용입니다.'},
        webpush:{...common.webpush,notification:{icon:t.icon,badge:t.badge,tag:'mobo-qa-notification-test',renotify:true},fcmOptions:{link:t.link}}};
    if(round==='4')return {...common,data:{moboQaProbe:'DATA_TEST'}};
    throw Error('PROBE_ROUND_INVALID');
}
async function runProbe({db,send,pair,date,round,clock=Date.now}){
    if(!Object.hasOwn(PROBE_CLAIMS,round))throw Error('PROBE_ROUND_INVALID');
    pair=pairFrom(pair.join(','));
    if(typeof send!=='function'||moboKSTDate(clock())!==date)throw Error('PAIR_DATE_EXPIRED');
    const first=await readPair(db,pair);
    const uid=pair[0];
    if(first[0].sub.enabled!==true||first[0].sub.serial!==true)throw Error('GALAXY_OPT_IN_REQUIRED');
    const kind='serial';
    if(round==='4'){
        const prior=await db.collection(PROBE_CLAIMS['3']).doc(makeDeliveryKey(uid,date,kind)).get();
        if(!prior?.exists||prior.data()?.status!=='sent')throw Error('NOTIFICATION_PROBE_NOT_CONFIRMED');
    }
    const latest=await readPair(db,pair);
    if(latest[0].sub.token!==first[0].sub.token||latest[0].sub.enabled!==true||latest[0].sub.serial!==true||
        moboKSTDate(clock())!==date)throw Error('GALAXY_CHANGED');
    const claims=claimDB(db,round);
    const result={round,device:'GALAXY',transport:round==='3'?'NOTIFICATION':'DATA',planned:1,acceptedByFCM:0,alreadyClaimed:0,errors:0};
    if(!await claimDeliveryOnce(claims,uid,date,kind)){result.alreadyClaimed=1;return result;}
    try{
        await moboCompleteClaimedSend({db:claims,uid,date,kind,send:()=>send(probeMessage(latest[0].sub.token,round))});
        result.acceptedByFCM=1;
    }catch(error){
        if(error?.fcmAccepted===true)result.acceptedByFCM=1;
        result.errors=1;
    }
    return result;
}
async function runPair({db,send,pair,date,round='1',clock=Date.now}){
    validateRound(round);
    if(Object.hasOwn(PROBE_CLAIMS,round))return runProbe({db,send,pair,date,round,clock});
    pair=pairFrom(pair.join(','));
    if(typeof send!=='function'||moboKSTDate(clock())!==date)throw Error('PAIR_DATE_EXPIRED');
    const records=await readPair(db,pair);
    const plans=records.map((x,i)=>plan(x,date,i));
    // An explicitly approved second test is not an automatic retry.
    // Require first-round sends to have been recorded as accepted, never
    // override an uncertain or missing first-round outcome.
    if(round==='2'){
        for(let i=0;i<pair.length;i++){
            for(const kind of plans[i]){
                const snap=await db.collection(CLAIMS).doc(makeDeliveryKey(pair[i],date,kind)).get();
                if(!snap?.exists||snap.data()?.status!=='sent')throw Error('PAIR_FIRST_ROUND_NOT_CONFIRMED');
            }
        }
    }
    const summary={round,planned:3,acceptedByFCM:0,alreadyClaimed:0,errors:0,devices:[]};
    const claims=claimDB(db,round);
    for(let i=0;i<records.length;i++){
        for(const kind of plans[i]){
            if(moboKSTDate(clock())!==date)throw Error('PAIR_DATE_EXPIRED');
            // Re-read both exact devices and ensure both still have their expected
            // settings and original tokens before every send.
            const latest=await readPair(db,pair);
            latest.forEach((x,j)=>{
                if(x.sub.token!==records[j].sub.token)throw Error('PAIR_TOKEN_CHANGED');
                plan(x,date,j);
            });
            const uid=pair[i];
            const item={device:LABELS[i],kind,status:'NOT_SENT'};
            try{
                if(!await claimDeliveryOnce(claims,uid,date,kind)){
                    item.status='ALREADY_CLAIMED';summary.alreadyClaimed++;
                }else{
                    await moboCompleteClaimedSend({db:claims,uid,date,kind,send:()=>send(message(kind,latest[i].sub.token,round))});
                    item.status='FCM_ACCEPTED';summary.acceptedByFCM++;
                }
            }catch(error){
                if(error?.fcmAccepted===true)summary.acceptedByFCM++;
                item.status='NEEDS_REVIEW';summary.errors++;
            }
            summary.devices.push(item);
            // Stop on uncertainty, never retry an accepted/uncertain send.
            if(summary.errors)return summary;
        }
    }
    return summary;
}
async function handle({env=process.env,clock=Date.now,open,sendFactory}={}){
    moboAssertQANetlifyRuntimeIdentity(env);
    if(!env.MOBO_QA_PAIR_SEND_MODE||env.MOBO_QA_PAIR_SEND_MODE==='OFF')return {status:'QA_PAIR_DISABLED'};
    const {pair,account,date,round}=assertGate(env,clock());
    let app;
    if(!open||!sendFactory){
        const {initializeApp,cert,getApps}=require('firebase-admin/app');
        const {getFirestore}=require('firebase-admin/firestore');
        const {getMessaging}=require('firebase-admin/messaging');
        const name='mobo-qa-pair-one-shot';
        app=getApps().find(x=>x.name===name)||initializeApp({credential:cert(account),projectId:'mobo-qa-2026'},name);
        if(app.options.projectId!=='mobo-qa-2026')throw Error('QA_PROJECT_DENIED');
        open=()=>getFirestore(app);sendFactory=()=>msg=>getMessaging(app).send(msg);
    }
    const result=await runPair({db:await open(account),send:await sendFactory(account),pair,date,round,clock});
    return {status:result.errors?'QA_PAIR_NEEDS_REVIEW':'QA_PAIR_TEST_COMPLETED',...result};
}
async function selfTest(){
    const date='2026-12-07',clock=()=>Date.parse(date+'T00:30:00+09:00');
    const pair=['SyntheticGalaxy_A','SyntheticIPad_B'];
    const shared={enabled:true,timezone:'Asia/Seoul',serialTime:'22:00',attendanceTime:'22:30',expireDays:1};
    const subs=[{...shared,token:'SYNTHETIC_GALAXY_TOKEN_A',serial:true,expire:false,attendance:true,attendanceStatus:{date,lezhin:false,bomtoon:false}},
        {...shared,token:'SYNTHETIC_IPAD_TOKEN_B_2',serial:false,expire:true,attendance:false}];
    const schedule={version:2,timezone:'Asia/Seoul',serialTime:'22:00',expireDays:1,days:[date+'~2~1']};
    const claims=new Map(),round2Claims=new Map(),probe3=new Map(),probe4=new Map();let sent=[];
    const db={collection(name){
        assert.ok(['pushSubscriptions','pushSchedules',CLAIMS,ROUND2_CLAIMS,...Object.values(PROBE_CLAIMS)].includes(name));
        return {doc(id){
            if([CLAIMS,ROUND2_CLAIMS,...Object.values(PROBE_CLAIMS)].includes(name)){
                const store=name===CLAIMS?claims:name===ROUND2_CLAIMS?round2Claims:name===PROBE_CLAIMS['3']?probe3:probe4;
                return {async get(){return {exists:store.has(id),data:()=>store.get(id)};},
                    async create(data){if(store.has(id))throw Object.assign(Error('duplicate'),{code:6});store.set(id,data);},
                    async update(data){assert.ok(store.has(id));store.set(id,{...store.get(id),...data});}};
            }
            const i=pair.indexOf(id);assert.ok(i>=0);
            return {async get(){return {id,exists:true,data:()=>name==='pushSubscriptions'?subs[i]:schedule};}};
        }};
    }};
    const input={db,pair,date,clock,send:async msg=>{sent.push(msg);}};
    await assert.rejects(()=>runPair({...input,round:'2'}),/PAIR_FIRST_ROUND_NOT_CONFIRMED/);
    await assert.rejects(()=>runPair({...input,round:'5'}),/PAIR_ROUND_INVALID/);
    await assert.rejects(()=>runPair({...input,round:'4'}),/NOTIFICATION_PROBE_NOT_CONFIRMED/);
    assert.equal(sent.length,0);
    const first=await runPair(input);
    assert.equal(first.acceptedByFCM,3);
    assert.deepEqual(sent.map(x=>[x.token,x.notification.title]),[
        [subs[0].token,'MoBo QA 연재 알림'],[subs[0].token,'MoBo QA 미출석 알림'],[subs[1].token,'MoBo QA 재화 소멸 알림']]);
    assert.equal(claims.size,3);
    assert.ok(claims.has(makeDeliveryKey(pair[0],date,'serial')));
    const second=await runPair(input);
    assert.equal(second.alreadyClaimed,3);assert.equal(sent.length,3);
    const next=await runPair({...input,round:'2'});
    assert.equal(next.round,'2');assert.equal(next.acceptedByFCM,3);
    assert.equal(claims.size,3);assert.equal(round2Claims.size,3);
    assert.ok(sent.slice(3).every(x=>x.notification.title.includes('2차')));
    const repeated=await runPair({...input,round:'2'});
    assert.equal(repeated.alreadyClaimed,3);assert.equal(sent.length,6);
    const a=await runPair({...input,round:'3'});
    assert.equal(a.acceptedByFCM,1);
    assert.equal(sent[6].token,subs[0].token);
    assert.ok(sent[6].notification);
    assert.equal(sent[6].data,undefined);
    assert.equal((await runPair({...input,round:'3'})).alreadyClaimed,1);
    const b=await runPair({...input,round:'4'});
    assert.equal(b.acceptedByFCM,1);
    assert.equal(sent[7].token,subs[0].token);
    assert.deepEqual(sent[7].data,{moboQaProbe:'DATA_TEST'});
    assert.equal(sent[7].notification,undefined);
    assert.equal(sent[7].webpush.notification,undefined);
    assert.deepEqual(sent[7].webpush.headers,sent[6].webpush.headers);
    assert.equal((await runPair({...input,round:'4'})).alreadyClaimed,1);
    assert.equal(probe3.size,1);assert.equal(probe4.size,1);
    subs[1].token=subs[0].token;
    await assert.rejects(()=>runPair(input),/PAIR_TOKEN_DUPLICATE/);
    assert.equal(sent.length,8);
    const env={SITE_ID:'b1680059-2ea4-4120-9f29-62c4298f9ef7',SITE_NAME:'mobo-push-qa',URL:'https://mobo-push-qa.netlify.app',
        MOBO_QA_PAIR_SEND_MODE:'OFF'};
    assert.deepEqual(await handle({env,clock,open:()=>{throw Error('NO_READ');}}),{status:'QA_PAIR_DISABLED'});
    await assert.rejects(()=>handle({env:{...env,MOBO_QA_PAIR_SEND_MODE:'ONE_SHOT'},clock}),/NOT_AUTHORIZED/);
    await assert.rejects(()=>handle({env:{...env,SITE_NAME:'mobo-demo'},clock}));
    console.log('QA pair one-shot delivery and duplicate protection offline PASS');
}
if(require.main===module)selfTest().catch(()=>{console.error('QA pair one-shot offline test failed');process.exitCode=1;});
module.exports={handle,runPair};
