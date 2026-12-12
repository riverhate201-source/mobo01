// Inactive deployment template. Do NOT copy to netlify/functions until approved.
import runtime from '../../scripts/mobo-auto-production-runtime.cjs';
import * as firebaseAdminApp from 'firebase-admin/app';
import * as firebaseAdminFirestore from 'firebase-admin/firestore';
import * as firebaseAdminMessaging from 'firebase-admin/messaging';

export default async function handler(request, context) {
    if (typeof firebaseAdminApp.getApps !== 'function' ||
        typeof firebaseAdminFirestore.getFirestore !== 'function' ||
        typeof firebaseAdminMessaging.getMessaging !== 'function') {
        throw new Error('Production Firebase bundle incomplete');
    }
    const summary = await runtime.moboHandleProductionScheduled({
        slot: 'SERIAL_EXPIRE', request, context
    });
    console.info('MoBo production scheduler:', JSON.stringify(summary));
}

export const config = {
    schedule: '0 13 * * *'
};
