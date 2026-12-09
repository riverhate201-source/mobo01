'use strict';

// Offline queue state contract, deliberately independent of Firebase, FCM,
// Netlify, credentials and delivery execution. The delivery claim remains
// authoritative; group completion alone never proves delivery.
const assert=require('node:assert/strict');
const {moboFixedSlotDue}=require('./mobo-auto-fixed-time-policy.cjs');
const {moboKSTDate}=require('./mobo-scheduler-clock.cjs');
const {inspectRecovery}=require('./mobo-production-recovery-review.cjs');

function validSlot(slot){return ['SERIAL_EXPIRE','ATTENDANCE'].includes(slot);}
function validDate(date){
    return typeof date==='string'&&/^20\d{2}-\d{2}-\d{2}$/.test(date)&&
        Number.isFinite(Date.parse(date+'T00:00:00Z'))&&
        new Date(date+'T00:00:00Z').toISOString().slice(0,10)===date;
}
function makeGroup({date,slot,index,planned}={}){
    if(!validSlot(slot)||!validDate(date)||!Number.isSafeInteger(index)||index<0||index>=100||
        !Number.isSafeInteger(planned)||planned<1||planned>(slot==='ATTENDANCE'?100:200))
        throw Error('Invalid group');
    return {version:1,date,slot,index,planned,revision:0,state:'pending',summary:null};
}
function reconcileGroup(group,{tasks,claims,now}={}){
    // Pure transition: caller must persist atomically with revision check
    // in any future adapter. No write is performed here.
    const base=makeGroup(group);
    if(group.version!==base.version||!Number.isSafeInteger(group.revision)||group.revision<0||
        group.revision>=Number.MAX_SAFE_INTEGER||
        !['pending','incomplete','complete','review','expired'].includes(group.state)||
        !Number.isFinite(now)||!Array.isArray(tasks)||tasks.length!==group.planned)
        throw Error('Invalid group snapshot');
    const day=moboKSTDate(now);
    const kind=group.slot==='ATTENDANCE'?'attendance':'serial';
    const start=Date.parse(group.date+'T'+(kind==='attendance'?'22:30':'22:00')+':00+09:00');
    if(now<start)throw Error('Group slot has not started');
    const windowOpen=day===group.date&&moboFixedSlotDue(kind,now);
    const summary=inspectRecovery({tasks,claims,slot:group.slot,date:group.date,windowOpen});
    const state=summary.invalid||summary.unresolved?'review':
        summary.pending?'incomplete':summary.expired?'expired':'complete';
    // Report only. A 'review' state can also contain pending tasks; it
    // never authorizes replay of any uncertain claim.
    return {...base,revision:group.revision+1,state,summary};
}
function replaceIfCurrent(stored,expectedRevision,next){
    if(!stored||stored.revision!==expectedRevision||!next||
        next.revision!==expectedRevision+1||
        ['version','date','slot','index','planned'].some(k=>stored[k]!==next[k]))
        return {applied:false,record:stored};
    return {applied:true,record:next};
}
function runSelfTest(){
    const date='2026-12-09',slot='ATTENDANCE';
    const {makeDeliveryKey}=require('./mobo-push-dedupe.cjs');
    const tasks=Array.from({length:100},(_,i)=>({uid:'SyntheticQueue_'+i,date,kind:'attendance'}));
    const claims=new Map();
    const key=i=>makeDeliveryKey(tasks[i].uid,date,'attendance');
    for(let i=0;i<60;i++)claims.set(key(i),{version:1,date,kind:'attendance',status:'sent'});
    claims.set(key(60),{version:1,date,kind:'attendance',status:'claimed'});
    const initial=makeGroup({date,slot,index:0,planned:100});
    const at=t=>Date.parse(date+'T'+t+':00+09:00');
    const updated=reconcileGroup(initial,{tasks,claims,now:at('22:31')});
    assert.equal(updated.state,'review');
    assert.equal(updated.summary.sent,60);
    assert.equal(updated.summary.unresolved,1);
    assert.equal(updated.summary.pending,39);
    assert.equal(replaceIfCurrent(initial,0,updated).applied,true);
    const stale=reconcileGroup(initial,{tasks,claims,now:at('22:32')});
    assert.equal(replaceIfCurrent(updated,0,stale).applied,false);
    const late=reconcileGroup(updated,{tasks,claims,now:at('22:50')});
    assert.equal(late.summary.expired,39);
    assert.equal(late.summary.pending,0);
    assert.equal(late.summary.unresolved,1);
    assert.equal(late.state,'review');
    assert.throws(()=>reconcileGroup(initial,{tasks,claims,now:at('22:29')}),/not started/);
    assert.throws(()=>reconcileGroup(initial,{tasks:tasks.slice(1),claims,now:at('22:31')}),/snapshot/);
    const all=new Map(tasks.map((_,i)=>[key(i),{version:1,date,kind:'attendance',status:'sent'}]));
    assert.equal(reconcileGroup(initial,{tasks,claims:all,now:at('22:50')}).state,'complete');
    assert.equal(reconcileGroup(initial,{tasks,claims:new Map(),now:at('22:50')}).state,'expired');
    assert.equal(reconcileGroup(initial,{tasks,claims:new Map(),now:at('22:31')}).state,'incomplete');
    assert.equal(JSON.stringify(updated).includes('SyntheticQueue_'),false);
    assert.equal(replaceIfCurrent(initial,0,{...updated,index:1}).applied,false);
    console.log('PASS: offline group state, revision conflict, time window, claim reconciliation, aggregate-only record');
}
if(require.main===module)runSelfTest();
module.exports={makeGroup,reconcileGroup,replaceIfCurrent,runSelfTest};
