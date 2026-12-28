import test from 'node:test';
import assert from 'node:assert/strict';
import {bookingDetails,verifyConsultationPayment} from '../server/consultations.js';
const valid={name:'Test Customer',email:'test@example.com',phone:'9876543210',date:new Date(Date.now()+86400000).toISOString().slice(0,10),slot:'11:30'};
test('consultation validates date, time and contact details',()=>{
  assert.equal(bookingDetails(valid).phone,'+919876543210');
  for(const input of [{date:'2020-01-01'},{date:'2026-02-30'},{slot:'midnight'},{slot:'25:00'},{phone:'123'}])assert.throws(()=>bookingDetails({...valid,...input}),e=>e.status===400);
});
test('only verified captured full INR payment for the matching consultation is accepted',()=>{
  const row={_id:'0123456789abcdef01234567',fee:70000,razorpayLink:'plink_abc'};
  const link={id:'plink_abc',reference_id:'sd-consult-'+row._id,currency:'INR',amount:70000,amount_paid:70000,accept_partial:false,status:'paid',payments:[{payment_id:'pay_abc'}]};
  const payment={id:'pay_abc',status:'captured',amount:70000,currency:'INR'};
  assert.equal(verifyConsultationPayment(row,link,payment),true);
  for(const altered of [{amount:69900},{amount_paid:69900},{reference_id:'sd-consult-other'},{status:'created'},{id:'plink_other'},{accept_partial:true}])assert.equal(verifyConsultationPayment(row,{...link,...altered},payment),false);
  assert.equal(verifyConsultationPayment(row,link,{...payment,status:'authorized'}),false);
});
test('consultation email includes a booking link and escapes content',async()=>{
  const {renderEmail}=await import('../server/emailTemplates.js');
  const html=renderEmail('Appointment confirmed','Fee paid: ₹700\nTime: 11:30 IST\n<test>','consultation',{id:'0123456789abcdef01234567'});
  assert.match(html,/11:30 IST/);assert.match(html,/consultation\?booking=0123456789abcdef01234567/);assert.match(html,/&lt;test&gt;/);
});
