import test from 'node:test';
import assert from 'node:assert/strict';
import {Writable} from 'node:stream';
import {once} from 'node:events';
import {phoneNumber,hasRealEmail,email} from '../server/core.js';
import {receipt} from '../server/orders.js';
test('phone login normalizes Indian local and country-coded phone, reserved placeholders are not deliverable',()=>{
  assert.equal(phoneNumber('9876543210'),'+919876543210');
  assert.equal(phoneNumber('+91 98765 43210'),'+919876543210');
  assert.equal(phoneNumber('919876543210'),'+919876543210');
  assert.throws(()=>phoneNumber('12345'));
  assert.equal(hasRealEmail('phone-test@account.invalid'),false);
  assert.throws(()=>email('phone-test@account.invalid'));
  assert.equal(hasRealEmail('test@example.com'),true);
});
test('invoice renders a PDF with local feature image and no database dependency for snapshotted items',async()=>{
  const parts=[];const res=new Writable({write(chunk,enc,cb){parts.push(chunk);cb();}});
  res.type=()=>res;res.attachment=()=>res;
  const done=once(res,'finish');
  await receipt({_id:'abcdef012345678901234567',createdAt:new Date(),method:'cod',payment:'due',fulfillment:'confirmed',address:{name:'Test Customer',phone:'+919876543210',house:'12',city:'Lucknow',postal:'226001'},amounts:{subtotal:19900,discount:0,shipping:1000,tax:0,total:20900},lines:[{title:'Sample serum',sku:'SER-30',option:'30 ml',price:19900,quantity:1,image:{src:'/images/collection.jpg'}}]},res);
  await done;const pdf=Buffer.concat(parts);assert.equal(pdf.subarray(0,4).toString(),'%PDF');assert(pdf.includes(Buffer.from('/Subtype /Image')));
});
