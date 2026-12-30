import express from 'express';
import {razorpayDetails,razorpayCheckoutOptions,razorpayPaymentMode,razorpayOriginalTotal,verifiedRazorpayAmounts} from './payment-details.js';
import {createHmac,timingSafeEqual} from 'node:crypto';
import {Order} from './models.js';
import {env,fail,origin,txn,hash} from './core.js';
import {notice} from './notify.js';
import {deliveryEstimate} from './delivery.js';
const keyId=(env.RAZORPAY_KEY_ID||'').trim(),keySecret=(env.RAZORPAY_KEY_SECRET||'').trim();
export const razorpayEnabled=Boolean(keyId&&keySecret);
export const selectRazorpayMode=(requested,userAgent,total)=>razorpayPaymentMode({requested,userAgent,keyId,total,offerIds:env.RAZORPAY_OFFER_IDS,enabled:env.RAZORPAY_FAST_UPI!=='false'});
const event=(status,note='')=>({status,actor:'razorpay',at:new Date(),note});
const reference=order=>'sd-'+String(order._id);
const valid=(id,prefix)=>typeof id==='string'&&new RegExp('^'+prefix+'_[A-Za-z0-9]+$').test(id);
// Razorpay may return HTTP 400 for invalid credentials as well as request errors.
// Keep the customer-facing response generic, but provide a safe diagnosis in server logs.
function safeDiagnostic(value){
  let message=typeof value==='string'?value:'';
  for(const secret of [keyId,keySecret,Buffer.from(keyId+':'+keySecret).toString('base64')]){
    if(secret)message=message.split(secret).join('[redacted]');
  }
  return message.replace(/\brzp_(?:live|test)_[A-Za-z0-9_-]+/gi,'[redacted]')
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi,'[email]')
    .replace(/\b\d{10,}\b/g,'[number]').replace(/[\r\n\t]/g,' ').slice(0,240);
}
async function api(path,method='GET',body,extraHeaders={}){
  if(!razorpayEnabled)fail(503,'Razorpay is not configured.');
  const endpoint=path.split('?')[0].replace(/(?:plink|pay|rfnd|order)_[A-Za-z0-9]+/g,'[id]');
  const mode=keyId.startsWith('rzp_live_')?'live':keyId.startsWith('rzp_test_')?'test':'unknown';
  let response;
  try{
    const base=env.NODE_ENV==='test'&&env.RAZORPAY_TEST_BASE?env.RAZORPAY_TEST_BASE:'https://api.razorpay.com/v1';
    response=await fetch(base+path,{method,headers:{Authorization:'Basic '+Buffer.from(keyId+':'+keySecret).toString('base64'),'Content-Type':'application/json',...extraHeaders},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(12000),redirect:'error'});
  }catch(e){
    console.error('Razorpay network error:',{method,endpoint,mode,description:safeDiagnostic(e.message)});
    fail(502,'Payment service is temporarily unavailable. Retry from your order.');
  }
  const result=await response.json().catch(()=>null);
  if(!response.ok){
    const error=result?.error||{};
    console.error('Razorpay API:',{method,endpoint,mode,status:response.status,code:safeDiagnostic(error.code)||'UNKNOWN',description:safeDiagnostic(error.description)||'No error description returned',field:safeDiagnostic(error.field)||undefined,reason:safeDiagnostic(error.reason)||undefined});
    throw Object.assign(new Error('Payment service is temporarily unavailable. Retry from your order.'),{status:502,providerStatus:response.status});
  }
  if(!result||typeof result!=='object'){
    console.error('Razorpay API: Invalid response',{method,endpoint,mode,status:response.status});
    fail(502,'Payment service is temporarily unavailable. Retry from your order.');
  }
  return result;
}
export {api as razorpayApi};
async function findLink(order){
  if(order.razorpayLink)return api('/payment_links/'+encodeURIComponent(order.razorpayLink));
  const result=await api('/payment_links?reference_id='+encodeURIComponent(reference(order)));
  if(!Array.isArray(result.payment_links))fail(502,'Payment lookup failed.');
  const matching=result.payment_links.filter(row=>row.reference_id===reference(order));
  if(matching.length>1)fail(409,'Multiple payment references. Contact support.');
  return matching.length?api('/payment_links/'+encodeURIComponent(matching[0].id)):null;
}
export function validateLink(order,link){
  if(!valid(link?.id,'plink')||link.reference_id!==reference(order)||link.currency!=='INR'||link.amount!==razorpayOriginalTotal(order)||link.accept_partial!==false||(order.razorpayLink&&order.razorpayLink!==link.id))fail(409,'Payment reference or amount does not match.');
  return true;
}
async function sync(order,link,releaseStock){
  validateLink(order,link);
  let payment=null;
  if(link.status==='paid'){
    const captured=(link.payments||[]).filter(p=>valid(p.payment_id,'pay'));
    if(captured.length!==1)fail(409,'Payment reference is unavailable. Contact support.');
    payment=await api('/payments/'+captured[0].payment_id);
    if(payment.id!==captured[0].payment_id||!verifiedRazorpayAmounts(order,link,payment))fail(409,'Payment capture has not been verified.');
  }
  await txn(async session=>{
    const current=await Order.findOne({_id:order._id,method:'razorpay'}).session(session);
    if(!current)return;
    validateLink(current,link);
    current.razorpayLink=link.id;
    if(payment&&['awaiting','expired','cancelled'].includes(current.payment)){
      const late=current.payment!=='awaiting';current.razorpayPayment=payment.id;current.payment='paid';current.paidAt=new Date();current.paymentDetails=razorpayDetails(payment);current.amounts=verifiedRazorpayAmounts(current,link,payment);
      if(!late){current.fulfillment='confirmed';current.deliveryEstimate=deliveryEstimate(current.amounts,current.paidAt);}
      current.timeline.push(event(late?'late_payment_requires_refund':'confirmed'));
      await notice(current,late?'payment_received_contact_support':'order_confirmed',session);
    }else if(['expired','cancelled'].includes(link.status)&&link.amount_paid===0&&current.payment==='awaiting'){
      await releaseStock(current,session);current.payment=link.status;current.fulfillment='cancelled';current.timeline.push(event('checkout_'+link.status));await notice(current,'checkout_'+link.status,session);
    }
    await current.save({session});
  });
  return Order.findById(order._id);
}
export async function openRazorpay(order,releaseStock){
  if(order.payment!=='awaiting')return {order};
  let link=await findLink(order);
  if(!link&&Date.now()<+order.expiresAt-60000){
    const standardOptions=razorpayCheckoutOptions(env.RAZORPAY_OFFER_IDS);
    const preferred=order.razorpayMode==='direct_upi'&&keyId.startsWith('rzp_live_')&&!standardOptions&&env.RAZORPAY_FAST_UPI!=='false'&&+order.expiresAt-Date.now()>=16*60000?'direct_upi':(order.razorpayMode==='upi_first'||order.razorpayMode==='direct_upi')&&env.RAZORPAY_FAST_UPI!=='false'?'upi_first':'standard';
    const payload={amount:order.amounts.total,currency:'INR',accept_partial:false,reference_id:reference(order),expire_by:Math.floor(+order.expiresAt/1000),description:'SolveraDerma order '+String(order._id),customer:{name:order.address.name,...(order.email?{email:order.email}:{}),contact:order.address.phone},notify:{sms:false,email:false},reminder_enable:false,callback_url:origin+'/account/orders/'+order._id,callback_method:'get'};
    const create=async(mode)=>{
      const options=mode==='direct_upi'?undefined:razorpayCheckoutOptions(env.RAZORPAY_OFFER_IDS,mode==='upi_first');
      return api('/payment_links','POST',{...payload,...(mode==='direct_upi'?{upi_link:true}:{}),...(options?{options}:{})});
    };
    try{link=await create(preferred);}
    catch(error){
      // A timeout can mean the link was already created. Never start a second payment with another reference.
      link=await findLink(order);
      if(!link){
        if(error.providerStatus!==400||preferred==='standard')throw error;
        // A rejected fast checkout can fall back to the original Standard Payment Link.
        // Both requests use the same unique reference and original server-calculated amount.
        try{link=await create('standard');}catch(fallbackError){link=await findLink(order);if(!link)throw fallbackError;}
      }
    }
  }
  if(!link)return {order};
  const fresh=await sync(order,link,releaseStock);
  if(fresh.payment==='awaiting'&&link.status==='created'){
    const url=new URL(link.short_url);
    if(url.protocol!=='https:'||!['rzp.io','rzp.in','razorpay.com'].some(domain=>url.hostname===domain||url.hostname.endsWith('.'+domain)))fail(502,'Invalid payment link.');
    return {order:fresh,url:url.href,directUpi:link.upi_link===true};
  }
  return {order:fresh};
}
export async function refreshRazorpay(order,releaseStock,{cancel=false}={}){
  let link=await findLink(order);
  if(!link){
    // Allow uncertain create requests to settle and only free inventory after expiry plus a grace period.
    if(Date.now()<+order.expiresAt+120000){if(cancel)fail(409,'No confirmed payment link yet. Retry after the checkout expires.');return order;}
    await txn(async session=>{const current=await Order.findOne({_id:order._id,method:'razorpay',payment:'awaiting',razorpayLink:null,expiresAt:{$lte:new Date(Date.now()-120000)}}).session(session);if(!current)return;await releaseStock(current,session);current.payment='expired';current.fulfillment='cancelled';current.timeline.push(event('checkout_expired'));await current.save({session});await notice(current,'checkout_expired',session);});
    return Order.findById(order._id);
  }
  validateLink(order,link);
  if(cancel&&link.status==='created'){
    try{link=await api('/payment_links/'+link.id+'/cancel','POST');}catch{link=await api('/payment_links/'+link.id);}
  }
  if(cancel&&!['expired','cancelled','paid'].includes(link.status))fail(409,'Cancellation is not confirmed. Try again.');
  return sync(order,link,releaseStock);
}
export function razorpayWebhook(app,releaseStock){
  app.post('/api/webhooks/razorpay',express.raw({type:'application/json',limit:'256kb'}),async(req,res)=>{
    if(!razorpayEnabled||!env.RAZORPAY_WEBHOOK_SECRET)fail(404,'Webhook disabled.');
    if(!Buffer.isBuffer(req.body))fail(400,'Expected JSON body.');
    const signature=req.get('X-Razorpay-Signature')||'';
    const expected=createHmac('sha256',env.RAZORPAY_WEBHOOK_SECRET).update(req.body).digest('hex');
    if(!/^[a-f0-9]{64}$/i.test(signature)||!timingSafeEqual(Buffer.from(signature,'hex'),Buffer.from(expected,'hex')))fail(400,'Invalid webhook signature.');
    let evt;try{evt=JSON.parse(req.body.toString());}catch{fail(400,'Invalid webhook JSON.');}
    if(['payment_link.paid','payment_link.expired','payment_link.cancelled'].includes(evt.event)){
      const pl=evt.payload?.payment_link?.entity,ref=pl?.reference_id||'';
      if(/^sd-[a-f0-9]{24}$/.test(ref)&&valid(pl.id,'plink')){
        const order=await Order.findOne({_id:ref.slice(3),method:'razorpay'});
        if(order)await sync(order,await api('/payment_links/'+pl.id),releaseStock);
      }
    }
    res.json({received:true});
  });
}
export async function verifyRazorpayRefund(order,refundId){
  if(!valid(refundId,'rfnd')||!valid(order.razorpayPayment,'pay'))fail(400,'Enter a Razorpay refund ID.');
  const refund=await api('/payments/'+order.razorpayPayment+'/refunds/'+refundId);
  if(refund.id!==refundId||refund.payment_id!==order.razorpayPayment||refund.status!=='processed'||refund.currency!=='INR'||refund.amount!==order.amounts.total)fail(409,'A processed full refund matching this payment is required.');
  return refund;
}

// A confirmed automatic cancellation or authorized admin action stages the full refund.
// The same attempt always reuses the same provider idempotency key.
export async function refundRazorpay(order){
  if(!valid(order.razorpayPayment,'pay')||!order.refundAttempt)fail(409,'Razorpay payment reference unavailable.');
  const paymentId=order.razorpayPayment,receipt='sd-'+String(order._id)+'-'+order.refundAttempt;
  let refund;
  if(order.refundId)refund=await api('/payments/'+paymentId+'/refunds/'+order.refundId);
  else if(Date.now()-+order.refundAttemptedAt<23*3600000){
    refund=await api('/payments/'+paymentId+'/refund','POST',{amount:order.amounts.total,speed:'normal',receipt},{'X-Refund-Idempotency':hash(receipt).slice(0,32)});
  }else{
    const found=await api('/payments/'+paymentId+'/refunds?count=100');
    refund=found.items?.find(row=>row.receipt===receipt);
    if(!refund)fail(409,'Check the refund in Razorpay dashboard before retrying.');
  }
  if(!valid(refund?.id,'rfnd')||refund.payment_id!==paymentId||refund.currency!=='INR'||refund.amount!==order.amounts.total||!['pending','processed','failed'].includes(refund.status))fail(409,'Razorpay refund could not be verified.');
  await txn(async session=>{
    const current=await Order.findOne({_id:order._id,method:'razorpay',payment:'paid',razorpayPayment:paymentId,refundAttempt:order.refundAttempt,refund:{$in:['requesting','pending']}}).session(session);
    if(!current||current.refundId&&current.refundId!==refund.id)return;
    const next=refund.status==='processed'?'succeeded':refund.status;
    const changed=current.refund!==next;
    current.refundId=refund.id;current.refund=next;current.refundUpdated=new Date();
    if(next==='succeeded'){current.payment='refunded';current.timeline.push(event('refunded'));await notice(current,'refund_confirmed',session);}
    else if(changed){current.timeline.push(event('refund_'+next));await notice(current,'refund_'+next,session);}
    await current.save({session});
  });
}

export async function backfillRazorpayDetails(order){
  if(!valid(order.razorpayPayment,'pay'))return;
  const payment=await api('/payments/'+order.razorpayPayment);
  if(payment.id!==order.razorpayPayment||!['captured','refunded'].includes(payment.status)||payment.amount!==order.amounts.total||payment.currency!=='INR')return;
  await Order.updateOne({_id:order._id,paymentDetails:null,razorpayPayment:payment.id},{$set:{paymentDetails:razorpayDetails(payment)}});
}
