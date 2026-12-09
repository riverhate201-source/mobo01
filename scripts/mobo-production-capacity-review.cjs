'use strict';

// Offline planning only. No scheduler, Firebase, FCM, billing changes or
// background endpoint. Assumptions are scenarios, not measured throughput.
const assert=require('node:assert/strict');
const GROUP_SIZE=100,WORKERS=4,WORKER_BUDGET_SECONDS=720,STARTUP_SECONDS=3;
const SLOT_WINDOW_SECONDS=1200;
const FREE_READS=50000,FREE_WRITES=20000;

function estimate({subscribers,serialExpireSecondsPerDevice=1,attendanceSecondsPerDevice=0.5,
    memoryGiB=1,days=30,otherDailyReads=10000,otherDailyWrites=4000,
    otherMonthlyCredits=0,monthlyCreditBudget=300,productionDeploys=0}={}){
    const integer=(n,max)=>Number.isSafeInteger(n)&&n>=0&&n<=max;
    const positive=(n,max)=>Number.isFinite(n)&&n>0&&n<=max;
    if(!integer(subscribers,10000)||!positive(serialExpireSecondsPerDevice,120)||
        !positive(attendanceSecondsPerDevice,120)||!positive(memoryGiB,8)||
        !integer(days,31)||days<1||!integer(otherDailyReads,1e9)||
        !integer(otherDailyWrites,1e9)||!integer(otherMonthlyCredits,1e9)||
        !integer(monthlyCreditBudget,1e9)||!integer(productionDeploys,1000))
        throw Error('Invalid planning assumptions');
    const sizes=Array.from({length:Math.ceil(subscribers/GROUP_SIZE)},(_,i)=>
        Math.min(GROUP_SIZE,subscribers-i*GROUP_SIZE));
    function planSlot(seconds){
        const runs=[];
        let current=0;
        for(const n of sizes){
            const work=Math.ceil(n/WORKERS)*seconds;
            if(work+STARTUP_SECONDS>WORKER_BUDGET_SECONDS)
                return {feasible:false,invocations:0,seconds:null,serialWindowFits:false};
            if(!current)current=STARTUP_SECONDS;
            if(current+work>WORKER_BUDGET_SECONDS){
                runs.push(current);current=STARTUP_SECONDS;
            }
            current+=work;
        }
        if(current)runs.push(current);
        const total=runs.reduce((a,b)=>a+b,0);
        return {feasible:true,invocations:runs.length,seconds:total,
            serialWindowFits:total<=SLOT_WINDOW_SECONDS};
    }
    const serial=planSlot(serialExpireSecondsPerDevice),attendance=planSlot(attendanceSecondsPerDevice);
    // Existing dispatcher: 8 reads, 6 claim/status writes per fully active
    // device per day, plus illustrative queue bookkeeping. Not a billing cap.
    const groups=sizes.length*2;
    const dailyReads=subscribers*8+groups*2+4;
    const dailyWrites=subscribers*6+groups*3+4;
    const scheduledSeconds=2*STARTUP_SECONDS;
    const computeCredits=serial.feasible&&attendance.feasible?
        (serial.seconds+attendance.seconds+scheduledSeconds)*memoryGiB*days/3600*10:null;
    const estimatedCredits=computeCredits===null?null:
        computeCredits+productionDeploys*15+otherMonthlyCredits;
    return {subscribers,groupsPerSlot:sizes.length,serial,attendance,
        dailyReads,dailyWrites,readsWithReserve:dailyReads+otherDailyReads,
        writesWithReserve:dailyWrites+otherDailyWrites,
        withinReadWritePlanningBudget:dailyReads+otherDailyReads<=FREE_READS&&
            dailyWrites+otherDailyWrites<=FREE_WRITES,
        computeCredits,estimatedCredits,withinCreditPlanningBudget:
            estimatedCredits!==null&&estimatedCredits<=monthlyCreditBudget};
}
function runSelfTest(){
    const a=estimate({subscribers:100});
    assert.equal(a.groupsPerSlot,1);
    assert.equal(a.serial.invocations,1);
    assert.equal(a.dailyReads,808);
    assert.equal(a.dailyWrites,610);
    assert.equal(a.withinReadWritePlanningBudget,true);
    const b=estimate({subscribers:1000});
    assert.equal(b.serial.seconds,253);
    assert.equal(b.attendance.seconds,128);
    assert.equal(b.serial.invocations,1);
    assert.equal(b.withinReadWritePlanningBudget,true);
    const c=estimate({subscribers:10000});
    assert.equal(c.groupsPerSlot,100);
    assert.equal(c.serial.invocations,4);
    assert.equal(c.serial.serialWindowFits,false);
    assert.equal(c.withinReadWritePlanningBudget,false);
    assert.equal(estimate({subscribers:1000,otherMonthlyCredits:299}).withinCreditPlanningBudget,false);
    assert.equal(estimate({subscribers:100,serialExpireSecondsPerDevice:120}).serial.feasible,false);
    assert.equal(estimate({subscribers:0}).serial.invocations,0);
    assert.throws(()=>estimate({subscribers:10001}),/assumptions/);
    for(const subscribers of [100,500,1000,3000,10000]){
        console.log(JSON.stringify(estimate({subscribers})));
    }
    console.log('PASS: offline capacity assumptions, invocation budget, reserved quota, and credit accounting');
}
if(require.main===module)runSelfTest();
module.exports={estimate,runSelfTest};
