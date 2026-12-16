import test from 'node:test';
import assert from 'node:assert/strict';
import {paymentChoices,paymentLabel,uniqueFaqs} from '../shared/commerce.js';
import {razorpayDetails,stripeDetails,razorpayPrefill} from '../server/payment-details.js';
test('all checkout options visible and availability independent',()=>{
 const rows=paymentChoices({total:10000,cod:true},{stripe:true,razorpay:true});
 assert.deepEqual(rows.map(r=>r.id),['card','upi','gpay','paytm','cod']);
 assert(rows.every(r=>r.enabled));
 const onlyRazorpay=paymentChoices({total:10000,cod:false},{razorpay:true});
 assert.equal(onlyRazorpay[0].gateway,'razorpay');assert.equal(onlyRazorpay[0].enabled,true);
 assert.equal(onlyRazorpay[4].enabled,false);
 const onlyCOD=paymentChoices({total:10000,cod:true},{});
 assert.deepEqual(onlyCOD.filter(r=>r.enabled).map(r=>r.id),['cod']);
 assert.equal(paymentChoices({total:0,cod:true},{stripe:true,razorpay:true}).filter(r=>r.enabled).length,1);
});
test('selected GPay does not masquerade as verified Google Pay',()=>{
 const actual=razorpayDetails({method:'upi',vpa:'private@okaxis'});
 assert.deepEqual(actual,{type:'upi'});
 assert.equal(paymentLabel({method:'razorpay',payment:'paid',paymentChoice:'gpay',paymentDetails:actual}),'UPI');
 assert.equal(paymentLabel({method:'razorpay',payment:'paid',paymentChoice:'gpay'}),'Online payment (method not recorded)');
 assert.deepEqual(razorpayPrefill('gpay'),{checkout:{prefill:{method:'upi'}}});
 assert.equal(paymentLabel({method:'razorpay',payment:'paid',paymentDetails:razorpayDetails({method:'wallet',wallet:'paytm'})}),'Paytm · Wallet');
});
test('Stripe records verified card wallet details and excludes private data',()=>{
 const checkout={payment_intent:'pi_test',currency:'inr',amount_total:1000};
 const intent={id:'pi_test',currency:'inr',amount_received:1000,status:'succeeded',latest_charge:{paid:true,payment_method_details:{type:'card',card:{brand:'visa',wallet:{type:'google_pay'},last4:'1234'}}}};
 assert.deepEqual(stripeDetails(intent,checkout),{type:'card',app:'google_pay',network:'visa'});
 assert.deepEqual(stripeDetails({...intent,id:'wrong'},checkout),{type:'card'});
});
test('FAQ questions deduplicate punctuation, capitalization and spacing',()=>{
 const rows=uniqueFaqs([{question:'How to return?',answer:'First'},{question:'  HOW  TO RETURN ',answer:'Second'},{question:'Shipping?',answer:'Third'}]);
 assert.deepEqual(rows.map(r=>r.answer),['First','Third']);
});
