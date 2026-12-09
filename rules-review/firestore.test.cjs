'use strict';

// Run only against an explicitly started local demo-project emulator.
// Refuse all non-loopback hosts and avoid production project identifiers.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const host=process.env.FIRESTORE_EMULATOR_HOST;
if(!host||!/^127\.0\.0\.1:[1-9]\d{0,4}$/.test(host))
    throw Error('Local Firestore emulator required');
const projectId='demo-mobo-rules-review';
const {initializeTestEnvironment,assertSucceeds,assertFails}=require('@firebase/rules-unit-testing');
const {doc,collection,getDoc,getDocs,setDoc,updateDoc,deleteDoc,serverTimestamp}=require('firebase/firestore');

async function run(){
    const env=await initializeTestEnvironment({projectId,firestore:{
        host:'127.0.0.1',port:Number(host.split(':')[1]),
        rules:fs.readFileSync(path.join(__dirname,'firestore.rules'),'utf8')
    }});
    try{
        await env.clearFirestore();
        const alice=env.authenticatedContext('SyntheticAlice').firestore();
        const bob=env.authenticatedContext('SyntheticBob').firestore();
        const guest=env.unauthenticatedContext().firestore();
        const ref=(db,col,id='SyntheticAlice')=>doc(db,col,id);
        const subscription={token:'SYNTHETIC_TOKEN_FOR_RULES',enabled:true,
            serial:true,expire:true,update:false,serialTime:'22:00',expireDays:1,
            timezone:'Asia/Seoul',updatedAt:serverTimestamp(),attendance:true,
            attendanceTime:'22:30',attendanceStatus:{date:'2026-12-09',lezhin:false,bomtoon:false},
            serialTitles:false,consentVersion:1};
        const sub=ref(alice,'pushSubscriptions');
        await assertSucceeds(setDoc(sub,subscription));
        await assertSucceeds(getDoc(sub));
        await assertFails(getDoc(ref(bob,'pushSubscriptions')));
        await assertFails(getDoc(ref(guest,'pushSubscriptions')));
        await assertFails(getDocs(collection(alice,'pushSubscriptions')));
        await assertFails(setDoc(ref(bob,'pushSubscriptions'),subscription));
        await assertFails(setDoc(sub,{...subscription,consentVersion:2}));
        await assertFails(setDoc(sub,{...subscription,productionOptIn:true}));
        await assertSucceeds(updateDoc(sub,{attendanceStatus:{date:'2026-12-09',lezhin:true,bomtoon:false}}));
        const schedule={version:2,timezone:'Asia/Seoul',serialTime:'22:00',
            expireDays:1,days:['2026-12-09~2~1'],updatedAt:serverTimestamp()};
        const sch=ref(alice,'pushSchedules');
        await assertSucceeds(setDoc(sch,schedule));
        await assertFails(getDoc(ref(bob,'pushSchedules')));
        await assertFails(setDoc(ref(bob,'pushSchedules'),schedule));
        await assertFails(getDocs(collection(alice,'pushSchedules')));
        await assertFails(setDoc(sch,{...schedule,days:['2026-12-09~0~0']}));
        await assertFails(setDoc(sch,{...schedule,serialTitlesByDate:{'2026-12-09':['Synthetic Title']}}));
        await assertSucceeds(setDoc(sub,{...subscription,serialTitles:true,updatedAt:serverTimestamp()}));
        await assertSucceeds(setDoc(sch,{...schedule,updatedAt:serverTimestamp(),
            serialTitlesByDate:{'2026-12-09':['Synthetic Title']}}));
        await assertSucceeds(setDoc(sub,{...subscription,consentVersion:0,updatedAt:serverTimestamp()}));
        await assertFails(setDoc(sch,{...schedule,updatedAt:serverTimestamp(),
            serialTitlesByDate:{'2026-12-09':['Synthetic Title']}}));
        for(const col of ['pushWorkRuns','pushWorkGroups','pushDeliveryClaims']){
            await env.withSecurityRulesDisabled(async ctx=>{
                await setDoc(ref(ctx.firestore(),col,'synthetic-record'),{version:1});
            });
            for(const client of [alice,bob,guest]){
                const privateRef=ref(client,col,'synthetic-record');
                await assertFails(getDoc(privateRef));
                await assertFails(getDocs(collection(client,col)));
                await assertFails(setDoc(privateRef,{version:2}));
                await assertFails(setDoc(ref(client,col,'new-record'),{version:1}));
                await assertFails(deleteDoc(privateRef));
            }
        }
        await assertFails(deleteDoc(ref(bob,'pushSubscriptions')));
        await assertSucceeds(deleteDoc(sch));
        await assertSucceeds(deleteDoc(sub));
        console.log('PASS: local emulator subscription ownership, consent/title conditions and private queue denial');
    }finally{await env.cleanup();}
}
run().catch(e=>{console.error(e.message);process.exitCode=1;});
