import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import {once} from 'node:events';
test('payments can be configured without signing secrets; unsigned webhook routes remain disabled',async()=>{
  Object.assign(process.env,{STRIPE_SECRET_KEY:'sk_test_mock',STRIPE_WEBHOOK_SECRET:'',RAZORPAY_KEY_ID:'rzp_test_mock',RAZORPAY_KEY_SECRET:'mock_secret',RAZORPAY_WEBHOOK_SECRET:''});
  const {razorpayEnabled}=await import('../server/razorpay.js');
  const {stripeWebhook}=await import('../server/orders.js');
  assert.equal(razorpayEnabled,true);
  const app=express();stripeWebhook(app);
  app.use((err,req,res,next)=>res.status(err.status||500).json({error:err.message}));
  const server=app.listen(0,'127.0.0.1');await once(server,'listening');
  try{
    for(const method of ['stripe','razorpay']){
      const result=await fetch('http://127.0.0.1:'+server.address().port+'/api/webhooks/'+method,{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});
      assert.equal(result.status,404);
    }
  }finally{await new Promise(resolve=>server.close(resolve));}
});
