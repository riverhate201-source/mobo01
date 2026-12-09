'use strict';

// Production Netlify scheduler preparation. OFF by default; CHECK and PREVIEW
// are read-only. No FCM or production write capability in this revision.
const assert = require('node:assert/strict');
const {moboPlanFixedScheduledPreview} =
    require('./mobo-auto-fixed-scheduled-contract.cjs');
const {moboRunScaledPreview, runSelfTest:runScaledPreviewSelfTest} =
    require('./mobo-auto-production-scaled-preview.cjs');

const PROJECT = 'mobo-web-2026';
const SITE_NAME = 'mobo-push-live';
const SITE_ORIGIN = 'https://mobo-push-live.netlify.app';
// Planned dedicated production reader; must be provisioned separately.
const READER = 'mobo-production-reader@mobo-web-2026.iam.gserviceaccount.com';
const SITE_ID_PATTERN = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;

function assertProductionSite(env, context) {
    const expected = env.MOBO_PRODUCTION_SITE_ID;
    if (typeof expected !== 'string' || !SITE_ID_PATTERN.test(expected) ||
        context?.site?.id !== expected ||
        context?.site?.name !== SITE_NAME ||
        ![SITE_ORIGIN, SITE_ORIGIN + '/'].includes(context?.site?.url) ||
        context?.deploy?.context !== 'production' ||
        context?.deploy?.published !== true) {
        throw new Error('Production site or published deploy not verified');
    }
}

function readPreviewCredential(env) {
    let account;
    try {
        account = JSON.parse(env.MOBO_PRODUCTION_READER_SA_JSON);
    } catch {
        throw new Error('Production reader credential missing or malformed');
    }
    if (account?.type !== 'service_account' ||
        account.project_id !== PROJECT ||
        account.client_email !== READER ||
        typeof account.private_key !== 'string' ||
        !account.private_key.startsWith('-----BEGIN PRIVATE KEY-----\n') ||
        !account.private_key.includes('\n-----END PRIVATE KEY-----')) {
        throw new Error('Production reader credential identity mismatch');
    }
    return account;
}

async function openPreviewDb(account) {
    // Import only after verifying deployment, mode, timing and credentials.
    const {initializeApp, cert, getApps} = require('firebase-admin/app');
    const {getFirestore} = require('firebase-admin/firestore');
    const name = 'mobo-production-preview-reader';
    const app = getApps().find(x => x.name === name) ||
        initializeApp({credential: cert(account), projectId: PROJECT}, name);
    if (app.options.projectId !== PROJECT) {
        throw new Error('Production Firebase app mismatch');
    }
    return getFirestore(app);
}

function previewLimit(env) {
    const raw = env.MOBO_PRODUCTION_PREVIEW_LIMIT || '1000';
    if (!/^(?:[1-9][0-9]{0,3}|10000)$/.test(raw)) {
        throw new Error('Invalid production preview subscriber limit');
    }
    return Number(raw);
}

function aggregate(stats) {
    // Explicit aggregate fields only. No UID, token, titles or error messages.
    const keys = ['scanned','eligible','skipped','ambiguousTokenUsers',
        'notApproved','candidates','errors','plannedGroups','maxGroupSubscribers','maxGroupCandidates'];
    const result = {};
    for (const key of keys) {
        if (!Number.isSafeInteger(stats?.[key]) || stats[key] < 0) {
            throw new Error('Invalid preview summary');
        }
        result[key] = stats[key];
    }
    if (result.eligible + result.skipped !== result.scanned ||
        result.ambiguousTokenUsers > result.eligible ||
        result.maxGroupSubscribers > 100 || result.maxGroupCandidates > 200 ||
        result.maxGroupCandidates < result.maxGroupSubscribers ||
        result.candidates > result.plannedGroups * result.maxGroupCandidates ||
        (result.candidates === 0) !== (result.plannedGroups === 0) ||
        (result.plannedGroups === 0) !== (result.maxGroupSubscribers === 0) ||
        (result.plannedGroups === 0) !== (result.maxGroupCandidates === 0)) {
        throw new Error('Invalid preview group summary');
    }
    return result;
}

async function moboHandleProductionScheduled({
    slot, request, context, env = process.env, clock = Date.now,
    openDb = openPreviewDb, dispatch = moboRunScaledPreview
} = {}) {
    if (!['SERIAL_EXPIRE', 'ATTENDANCE'].includes(slot)) {
        throw new Error('Invalid production slot');
    }
    const mode = env.MOBO_PRODUCTION_MODE || 'OFF';
    if (mode === 'OFF') return {status:'PRODUCTION_DISABLED', slot};
    if (!['CHECK', 'PREVIEW'].includes(mode)) {
        throw new Error('Production LIVE is not installed or authorized');
    }
    assertProductionSite(env, context);
    // Scheduled functions cannot be invoked at a public URL. CHECK is for
    // an operator's Netlify Run now test (or the next scheduled invocation).
    // No schedule documents, tokens, user identifiers or writes are needed.
    if (mode === 'CHECK') {
        const db = await openDb(readPreviewCredential(env));
        const result = await db.collection('pushSubscriptions')
            .where('enabled', '==', true)
            .select('enabled').limit(1).get();
        if (!Number.isSafeInteger(result?.size) || result.size < 0 ||
            result.size > 1) throw new Error('Invalid connection check response');
        return {status:'PRODUCTION_READ_CONNECTION_OK', slot,
            activeSubscriptionExists:result.size === 1};
    }
    if (!request || typeof request.json !== 'function') {
        throw new Error('Invalid scheduled request');
    }
    const event = await request.json();
    const now = clock();
    const plan = moboPlanFixedScheduledPreview({slot, event, now});
    if (plan.status !== 'ON_TIME_PREVIEW') {
        return {status:plan.status, slot};
    }
    const limit = previewLimit(env);
    const account = readPreviewCredential(env);
    const db = await openDb(account);
    const stats = await dispatch({
        db, slot, mode:'PREVIEW', maxSubscribers:limit,
        // Keep the preview anchored to the validated scheduled invocation.
        clock: () => now
    });
    const summary = aggregate(stats);
    if (summary.errors !== 0) {
        throw new Error('Production preview reported read or calculation errors');
    }
    return {status:'PRODUCTION_PREVIEW_COMPLETED', slot, ...summary};
}

// Pure tests with injected fake context/database; no Firebase SDK or FCM.
async function runSelfTest() {
    const id = '00000000-0000-4000-8000-000000000001';
    const context = {
        site:{id,name:SITE_NAME,url:SITE_ORIGIN},
        deploy:{context:'production',published:true}
    };
    const env = {
        MOBO_PRODUCTION_MODE:'PREVIEW',
        MOBO_PRODUCTION_SITE_ID:id,
        MOBO_PRODUCTION_READER_SA_JSON:JSON.stringify({
            type:'service_account',project_id:PROJECT,client_email:READER,
            private_key:'-----BEGIN PRIVATE KEY-----\nFAKE\n-----END PRIVATE KEY-----\n'
        })
    };
    let opens = 0, runs = 0;
    const db = Object.freeze({fake:true});
    for (const [slot,time] of [
        ['SERIAL_EXPIRE','22:00'],['ATTENDANCE','22:30']
    ]) {
        const now = Date.parse('2026-12-06T'+time+':00+09:00');
        const input = {slot,context,env,clock:()=>now,
            request:{json:async()=>({
                next_run:new Date(now+86400000).toISOString()
            })},
            openDb:async account=>{
                assert.equal(account.project_id,PROJECT);
                opens++;return db;
            },
            dispatch:async args=>{
                runs++;
                assert.equal(args.db,db);
                assert.equal(args.mode,'PREVIEW');
                assert.equal(args.slot,slot);
                assert.equal(args.clock(),now);
                assert.equal(args.maxSubscribers,1000);
                assert.equal(args.send,undefined);
                return {scanned:3,eligible:2,skipped:1,
                    ambiguousTokenUsers:0,notApproved:0,candidates:2,errors:0,
                    plannedGroups:1,maxGroupSubscribers:2,maxGroupCandidates:2,
                    privateData:'must not appear'};
            }
        };
        const count = opens;
        assert.equal((await moboHandleProductionScheduled({
            ...input,env:{}
        })).status,'PRODUCTION_DISABLED');
        await assert.rejects(()=>moboHandleProductionScheduled({
            ...input,env:{...env,MOBO_PRODUCTION_MODE:'LIVE'}
        }),/LIVE/);
        await assert.rejects(()=>moboHandleProductionScheduled({
            ...input,context:{...context,deploy:{context:'branch-deploy',published:false}}
        }),/published deploy/);
        await assert.rejects(()=>moboHandleProductionScheduled({
            ...input,context:{...context,site:{...context.site,name:'mobo-push-qa'}}
        }),/site/);
        await assert.rejects(()=>moboHandleProductionScheduled({
            ...input,env:{...env,MOBO_PRODUCTION_SITE_ID:''}
        }),/site/);
        await assert.rejects(()=>moboHandleProductionScheduled({
            ...input,env:{...env,MOBO_PRODUCTION_PREVIEW_LIMIT:'10001'}
        }),/limit/);
        await assert.rejects(()=>moboHandleProductionScheduled({
            ...input,env:{...env,MOBO_PRODUCTION_READER_SA_JSON:
                JSON.stringify({project_id:'mobo-qa-2026'})}
        }),/credential identity/);
        assert.equal((await moboHandleProductionScheduled({
            ...input,clock:()=>now-1
        })).status,'EARLY_SKIP');
        assert.equal((await moboHandleProductionScheduled({
            ...input,clock:()=>now+1200000
        })).status,'STALE_SKIP');
        await assert.rejects(()=>moboHandleProductionScheduled({
            ...input,request:{json:async()=>({
                next_run:new Date(now+86400000).toISOString(),mode:'LIVE'
            })}
        }),/next_run/);
        assert.equal(opens,count);
        const result=await moboHandleProductionScheduled(input);
        assert.equal(result.status,'PRODUCTION_PREVIEW_COMPLETED');
        assert.equal(result.candidates,2);
        assert.equal(result.plannedGroups,1);
        assert.equal(result.maxGroupSubscribers,2);
        assert.equal(result.maxGroupCandidates,2);
        assert.equal(result.privateData,undefined);
        assert.equal(opens,count+1);
    }
    const checkDb = {
        collection(name) {
            assert.equal(name, 'pushSubscriptions');
            return {where(field, op, val) {
                assert.deepEqual([field,op,val], ['enabled','==',true]);
                return {select(field) {
                    assert.equal(field,'enabled');
                    return {limit(n) {
                        assert.equal(n,1);
                        return {get:async()=>({size:1})};
                    }};
                }};
            }};
        }
    };
    const check = await moboHandleProductionScheduled({
        slot:'SERIAL_EXPIRE', context, env:{...env, MOBO_PRODUCTION_MODE:'CHECK'},
        openDb:async()=>checkDb,
        dispatch:async()=>{throw new Error('must not dispatch in CHECK');}
    });
    assert.deepEqual(check,{status:'PRODUCTION_READ_CONNECTION_OK',
        slot:'SERIAL_EXPIRE',activeSubscriptionExists:true});
    assert.equal(runs,2);
    await runScaledPreviewSelfTest();
    console.log('MOBO production scheduled runtime PREVIEW contract PASS');
    console.log('LIVE blocked; real Firebase and FCM calls: 0');
}

if (require.main===module) runSelfTest().catch(error=>{
    console.error('Production runtime offline test failed:',error.message);
    process.exitCode=1;
});
module.exports={moboHandleProductionScheduled};
