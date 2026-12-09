'use strict';

// Server-only queue storage candidate. No Firebase initialization, credentials,
// Netlify entrypoint or sending. Only a supplied adapter is used. Never expose
// this collection to browsers. Store minimal task identifiers, not tokens/titles.
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {makeDeliveryKey}=require('./mobo-push-dedupe.cjs');
const {makeGroup,reconcileGroup}=require('./mobo-production-queue-state-review.cjs');

const GROUPS='pushWorkGroups';
const CLAIMS='pushDeliveryClaims';

function manifest({date,slot,index,tasks}={}){
    if(!Array.isArray(tasks))throw Error('Invalid task manifest');
    const group=makeGroup({date,slot,index,planned:tasks.length});
    const allowed=slot==='ATTENDANCE'?['attendance']:['serial','expire'];
    const seen=new Set(),uids=new Set();
    const clean=tasks.map(task=>{
        if(!task||task.date!==date||!allowed.includes(task.kind))throw Error('Invalid manifest task');
        const key=makeDeliveryKey(task.uid,date,task.kind);
        if(seen.has(key))throw Error('Duplicate manifest task');
        seen.add(key);uids.add(task.uid);
        return {uid:task.uid,date,kind:task.kind};
    });
    if(uids.size>100)throw Error('Group subscriber limit exceeded');
    clean.sort((a,b)=>a.uid<b.uid?-1:a.uid>b.uid?1:a.kind<b.kind?-1:a.kind>b.kind?1:0);
    const fingerprint=createHash('sha256').update(JSON.stringify(clean)).digest('hex');
    return {group,tasks:clean,fingerprint,id:date+'_'+slot+'_'+String(index).padStart(3,'0')};
}
function validateStored(row,expected){
    const check=manifest({...expected.group,tasks:row?.tasks});
    if(row?.fingerprint!==expected.fingerprint||check.fingerprint!==expected.fingerprint||
        ['version','date','slot','index','planned'].some(k=>row[k]!==expected.group[k]))
        throw Error('Immutable queue manifest mismatch');
    return row;
}
async function createOrReadGroup(db,input){
    const m=manifest(input);
    const ref=db.collection(GROUPS).doc(m.id);
    return db.runTransaction(async tx=>{
        const doc=await tx.get(ref);
        if(doc.exists){
            const row=validateStored(doc.data(),m);
            return {created:false,state:row.state,revision:row.revision,planned:row.planned};
        }
        tx.create(ref,{...m.group,tasks:m.tasks,fingerprint:m.fingerprint});
        return {created:true,state:'pending',revision:0,planned:m.group.planned};
    });
}
// Freeze the entire slot in one atomic transaction, not one group at a time.
const RUNS='pushWorkRuns';
async function createOrReadRun(db,{date,slot,groups}={}){
    makeGroup({date,slot,index:0,planned:1});
    if(!Array.isArray(groups)||groups.length>10)throw Error('Invalid run groups');
    const manifests=groups.map((tasks,index)=>manifest({date,slot,index,tasks}));
    const keys=new Set(),uids=new Set();
    for(const m of manifests){
        const current=new Set(m.tasks.map(t=>t.uid));
        for(const uid of current){
            if(uids.has(uid))throw Error('Subscriber split across groups');
            uids.add(uid);
        }
        for(const t of m.tasks){
            const key=makeDeliveryKey(t.uid,date,t.kind);
            if(keys.has(key))throw Error('Duplicate run task');
            keys.add(key);
        }
    }
    const planned=keys.size;
    const fingerprint=createHash('sha256').update(JSON.stringify(manifests.map(m=>m.fingerprint))).digest('hex');
    const id=date+'_'+slot;
    const ref=db.collection(RUNS).doc(id);
    const refs=manifests.map(m=>db.collection(GROUPS).doc(m.id));
    return db.runTransaction(async tx=>{
        const previous=await tx.get(ref);
        const snapshots=refs.length?await tx.getAll(...refs):[];
        if(snapshots.length!==refs.length)throw Error('Invalid run snapshots');
        const byId=new Map(snapshots.map(s=>[s.id,s]));
        if(byId.size!==refs.length||refs.some(r=>!byId.has(r.id)))throw Error('Invalid run group identity');
        if(previous.exists){
            const row=previous.data();
            if(row.version!==1||row.date!==date||row.slot!==slot||
                row.fingerprint!==fingerprint||row.planned!==planned||
                row.groupCount!==refs.length)throw Error('Immutable run manifest mismatch');
            for(const m of manifests){
                const snap=byId.get(m.id);
                if(!snap.exists)throw Error('Incomplete run manifest');
                validateStored(snap.data(),m);
            }
            return {created:false,groupCount:refs.length,planned};
        }
        if(snapshots.some(s=>s.exists))throw Error('Orphan group detected');
        tx.create(ref,{version:1,date,slot,groupCount:refs.length,planned,fingerprint});
        for(let i=0;i<refs.length;i++){
            const m=manifests[i];
            tx.create(refs[i],{...m.group,tasks:m.tasks,fingerprint:m.fingerprint});
        }
        return {created:true,groupCount:refs.length,planned};
    });
}
// Read a previously committed immutable run, rather than regenerating its
// membership from changed subscriber preferences. This is not send authority.
async function readExistingRun(db,{date,slot}={}){
    makeGroup({date,slot,index:0,planned:1});
    return db.runTransaction(async tx=>{
        const snap=await tx.get(db.collection(RUNS).doc(date+'_'+slot));
        if(!snap.exists)return null;
        const row=snap.data();
        if(row?.version!==1||row.date!==date||row.slot!==slot||
            !Number.isSafeInteger(row.groupCount)||row.groupCount<0||row.groupCount>10||
            !Number.isSafeInteger(row.planned)||row.planned<0||row.planned>2000)
            throw Error('Invalid stored run');
        const refs=Array.from({length:row.groupCount},(_,i)=>
            db.collection(GROUPS).doc(date+'_'+slot+'_'+String(i).padStart(3,'0')));
        const docs=refs.length?await tx.getAll(...refs):[];
        if(!Array.isArray(docs)||docs.length!==refs.length)throw Error('Incomplete stored run');
        const byId=new Map(docs.map(d=>[d.id,d]));
        if(byId.size!==refs.length)throw Error('Duplicate stored group');
        const fingerprints=[],seenUids=new Set();
        let planned=0;
        for(let i=0;i<refs.length;i++){
            const d=byId.get(refs[i].id);
            if(!d?.exists)throw Error('Incomplete stored run');
            const stored=d.data();
            const m=manifest({date,slot,index:i,tasks:stored?.tasks});
            validateStored(stored,m);
            fingerprints.push(m.fingerprint);
            planned+=m.tasks.length;
            for(const uid of new Set(m.tasks.map(t=>t.uid))){
                if(seenUids.has(uid))throw Error('Stored subscriber split across groups');
                seenUids.add(uid);
            }
        }
        if(planned!==row.planned||
            createHash('sha256').update(JSON.stringify(fingerprints)).digest('hex')!==row.fingerprint)
            throw Error('Stored run fingerprint mismatch');
        return {created:false,groupCount:row.groupCount,planned};
    });
}
// Trusted server-side orchestration candidate, not connected to a scheduler.
// Separate read-only planning from writes; never pass task identities to logs.
// Current review ceiling: 1000 registered devices, up to 10 groups.
async function prepareQueueReview(db,{slot,clock=Date.now,maxSubscribers=1000}={}){
    const {moboPlanQueueReview}=require('./mobo-auto-production-scaled-preview.cjs');
    const {moboFixedSlotDue}=require('./mobo-auto-fixed-time-policy.cjs');
    const {moboKSTDate}=require('./mobo-scheduler-clock.cjs');
    if(!['SERIAL_EXPIRE','ATTENDANCE'].includes(slot)||typeof clock!=='function')
        throw Error('Invalid queue preparation');
    const kind=slot==='ATTENDANCE'?'attendance':'serial';
    const now=clock(),date=moboKSTDate(now);
    if(!moboFixedSlotDue(kind,now))return {status:'OUTSIDE_WINDOW',groupCount:0,planned:0};
    // On replay, recover the original frozen manifest without another subscriber scan.
    const existing=await readExistingRun(db,{date,slot});
    if(existing)return {status:'EXISTING',groupCount:existing.groupCount,planned:existing.planned};
    const {stats,groups}=await moboPlanQueueReview({db,slot,clock:()=>now,maxSubscribers});
    if(stats.candidates!==groups.flat().length||stats.plannedGroups!==groups.length)
        throw Error('Queue plan summary mismatch');
    const latest=clock();
    if(moboKSTDate(latest)!==date||!moboFixedSlotDue(kind,latest))
        return {status:'OUTSIDE_WINDOW',groupCount:0,planned:0};
    let result;
    try{result=await createOrReadRun(db,{date,slot,groups});}
    catch(error){
        // Concurrent preparation can produce a different plan. Only recover
        // a valid, fully committed existing run; otherwise propagate failure.
        if(error?.message!=='Immutable run manifest mismatch')throw error;
        result=await readExistingRun(db,{date,slot});
        if(!result)throw error;
    }
    return {status:result.created?'PREPARED':'EXISTING',groupCount:result.groupCount,planned:result.planned};
}
async function reconcileStoredGroup(db,{date,slot,index,now,expectedRevision}={}){
    // Validate identity before constructing a document path.
    const group=makeGroup({date,slot,index,planned:1});
    if(!Number.isSafeInteger(expectedRevision)||expectedRevision<0||!Number.isFinite(now))
        throw Error('Invalid reconciliation request');
    const ref=db.collection(GROUPS).doc(group.date+'_'+slot+'_'+String(index).padStart(3,'0'));
    return db.runTransaction(async tx=>{
        const doc=await tx.get(ref);
        if(!doc.exists)throw Error('Missing queue group');
        const row=doc.data();
        const m=manifest({date,slot,index,tasks:row.tasks});
        validateStored(row,m);
        if(row.revision!==expectedRevision)return {applied:false,revision:row.revision};
        const keys=m.tasks.map(t=>makeDeliveryKey(t.uid,t.date,t.kind));
        // All reads precede the write, so a transaction can retry safely.
        const snapshots=await tx.getAll(...keys.map(k=>db.collection(CLAIMS).doc(k)));
        if(!Array.isArray(snapshots)||snapshots.length!==keys.length)throw Error('Invalid claim snapshots');
        const claims=new Map(),seen=new Set(),expected=new Set(keys);
        for(const snap of snapshots){
            if(!expected.has(snap.id)||seen.has(snap.id)||typeof snap.exists!=='boolean')
                throw Error('Invalid claim snapshot');
            seen.add(snap.id);
            if(snap.exists)claims.set(snap.id,snap.data());
        }
        const next=reconcileGroup(row,{tasks:m.tasks,claims,now});
        tx.update(ref,{revision:next.revision,state:next.state,summary:next.summary});
        return {applied:true,revision:next.revision,state:next.state,summary:next.summary};
    });
}

async function runSelfTest(){
    // Serialized in-memory transaction double. No real database or FCM.
    const tables=new Map([[GROUPS,new Map()],[CLAIMS,new Map()],[RUNS,new Map()]]);
    let tail=Promise.resolve();
    const snapshot=ref=>({id:ref.id,exists:tables.get(ref.name).has(ref.id),
        data:()=>structuredClone(tables.get(ref.name).get(ref.id))});
    const db={collection:name=>({doc:id=>({name,id})}),runTransaction(fn){
        const run=tail.then(async()=>{
            const writes=[];
            const tx={get:async ref=>snapshot(ref),getAll:async(...refs)=>refs.map(snapshot).reverse(),
                create:(ref,row)=>writes.push(()=>{assert.ok(!tables.get(ref.name).has(ref.id));tables.get(ref.name).set(ref.id,structuredClone(row));}),
                update:(ref,row)=>writes.push(()=>tables.get(ref.name).set(ref.id,{...tables.get(ref.name).get(ref.id),...structuredClone(row)}))};
            const result=await fn(tx);for(const w of writes)w();return result;
        });
        tail=run.catch(()=>{});return run;
    }};
    const date='2026-12-09',slot='ATTENDANCE',index=0;
    const tasks=Array.from({length:100},(_,i)=>({uid:'SyntheticStorage_'+i,date,kind:'attendance'}));
    const input={date,slot,index,tasks};
    const created=await Promise.all([createOrReadGroup(db,input),createOrReadGroup(db,input)]);
    assert.equal(created.filter(x=>x.created).length,1);
    assert.equal(tables.get(GROUPS).size,1);
    assert.equal((await createOrReadGroup(db,{...input,tasks:[...tasks].reverse()})).created,false);
    await assert.rejects(()=>createOrReadGroup(db,{...input,tasks:tasks.slice(1)}),/manifest mismatch/);
    await assert.rejects(()=>createOrReadGroup(db,{...input,tasks:[tasks[0],tasks[0]]}),/Duplicate/);
    for(let i=0;i<70;i++)tables.get(CLAIMS).set(makeDeliveryKey(tasks[i].uid,date,'attendance'),
        {version:1,date,kind:'attendance',status:i===69?'needs_review':'sent'});
    const opts={date,slot,index,now:Date.parse(date+'T22:35:00+09:00'),expectedRevision:0};
    const updates=await Promise.all([reconcileStoredGroup(db,opts),reconcileStoredGroup(db,opts)]);
    assert.equal(updates.filter(x=>x.applied).length,1);
    const applied=updates.find(x=>x.applied);
    assert.equal(applied.summary.sent,69);
    assert.equal(applied.summary.unresolved,1);
    assert.equal(applied.summary.pending,30);
    const late=await reconcileStoredGroup(db,{...opts,expectedRevision:1,now:Date.parse(date+'T22:50:00+09:00')});
    assert.equal(late.summary.expired,30);
    assert.equal(late.summary.pending,0);
    assert.equal(late.state,'review');
    assert.equal(JSON.stringify(late).includes('SyntheticStorage_'),false);
    assert.equal(JSON.stringify([...tables.get(GROUPS).values()]).includes('token'),false);
    const runDate='2026-12-10';
    const groups=Array.from({length:10},(_,g)=>Array.from({length:100},(_,i)=>({
        uid:'SyntheticRun_'+(g*100+i),date:runDate,kind:'attendance'})));
    const run={date:runDate,slot,groups};
    const concurrent=await Promise.all([createOrReadRun(db,run),createOrReadRun(db,run)]);
    assert.equal(concurrent.filter(x=>x.created).length,1);
    assert.equal(concurrent[0].planned,1000);
    assert.equal(tables.get(RUNS).size,1);
    assert.equal(tables.get(GROUPS).size,11);
    await assert.rejects(()=>createOrReadRun(db,{...run,groups:groups.slice(1)}),/manifest mismatch/);
    await assert.rejects(()=>createOrReadRun(db,{...run,groups:[groups[0],groups[0]]}),/split/);
    assert.equal(tables.get(GROUPS).size,11);
    const empty=await createOrReadRun(db,{date:'2026-12-11',slot,groups:[]});
    assert.deepEqual(empty,{created:true,groupCount:0,planned:0});
    console.log('PASS: atomic whole-slot manifest with 1000 synthetic tasks and immutable replay');
    const planDate='2026-12-12';
    const active=Array.from({length:101},(_,i)=>({
        id:'SyntheticPlan_'+String(i).padStart(3,'0'),
        sub:{enabled:true,consentVersion:1,timezone:'Asia/Seoul',attendance:true,
            attendanceTime:'22:30',attendanceStatus:{date:planDate,lezhin:false,bomtoon:false},
            token:'SYNTHETIC_PLAN_TOKEN_'+i}
    }));
    const adapter={...db,collection(name){
        if(name!=='pushSubscriptions')return db.collection(name);
        const query=(offset=0)=>({
            startAfter(doc){return query(active.findIndex(r=>r.id===doc.id)+1);},
            limit(n){return {async get(){
                const docs=active.slice(offset,offset+n).map(r=>({id:r.id,data:()=>r.sub}));
                return {docs,size:docs.length};
            }};}
        });
        return {where(){return {orderBy(){return query();}};}};
    }};
    const at=time=>()=>Date.parse(planDate+'T'+time+':00+09:00');
    assert.deepEqual(await prepareQueueReview(adapter,{slot,clock:at('22:29')}),
        {status:'OUTSIDE_WINDOW',groupCount:0,planned:0});
    assert.deepEqual(await prepareQueueReview(adapter,{slot,clock:at('22:30')}),
        {status:'PREPARED',groupCount:2,planned:101});
    // Change consent between invocations. Frozen membership is unchanged;
    // future send must still re-check current settings before claiming.
    active[0].sub.consentVersion=0;
    const noRescan={...adapter,collection(name){
        if(name==='pushSubscriptions')throw Error('Unexpected subscriber rescan');
        return adapter.collection(name);
    }};
    assert.deepEqual(await prepareQueueReview(noRescan,{slot,clock:at('22:31')}),
        {status:'EXISTING',groupCount:2,planned:101});
    const saved=await reconcileStoredGroup(adapter,{date:planDate,slot,index:0,
        expectedRevision:0,now:at('22:35')()});
    assert.equal(saved.summary.pending,100);
    assert.equal(JSON.stringify(saved).includes('SyntheticPlan_'),false);
    console.log('PASS: real paged candidate planner to atomic queue persistence and reconciliation (fake adapter)');

    console.log('PASS: immutable queue manifest, transaction adapter, concurrent create/update, claim recovery and expiry (fake storage only)');
}
if(require.main===module)runSelfTest().catch(e=>{console.error(e.message);process.exitCode=1;});
module.exports={createOrReadGroup,createOrReadRun,readExistingRun,prepareQueueReview,reconcileStoredGroup,runSelfTest};
