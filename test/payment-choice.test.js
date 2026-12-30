import test from 'node:test';
import assert from 'node:assert/strict';
import {paymentChoices,paymentLabel,uniqueFaqs} from '../shared/commerce.js';
import {razorpayDetails,stripeDetails,razorpayPrefill,razorpayCheckoutOptions,razorpayPaymentMode,verifiedRazorpayAmounts} from '../server/payment-details.js';
test('all checkout options visible and availability independent',()=>{
 const rows=paymentChoices({total:10000,cod:true},{stripe:true,razorpay:true});
 assert.deepEqual(rows.map(r=>r.id),['razorpay','cod']);
 assert(rows.every(r=>r.enabled));
 const onlyRazorpay=paymentChoices({total:10000,cod:false},{razorpay:true});
 assert.equal(onlyRazorpay[0].gateway,'razorpay');assert.equal(onlyRazorpay[0].enabled,true);
 assert.equal(onlyRazorpay[1].enabled,false);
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

test('New hosted checkout has no method restriction and supports dashboard or explicit offers',()=>{
 assert.equal(razorpayCheckoutOptions(),undefined);
 assert.deepEqual(razorpayCheckoutOptions('offer_abc, offer_def offer_abc'),{order:{offers:['offer_abc','offer_def']}});
 assert.throws(()=>razorpayCheckoutOptions('invalid'));
 assert.deepEqual(paymentChoices({total:100,cod:true},{stripe:true}).filter(x=>x.enabled).map(x=>x.id),['cod']);
});
test('Full and discounted captured Razorpay payments reconcile the actual refundable amount',()=>{
 const order={amounts:{total:10000,discount:1000}};
 const link={status:'paid',accept_partial:false,amount_paid:9000,order_id:'order_123'};
 const payment={status:'captured',currency:'INR',amount:9000,order_id:'order_123'};
 const discounted=verifiedRazorpayAmounts(order,link,payment);
 assert.deepEqual(discounted,{total:9000,discount:2000,razorpayOfferDiscount:1000});
 assert.deepEqual(verifiedRazorpayAmounts({amounts:discounted},link,payment),discounted);
 assert.equal(verifiedRazorpayAmounts(order,{...link,status:'created'},payment),null);
 assert.equal(verifiedRazorpayAmounts(order,{...link,accept_partial:true},payment),null);
 assert.equal(verifiedRazorpayAmounts(order,link,{...payment,order_id:'order_other'}),null);
 assert.equal(verifiedRazorpayAmounts(order,link,{...payment,currency:'USD'}),null);
 assert.equal(verifiedRazorpayAmounts(order,{...link,amount_paid:10000},{...payment,amount:10000}).total,10000);
});

test('fast UPI remains compatible with standard payment links and configured offers',()=>{
 const android={requested:true,userAgent:'Mozilla Android 15 Mobile',keyId:'rzp_live_example',total:50000};
 assert.equal(razorpayPaymentMode(android),'direct_upi');
 assert.equal(razorpayPaymentMode({...android,requested:false}),'standard');
 assert.equal(razorpayPaymentMode({...android,userAgent:'iPhone'}),'upi_first');
 assert.equal(razorpayPaymentMode({...android,keyId:'rzp_test_example'}),'upi_first');
 assert.equal(razorpayPaymentMode({...android,offerIds:'offer_abc'}),'upi_first');
 assert.equal(razorpayPaymentMode({...android,total:50}),'upi_first');
 assert.equal(razorpayPaymentMode({...android,userAgent:'Windows'}),'standard');
 assert.equal(razorpayPaymentMode({...android,enabled:false}),'standard');
 const options=razorpayCheckoutOptions('offer_abc',true);
 assert.deepEqual(options.order.offers,['offer_abc']);
 assert.deepEqual(options.checkout.config.display.blocks.upi_fast.instruments,[{method:'upi'}]);
 assert.equal(options.checkout.config.display.preferences.show_default_blocks,true);
});
