'use strict';
// Two approved QA devices. Explicit daily opt-in or one approved KST date. No production use.
const assert=require('node:assert/strict');
const {moboAssertQANetlifyRuntimeIdentity}=require('./mobo-auto-netlify-runtime-identity.cjs');
const {moboSelectScopedQACredential}=require('./mobo-auto-qa-sender-policy.cjs');
const {moboAssertScopedUID,moboReadScopedSources}=require('./mobo-auto-source-scope.cjs');
const {moboPlanProductionCandidates}=require('./mobo-auto-production-candidates.cjs');
const {moboPlanFixedScheduledPreview}=require('./mobo-auto-fixed-scheduled-contract.cjs');
const {moboKSTDate}=require('./mobo-scheduler-clock.cjs');
const {claimDeliveryOnce}=require('./mobo-push-dedupe.cjs');
const {moboCompleteClaimedSend}=require('./mobo-auto-send-result.cjs');
const {moboQAPushTargets}=require('./mobo-qa-push-targets.cjs');
const {moboBuildSerialNotificationBody}=require('./mobo-auto-notification-text.cjs');
const {moboFixedSubscriptionReady,moboFixedSlotDue}=require('./mobo-auto-fixed-time-policy.cjs');
const COLLECTION='qaDailyDeliveryClaims';
const LABELS=['GALAXY','IPAD'];
const NAMES={serial:'연재',expire:'재화 소멸',attendance:'미출석'};
const EXPECTED=[['serial','attendance'],['expire']];
function pairFrom(raw){
    if(typeof raw!=='string')throw Error('QA_PAIR_REQUIRED');
    const pair=raw.split(',').map(x=>x.trim());
    if(pair.length!==2||pair[0]===pair[1])throw Error('QA_PAIR_INVALID');
    pair.forEach(moboAssertScopedUID);return pair;
}
function assertSite(env,context){
    moboAssertQANetlifyRuntimeIdentity(env);
    if(context?.site?.id!==env.SITE_ID||context?.site?.name!==env.SITE_NAME||
        ![env.URL,env.URL+'/'].includes(context?.site?.url)||
        context?.deploy?.context!=='production'||context?.deploy?.published!==true)throw Error('QA_PUBLISHED_REQUIRED');
}
async function readPair(db,pair){
    const reads=await Promise.all(pair.map(uid=>moboReadScopedSources(db,uid)));
    const records=reads.map((r,i)=>({uid:pair[i],sub:r.subscriptions.docs[0]?.data(),schedule:r.schedules.docs[0]?.data()}));
    if(records.some(r=>!r.sub||typeof r.sub.token!=='string'||r.sub.token.length<20||r.sub.token!==r.sub.token.trim())||
        records[0].sub.token===records[1].sub.token)throw Error('QA_DEVICE_IDENTITY_INVALID');
    return records;
}
function candidates(records,slot,now){
    return records.flatMap((r,i)=>moboPlanProductionCandidates({...r,slot,now})
        .filter(x=>EXPECTED[i].includes(x.kind)).map(x=>({...x,i})));
}
// Diagnostic-only: never changes planner eligibility or exposes UID/token/title.
function exclusionReasons(records,planned,slot,now){
    const date=moboKSTDate(now);
    return records.flatMap((r,i)=>EXPECTED[i].filter(kind=>slot==='ATTENDANCE'?kind==='attendance':kind!=='attendance').filter(kind=>!planned.some(x=>x.i===i&&x.kind===kind)).map(kind=>{
        const {sub,schedule}=r;
        let reason='NO_ELIGIBLE_CANDIDATE';
        if(sub.enabled!==true)reason='NOTIFICATIONS_DISABLED';
        else if(sub[kind]!==true)reason='KIND_DISABLED';
        else if(!moboFixedSlotDue(kind,now))reason='OUTSIDE_SLOT';
        else if(kind==='attendance'){
            if(!moboFixedSubscriptionReady(kind,sub))reason='ATTENDANCE_SETTINGS_MISMATCH';
            else if(sub.attendanceStatus?.date===date&&sub.attendanceStatus.lezhin===true&&sub.attendanceStatus.bomtoon===true)reason='ATTENDANCE_COMPLETE';
            else reason='ATTENDANCE_DATA_NOT_ELIGIBLE';
        }else if(!schedule)reason='SCHEDULE_MISSING';
        else if(!moboFixedSubscriptionReady(kind,sub,schedule))reason='SCHEDULE_SETTINGS_MISMATCH';
        else if(!schedule.days.some(x=>typeof x==='string'&&x.startsWith(date+'~')))reason='NO_SLOT_DATE_ENTRY';
        return {device:LABELS[i],kind,reason};
    }));
}
function buildMessage(item,token,sub,schedule){
    if(!Object.hasOwn(NAMES,item.kind)||![0,1].includes(item.i))throw Error('QA_KIND_INVALID');
    const title='MoBo QA 자동 '+NAMES[item.kind]+' 알림';
    const body=item.kind==='serial'?moboBuildSerialNotificationBody(item.count,item.date,sub?.consentVersion===1?sub:null,schedule):
        item.kind==='expire'?'소멸 예정 재화가 있는 플랫폼 '+item.count+'개를 확인해 주세요.':
        [item.missingLezhin===true?'레진':'',item.missingBomtoon===true?'봄툰':''].filter(Boolean).join('·')+' 출석 기록이 아직 남아 있어요. 자정 전에 확인해 주세요.';
    const tag='mobo-qa-daily-'+item.kind;
    const headers={TTL:'600',Urgency:'high'};
    if(item.i===0)return {token,data:{moboQaProbe:'DAILY_TEST',kind:item.kind,title,body},webpush:{headers}};
    const t=moboQAPushTargets();
    return {token,notification:{title,body},webpush:{headers,notification:{icon:t.icon,badge:t.badge,tag,renotify:true},fcmOptions:{link:t.link}}};
}
function claimsDb(db){return {collection(name){if(name!=='pushDeliveryClaims')throw Error('QA_CLAIM_SCOPE');return db.collection(COLLECTION);}};}
async function runSlot({db,send,pair,slot,now,clock,mode}){
    const date=moboKSTDate(now);
    const records=await readPair(db,pair);
    const planned=candidates(records,slot,now);
    const result={status:mode==='CHECK'?'QA_DAILY_CHECK_OK':'QA_DAILY_COMPLETED',slot,planned:planned.length,
        acceptedByFCM:0,alreadyClaimed:0,skipped:0,errors:0,devices:[],excluded:exclusionReasons(records,planned,slot,now)};
    for(const item of planned){
        const row={device:LABELS[item.i],kind:item.kind,transport:item.i===0?'DATA':'NOTIFICATION'};
        if(mode==='CHECK'){result.devices.push({...row,status:'PLANNED'});continue;}
        const fresh=await readPair(db,pair);
        const current=clock();
        const latest=candidates(fresh,slot,current).find(x=>x.i===item.i&&x.kind===item.kind);
        if(moboKSTDate(current)!==date||!latest||fresh[item.i].sub.token!==records[item.i].sub.token){
            result.skipped++;result.devices.push({...row,status:'CHANGED_OR_EXPIRED'});continue;
        }
        const scoped=claimsDb(db);
        try{
            if(!await claimDeliveryOnce(scoped,item.uid,date,item.kind)){
                result.alreadyClaimed++;result.devices.push({...row,status:'ALREADY_CLAIMED'});continue;
            }
            await moboCompleteClaimedSend({db:scoped,uid:item.uid,date,kind:item.kind,
                send:()=>send(buildMessage(latest,fresh[item.i].sub.token,fresh[item.i].sub,fresh[item.i].schedule))});
            result.acceptedByFCM++;result.devices.push({...row,status:'FCM_ACCEPTED'});
        }catch(error){
            if(error?.fcmAccepted===true)result.acceptedByFCM++;
            result.errors++;result.status='QA_DAILY_NEEDS_REVIEW';result.devices.push({...row,status:'NEEDS_REVIEW'});break;
        }
    }
    return result;
}
async function handle({slot,request,context,env=process.env,clock=Date.now,open}={}){
    if(!['SERIAL_EXPIRE','ATTENDANCE'].includes(slot))throw Error('QA_SLOT_INVALID');
    const mode=env.MOBO_QA_DAILY_MODE||'OFF';
    if(mode==='OFF')return {status:'QA_DAILY_DISABLED',slot};
    assertSite(env,context);
    if(!['CHECK','LIVE'].includes(mode)||env.MOBO_QA_PAIR_SEND_MODE!=='OFF'||
        env.MOBO_QA_PAIR_SEND_CONFIRM!=='NO'||(mode==='LIVE'&&env.MOBO_QA_DAILY_CONFIRM!=='YES'))throw Error('QA_DAILY_NOT_AUTHORIZED');
    const now=clock(),date=moboKSTDate(now);
    // Repeated QA runs require an explicit DAILY value and separate confirmation.
    // Keep single-date behavior, OFF, site/project checks, fixed windows and UID scope.
    const recurring=env.MOBO_QA_DAILY_DATE==='DAILY'&&env.MOBO_QA_RECURRING_CONFIRM==='YES';
    if(!recurring&&env.MOBO_QA_DAILY_DATE!==date)return {status:'QA_DAILY_DATE_DISABLED',slot};
    const pair=pairFrom(env.MOBO_QA_MULTI_TEST_UIDS);
    let planTime=now;
    if(mode==='CHECK')planTime=Date.parse(date+'T'+(slot==='SERIAL_EXPIRE'?'22:00':'22:30')+':00+09:00');
    else{
        const plan=moboPlanFixedScheduledPreview({slot,event:await request.json(),now});
        if(plan.status!=='ON_TIME_PREVIEW')return {status:plan.status,slot};
    }
    const account=moboSelectScopedQACredential(env,'LIVE');
    if(!open){
        const {initializeApp,cert,getApps}=require('firebase-admin/app');
        const {getFirestore}=require('firebase-admin/firestore');
        const {getMessaging}=require('firebase-admin/messaging');
        open=async()=>{
            const name='mobo-qa-daily-two-device';
            const app=getApps().find(x=>x.name===name)||initializeApp({credential:cert(account),projectId:'mobo-qa-2026'},name);
            if(app.options.projectId!=='mobo-qa-2026')throw Error('QA_PROJECT_DENIED');
            return {db:getFirestore(app),send:msg=>getMessaging(app).send(msg)};
        };
    }
    const {db,send}=await open(account);
    return runSlot({db,send,pair,slot,now:planTime,clock,mode});
}
async function selfTest(){
    const date='2026-12-07',pair=['SyntheticGalaxy_A','SyntheticIPad_B'];
    const base={enabled:true,timezone:'Asia/Seoul',serialTime:'22:00',attendanceTime:'22:30',expireDays:1};
    const subs=[{...base,token:'SYNTHETIC_GALAXY_TOKEN_A',serial:true,expire:false,attendance:true,attendanceStatus:{date,lezhin:false,bomtoon:false}},
        {...base,token:'SYNTHETIC_IPAD_TOKEN_B',serial:false,expire:true,attendance:false}];
    const schedule={version:2,timezone:'Asia/Seoul',serialTime:'22:00',expireDays:1,days:[date+'~2~1']};
    const records=new Map(),sent=[];let opens=0;
    const db={collection(name){
        assert.ok(['pushSubscriptions','pushSchedules',COLLECTION].includes(name));
        return {doc(id){
            if(name===COLLECTION)return {async create(value){if(records.has(id))throw Object.assign(Error('duplicate'),{code:6});records.set(id,value);},
                async update(value){records.set(id,{...records.get(id),...value});}};
            const i=pair.indexOf(id);assert.ok(i>=0);
            return {async get(){return {exists:true,id,data:()=>name==='pushSubscriptions'?subs[i]:schedule};}};
        }};
    }};
    const site={id:'b1680059-2ea4-4120-9f29-62c4298f9ef7',name:'mobo-push-qa',url:'https://mobo-push-qa.netlify.app'};
    const context={site,deploy:{context:'production',published:true}};
    const env={SITE_ID:site.id,SITE_NAME:site.name,URL:site.url,MOBO_QA_DAILY_MODE:'LIVE',MOBO_QA_DAILY_CONFIRM:'YES',
        MOBO_QA_DAILY_DATE:date,MOBO_QA_PAIR_SEND_MODE:'OFF',MOBO_QA_PAIR_SEND_CONFIRM:'NO',MOBO_QA_MULTI_TEST_UIDS:pair.join(','),
        MOBO_QA_SEND_SA_JSON:JSON.stringify({project_id:'mobo-qa-2026',client_email:'mobo-qa-sender@mobo-qa-2026.iam.gserviceaccount.com',type:'service_account',private_key:'-----BEGIN PRIVATE KEY-----\nFAKE\n-----END PRIVATE KEY-----\n'})};
    const make=(slot,time)=>{
        const now=Date.parse(date+'T'+time+':00+09:00');
        return {slot,context,env,clock:()=>now,request:{json:async()=>({next_run:new Date(now+86400000).toISOString()})},
            open:async()=>{opens++;return {db,send:async m=>sent.push(m)};}};
    };
    const a=make('SERIAL_EXPIRE','22:00'),b=make('ATTENDANCE','22:30');
    assert.equal((await handle({...a,env:{}})).status,'QA_DAILY_DISABLED');
    assert.equal((await handle({...a,env:{...env,MOBO_QA_DAILY_DATE:'2026-12-06'}})).status,'QA_DAILY_DATE_DISABLED');
    await assert.rejects(()=>handle({...a,env:{...env,MOBO_QA_PAIR_SEND_MODE:'ONE_SHOT'}}),/NOT_AUTHORIZED/);
    await assert.rejects(()=>handle({...a,context:{...context,deploy:{context:'branch-deploy',published:false}}}),/PUBLISHED_REQUIRED/);
    assert.equal((await handle({...a,clock:()=>a.clock()-1})).status,'EARLY_SKIP');
    assert.equal((await handle({...a,clock:()=>a.clock()+1200000})).status,'STALE_SKIP');
    assert.equal((await handle({...a,env:{...env,MOBO_QA_DAILY_DATE:'DAILY'}})).status,'QA_DAILY_DATE_DISABLED');
    assert.equal((await handle({...a,env:{...env,MOBO_QA_DAILY_DATE:'DAILY',MOBO_QA_RECURRING_CONFIRM:'YES'},clock:()=>a.clock()-1})).status,'EARLY_SKIP');
    assert.equal(opens,0);
    const check=await handle({...a,env:{...env,MOBO_QA_DAILY_MODE:'CHECK',MOBO_QA_DAILY_CONFIRM:'NO'}});
    assert.equal(check.planned,2);assert.equal(records.size,0);assert.equal(sent.length,0);
    const first=await handle(a);
    assert.equal(first.acceptedByFCM,2);
    assert.equal(sent[0].token,subs[0].token);assert.equal(sent[0].notification,undefined);
    assert.equal(sent[0].data.body,'확인할 연재 작품 2개가 있어요!');assert.equal(sent[0].data.kind,'serial');assert.equal(sent[0].data.moboQaProbe,'DAILY_TEST');
    assert.equal(sent[1].token,subs[1].token);assert.ok(sent[1].notification);assert.equal(sent[1].data,undefined);
    assert.equal((await handle(a)).alreadyClaimed,2);
    const simultaneous=await Promise.all([handle(b),handle(b)]);
    assert.equal(simultaneous.reduce((n,x)=>n+x.acceptedByFCM,0),1);
    assert.equal(simultaneous.reduce((n,x)=>n+x.alreadyClaimed,0),1);
    assert.equal(sent[2].data.kind,'attendance');assert.equal(sent.length,3);assert.equal(records.size,3);
    assert.equal(sent[2].data.body,'레진·봄툰 출석 기록이 아직 남아 있어요. 자정 전에 확인해 주세요.');
    for(const [missingLezhin,missingBomtoon,name] of [[true,false,'레진'],[false,true,'봄툰'],[true,true,'레진·봄툰']]){
        const message=buildMessage({i:0,kind:'attendance',missingLezhin,missingBomtoon},subs[0].token);
        assert.equal(message.data.body,name+' 출석 기록이 아직 남아 있어요. 자정 전에 확인해 주세요.');
    }
    assert.equal(buildMessage({i:0,kind:'expire',count:1},subs[0].token).data.kind,'expire');
    subs[0].attendanceStatus={date,lezhin:true,bomtoon:true};
    assert.equal((await handle(b)).planned,0);
    const testItem={i:0,kind:'serial',count:2,date};
    const titleSchedule={serialTitlesByDate:{[date]:['가상 작품 A','가상 작품 B']}};
    for(const sub of [{serialTitles:true},{consentVersion:1,serialTitles:false}]){
        assert.equal(buildMessage(testItem,subs[0].token,sub,titleSchedule).data.body,'확인할 연재 작품 2개가 있어요!');
    }
    assert.equal(buildMessage(testItem,subs[0].token,{consentVersion:1,serialTitles:true},titleSchedule).data.body,'확인할 연재 작품 2개가 있어요!\n가상 작품 A\n가상 작품 B');
    const excluded=exclusionReasons(subs.map((sub,i)=>({sub,uid:pair[i],schedule:{...schedule,days:[]}})),[],'SERIAL_EXPIRE',a.clock());
    assert.deepEqual(excluded,[{device:'GALAXY',kind:'serial',reason:'NO_SLOT_DATE_ENTRY'},{device:'IPAD',kind:'expire',reason:'NO_SLOT_DATE_ENTRY'}]);
    // Test recurring mode on two dates in CHECK only, without any FCM.
    const recurringEnv={...env,MOBO_QA_DAILY_DATE:'DAILY',MOBO_QA_RECURRING_CONFIRM:'YES',MOBO_QA_DAILY_MODE:'CHECK',MOBO_QA_DAILY_CONFIRM:'NO'};
    const recurringCheck=await handle({...a,env:recurringEnv});
    assert.equal(recurringCheck.status,'QA_DAILY_CHECK_OK');
    assert.equal(recurringCheck.planned,2);
    const nextCheck=await handle({...a,env:recurringEnv,clock:()=>a.clock()+86400000});
    assert.equal(nextCheck.status,'QA_DAILY_CHECK_OK');
    assert.equal(nextCheck.planned,0);
    assert.equal(sent.length,3);
    assert.equal(records.size,3);
    subs[1].token=subs[0].token;
    await assert.rejects(()=>handle(a),/DEVICE_IDENTITY_INVALID/);
    assert.equal(sent.length,3);
    console.log('QA daily offline PASS: OFF, date, site, time, pair isolation, A/B transport, no-write CHECK, concurrent dedupe, opt-out');
}
if(require.main===module)selfTest().catch(e=>{console.error('QA daily offline failed:',e.message);process.exitCode=1;});
module.exports={handle,buildMessage};
