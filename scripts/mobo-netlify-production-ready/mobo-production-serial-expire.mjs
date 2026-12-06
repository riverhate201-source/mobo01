// Inactive deployment template. Do NOT copy to netlify/functions until approved.
import runtime from '../../scripts/mobo-auto-production-runtime.cjs';
import * as firebaseAdminApp from 'firebase-admin/app';
import * as firebaseAdminFirestore from 'firebase-admin/firestore';

export default async function handler(request, context) {
    if (typeof firebaseAdminApp.getApps !== 'function' ||
        typeof firebaseAdminFirestore.getFirestore !== 'function') {
        throw new Error('Production preview Firebase bundle incomplete');
    }
    const summary = await runtime.moboHandleProductionScheduled({
        slot: 'SERIAL_EXPIRE', request, context
    });
    console.info('MoBo production scheduler:', JSON.stringify(summary));
}

export const config = {
    schedule: '0 13 * * *'
};
