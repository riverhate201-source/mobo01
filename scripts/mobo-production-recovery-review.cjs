'use strict';

// Offline recovery accounting contract. No database adapter, network access,
// queue writes, send callback, or automatic retry. Existing delivery claims
// remain authoritative; a claimed or uncertain delivery is never marked pending.
const assert=require('node:assert/strict');
const {makeDeliveryKey,claimDeliveryOnce}=require('./mobo-push-dedupe.cjs');
const {moboCompleteClaimedSend}=require('./mobo-auto-send-result.cjs');

function inspectRecovery({tasks,claims,slot,date,windowOpen}={}){
    if(!Array.isArray(tasks)||!(claims instanceof Map)||
        !['SERIAL_EXPIRE','ATTENDANCE'].includes(slot)||typeof windowOpen!=='boolean'||
        tasks.length>20000||typeof date!=='string'||!/^20\d{2}-\d{2}-\d{2}$/.test(date)||
        !Number.isFinite(Date.parse(date+'T00:00:00Z'))||
        new Date(date+'T00:00:00Z').toISOString().slice(0,10)!==date){
        throw Error('Invalid recovery review input');
    }
    const stats={planned:tasks.length,sent:0,unresolved:0,pending:0,expired:0,invalid:0};
    const seen=new Set();
    for(const task of tasks){
        const allowed=slot==='ATTENDANCE'?['attendance']:['serial','expire'];
        if(!task||task.date!==date||!allowed.includes(task.kind))throw Error('Unexpected recovery task');
        const key=makeDeliveryKey(task.uid,date,task.kind);
        if(seen.has(key))throw Error('Duplicate recovery task');
        seen.add(key);
        if(!claims.has(key)){
            stats[windowOpen?'pending':'expired']++;
            continue;
        }
        const row=claims.get(key);
        if(!row||row.version!==1||row.date!==date||row.kind!==task.kind){
            stats.invalid++;continue;
        }
        if(row.status==='sent')stats.sent++;
        else if(['claimed','needs_review'].includes(row.status))stats.unresolved++;
        else stats.invalid++;
    }
    // Only aggregate counts leave this review function.
    return stats;
}

async function runSelfTest(){
    const date='2026-12-09',slot='SERIAL_EXPIRE';
    const tasks=Array.from({length:1000},(_,i)=>['serial','expire'].map(kind=>({
        uid:'SyntheticRecovery_'+i,date,kind
    }))).flat();
    const claims=new Map();
    let attempts=0;
    // Use the existing real dedupe and result modules, with fake persistence.
    const db={collection(name){
        assert.equal(name,'pushDeliveryClaims');
        return {doc(key){return {
            async create(row){
                if(claims.has(key))throw Object.assign(Error('duplicate'),{code:6});
                claims.set(key,{...row});
            },
            async update(patch){
                assert.ok(claims.has(key));
                if(key===makeDeliveryKey(tasks[2].uid,date,tasks[2].kind)&&patch.status==='sent'){
                    throw Error('synthetic status write failure');
                }
                claims.set(key,{...claims.get(key),...patch});
            }
        };}};
    }};
    for(let i=0;i<700;i++){
        const task=tasks[i];
        assert.equal(await claimDeliveryOnce(db,task.uid,date,task.kind),true);
        if(i===0)continue; // interruption after claim, before outcome known
        const complete=()=>moboCompleteClaimedSend({...task,db,send:async()=>{
            attempts++;
            if(i===1)throw Error('synthetic uncertain outcome');
        }});
        if(i===1||i===2)await assert.rejects(complete);
        else await complete();
    }
    const input={tasks,claims,slot,date,windowOpen:true};
    assert.deepEqual(inspectRecovery(input),{
        planned:2000,sent:697,unresolved:3,pending:1300,expired:0,invalid:0
    });
    assert.deepEqual(inspectRecovery({...input,windowOpen:false}),{
        planned:2000,sent:697,unresolved:3,pending:0,expired:1300,invalid:0
    });
    assert.equal(attempts,699);
    for(const task of tasks.slice(0,700)){
        assert.equal(await claimDeliveryOnce(db,task.uid,date,task.kind),false);
    }
    assert.equal(attempts,699);
    const corrupt=makeDeliveryKey(tasks[700].uid,date,tasks[700].kind);
    claims.set(corrupt,{version:1,date,kind:tasks[700].kind,status:'unknown'});
    assert.equal(inspectRecovery(input).invalid,1);
    assert.equal(inspectRecovery(input).pending,1299);
    assert.throws(()=>inspectRecovery({...input,tasks:[tasks[0],tasks[0]]}),/Duplicate/);
    assert.throws(()=>inspectRecovery({...input,date:'2026-02-30'}),/Invalid/);
    assert.throws(()=>inspectRecovery({...input,slot:'ATTENDANCE'}),/Unexpected/);
    console.log('PASS: recovery review of 1000 synthetic subscribers / 2000 tasks; real claim helpers, fake storage; unresolved protected, expired distinguished, corrupt records excluded');
}
if(require.main===module)runSelfTest().catch(e=>{console.error(e.message);process.exitCode=1;});
module.exports={inspectRecovery,runSelfTest};
