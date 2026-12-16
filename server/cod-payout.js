import {createCipheriv,createDecipheriv,randomBytes} from 'node:crypto';
import {env,fail,text,hash,txn} from './core.js';
import {Order} from './models.js';
import {notice} from './notify.js';

const encryptionKey=()=>Buffer.from(env.COD_REFUND_ENCRYPTION_KEY||'','base64');
export const refundStorageEnabled=()=>encryptionKey().length===32;
export const codPayoutEnabled=()=>Boolean(env.RAZORPAYX_KEY_ID&&env.RAZORPAYX_KEY_SECRET&&env.RAZORPAYX_ACCOUNT_NUMBER&&encryptionKey().length===32);
export function normalizeDestination(input){
  const name=text(input?.name,'Account holder name',80);
  if(input?.type==='upi'){
    const vpa=text(input.vpa,'UPI ID',120).toLowerCase();
    if(!/^[a-z0-9._-]+@[a-z0-9.-]+$/i.test(vpa)||vpa!==String(input.confirmVpa||'').trim().toLowerCase())fail(400,'Enter and confirm the same valid UPI ID.');
    return {type:'upi',name,vpa};
  }
  if(input?.type==='bank'){
    const account=text(input.account,'Account number',24),ifsc=text(input.ifsc,'IFSC code',11).toUpperCase();
    if(!/^\d{6,24}$/.test(account)||account!==String(input.confirmAccount||'').trim()||! /^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifsc))fail(400,'Enter valid matching account numbers and IFSC.');
    return {type:'bank',name,account,ifsc};
  }
  fail(400,'Choose UPI or bank account.');
}
export function maskDestination(d){
  if(d.type==='upi'){const [name,handle]=d.vpa.split('@');return {type:'upi',masked:name.slice(0,1)+'***@'+handle};}
  return {type:'bank',masked:'•••• '+d.account.slice(-4)};
}
export function sealDestination(data,orderId,key=encryptionKey()){
  if(key.length!==32)fail(503,'Secure refund details storage is not configured.');
  const nonce=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,nonce);
  cipher.setAAD(Buffer.from(String(orderId)));
  const secret=Buffer.concat([cipher.update(JSON.stringify(data),'utf8'),cipher.final()]);
  return [nonce,cipher.getAuthTag(),secret].map(b=>b.toString('base64url')).join('.');
}
export function openDestination(value,orderId,key=encryptionKey()){
  const [nonce,tag,secret]=value.split('.').map(b=>Buffer.from(b,'base64url'));
  const cipher=createDecipheriv('aes-256-gcm',key,nonce);
  cipher.setAAD(Buffer.from(String(orderId)));cipher.setAuthTag(tag);
  return JSON.parse(Buffer.concat([cipher.update(secret),cipher.final()]).toString('utf8'));
}
export const payoutSourceHash=()=>hash(env.RAZORPAYX_KEY_ID+':'+env.RAZORPAYX_ACCOUNT_NUMBER);
export function payoutBody(order,d,source=env.RAZORPAYX_ACCOUNT_NUMBER){
  if(!Number.isSafeInteger(order.amounts.total)||order.amounts.total<100)fail(400,'Automatic payout requires at least ₹1.');
  const fund=d.type==='upi'?{account_type:'vpa',vpa:{address:d.vpa}}:{account_type:'bank_account',bank_account:{name:d.name,ifsc:d.ifsc,account_number:d.account}};
  return {account_number:source,amount:order.amounts.total,currency:'INR',mode:d.type==='upi'?'UPI':'IMPS',purpose:'refund',fund_account:{...fund,contact:{name:d.name,...(order.email?{email:order.email}:{}),contact:order.address.phone,type:'customer',reference_id:String(order.user)}},queue_if_low_balance:false,reference_id:String(order._id),narration:'SolveraDerma refund'};
}
export function validatePayout(order,payout){
  if(!/^pout_[A-Za-z0-9]+$/.test(payout?.id||'')||payout.entity!=='payout'||payout.amount!==order.amounts.total||payout.currency!=='INR'||payout.reference_id!==String(order._id)||payout.purpose!=='refund'||(order.codPayoutId&&order.codPayoutId!==payout.id))fail(409,'Payout could not be matched to this order.');
  const status=payout.status;
  if(status==='processed')return 'succeeded';
  if(['queued','pending','processing'].includes(status))return 'pending';
  if(['failed','rejected','cancelled','reversed'].includes(status))return 'failed';
  fail(409,'Unknown payout status. Check provider dashboard.');
}
async function api(path,body,key){
  if(!codPayoutEnabled())fail(503,'RazorpayX payout is not configured.');
  const base=env.NODE_ENV==='test'&&env.RAZORPAYX_TEST_BASE?env.RAZORPAYX_TEST_BASE:'https://api.razorpay.com/v1';
  let response;
  try{response=await fetch(base+path,{method:body?'POST':'GET',headers:{Authorization:'Basic '+Buffer.from(env.RAZORPAYX_KEY_ID+':'+env.RAZORPAYX_KEY_SECRET).toString('base64'),'Content-Type':'application/json',...(key?{'X-Payout-Idempotency':key}:{})},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(15000),redirect:'error'});}catch{fail(502,'Payout provider unavailable. The payout will be reconciled; do not transfer twice.');}
  if(!response.ok)fail(502,'Payout provider rejected or could not confirm the request. Check RazorpayX dashboard before manual transfer.');
  return response.json();
}
export async function reconcileCodPayout(orderId,{create=false}={}){
  const order=await Order.findOne({_id:orderId,method:'cod',codPayoutKey:{$exists:true}}).select('+codRefundSecret +codPayoutSource');
  if(!order||!order.codPayoutKey)return;
  if(order.codPayoutSource!==payoutSourceHash())fail(409,'Payout account changed; reconcile in the original provider dashboard.');
  let result;
  if(order.codPayoutId)result=await api('/payouts/'+encodeURIComponent(order.codPayoutId));
  else{
    if(!create||order.refund!=='requesting'||!order.codRefundSecret)return;
    // Reuse the exact key and body only within the bounded retry window.
    if(Date.now()-+order.refundAttemptedAt>23*3600000)fail(409,'Unconfirmed payout requires manual provider reconciliation.');
    result=await api('/payouts',payoutBody(order,openDestination(order.codRefundSecret,order._id)),order.codPayoutKey);
  }
  const next=validatePayout(order,result);
  await txn(async session=>{
    const current=await Order.findOne({_id:order._id,codPayoutKey:order.codPayoutKey}).select('+codRefundSecret').session(session);
    if(!current||current.codPayoutId&&current.codPayoutId!==result.id)return;
    // A delayed pending response cannot override an already final payout.
    if(['succeeded','failed'].includes(current.refund)&&next==='pending')return;
    if(current.refund==='failed')return;
    const changed=current.refund!==next;
    current.codPayoutId=result.id;current.refundId=result.id;current.codPayoutStatus=result.status;current.codPayoutCheckedAt=new Date();
    if(result.utr&&typeof result.utr==='string')current.codPayoutUtr=result.utr.slice(0,100);
    current.refund=next;
    if(changed)current.refundUpdated=new Date();
    if(['succeeded','failed'].includes(next)&&!current.codPayoutFinalAt)current.codPayoutFinalAt=new Date();
    // Payout ID is sufficient for future reconciliation; remove raw destination ciphertext.
    current.codRefundSecret=undefined;
    if(next==='succeeded')current.payment='refunded';
    if(next==='failed'&&current.payment==='refunded')current.payment='paid';
    if(changed){
      current.timeline.push({status:'refund_'+next,actor:'razorpayx',at:new Date()});
      await notice(current,next==='succeeded'?'refund_confirmed':next==='failed'?'refund_failed':'refund_pending',session);
    }
    await current.save({session});
  });
}
