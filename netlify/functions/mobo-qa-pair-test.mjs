// QA-only manually initiated pair delivery. Never a normal daily sender.
import runtime from '../../scripts/mobo-auto-qa-pair-send.cjs';
import clockTools from '../../scripts/mobo-scheduler-clock.cjs';
import * as firebaseAdminApp from 'firebase-admin/app';
import * as firebaseAdminFirestore from 'firebase-admin/firestore';
import * as firebaseAdminMessaging from 'firebase-admin/messaging';

export default async function handler() {
    try {
        // The annual scheduler tick falls on January 1 KST. Always refuse
        // that date, even if somebody mistakenly arms the one-shot gate.
        // Other dates can only be reached by a platform Run now invocation.
        const date = clockTools.moboKSTDate(Date.now());
        if (date.endsWith('-01-01')) {
            console.info('MoBo QA pair:', JSON.stringify({status:'ANNUAL_TICK_DISABLED'}));
            return;
        }
        if (typeof firebaseAdminApp.getApps !== 'function' ||
            typeof firebaseAdminFirestore.getFirestore !== 'function' ||
            typeof firebaseAdminMessaging.getMessaging !== 'function') {
            throw new Error('QA bundle incomplete');
        }
        const result = await runtime.handle();
        console.info('MoBo QA pair:', JSON.stringify(result));
        if (result.errors) throw new Error('QA pair needs review');
    } catch {
        // No raw credential, UID, token, payload, or upstream exception.
        throw new Error('QA pair test blocked or needs review; inspect safe summary');
    }
}
export const config = {schedule:'0 0 1 1 *'};
