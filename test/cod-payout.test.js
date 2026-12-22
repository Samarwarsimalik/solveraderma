import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {address} from '../server/core.js';
import {automaticRefundKind} from '../server/orders.js';
import {codVerificationMode,codVerificationAvailable} from '../server/cod.js';
import {normalizeDestination,maskDestination,sealDestination,openDestination,payoutBody,validatePayout} from '../server/cod-payout.js';
const order={_id:'abcdef012345678901234567',user:'abcdef012345678901234568',email:'test@example.com',address:{phone:'+919876543210'},amounts:{total:150000}};
test('COD works with verified account and no SMS credentials; strict modes require configured provider',()=>{
 assert.equal(codVerificationMode({},false),'account');
 assert(codVerificationAvailable('account',{},false));
 assert(!codVerificationAvailable('sms',{},false));
 assert(!codVerificationAvailable('email',{},false));
 assert.equal(codVerificationMode({COD_VERIFICATION_MODE:'email'},false),'email');
 assert.throws(()=>codVerificationMode({COD_VERIFICATION_MODE:'invalid'},false));
});
test('Indian mobile numbers normalize for COD',()=>{
 const a={name:'Test',phone:'98765 43210',house:'1',street:'Road',postal:'226001',city:'Lucknow',region:'UP'};
 assert.equal(address(a).phone,'+919876543210');
 assert.equal(address({...a,phone:'919876543210'}).phone,'+919876543210');
 assert.throws(()=>address({...a,phone:'12345'}));
});
test('COD destination must match confirmation and ciphertext is order-bound',()=>{
 const d=normalizeDestination({type:'bank',name:'Test',account:'12345678901234',confirmAccount:'12345678901234',ifsc:'HDFC0001234'});
 assert.equal(maskDestination(d).masked,'•••• 1234');
 const key=randomBytes(32),encrypted=sealDestination(d,order._id,key);
 assert(!encrypted.includes(d.account));assert.deepEqual(openDestination(encrypted,order._id,key),d);
 assert.throws(()=>openDestination(encrypted,'different-order',key));
 assert.throws(()=>openDestination(encrypted,order._id,randomBytes(32)));
 assert.throws(()=>normalizeDestination({type:'bank',name:'Test',account:'123456',confirmAccount:'654321',ifsc:'HDFC0001234'}));
 assert.throws(()=>normalizeDestination({type:'upi',name:'Test',vpa:'test@bank',confirmVpa:'different@bank'}));
});
test('payout request uses server order total and source account, and verifies provider result',()=>{
 const d=normalizeDestination({type:'upi',name:'Test',vpa:'test@bank',confirmVpa:'test@bank'});
 const data=payoutBody(order,d,'merchant-source');
 assert.equal(data.account_number,'merchant-source');assert.equal(data.amount,150000);assert.equal(data.mode,'UPI');assert.equal(data.fund_account.vpa.address,'test@bank');assert.equal(data.reference_id,order._id);
 const result={id:'pout_abc123',entity:'payout',amount:150000,currency:'INR',reference_id:order._id,purpose:'refund',status:'processing'};
 assert.equal(validatePayout(order,result),'pending');
 assert.equal(validatePayout(order,{...result,status:'processed'}),'succeeded');
 assert.equal(validatePayout(order,{...result,status:'reversed'}),'failed');
 assert.throws(()=>validatePayout(order,{...result,amount:1}));
 assert.throws(()=>validatePayout(order,{...result,reference_id:'wrong'}));
});

test('automatic refund choice never redirects a gateway refund or pays an unpaid order',()=>{
 const providers={razorpay:true,stripe:true,cod:true};
 const paid={payment:'paid',fulfillment:'cancelled',refund:'none',amounts:{total:59900},returns:'none'};
 assert.equal(automaticRefundKind({...paid,method:'razorpay',razorpayPayment:'pay_verified',codRefundDestination:{masked:'a***@upi'},codRefundSecret:'encrypted'},providers),'razorpay');
 assert.equal(automaticRefundKind({...paid,method:'stripe',stripeIntent:'pi_verified'},providers),'stripe');
 assert.equal(automaticRefundKind({...paid,method:'razorpay'},providers),null);
 for(const fulfillment of ['confirmed','processing','shipped','delivered'])assert.equal(automaticRefundKind({...paid,method:'razorpay',razorpayPayment:'pay_verified',fulfillment},providers),null);
 const cod={...paid,method:'cod',codRefundDestination:{masked:'a***@upi'},codRefundSecret:'encrypted'};
 assert.equal(automaticRefundKind(cod,providers),'cod');
 assert.equal(automaticRefundKind({...cod,fulfillment:'delivered',returns:'received'},providers),'cod');
 for(const patch of [{payment:'due'},{refund:'requesting'},{refund:'succeeded'},{codPayoutKey:'existing-payout'},{codManualLockedAt:new Date()},{codRefundSecret:null},{fulfillment:'processing'},{fulfillment:'delivered',returns:'approved'},{amounts:{total:99}}]){
   assert.equal(automaticRefundKind({...cod,...patch},providers),null);
 }
 assert.equal(automaticRefundKind(cod,{...providers,cod:false}),null);
});
