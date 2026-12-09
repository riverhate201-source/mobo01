'use strict';

// Read-only, paginated production PREVIEW. No FCM or Firestore writes.
// The existing LIVE dispatch engine is deliberately not used here.
const assert = require('node:assert/strict');
const {moboIsEligibleSubscriber} = require('./mobo-auto-production-source.cjs');
const {moboPlanProductionCandidates} = require('./mobo-auto-production-candidates.cjs');
const {moboFixedSlotDue} = require('./mobo-auto-fixed-time-policy.cjs');

const PAGE_SIZE = 100;
const MAX_PREVIEW = 10000;
const UID_PATTERN = /^[A-Za-z0-9_-]{8,128}$/;

async function planScaled({db,slot,mode='PREVIEW',clock=Date.now,maxSubscribers=1000}={},collectGroups=false) {
    if(mode!=='PREVIEW'||!['SERIAL_EXPIRE','ATTENDANCE'].includes(slot)||
        !Number.isSafeInteger(maxSubscribers)||maxSubscribers<1||maxSubscribers>MAX_PREVIEW||
        typeof clock!=='function')throw Error('Invalid read-only preview configuration');
    const now=clock();
    const stats={scanned:0,eligible:0,skipped:0,ambiguousTokenUsers:0,
        notApproved:0,candidates:0,errors:0,plannedGroups:0,maxGroupSubscribers:0,maxGroupCandidates:0};
    const groups=[];
    if(!moboFixedSlotDue(slot==='ATTENDANCE'?'attendance':'serial',now))return {stats,groups};
    const base=db.collection('pushSubscriptions').where('enabled','==',true).orderBy('__name__');
    const records=[],seenIds=new Set(),tokenCounts=new Map();
    let cursor=null;
    // Read every page before computing candidates. Duplicate tokens are checked
    // across all pages, never just within a page.
    for(;;){
        const limit=Math.min(PAGE_SIZE,maxSubscribers-stats.scanned+1);
        let query=base;
        if(cursor)query=query.startAfter(cursor);
        const snapshot=await query.limit(limit).get();
        if(!Array.isArray(snapshot.docs)||snapshot.size!==snapshot.docs.length||
            snapshot.size>limit)throw Error('Invalid preview page');
        stats.scanned+=snapshot.size;
        // Explicit guard: no partial result if the preview budget is exceeded.
        if(stats.scanned>maxSubscribers)throw Error('Preview subscriber budget exceeded');
        for(const doc of snapshot.docs){
            if(typeof doc.id!=='string'||seenIds.has(doc.id))throw Error('Invalid preview cursor');
            seenIds.add(doc.id);
            const sub=doc.data();
            // A legacy or malformed active registration may still share a
            // token with a consenting user. Count that collision as well.
            if(sub?.enabled===true&&typeof sub.token==='string'&&sub.token.trim().length>=20){
                const token=sub.token.trim();
                tokenCounts.set(token,(tokenCounts.get(token)||0)+1);
            }
            if(!moboIsEligibleSubscriber(sub)||!UID_PATTERN.test(doc.id)){stats.skipped++;continue;}
            stats.eligible++;
            records.push({uid:doc.id,sub});
        }
        if(snapshot.size<limit)break;
        cursor=snapshot.docs[snapshot.docs.length-1];
    }
    const eligible=records.filter(r=>{
        if(tokenCounts.get(r.sub.token.trim())!==1){stats.ambiguousTokenUsers++;return false;}
        return true;
    });
    // Compute an in-memory work partition. No task identities are returned
    // or persisted, and no worker is invoked. Empty groups are omitted.
    let groupSubscribers=0,groupCandidates=0,groupTasks=[];
    function flushGroup(){
        if(!groupSubscribers)return;
        stats.plannedGroups++;
        stats.maxGroupSubscribers=Math.max(stats.maxGroupSubscribers,groupSubscribers);
        stats.maxGroupCandidates=Math.max(stats.maxGroupCandidates,groupCandidates);
        if(collectGroups)groups.push(groupTasks);
        groupSubscribers=0;groupCandidates=0;groupTasks=[];
    }
    function count(r,schedule){
        try{
            const candidates=moboPlanProductionCandidates({...r,schedule,slot,now});
            const n=candidates.length;
            if(!n)return;
            stats.candidates+=n;
            groupSubscribers++;
            groupCandidates+=n;
            if(collectGroups)for(const {uid,date,kind} of candidates)groupTasks.push({uid,date,kind});
            if(groupSubscribers===PAGE_SIZE)flushGroup();
        }catch{stats.errors++;}
    }
    // Batched document reads: no individual network request per subscriber.
    for(let i=0;i<eligible.length;i+=PAGE_SIZE){
        const batch=eligible.slice(i,i+PAGE_SIZE);
        if(slot==='ATTENDANCE'){
            for(const r of batch)count(r,null);
            continue;
        }
        const refs=batch.map(r=>db.collection('pushSchedules').doc(r.uid));
        const docs=await db.getAll(...refs);
        if(!Array.isArray(docs)||docs.length!==batch.length)throw Error('Invalid preview schedule batch');
        const byId=new Map(docs.map(d=>[d.id,d]));
        if(byId.size!==batch.length)throw Error('Duplicate schedule response');
        for(const r of batch){
            const d=byId.get(r.uid);
            if(!d||typeof d.exists!=='boolean'||(d.exists&&typeof d.data!=='function')){
                stats.errors++;continue;
            }
            count(r,d.exists?d.data():null);
        }
    }
    flushGroup();
    return {stats,groups};
}

// The public preview returns only counts. The separate server-only plan is
// deliberately not called by the scheduled runtime and never writes or sends.
async function moboRunScaledPreview(input){return (await planScaled(input)).stats;}
async function moboPlanQueueReview(input={}){
    const limit=input.maxSubscribers??1000;
    if(!Number.isSafeInteger(limit)||limit<1||limit>1000)throw Error('Queue review limit exceeded');
    const result=await planScaled({...input,maxSubscribers:limit},true);
    if(result.stats.errors)throw Error('Queue planning errors');
    return result;
}

// Synthetic in-memory tests. No credentials, network, writes or notifications.
async function runSelfTest(){
    const date='2026-12-09';
    const base={enabled:true,consentVersion:1,timezone:'Asia/Seoul',
        serial:true,expire:true,attendance:true,serialTime:'22:00',attendanceTime:'22:30',
        expireDays:1,attendanceStatus:{date,lezhin:false,bomtoon:false}};
    const schedule={version:2,timezone:'Asia/Seoul',serialTime:'22:00',expireDays:1,days:[date+'~2~1']};
    function fixture(n){
        const subs=Array.from({length:n},(_,i)=>({id:'SyntheticUser_'+String(i).padStart(6,'0'),
            sub:{...base,token:'SYNTHETIC_TOKEN_'+String(i).padStart(12,'0')}}));
        let pages=0,batches=0;
        const db={
            collection(name){
                if(name==='pushSchedules')return {doc:id=>({id})};
                assert.equal(name,'pushSubscriptions');
                const query=(offset=0)=>({
                    startAfter(doc){return query(subs.findIndex(s=>s.id===doc.id)+1);},
                    limit(n){assert.ok(n<=PAGE_SIZE);return {async get(){
                        pages++;const docs=subs.slice(offset,offset+n).map(s=>({id:s.id,data:()=>s.sub}));
                        return {docs,size:docs.length};
                    }};}
                });
                return {where(field,op,value){
                    assert.deepEqual([field,op,value],['enabled','==',true]);
                    return {orderBy(field){assert.equal(field,'__name__');return query();}};
                }};
            },
            async getAll(...refs){
                batches++;assert.ok(refs.length<=PAGE_SIZE);
                return refs.map(r=>({id:r.id,exists:true,data:()=>schedule})).reverse();
            }
        };
        return {db,subs,counts:()=>({pages,batches})};
    }
    const at=time=>()=>Date.parse(date+'T'+time+':00+09:00');
    for(const n of [0,50,100,101,1000,10000]){
        const f=fixture(n);
        const stats=await moboRunScaledPreview({db:f.db,slot:'SERIAL_EXPIRE',clock:at('22:00'),maxSubscribers:Math.max(1,n)});
        assert.equal(stats.scanned,n);assert.equal(stats.eligible,n);
        assert.equal(stats.candidates,n*2);assert.equal(stats.errors,0);
        assert.equal(stats.plannedGroups,Math.ceil(n/PAGE_SIZE));
        assert.equal(stats.maxGroupSubscribers,Math.min(n,PAGE_SIZE));
        assert.equal(stats.maxGroupCandidates,Math.min(n,PAGE_SIZE)*2);
        assert.equal(f.counts().batches,Math.ceil(n/PAGE_SIZE));
        const attendance=await moboRunScaledPreview({db:f.db,slot:'ATTENDANCE',clock:at('22:30'),maxSubscribers:Math.max(1,n)});
        assert.equal(attendance.candidates,n);
        assert.equal(attendance.plannedGroups,Math.ceil(n/PAGE_SIZE));
        assert.equal(attendance.maxGroupCandidates,Math.min(n,PAGE_SIZE));
        assert.equal(f.counts().batches,Math.ceil(n/PAGE_SIZE));
    }
    const queue=fixture(1000);
    const plan=await moboPlanQueueReview({db:queue.db,slot:'SERIAL_EXPIRE',clock:at('22:00')});
    assert.equal(plan.groups.length,10);
    assert.equal(plan.groups.flat().length,2000);
    for(const task of plan.groups.flat())assert.deepEqual(Object.keys(task).sort(),['date','kind','uid']);
    assert.equal((await moboRunScaledPreview({db:queue.db,slot:'SERIAL_EXPIRE',clock:at('22:00')})).groups,undefined);
    await assert.rejects(()=>moboPlanQueueReview({db:queue.db,slot:'SERIAL_EXPIRE',clock:at('22:00'),maxSubscribers:1001}),/limit/);
    const f=fixture(202);
    f.subs[201].sub.token=f.subs[0].sub.token;
    f.subs[100].sub.consentVersion=0;
    const stats=await moboRunScaledPreview({db:f.db,slot:'SERIAL_EXPIRE',clock:at('22:00')});
    assert.equal(stats.scanned,202);assert.equal(stats.skipped,1);
    assert.equal(stats.ambiguousTokenUsers,2);assert.equal(stats.candidates,398);
    assert.equal(stats.plannedGroups,2);
    const legacy=fixture(201);
    legacy.subs[200].sub.consentVersion=0;
    legacy.subs[200].sub.token=legacy.subs[0].sub.token;
    const guarded=await moboRunScaledPreview({db:legacy.db,slot:'SERIAL_EXPIRE',clock:at('22:00')});
    assert.equal(guarded.eligible,200);
    assert.equal(guarded.skipped,1);
    assert.equal(guarded.ambiguousTokenUsers,1);
    assert.equal(guarded.candidates,398);
    assert.equal(guarded.plannedGroups,2);
    const empty=fixture(103);
    for(const row of empty.subs)row.sub.attendanceStatus={date,lezhin:true,bomtoon:true};
    const none=await moboRunScaledPreview({db:empty.db,slot:'ATTENDANCE',clock:at('22:30')});
    assert.equal(none.candidates,0);
    assert.equal(none.plannedGroups,0);
    assert.equal(none.maxGroupSubscribers,0);
    const over=fixture(101);
    await assert.rejects(()=>moboRunScaledPreview({db:over.db,slot:'SERIAL_EXPIRE',clock:at('22:00'),maxSubscribers:100}),/budget/);
    assert.equal(over.counts().batches,0);
    await assert.rejects(()=>moboRunScaledPreview({db:over.db,slot:'ATTENDANCE',mode:'LIVE',clock:at('22:30')}),/read-only/);
    console.log('Scaled read-only PREVIEW PASS: 0/50/100/101/1000/10000, cross-page duplicate, consent, budget and LIVE rejection');
}
if(require.main===module)runSelfTest().catch(e=>{console.error('Scaled preview offline test failed:',e.message);process.exitCode=1;});
module.exports={moboRunScaledPreview,moboPlanQueueReview,runSelfTest};
