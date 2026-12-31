import test from 'node:test';
import assert from 'node:assert/strict';
import { rewardRules,earnedCoins,redemptionLimit,rewardState } from '../shared/rewards.js';
import {priceBreakdown} from '../server/orders.js';
import mongoose from 'mongoose';
import {User,Order} from '../server/models.js';

test('default earning examples, fractional rupees and merchandise only',()=>{
  const rules=rewardRules();
  assert.deepEqual([250,500,750,1000].map(n=>earnedCoins(n*100,rules.coinsPer100)),[25,50,75,100]);
  assert.equal(earnedCoins(49999,10),49);
  assert.equal(earnedCoins(-100,10),0);
});
test('redemption respects switch, threshold, minimum order, configurable conversion and positive payable',()=>{
  const rules=rewardRules();
  assert.equal(redemptionLimit(499,100000,rules),0);
  assert.equal(redemptionLimit(500,75000,rules),500);
  assert.equal(redemptionLimit(500,50000,rules),499);
  assert.equal(redemptionLimit(25,25000,rewardRules({minBalance:0})),25);
  assert.equal(redemptionLimit(500,75000,rewardRules({minOrder:1000})),0);
  assert.equal(redemptionLimit(500,75000,rewardRules({enabled:false})),0);
  assert.equal(redemptionLimit(500,75000,rewardRules({coinValue:2})),374);
});
test('coin discount stacks with coupon and affects shipping, tax and actual amount',()=>{
  const cfg={zones:[{name:'India',prefix:'',fee:500,freeAbove:50000,cod:true}],cod:true,taxBps:1800,
    coupons:[{code:'SAVE',type:'fixed',amount:10000,active:true}]};
  const quote=priceBreakdown([{price:75000,quantity:1}],cfg,'221001','SAVE',50000);
  assert.equal(quote.discount,60000);
  assert.equal(quote.rewardDiscount,50000);
  assert.equal(quote.shipping,500);
  assert.equal(quote.tax,2790);
  assert.equal(quote.total,18290);
});
test('pending reservation, capture, refund, late payment and COD transitions',()=>{
  const order={rewards:{redeemed:500,coinsPer100:10},amounts:{subtotal:75000,discount:50000},payment:'awaiting',fulfillment:'awaiting_payment',returns:'none'};
  assert.deepEqual(rewardState(order),{earned:0,redeemed:500,delta:-500});
  assert.deepEqual(rewardState({...order,payment:'due',fulfillment:'confirmed'}),{earned:0,redeemed:500,delta:-500});
  assert.deepEqual(rewardState({...order,payment:'paid',fulfillment:'confirmed'}),{earned:25,redeemed:500,delta:-475});
  assert.deepEqual(rewardState({...order,payment:'paid',amounts:{subtotal:75000,discount:55000}}),{earned:20,redeemed:500,delta:-480});
  for(const patch of [{payment:'expired'},{payment:'cancelled'},{payment:'paid',fulfillment:'cancelled'},{payment:'refunded'},{payment:'paid',returns:'received'}]){
    assert.deepEqual(rewardState({...order,...patch}),{earned:0,redeemed:0,delta:0});
  }
  assert.deepEqual(rewardState({payment:'paid'}),{earned:0,redeemed:0,delta:0});
});
test('replica set: wallet debit, credit, retry and reversal are atomic',{skip:!process.env.MONGO_TEST_URI,timeout:30000},async()=>{
  const url=new URL(process.env.MONGO_TEST_URI);
  url.pathname='/rewards_test_'+Date.now();
  await mongoose.connect(url.href);
  try{
    await Promise.all([User.init(),Order.init()]);
    const user=await User.create({email:'rewards@example.test',rewardBalance:500});
    const create=requestId=>mongoose.connection.transaction(async session=>{
      const [order]=await Order.create([{user:user._id,requestId,rewards:{redeemed:500,coinsPer100:10},amounts:{subtotal:75000,discount:50000},payment:'awaiting',fulfillment:'awaiting_payment',returns:'none'}],{session});
      return order._id;
    });
    const attempts=await Promise.allSettled([create('one'),create('two')]);
    assert.equal(attempts.filter(x=>x.status==='fulfilled').length,1);
    const orderId=attempts.find(x=>x.status==='fulfilled').value;
    const balance=async()=> (await User.findById(user._id)).rewardBalance;
    assert.equal(await balance(),0);
    const update=patch=>mongoose.connection.transaction(async session=>{
      const order=await Order.findById(orderId).session(session);
      Object.assign(order,patch);await order.save({session});
    });
    await update({payment:'paid',fulfillment:'confirmed'});assert.equal(await balance(),25);
    await update({payment:'paid',fulfillment:'confirmed'});assert.equal(await balance(),25);
    await update({fulfillment:'cancelled'});assert.equal(await balance(),500);
    await update({payment:'refunded'});assert.equal(await balance(),500);
  }finally{await mongoose.connection.dropDatabase();await mongoose.disconnect();}
});
