'use strict';

// Offline design simulation ONLY. No Firebase, FCM, runtime integration, or production side effects.
// A model of accounting invariants, not a network/load test or a queue implementation.
function simulateScaleReview(){
  const check=(condition,msg)=>{if(!condition)throw Error(msg)};
  const groupsOf=(count,size=100)=>Array.from({length:Math.ceil(count/size)},(_,i)=>Array.from({length:Math.min(size,count-i*size)},(_,j)=>i*size+j));
  function fixture(count){
    const groups=groupsOf(count);
    const state=new Map(),attempts=new Map();
    const key=(id,kind)=>`${id}:${kind}`;
    function run({stopAfter=Infinity,uncertainId=-1,recordFailureId=-1,revoked=new Set()}={}){
      let processed=0;
      for(const group of groups)for(const id of group)for(const kind of ['serial','expire']){
        const k=key(id,kind);
        if(state.has(k))continue;
        if(processed>=stopAfter)return;
        processed++;
        if(revoked.has(id)){state.set(k,'excluded');continue;}
        state.set(k,'claimed');
        attempts.set(k,(attempts.get(k)||0)+1);
        if(id===uncertainId){state.set(k,'needs_review');continue;}
        if(id===recordFailureId)continue;
        state.set(k,'sent');
      }
    }
    return {groups,state,attempts,run};
  }
  const results=[];
  for(const n of [100,1000,10000]){
    const f=fixture(n);
    f.run({stopAfter:Math.floor(n*0.7),uncertainId:0,recordFailureId:1});
    const before=f.attempts.size;
    check(before===Math.floor(n*0.7),'interruption accounting');
    f.run({revoked:new Set([n-1])});
    f.run();
    check(f.state.size===2*n,'all tasks accounted for');
    check([...f.attempts.values()].every(x=>x===1),'duplicate attempt');
    check(f.state.get('0:serial')==='needs_review','uncertain replay');
    check(f.state.get('1:serial')==='claimed','claimed replay');
    check(f.state.get(`${n-1}:serial`)==='excluded','revoked replay');
    const counts={sent:0,needs_review:0,claimed:0,excluded:0};
    for(const s of f.state.values())counts[s]++;
    check(counts.sent===2*n-6&&counts.needs_review===2&&counts.claimed===2&&counts.excluded===2,'outcome totals');
    results.push({syntheticSubscribers:n,groups:f.groups.length,notificationTasks:n*2,duplicateAttempts:0,...counts});
  }
  return results;
}
console.log(JSON.stringify(simulateScaleReview(),null,2));
