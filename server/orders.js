import {earnedCoins,redemptionLimit} from '../shared/rewards.js';
import {mediaBytes} from './media-storage.js';
import {sameAddress} from '../shared/address.js';
import {codPayoutEnabled,refundStorageEnabled,normalizeDestination,maskDestination,sealDestination,openDestination,payoutSourceHash,reconcileCodPayout} from './cod-payout.js';
import express from 'express';
import {paymentChoices,paymentLabel,gatewayLabel,paymentReference} from '../shared/commerce.js';
import {codVerificationMode,codVerificationAvailable} from './cod.js';
import {stripeDetails} from './payment-details.js';
import Stripe from 'stripe';
import PDFDocument from 'pdfkit';
import { randomUUID } from 'node:crypto';
import { Audit,Order,Product,User,Media,Settings,getSettings,productPublic } from './models.js';
import { address,env,fail,hash,hasRealEmail,id,integer,list,optional,origin,rate,text,txn } from './core.js';
import { consumeCode,issueCod,permit,signed,validateCode } from './accounts.js';
import { notice } from './notify.js';
import {deliveryEstimate,orderSearch} from './delivery.js';
import {razorpayEnabled,selectRazorpayMode,openRazorpay,refreshRazorpay,razorpayWebhook,verifyRazorpayRefund,refundRazorpay,backfillRazorpayDetails} from './razorpay.js';

const stripe=env.STRIPE_SECRET_KEY?new Stripe(env.STRIPE_SECRET_KEY,{
  timeout:12000,maxNetworkRetries:2,
  ...(env.NODE_ENV==='test'&&env.STRIPE_TEST_HOST?{host:env.STRIPE_TEST_HOST,port:Number(env.STRIPE_TEST_PORT),protocol:'http'}:{})
}):null;
const money=amount=>new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR'}).format(amount/100);
const event=(status,actor,note='')=>({status,actor,at:new Date(),note});

function itemsOf(raw) {
  const seen=new Set();
  return list(raw,'cart lines',40).map(row=>{
    const product=String(id(row?.product)),variant=text(row?.variant,'Variant',80), key=product+':'+variant;
    if(seen.has(key))fail(400,'Duplicate cart line.');
    seen.add(key);
    return {product,variant,quantity:integer(row.quantity,'Quantity',1,25)};
  });
}

export const normalizeCouponCode=value=>String(value||'').trim().toUpperCase();
export function couponEligibilityReason(coupon,lines,now=Date.now()){
  if(!coupon)return 'Coupon code not found. Check the code and try again.';
  if(!coupon.active)return 'This coupon is not active.';
  if(coupon.expiresAt&&(!Number.isFinite(+new Date(coupon.expiresAt))||+new Date(coupon.expiresAt)<=now))return 'This coupon has expired.';
  const paid=lines.filter(l=>!l.gift);
  const quantity=paid.reduce((sum,l)=>sum+l.quantity,0),subtotal=paid.reduce((sum,l)=>sum+l.price*l.quantity,0);
  const reasons=[];
  if(quantity<(coupon.minQuantity||0))reasons.push('Add '+(coupon.minQuantity-quantity)+' more paid item(s)');
  if(subtotal<(coupon.minimum||0))reasons.push('Spend '+money(coupon.minimum-subtotal)+' more on paid products');
  return reasons.length?reasons.join(' and ')+' to use this coupon.':'';
}
export function couponEligibility(coupon,lines,now=Date.now()){
  return !couponEligibilityReason(coupon,lines,now);
}
function findCoupon(settings,code){
  return (settings.coupons||[]).find(row=>normalizeCouponCode(row.code)===code);
}
export function priceBreakdown(lines,settings,postal,couponCode,rewardDiscount=0) {
  const subtotal=lines.reduce((sum,line)=>sum+line.price*line.quantity,0);
  const pin=String(postal).trim().toUpperCase();
  if(!/^[1-9]\d{5}$/.test(pin))fail(400,'Delivery is unavailable for this postcode. Enter a valid Indian PIN code.');
  const zone=[...(settings.zones||[])].sort((a,b)=>String(b.prefix||'').length-String(a.prefix||'').length).find(row=>pin.startsWith(String(row.prefix||'').toUpperCase()));
  if(!zone) fail(400,'Delivery is unavailable for this postcode.');
  const code=normalizeCouponCode(couponCode);
  const coupon=code&&findCoupon(settings,code);
  if(code){const reason=couponEligibilityReason(coupon,lines);if(reason)fail(400,reason);}
  const couponDiscount=coupon&&coupon.type!=='gift'?Math.min(subtotal,coupon.type==='percent'?Math.round(subtotal*coupon.amount/100):coupon.amount):0;
  const discount=couponDiscount+rewardDiscount;
  const shipping=zone.freeAbove!=null&&subtotal-discount>=zone.freeAbove?0:zone.fee;
  const tax=Math.round((subtotal-discount+shipping)*(settings.taxBps||0)/10000);
  return {subtotal,discount,...(rewardDiscount?{rewardDiscount}:{}),shipping,tax,total:subtotal-discount+shipping+tax,coupon:code||null,zone:zone.name,
    cod:settings.cod===true&&zone.cod===true,...(Number.isInteger(zone.deliveryMinDays)&&Number.isInteger(zone.deliveryMaxDays)?{deliveryMinDays:zone.deliveryMinDays,deliveryMaxDays:zone.deliveryMaxDays}:{})};
}
export function couponLimitReason(coupon,accountUses,totalUses){
  const accountLimit=coupon.perAccountLimit??1,totalLimit=coupon.totalLimit??0;
  if(accountLimit>0&&accountUses>=accountLimit)return 'You have reached the usage limit for this coupon ('+accountLimit+' per account).';
  if(totalLimit>0&&totalUses>=totalLimit)return 'This coupon has reached its total usage limit.';
  return '';
}
async function usageReason(user,coupon,session){
  if(!coupon||!user)return '';
  const code=normalizeCouponCode(coupon.code);
  const accountLimit=coupon.perAccountLimit??1,totalLimit=coupon.totalLimit??0;
  const accountUses=accountLimit>0?await Order.countDocuments({user,'amounts.coupon':code}).session(session||null):0;
  const legacy=accountLimit>0&&!accountUses?await User.exists({_id:user,redeemedCoupons:code}).session(session||null):null;
  const totalUses=totalLimit>0?await Order.countDocuments({'amounts.coupon':code}).session(session||null):0;
  return couponLimitReason(coupon,Math.max(accountUses,legacy?1:0),totalUses);
}
async function checkCoupon(user,coupon,session){
  const reason=await usageReason(user,coupon,session);
  if(reason)fail(409,reason);
}
async function paidLines(items,session) {
  const selected=itemsOf(items);
  if(!selected.length)fail(400,'Your bag is empty.');
  const catalog=await Product.find({_id:{$in:selected.map(row=>row.product)},...productPublic}).session(session||null).lean();
  const byId=new Map(catalog.map(product=>[String(product._id),product]));
  return selected.map(row=>{
    const product=byId.get(row.product), variant=product?.variants.find(v=>v.id===row.variant);
    if(!variant||variant.stock<row.quantity)fail(409,'An item is sold out or has insufficient stock. Review your bag.');
    return {...row,title:product.title,option:variant.label,sku:variant.sku,price:variant.price,image:product.images?.[0]||null,
      returnsEligible:product.returnsEligible!==false};
  });
}
async function giftLine(coupon,lines,session){
  const product=await Product.findOne({_id:coupon.giftProduct,...productPublic}).session(session||null).lean();
  const variant=product?.variants.find(v=>v.id===coupon.giftVariant);
  const already=lines.filter(l=>l.product===String(product?._id)&&l.variant===variant?.id).reduce((n,l)=>n+l.quantity,0);
  if(!variant||variant.stock<already+1)return null;
  return {product:String(product._id),variant:variant.id,quantity:1,title:product.title+' (Free gift)',option:variant.label,sku:variant.sku,price:0,stockPrice:variant.price,gift:true,image:product.images?.[0]||null,returnsEligible:true};
}
async function quote(input,session,user) {
  const ship=address(input.address),lines=await paidLines(input.items,session);
  const settings=await getSettings(session);
  let amounts=priceBreakdown(lines,settings,ship.postal,optional(input.coupon,'Coupon',40));
  const requested=integer(input.rewardCoins??0,'Reward coins',0,100000000);
  const rules=settings.rewards;
  let rewards;
  if(rules.enabled){
    const account=await User.findById(user,'rewardBalance').session(session||null).lean();
    const balance=account?.rewardBalance||0;
    const max=redemptionLimit(balance,amounts.subtotal-amounts.discount,rules);
    if(requested>max)fail(409,'Reward coins are unavailable for this purchase or your balance has changed. Remove coins or choose a smaller amount.');
    if(requested)amounts=priceBreakdown(lines,settings,ship.postal,optional(input.coupon,'Coupon',40),requested*rules.coinValue*100);
    rewards={redeemed:requested,coinsPer100:rules.coinsPer100,coinValue:rules.coinValue,estimatedEarn:earnedCoins(amounts.subtotal-amounts.discount,rules.coinsPer100)};
  }else if(requested)fail(409,'Reward coins are currently disabled. Remove coins to continue.');
  const coupon=amounts.coupon&&findCoupon(settings,amounts.coupon);
  await checkCoupon(user,coupon,session);
  if(coupon?.type==='gift'){
    const gift=await giftLine(coupon,lines,session);
    if(!gift)fail(409,'The free gift is unavailable or out of stock. Choose another offer.');
    lines.push(gift);
  }
  const codVerification=codVerificationMode();
  const fingerprint=hash(JSON.stringify({ship,lines,amounts,...(rewards?{rewards}:{})}));
  const options=paymentChoices(amounts,{razorpay:razorpayEnabled,codVerification});
  const cod=options.find(x=>x.id==='cod');if(cod.enabled&&!codVerificationAvailable(codVerification)){cod.enabled=false;cod.reason='COD verification provider is not configured. Contact support.';}
  return {address:ship,lines,amounts,...(rewards?{rewards}:{}),fingerprint,codVerification,paymentOptions:options};
}
async function takeStock(lines,session) {
  for(const line of lines) {
    const result=await Product.updateOne({_id:line.product,status:'active',variants:{$elemMatch:{id:line.variant,stock:{$gte:line.quantity},price:line.gift?line.stockPrice:line.price}}},
      {$inc:{'variants.$.stock':-line.quantity,version:1}},{session});
    if(!result.modifiedCount)fail(409,'Inventory or price changed. Review the total again.');
    await Audit.create([{type:'stock_reserved',entity:line.product,detail:{sku:line.sku,quantity:line.quantity}}],{session});
  }
}
async function releaseStock(order,session) {
  if(order.stockReleased)return;
  for(const line of order.lines){
    await Product.updateOne({_id:line.product,'variants.id':line.variant},{$inc:{'variants.$.stock':line.quantity,version:1}},{session});
    await Audit.create([{type:'stock_released',entity:line.product,detail:{order:order._id,sku:line.sku,quantity:line.quantity}}],{session});
  }
  order.stockReleased=true;
}
async function applySession(checkout) {
  const orderId=checkout.metadata?.orderId;
  if(!orderId||!/^[a-f0-9]{24}$/i.test(orderId))return;
  let details;
  if(checkout.status==='complete'&&checkout.payment_status==='paid'&&typeof checkout.payment_intent==='string'){
    let intent;try{intent=await stripe.paymentIntents.retrieve(checkout.payment_intent,{expand:['latest_charge']});}catch(error){console.error('Stripe payment detail lookup',error.type||error.name);}
    details=stripeDetails(intent,checkout);
  }
  await txn(async session=>{
    const order=await Order.findOne({_id:orderId,method:'stripe'}).session(session);
    if(!order||order.stripeSession&&order.stripeSession!==checkout.id)return;
    if(checkout.status==='complete'&&checkout.payment_status==='paid'){
      if(checkout.currency!=='inr'||checkout.amount_total!==order.amounts.total||typeof checkout.payment_intent!=='string')fail(409,'Stripe payment does not match the order.');
      if(!['awaiting','expired','cancelled'].includes(order.payment))return;
      const late=order.payment!=='awaiting';
      order.stripeSession=checkout.id;order.stripeIntent=checkout.payment_intent;order.paidAt=new Date();order.payment='paid';order.paymentDetails=details||{type:'card'};
      if(!late){order.fulfillment='confirmed';order.deliveryEstimate=deliveryEstimate(order.amounts,order.paidAt);}
      order.timeline.push(event(late?'late_payment_requires_refund':'confirmed','stripe'));
      await order.save({session});await notice(order,late?'payment_received_contact_support':'order_confirmed',session);
    }else if(checkout.status==='expired'&&order.payment==='awaiting'){
      await releaseStock(order,session);
      order.payment='expired';order.fulfillment='cancelled';order.stripeSession=checkout.id;
      order.timeline.push(event('checkout_expired','stripe'));
      await order.save({session});await notice(order,'checkout_expired',session);
    }
  });
}
async function openSession(order){
  if(!stripe)fail(503,'Stripe is not configured.');
  if(order.payment!=='awaiting')return {order};
  if(!order.stripeSession&&Date.now()>+order.expiresAt-31*60000)return {order};
  // Record the attempt before calling Stripe, so cancellation cannot release stock
  // while the provider may be creating a payable checkout.
  if(!order.stripeSession){
    const marked=await Order.updateOne({_id:order._id,payment:'awaiting',stripeSession:null},{$min:{stripeAttemptedAt:new Date()}});
    if(!marked.matchedCount)return {order:await Order.findById(order._id)};
  }
  let checkout;
  try{
    checkout=order.stripeSession?await stripe.checkout.sessions.retrieve(order.stripeSession):
      await stripe.checkout.sessions.create({
        mode:'payment',allowed_payment_method_types:['card'],...(order.email?{customer_email:order.email}:{}),
        expires_at:Math.floor(+order.expiresAt/1000),metadata:{orderId:String(order._id)},
        success_url:origin+'/account/orders/'+order._id,
        cancel_url:origin+'/account/orders/'+order._id,
        line_items:[{quantity:1,price_data:{currency:'inr',unit_amount:order.amounts.total,
          product_data:{name:'SolveraDerma order '+String(order._id).slice(-8).toUpperCase()}}}]
      },{idempotencyKey:'checkout-'+order._id});
  }catch(err){console.error('Stripe Checkout',err.type||err.name,err.code||'',err.param||'',err.requestId||'');fail(502,'Checkout could not open. Retry from your order details.');}
  const linked=await Order.updateOne({_id:order._id,payment:'awaiting',$or:[{stripeSession:null},{stripeSession:checkout.id}]},{$set:{stripeSession:checkout.id}});
  if(!linked.matchedCount||checkout.status!=='open'){await applySession(checkout);return {order:await Order.findById(order._id)};}
  return {order:await Order.findById(order._id),url:checkout.url};
}
async function applyRefund(refund){
  const orderId=refund.metadata?.orderId;
  if(!orderId||!/^[a-f0-9]{24}$/i.test(orderId)||!['succeeded','pending','requires_action','failed','canceled'].includes(refund.status))return;
  await txn(async session=>{
    const order=await Order.findOne({_id:orderId,method:'stripe',stripeIntent:refund.payment_intent,
      'amounts.total':refund.amount,refundAttempt:Number(refund.metadata.attempt),refund:{$nin:['succeeded','failed','canceled']}}).session(session);
    if(!order||order.refundId&&order.refundId!==refund.id)return;
    order.refundId=refund.id;order.refund=refund.status;order.refundUpdated=new Date();
    if(refund.status==='succeeded'){order.payment='refunded';order.timeline.push(event('refunded','stripe'));await notice(order,'refund_confirmed',session);}
    await order.save({session});
  });
}
export function stripeWebhook(app){
  razorpayWebhook(app,releaseStock);
  app.post('/api/webhooks/stripe',express.raw({type:'application/json',limit:'256kb'}),async(req,res)=>{
    if(!stripe||!env.STRIPE_WEBHOOK_SECRET)fail(404,'Webhook disabled.');
    let evt;
    try{evt=stripe.webhooks.constructEvent(req.body,req.get('Stripe-Signature'),env.STRIPE_WEBHOOK_SECRET);}
    catch{fail(400,'Invalid webhook signature.');}
    if(['checkout.session.completed','checkout.session.expired'].includes(evt.type))await applySession(evt.data.object);
    if(['refund.created','refund.updated','refund.failed'].includes(evt.type)&&evt.data.object.metadata?.orderId){
      await applyRefund(await stripe.refunds.retrieve(evt.data.object.id));
    }
    res.json({received:true});
  });
}
export async function receipt(order,res) {
  if(!order.paidAt&&!['confirmed','processing','shipped','delivered'].includes(order.fulfillment))fail(409,'Receipt is available after order confirmation.');
  order=await withOrderImages(order);
  const ids=[...new Set(order.lines.map(l=>l.image?.src?.match(/^\/media\/([a-f0-9]{24})$/i)?.[1]).filter(Boolean))];
  const media=ids.length?await Media.find({_id:{$in:ids},owner:null,mime:{$in:['image/jpeg','image/png']}}).select('+data').lean():[];
  const images=new Map();
  // A missing thumbnail must not block the invoice.
  for(const m of media){try{images.set('/media/'+m._id,await mediaBytes(m));}catch{}}
  res.type('application/pdf').attachment('solveraderma-order-'+order._id+'.pdf');
  const doc=new PDFDocument({margin:40,size:'A4'});doc.pipe(res);
  const w=doc.page.width-80, left=40, right=left+w;
  const dt=v=>v?new Date(v).toLocaleString('en-IN',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Kolkata'}):'—';
  const rupee=v=>'INR '+((v||0)/100).toFixed(2);
  const header=()=>{doc.rect(left,40,w,68).fill('#eef6f2');doc.fillColor('#164b43').font('Helvetica-Bold').fontSize(24).text('SolveraDerma',left+16,53);doc.font('Helvetica').fontSize(10).text('Advanced Skincare Solution',left+16,81);doc.font('Helvetica-Bold').fontSize(14).text('ORDER INVOICE',right-185,58,{width:168,align:'right'});doc.fillColor('#18332e');doc.y=122;};
  header();doc.font('Helvetica').fontSize(10).text('Order ID: '+String(order._id).toUpperCase(),left).text('Order date (IST): '+dt(order.createdAt)).text('Payment: '+paymentLabel(order)+' | '+order.payment+' | '+gatewayLabel(order));if(order.paidAt)doc.text('Paid on (IST): '+dt(order.paidAt));if(paymentReference(order))doc.text('Payment reference: '+paymentReference(order));doc.moveDown();
  const a=order.address||{};doc.font('Helvetica-Bold').text('SHIP TO');doc.font('Helvetica').text(a.name||'').text([a.house,a.street,a.landmark,a.city,a.region,a.postal].filter(Boolean).join(', ')).text([a.phone,order.email].filter(Boolean).join(' | '));doc.moveDown();
  const table=()=>{const y=doc.y;doc.rect(left,y,w,24).fill('#164b43');doc.font('Helvetica-Bold').fillColor('white').fontSize(10).text('PRODUCT / SIZE / SKU',left+10,y+7,{width:280}).text('QTY',left+296,y+7,{width:30,align:'right'}).text('UNIT PRICE',left+333,y+7,{width:78,align:'right'}).text('TOTAL',left+414,y+7,{width:w-424,align:'right'});doc.y=y+24;doc.fillColor('#18332e');};
  table();
  for(const l of order.lines){
    doc.font('Helvetica-Bold').fontSize(10);const h=Math.max(64,doc.heightOfString(l.title||'',{width:218})+32);
    if(doc.y+h>doc.page.height-60){doc.addPage();header();table();}
    const y=doc.y;doc.rect(left,y,w,h).fill('#f7faf8');doc.fillColor('#18332e');
    let thumb=images.get(l.image?.src);if(!thumb&&/^\/images\/[a-zA-Z0-9_-]+\.(jpg|jpeg|png)$/.test(l.image?.src||'')){try{thumb=new URL('../public'+l.image.src,import.meta.url);thumb=await (await import('node:fs/promises')).readFile(thumb);}catch{thumb=null;}}
    let displayed=false;if(thumb)try{doc.image(Buffer.isBuffer(thumb)?thumb:Buffer.from(thumb.buffer||thumb),left+7,y+7,{fit:[48,48],align:'center',valign:'center'});displayed=true;}catch{}
    if(!displayed){doc.rect(left+7,y+7,48,48).fill('#e1ebe6');doc.fillColor('#55776f').fontSize(7).text('Image N/A',left+9,y+26,{width:44,align:'center'});}
    doc.fillColor('#18332e').font('Helvetica-Bold').fontSize(10).text(l.title||'Product',left+65,y+8,{width:218});doc.font('Helvetica').fontSize(9).text([l.option,l.sku].filter(Boolean).join(' | '),left+65,doc.y+3,{width:218});
    doc.text(String(l.quantity),left+296,y+12,{width:30,align:'right'}).text(rupee(l.price),left+333,y+12,{width:78,align:'right'}).text(rupee(l.price*l.quantity),left+414,y+12,{width:w-424,align:'right'});doc.y=y+h+4;
  }
  if(doc.y+150>doc.page.height-50){doc.addPage();header();}
  doc.moveDown();let y=doc.y;for(const [key,label] of [['subtotal','Subtotal'],['discount','Discount'],['shipping','Delivery'],['tax','Tax'],['total','Total']]){
    const last=key==='total';if(last)doc.rect(left+255,y-2,w-255,27).fill('#164b43');doc.fillColor(last?'white':'#18332e').font(last?'Helvetica-Bold':'Helvetica').fontSize(last?12:10).text(key==='discount'&&order.amounts.rewardDiscount?'Discount (incl. coins)':label,left+265,y+4,{width:105}).text((key==='discount'&&order.amounts[key]?'− ':'')+rupee(order.amounts[key]),left+373,y+4,{width:w-382,align:'right'});y+=last?30:22;
  }doc.fillColor('#18332e');doc.y=y+15;doc.font('Helvetica').fontSize(9).text('Thank you for shopping with SolveraDerma.',left,doc.y,{width:w,align:'center'});doc.end();
}
export async function withOrderImages(value){
  const many=Array.isArray(value), rows=(many?value:[value]).map(o=>o?.toObject?o.toObject():o);
  const ids=[...new Set(rows.flatMap(o=>(o?.lines||[]).filter(l=>!l.image?.src).map(l=>String(l.product))).filter(v=>/^[a-f0-9]{24}$/i.test(v)))];
  const products=ids.length?await Product.find({_id:{$in:ids}},'images').lean():[];
  const images=new Map(products.map(p=>[String(p._id),p.images?.[0]]));
  for(const o of rows)for(const l of o?.lines||[])if(!l.image?.src&&images.has(String(l.product)))l.image=images.get(String(l.product));
  return many?rows:rows[0];
}
async function owned(req) {
  const order=await Order.findOne({_id:id(req.params.id),user:req.user._id});
  if(!order)fail(404,'Order not found.');
  return order;
}
// Decide only from the persisted payment and fulfillment state, never from a
// customer-entered amount or payment reference. Gateway refunds go to source.
export function automaticRefundKind(order,providers={}){
  if(order.payment!=='paid'||order.refund!=='none'||!Number.isSafeInteger(order.amounts?.total)||order.amounts.total<=0)return null;
  if(order.method==='cod'){
    if(order.fulfillment!=='cancelled'&&order.returns!=='received')return null;
    return providers.cod&&order.amounts.total>=100&&order.codRefundDestination&&order.codRefundSecret&&!order.codPayoutKey&&!order.codManualLockedAt?'cod':null;
  }
  if(order.fulfillment!=='cancelled')return null;
  if(order.method==='razorpay'&&providers.razorpay&&order.razorpayPayment)return 'razorpay';
  if(order.method==='stripe'&&providers.stripe&&order.stripeIntent)return 'stripe';
  return null;
}
async function stageAutomaticRefund(order,session){
  const kind=automaticRefundKind(order,{cod:codPayoutEnabled(),razorpay:razorpayEnabled,stripe:Boolean(stripe)});
  if(!kind)return null;
  order.refund='requesting';
  order.refundAttemptedAt=new Date();
  if(kind==='cod'){
    order.codPayoutKey=randomUUID();order.codPayoutSource=payoutSourceHash();order.codPayoutCheckedAt=new Date();
  }else{
    order.refundId=null;order.refundAttempt=(order.refundAttempt||0)+1;
  }
  order.timeline.push(event('refund_requested','system'));
  await notice(order,'refund_requested',session);
  return kind;
}
// Provider requests are made only after the durable transaction has committed.
// Failed network requests are retried using the same idempotency key by reconciliation.
async function dispatchAutomaticRefund(order){
  if(order.refund!=='requesting')return;
  try{
    if(order.method==='razorpay'&&razorpayEnabled)await refundRazorpay(order);
    else if(order.method==='stripe'&&stripe)await issueRefund(order);
    else if(order.method==='cod'&&order.codPayoutKey&&codPayoutEnabled())await reconcileCodPayout(order._id,{create:true});
  }catch(error){console.error('Automatic refund queued for reconciliation',order.method,error.name);}
}
function storeCodDestination(order,input,{requireUpi=false}={}){
  if(!refundStorageEnabled())fail(503,'Secure refund storage is not configured. Contact support.');
  if(order.method!=='cod'||order.payment!=='paid'||order.refund!=='none'||order.codPayoutKey||order.codManualLockedAt)fail(409,'Refund destination cannot be changed.');
  if(input?.confirmedOwner!==true)fail(400,'Confirm the refund account belongs to you.');
  const destination=normalizeDestination(input);
  if(requireUpi&&destination.type!=='upi')fail(400,'Enter your own UPI ID for this cancellation.');
  order.codRefundSecret=sealDestination(destination,order._id);
  order.codRefundDestination=maskDestination(destination);
}
async function issueRefund(order) {
  if(!stripe||!order.stripeIntent)fail(409,'Stripe payment reference is unavailable.');
  if(Date.now()-+order.refundAttemptedAt>23*3600000){
    if(order.refundId){await applyRefund(await stripe.refunds.retrieve(order.refundId));return;}
    for await(const item of stripe.refunds.list({payment_intent:order.stripeIntent,limit:100})){
      if(item.metadata?.orderId===String(order._id)&&Number(item.metadata.attempt)===order.refundAttempt){await applyRefund(item);return;}
    }
    fail(409,'Verify this refund in the Stripe Dashboard before proceeding.');
  }
  const result=await stripe.refunds.create({payment_intent:order.stripeIntent,amount:order.amounts.total,
    metadata:{orderId:String(order._id),attempt:String(order.refundAttempt)}},{idempotencyKey:`refund-${order._id}-${order.refundAttempt}`});
  await applyRefund(result);
}
export function orderRoutes(app) {
  app.get('/api/account/rewards',signed,async(req,res)=>{
    const [settings,account,orders]=await Promise.all([
      getSettings(),User.findById(req.user._id,'rewardBalance').lean(),
      Order.find({user:req.user._id,rewards:{$exists:true}}).select('rewards rewardEarned rewardRedeemed payment fulfillment returns createdAt').sort({createdAt:-1}).limit(25).lean()
    ]);
    res.json({rules:settings.rewards,balance:account?.rewardBalance||0,orders});
  });
  app.post('/api/checkout/coupons',signed,async(req,res)=>{
    const lines=await paidLines(req.body?.items,null),settings=await getSettings();
    const promotion=settings.promotion||{}, advertised=(promotion.popup||promotion.bar)?normalizeCouponCode(promotion.code):'';
    const choices=[];
    for(const c of settings.coupons||[]){
      const code=normalizeCouponCode(c.code);
      if(c.showAtCheckout===false||(!c.active&&code!==advertised))continue;
      const expired=c.expiresAt&&+new Date(c.expiresAt)<=Date.now();
      if(expired&&code!==advertised)continue;
      let reason=couponEligibilityReason(c,lines);
      if(!reason)reason=await usageReason(req.user._id,c,null);
      const gift=c.type==='gift'&&!reason?await giftLine(c,lines,null):null;
      if(!reason&&c.type==='gift'&&!gift)reason='The free gift is unavailable or out of stock.';
      choices.push({code,type:c.type,amount:c.amount,minimum:c.minimum||0,minQuantity:c.minQuantity||0,giftTitle:gift?.title||'',eligible:!reason,reason,advertised:code===advertised});
    }
    // A promotional banner is not a coupon: expose missing advertised setup
    // rather than granting an unconfigured discount or silently hiding it.
    if(advertised&&!findCoupon(settings,advertised))choices.push({code:advertised,eligible:false,reason:'This advertised coupon has not been configured yet.',advertised:true});
    choices.sort((a,b)=>Number(b.advertised)-Number(a.advertised));
    res.json(choices);
  });
  app.post('/api/checkout/coupon',signed,async(req,res)=>{
    const code=normalizeCouponCode(optional(req.body?.coupon,'Coupon',40));
    if(!code)fail(400,'Enter a coupon code.');
    const lines=await paidLines(req.body?.items,null),settings=await getSettings();
    const coupon=findCoupon(settings,code),reason=couponEligibilityReason(coupon,lines);
    if(reason)fail(400,reason);
    await checkCoupon(req.user._id,coupon,null);
    const gift=coupon.type==='gift'?await giftLine(coupon,lines,null):null;
    if(coupon.type==='gift'&&!gift)fail(409,'The free gift is unavailable or out of stock. Choose another offer.');
    const subtotal=lines.reduce((sum,line)=>sum+line.price*line.quantity,0);
    const discount=gift?0:Math.min(subtotal,coupon.type==='percent'?Math.round(subtotal*coupon.amount/100):coupon.amount);
    res.json({code,gift,discount});
  });
  app.post('/api/checkout/quote',signed,async(req,res)=>{res.json(await quote(req.body||{},null,req.user._id));});
  app.post('/api/checkout/cod',signed,async(req,res)=>{
    await rate('cod:'+req.user._id,6);
    const staged=await quote(req.body||{},null,req.user._id);
    if(!staged.amounts.cod)fail(400,'Cash on delivery is unavailable at this address.');
    await rate('cod-phone:'+staged.address.phone,4);
    const mode=staged.codVerification;
    if(mode==='email'&&!hasRealEmail(req.user.email))fail(409,'Verify an email in My details first.');
    if(mode==='account')return res.json({sent:false,channel:'account'});
    if(!codVerificationAvailable(mode))fail(503,'COD verification provider is not configured.');
    res.json({...await issueCod(req.user,staged.address.phone,staged.fingerprint,mode),channel:mode});
  });
  app.post('/api/orders',signed,async(req,res)=>{
    const input=req.body||{},requestId=text(input.requestId,'Checkout ID',80,16);
    if(!['razorpay','cod'].includes(input.method))fail(400,'Choose a payment method.');
    const choice=input.paymentChoice??input.method;
    if(choice!==input.method)fail(400,'Choose a payment option.');
    if(input.method==='razorpay'&&!razorpayEnabled)fail(503,'Razorpay is not configured.');
    const key={user:req.user._id,requestId};
    let order=await Order.findOne(key);
    const sameOrder = saved => {
      if(saved.method!==input.method||saved.fingerprint!==input.fingerprint||(saved.paymentChoice&&saved.paymentChoice!==choice))fail(409,'This checkout ID belongs to another quote.');
      return saved;
    };
    if(!order){
      if(input.method==='cod'){await rate('cod-order:'+req.user._id,10,60);await rate('cod-order-ip:'+req.ip,30,60);}
      const mode=codVerificationMode();
      const match=input.method==='cod'&&mode!=='account'?await validateCode('cod:'+req.user._id,input.code,req.user._id):null;
      try{
        order=await txn(async session=>{
          const existing=await Order.findOne(key).session(session);
          if(existing)return sameOrder(existing);
          const priced=await quote(input,session,req.user._id);
          if(priced.fingerprint!==input.fingerprint)fail(409,'The quote changed. Review the new total.');
          const option=priced.paymentOptions.find(row=>row.id===choice);
          if(!option?.enabled||option.gateway!==input.method)fail(409,'This payment option is unavailable. Review payment choices again.');
          if(priced.amounts.total<1&&input.method!=='cod')fail(400,'Online orders must have a positive total.');
          if(match){
            if(!priced.amounts.cod)fail(400,'Cash on delivery is unavailable.');
            const otp=await consumeCode(match,session);
            if(otp.payload.fingerprint!==priced.fingerprint||(otp.payload.channel||'sms')!==mode)fail(409,'Address or items changed. Request another code.');
          }
          // Serialize account claims and global limited claims in this transaction.
          // Concurrent transactions re-run quote/limit checks after a write conflict.
          if(priced.amounts.coupon){
            const rule=findCoupon(await getSettings(session),priced.amounts.coupon);
            if(rule?.totalLimit>0){
              await Settings.updateOne({key:'store'},{$inc:{couponClaimVersion:1}},{session});
            }
            await User.updateOne({_id:req.user._id},{$inc:{__v:1},$addToSet:{redeemedCoupons:priced.amounts.coupon}},{session});
          }
          await takeStock(priced.lines,session);
          const cod=input.method==='cod';
          const [saved]=await Order.create([{...key,...priced,
            email:hasRealEmail(req.user.email)?req.user.email:undefined,deliveryEstimate:deliveryEstimate(priced.amounts),method:input.method,paymentChoice:choice,...(!cod?{razorpayMode:selectRazorpayMode(input.fastUpi,req.get('user-agent')||'',priced.amounts.total)}:{}),payment:cod?'due':'awaiting',fulfillment:cod?'confirmed':'awaiting_payment',
            returns:'none',refund:'none',expiresAt:cod?null:new Date(Date.now()+45*60000),
            timeline:[event(cod?'confirmed':'stock_reserved','customer')]}],{session});
          const updates={$set:{cart:[]}};
          if(input.saveAddress){
            const current=await User.findById(req.user._id).session(session);
            const same=current.addresses.some(entry=>sameAddress(entry,priced.address));
            if(!same&&current.addresses.length<10)updates.$push={addresses:{...priced.address,id:randomUUID(),label:optional(input.addressLabel,'Address label',35)||'Checkout address'}};
          }
          await User.updateOne({_id:req.user._id},updates,{session});
          await notice(saved,cod?'order_confirmed':'order_received_payment_pending',session);
          return saved;
        });
      }catch(err){if(err.code!==11000)throw err;order=await Order.findOne(key);if(!order)throw err;}
    }
    sameOrder(order);
    const result=order.method==='razorpay'?await openRazorpay(order,releaseStock):{order};
    const profile=await User.findById(req.user._id,'addresses').lean();
    res.status(201).json({...result,addresses:profile?.addresses||[]});
  });
  app.get('/api/orders',signed,async(req,res)=>{const filter=orderSearch(req.query.q);if(!filter)fail(400,'Enter the full order ID or eight-character order reference.');res.json(await withOrderImages(await Order.find({user:req.user._id,...filter}).sort({createdAt:-1}).limit(100)));});
  app.get('/api/orders/:id',signed,async(req,res)=>res.json(await withOrderImages(await owned(req))));
  app.get('/api/orders/:id/receipt',signed,async(req,res)=>await receipt(await owned(req),res));
  app.post('/api/orders/:id/pay',signed,async(req,res)=>{const order=await owned(req);if(order.method==='razorpay')return res.json(await openRazorpay(order,releaseStock));if(order.method!=='stripe')fail(400,'This order uses cash on delivery.');res.json(await openSession(order));});
  app.post('/api/orders/:id/refresh',signed,async(req,res)=>{
    await rate('payment-refresh:'+req.user._id,20,1);
    const order=await owned(req);
    if(order.method==='razorpay'&&order.payment==='awaiting')return res.json(await refreshRazorpay(order,releaseStock));
    if(razorpayEnabled&&order.method==='razorpay'&&['requesting','pending'].includes(order.refund))await refundRazorpay(order);
    if(razorpayEnabled&&order.method==='razorpay'&&['paid','refunded'].includes(order.payment)&&!order.paymentDetails)await backfillRazorpayDetails(order);
    if(stripe&&order.stripeSession&&order.payment==='awaiting')await applySession(await stripe.checkout.sessions.retrieve(order.stripeSession));
    if(order.method==='cod'&&order.codPayoutKey&&codPayoutEnabled()&&['requesting','pending'].includes(order.refund))await reconcileCodPayout(order._id,{create:order.refund==='requesting'});
    if(order.method==='stripe'&&stripe&&order.refundId&&['pending','requires_action'].includes(order.refund))await applyRefund(await stripe.refunds.retrieve(order.refundId));
    res.json(await withOrderImages(await owned(req)));
  });
  app.post('/api/orders/:id/request',signed,async(req,res)=>{
    const order=await owned(req),kind=req.body?.kind,reason=text(req.body?.reason,'Reason',400,3);
    await rate('order-request:'+req.user._id,12,60);
    if(!['cancel','return'].includes(kind))fail(400,'Select cancellation or return.');
    if(kind==='cancel'&&order.fulfillment==='cancelled')return res.json(await withOrderImages(order));
    if(kind==='cancel'&&order.payment==='awaiting'&&order.method==='razorpay'){const result=await refreshRazorpay(order,releaseStock,{cancel:true});if(result.payment!=='paid')return res.json(result);}
    if(kind==='cancel'&&order.payment==='awaiting'&&order.stripeSession){
      if(!stripe)fail(503,'Payment service unavailable.');
      let checkout=await stripe.checkout.sessions.retrieve(order.stripeSession);
      if(checkout.status==='open'){
        try{checkout=await stripe.checkout.sessions.expire(checkout.id);}
        catch{checkout=await stripe.checkout.sessions.retrieve(checkout.id);}
      }
      await applySession(checkout);
      if(checkout.status==='expired')return res.json(await withOrderImages(await owned(req)));
    }
    if(kind==='cancel'&&order.method==='stripe'&&order.payment==='awaiting'&&!order.stripeSession&&order.stripeAttemptedAt)fail(409,'Payment creation is being checked. Wait for the payment status to update.');
    const settings=await getSettings();
    const updated=await txn(async session=>{
      const current=await Order.findOne({_id:order._id,user:req.user._id}).select('+codRefundSecret').session(session);
      if(kind==='cancel'){
        if(current.payment==='awaiting'&&current.method==='stripe'&&!current.stripeSession&&!current.stripeAttemptedAt){
          await releaseStock(current,session);current.payment='cancelled';current.fulfillment='cancelled';
          current.timeline.push(event('cancelled','customer',reason));await notice(current,'order_cancelled',session);
        }else{
          if(current.fulfillment==='cancelled')return current; // idempotent repeat
          if(!['confirmed','processing'].includes(current.fulfillment)||current.cancellation?.state==='pending')fail(409,'Cancellation is unavailable.');
          if(current.method==='cod'&&current.payment==='paid'&&refundStorageEnabled()){
            if(req.body?.refundDestination)storeCodDestination(current,req.body.refundDestination,{requireUpi:true});
            else if(!current.codRefundDestination||!current.codRefundSecret)fail(400,'Enter and confirm your UPI ID for the COD refund.');
          }
          // Confirmed, paid, unshipped orders may be cancelled directly.
          // Orders already processing still require the existing staff approval.
          if(current.fulfillment==='confirmed'&&current.payment==='paid'){
            current.cancellation={state:'approved',reason};
            await releaseStock(current,session);current.fulfillment='cancelled';
            current.timeline.push(event('cancelled','customer',reason));
            await notice(current,'order_cancelled',session);
            await stageAutomaticRefund(current,session);
          }else{
            current.cancellation={state:'pending',reason};
            current.timeline.push(event('cancellation_requested','customer',reason));await notice(current,'cancellation_requested',session);
          }
        }
      }else{
        if(current.fulfillment!=='delivered'||current.payment!=='paid'||current.returns!=='none'||!current.lines.every(line=>line.returnsEligible)||
          +current.deliveredAt<Date.now()-(settings.returnDays||14)*86400000)fail(409,'This order is outside the return policy.');
        current.returns='requested';current.returnCase={reason};
        current.timeline.push(event('return_requested','customer',reason));await notice(current,'return_requested',session);
      }
      await current.save({session});return current;
    });
    if(updated.refund==='requesting')await dispatchAutomaticRefund(updated);
    res.json(await withOrderImages(await owned(req)));
  });
  app.put('/api/orders/:id/refund-destination',signed,async(req,res)=>{
    if(!refundStorageEnabled())fail(503,'Secure refund storage is not configured. Contact support.');
    await rate('refund-destination:'+req.user._id,8,60);
    const order=await owned(req);
    const updated=await txn(async session=>{
      const current=await Order.findOne({_id:order._id,user:req.user._id}).select('+codRefundSecret').session(session);
      if(!current||!(current.fulfillment==='cancelled'||current.cancellation?.state==='pending'||['requested','approved','received'].includes(current.returns)))fail(409,'No eligible refund request was found.');
      storeCodDestination(current,req.body);
      await stageAutomaticRefund(current,session);
      await current.save({session});
      return current;
    });
    if(updated.refund==='requesting')await dispatchAutomaticRefund(updated);
    const safe=await owned(req);
    res.json({destination:safe.codRefundDestination,refund:safe.refund,payment:safe.payment});
  });
  const manage=permit('admin','staff');
  app.get('/api/admin/orders',signed,manage,async(req,res)=>{const filter=orderSearch(req.query.q);if(!filter)fail(400,'Enter the full order ID or eight-character order reference.');res.json(await withOrderImages(await Order.find(filter).sort({createdAt:-1}).limit(150)));});
  app.get('/api/admin/orders/:id',signed,manage,async(req,res)=>{
    const order=await Order.findById(id(req.params.id));if(!order)fail(404,'Order not found.');res.json(await withOrderImages(order));
  });
  app.get('/api/admin/orders/:id/receipt',signed,manage,async(req,res)=>{
    const order=await Order.findById(id(req.params.id));if(!order)fail(404,'Order not found.');await receipt(order,res);
  });
  app.post('/api/admin/orders/:id/manual-destination',signed,permit('admin'),async(req,res)=>{
    if(!refundStorageEnabled())fail(503,'Secure refund storage is not configured.');
    if(req.body?.confirm!==true)fail(400,'Confirm manual refund preparation.');
    await rate('manual-refund:'+req.user._id,12);
    const order=await Order.findOneAndUpdate({_id:id(req.params.id),method:'cod',payment:'paid',$or:[{returns:'received'},{fulfillment:'cancelled'}],refund:'none',codPayoutKey:null,codRefundSecret:{$exists:true}},{$set:{codManualLockedAt:new Date()}},{returnDocument:'after'}).select('+codRefundSecret');
    if(!order)fail(409,'No eligible refund destination is available.');
    await Audit.create({actor:req.user._id,type:'manual_refund_destination_access',entity:order._id});
    res.json({destination:openDestination(order.codRefundSecret,order._id)});
  });
  app.patch('/api/admin/orders/:id',signed,manage,async(req,res)=>{
    const orderId=id(req.params.id),input=req.body||{},action=input.action,note=optional(input.note,'Note',400);
    const before=action==='refund'?await Order.findById(orderId):null;
    const verifiedRefund=before?.method==='razorpay'&&req.user.role==='admin'&&before.payment==='paid'&&(before.fulfillment==='cancelled'||before.returns==='received')&&input.reference?await verifyRazorpayRefund(before,text(input.reference,'Razorpay refund ID',120)):null;
    const saved=await txn(async session=>{
      const order=await Order.findById(orderId).select('+codRefundSecret').session(session);
      if(!order)fail(404,'Order not found.');
      if(action==='processing'&&order.fulfillment==='confirmed'&&order.cancellation?.state!=='pending'){order.fulfillment='processing';await notice(order,'order_processing',session);}
      else if(action==='shipped'&&order.fulfillment==='processing'&&order.cancellation?.state!=='pending'){
        let url=optional(input.url,'Tracking URL',500);
        if(url){try{const link=new URL(url);if(link.protocol!=='https:'||link.username||link.password)throw Error();url=link.href;}catch{fail(400,'Enter an HTTPS tracking URL.');}}
        order.tracking={carrier:text(input.carrier,'Courier',80),number:text(input.number,'Tracking number',100),url};
        order.fulfillment='shipped';await notice(order,'order_shipped',session);
      }else if(action==='delivered'&&order.fulfillment==='shipped'){
        order.fulfillment='delivered';order.deliveredAt=new Date();await notice(order,'order_delivered',session);
      }else if(action==='collect_cod'&&order.method==='cod'&&order.payment==='due'&&order.fulfillment==='delivered'){
        order.payment='paid';order.paidAt=new Date();order.paymentDetails={type:'cash'};await notice(order,'payment_received',session);
      }else if(['accept_cancel','reject_cancel'].includes(action)&&order.cancellation?.state==='pending'){
        order.cancellation={...order.cancellation,state:action==='accept_cancel'?'approved':'rejected',note};
        if(action==='accept_cancel'){await releaseStock(order,session);order.fulfillment='cancelled';if(order.payment==='due')order.payment='cancelled';await notice(order,'order_cancelled',session);await stageAutomaticRefund(order,session);}
        else await notice(order,'cancellation_declined',session);
      }else if(['approve_return','reject_return'].includes(action)&&order.returns==='requested'){
        order.returns=action==='approve_return'?'approved':'rejected';order.returnCase={...order.returnCase,note};await notice(order,action,session);
      }else if(action==='receive_return'&&order.returns==='approved'){
        order.returns='received';if(input.restock===true)await releaseStock(order,session);await notice(order,'return_received',session);if(order.method==='cod')await stageAutomaticRefund(order,session);
      }else if(action==='refund'&&req.user.role==='admin'&&order.payment==='paid'&&(order.fulfillment==='cancelled'||order.returns==='received')){
        if(order.method==='cod'&&input.payout==='auto'){
          if(!codPayoutEnabled()||!order.codRefundDestination)fail(409,'Automatic COD refund requires a configured payout account and customer refund destination.');
          if(order.refund!=='none'||order.codPayoutKey||order.codManualLockedAt)fail(409,'A COD payout has already been authorized. Reconcile it before any further payment.');
          if(order.amounts.total<100)fail(400,'Automatic COD payout requires at least ₹1.');
          order.refund='requesting';order.refundAttemptedAt=new Date();order.codPayoutKey=randomUUID();order.codPayoutSource=payoutSourceHash();order.codPayoutCheckedAt=new Date();
          await notice(order,'refund_requested',session);
        }else if(order.method==='cod'){
          if(order.codPayoutKey||order.refund!=='none')fail(409,'A payout was already attempted. Reconcile with the provider before any manual transfer.');
          order.returnCase={...order.returnCase,refundReference:text(input.reference,'Confirmed transfer reference',120)};
          order.payment='refunded';order.refund='succeeded';order.refundUpdated=new Date();await Order.updateOne({_id:order._id},{$unset:{codRefundSecret:1}},{session});await notice(order,'refund_confirmed',session);
        }else if(order.method==='razorpay'&&verifiedRefund){
          if(verifiedRefund.payment_id!==order.razorpayPayment)fail(409,'Verify the completed Razorpay refund first.');
          order.refundId=verifiedRefund.id;order.payment='refunded';order.refund='succeeded';order.refundUpdated=new Date();await notice(order,'refund_confirmed',session);
        }else if(['none','failed','canceled'].includes(order.refund)){
          order.refund='requesting';order.refundId=null;order.refundAttempt=(order.refundAttempt||0)+1;order.refundAttemptedAt=new Date();
        }else if(order.refund!=='requesting')fail(409,'A refund is already in progress.');
      }else fail(409,'That transition is unavailable.');
      order.timeline.push(event(action,String(req.user._id),note));
      await Audit.create([{actor:req.user._id,type:'order_'+action,entity:order._id,detail:{note}}],{session});
      await order.save({session});return order;
    });
    if(['accept_cancel','receive_return'].includes(action)&&saved.refund==='requesting')await dispatchAutomaticRefund(saved);
    if(action==='refund'&&saved.method==='cod'&&input.payout==='auto')await reconcileCodPayout(saved._id,{create:true});
    if(action==='refund'&&saved.method==='stripe')await issueRefund(saved);
    if(action==='refund'&&saved.method==='razorpay'&&saved.payment==='paid')await refundRazorpay(saved);
    res.json(await Order.findById(orderId));
  });
}
// Poll both active and expired checkouts, even if the customer closes their browser.
export const paymentPollSelector=(method,now)=>({method,payment:'awaiting',$or:[{nextPaymentCheckAt:null},{nextPaymentCheckAt:{$lte:now}}]});
async function pollOrders(method,handler){
  const now=new Date(), selector=paymentPollSelector(method,now);
  const candidates=await Order.find(selector).sort({nextPaymentCheckAt:1,createdAt:1}).limit(8).select('_id').lean();
  await Promise.all(candidates.map(async ({_id})=>{
    const order=await Order.findOneAndUpdate({_id,...selector},{$set:{nextPaymentCheckAt:new Date(Date.now()+30000)}},{returnDocument:'after'});
    if(!order)return;
    try{await handler(order);}catch(err){console.error(method+' payment reconciliation',err.type||err.name);}
  }));
}
async function checkStripe(order){
  if(order.stripeSession)return applySession(await stripe.checkout.sessions.retrieve(order.stripeSession));
  if(Date.now()<+order.expiresAt)return;
  if(order.stripeAttemptedAt){
    // Recover a session if the create response was lost. Search only the fixed
    // creation window; if Stripe cannot be queried, keep the reservation pending.
    const created={gte:Math.floor(+order.createdAt/1000)-60,lte:Math.floor(+order.expiresAt/1000)+60};
    const matching=[];
    for await(const checkout of stripe.checkout.sessions.list({created,limit:100})){
      if(checkout.metadata?.orderId===String(order._id))matching.push(checkout);
    }
    if(matching.length>1)fail(409,'Multiple Stripe references. Contact support.');
    if(matching.length){
      await Order.updateOne({_id:order._id,payment:'awaiting',stripeSession:null},{$set:{stripeSession:matching[0].id}});
      return applySession(matching[0]);
    }
    // A timed-out create may still be settling; wait before releasing.
    if(Date.now()<+order.expiresAt+120000)return;
  }
  await txn(async session=>{
    const pending=await Order.findOne({_id:order._id,stripeSession:null,payment:'awaiting',expiresAt:{$lte:new Date()},stripeAttemptedAt:order.stripeAttemptedAt||null}).session(session);
    if(!pending)return;
    await releaseStock(pending,session);pending.payment='expired';pending.fulfillment='cancelled';
    pending.timeline.push(event('checkout_expired','system'));await pending.save({session});await notice(pending,'checkout_expired',session);
  });
}
export async function reconcile() {
  await Promise.all([razorpayEnabled?pollOrders('razorpay',order=>refreshRazorpay(order,releaseStock)):null,stripe?pollOrders('stripe',checkStripe):null]);
  if(razorpayEnabled)for(const order of await Order.find({method:'razorpay',payment:'paid',refund:{$in:['requesting','pending']}}).sort({refundUpdated:1}).limit(8)){try{await refundRazorpay(order);}catch(err){console.error('Razorpay refund reconciliation',err.name);}}
  if(codPayoutEnabled())for(const order of await Order.find({method:'cod',codPayoutKey:{$exists:true},$or:[{refund:{$in:['requesting','pending']}},{refund:'succeeded',codPayoutFinalAt:{$gte:new Date(Date.now()-7*86400000)}}],codPayoutCheckedAt:{$lte:new Date(Date.now()-30000)}}).sort({codPayoutCheckedAt:1}).limit(8)){
    await Order.updateOne({_id:order._id},{$set:{codPayoutCheckedAt:new Date()}});
    try{await reconcileCodPayout(order._id,{create:true});}catch(err){console.error('COD payout reconciliation',err.name);}
  }
  if(!stripe)return;
  for(const order of await Order.find({method:'stripe',refund:{$in:['requesting','pending','requires_action']}}).limit(25)){
    try{if(order.refundId)await applyRefund(await stripe.refunds.retrieve(order.refundId));else await issueRefund(order);}
    catch(err){console.error('Refund reconciliation',err.type||err.name);}
  }
}
