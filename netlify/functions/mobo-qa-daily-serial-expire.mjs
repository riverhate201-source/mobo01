// Isolated, date-gated QA scheduler. Never production.
import runtime from '../../scripts/mobo-auto-qa-daily.cjs';
import * as firebaseAdminApp from 'firebase-admin/app';
import * as firebaseAdminFirestore from 'firebase-admin/firestore';
import * as firebaseAdminMessaging from 'firebase-admin/messaging';
export default async function handler(request,context){
    try{
        if(typeof firebaseAdminApp.getApps!=='function'||typeof firebaseAdminFirestore.getFirestore!=='function'||typeof firebaseAdminMessaging.getMessaging!=='function')throw Error('QA bundle incomplete');
        const result=await runtime.handle({slot:'SERIAL_EXPIRE',request,context});
        console.info('MoBo QA daily:',JSON.stringify(result));
        if(result.errors)throw Error('QA daily needs review');
    }catch{throw Error('QA daily blocked or needs review; inspect safe summary');}
}
export const config={schedule:'0 13 * * *'};
