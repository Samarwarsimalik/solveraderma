import {Consultation,ConsultationSettings,Outbox} from './models.js';
import {signed,permit} from './accounts.js';
import {email,fail,id,integer,origin,phoneNumber,rate,text,txn,image,list,optional} from './core.js';
import {razorpayEnabled,razorpayApi} from './razorpay.js';

const DEFAULT_FEE=70000;
const config=async()=>({fee:(await ConsultationSettings.findOne({key:'consultation'}).lean())?.fee??DEFAULT_FEE,onlinePayment:razorpayEnabled});
const ref=row=>'sd-consult-'+row._id;
const publicRow=row=>({id:row._id,name:row.name,email:row.email,phone:row.phone,date:row.date,slot:row.slot,fee:row.fee,payment:row.payment,status:row.status,createdAt:row.createdAt,paidAt:row.paidAt,reference:row.razorpayPayment||'',expiresAt:row.expiresAt});
const today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
export function bookingDetails(b){
  const name=text(b.name,'Name',80),mail=email(b.email),phone=phoneNumber(b.phone);
  const date=text(b.date,'Preferred date',10,10);
  const parsed=new Date(date+'T00:00:00Z');
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(+parsed)||parsed.toISOString().slice(0,10)!==date||date<today()||+parsed>Date.now()+90*86400000)fail(400,'Choose a valid appointment date within the next 90 days.');
  const slot=text(b.slot,'Preferred time',5,5);
  if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(slot))fail(400,'Choose a valid preferred appointment time.');
  if(+new Date(date+'T'+slot+':00+05:30')<=Date.now())fail(400,'Choose an appointment time in the future (IST).');
  return {name,email:mail,phone,date,slot};
}
export function verifyConsultationPayment(row,link,payment){
  return link.reference_id===ref(row)&&link.currency==='INR'&&link.amount===row.fee&&link.amount_paid===row.fee&&link.accept_partial===false&&link.status==='paid'&&link.payments?.length===1&&payment?.status==='captured'&&payment.amount===row.fee&&payment.currency==='INR'&&payment.id===link.payments?.[0]?.payment_id&&(!row.razorpayLink||link.id===row.razorpayLink);
}
async function findLink(row){
  if(row.razorpayLink)return razorpayApi('/payment_links/'+encodeURIComponent(row.razorpayLink));
  const result=await razorpayApi('/payment_links?reference_id='+encodeURIComponent(ref(row)));
  const found=(result.payment_links||[]).filter(l=>l.reference_id===ref(row));
  if(found.length>1)fail(409,'Multiple payment references. Contact support.');
  return found.length?razorpayApi('/payment_links/'+found[0].id):null;
}
async function queueEmail(row,event,session){
  const confirmed=event==='confirmed',subject=confirmed?'Your SolveraDerma consultation is confirmed':'SolveraDerma consultation — payment received';
  const amount=new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR'}).format(row.fee/100);
  const reference=String(row._id).slice(-8).toUpperCase();
  const message=confirmed?'Your consultation appointment has been confirmed. Our team will contact you with the consultation details.':'Your payment has been verified and your appointment request is received. Your preferred date and time are subject to confirmation by our team.';
  const content='Hello '+row.name+',\n\n'+message+'\n\nReference: #'+reference+'\n'+(confirmed?'Confirmed date: ':'Preferred date: ')+row.date+'\nTime (IST, 24-hour): '+row.slot+'\nFee paid: '+amount+'\nPayment reference: '+row.razorpayPayment+'\n\nView your booking: '+origin+'/consultation';
  await Outbox.updateOne({key:'consultation:'+row._id+':'+event},{$setOnInsert:{to:row.email,subject,text:content,template:'consultation',data:{id:String(row._id),event},attempts:0,nextAt:new Date()}},{upsert:true,session});
}
async function sync(row,link){
  if(!link)return row;
  if(!/^plink_[A-Za-z0-9]+$/.test(link.id)||link.reference_id!==ref(row)||link.currency!=='INR'||link.amount!==row.fee||link.accept_partial!==false||(row.razorpayLink&&row.razorpayLink!==link.id))fail(409,'Consultation payment reference mismatch.');
  const patch={razorpayLink:link.id};
  if(link.status==='paid'){
    if(link.payments?.length!==1||!/^pay_[A-Za-z0-9]+$/.test(link.payments[0].payment_id))fail(409,'Payment capture is not yet verified.');
    const payment=await razorpayApi('/payments/'+link.payments[0].payment_id);
    if(!verifyConsultationPayment(row,link,payment))fail(409,'Payment capture is not yet verified.');
    Object.assign(patch,{payment:'paid',razorpayPayment:payment.id,paidAt:new Date()});
  }else if(['expired','cancelled'].includes(link.status)&&link.amount_paid===0)patch.payment=link.status;
  // Only awaiting records can transition from a gateway response; never downgrade a paid record.
  await txn(async session=>{
    const updated=await Consultation.findOneAndUpdate({_id:row._id,payment:'awaiting'},{$set:patch},{returnDocument:'after',session});
    if(updated&&patch.payment==='paid')await queueEmail(updated,'paid',session);
  });
  return Consultation.findById(row._id);
}
async function open(row){
  if(row.payment!=='awaiting')return {booking:publicRow(row)};
  let link=await findLink(row);
  if(!link&&Date.now()<+row.expiresAt-60000){
    // A reference is unique per booking; on an uncertain create, look it up rather than creating a different payment.
    try{link=await razorpayApi('/payment_links','POST',{amount:row.fee,currency:'INR',accept_partial:false,reference_id:ref(row),expire_by:Math.floor(+row.expiresAt/1000),description:'SolveraDerma doctor consultation',customer:{name:row.name,email:row.email,contact:row.phone},notify:{sms:false,email:false},reminder_enable:false,callback_url:origin+'/consultation?booking='+row._id,callback_method:'get'});}
    catch(e){link=await findLink(row);if(!link)throw e;}
  }
  if(!link)return {booking:publicRow(await refresh(row))};
  const fresh=await sync(row,link);
  if(fresh.payment==='awaiting'&&link.status==='created'){
    const url=new URL(link.short_url);
    if(url.protocol!=='https:'||!['rzp.io','rzp.in','razorpay.com'].some(d=>url.hostname===d||url.hostname.endsWith('.'+d)))fail(502,'Invalid payment link.');
    return {booking:publicRow(fresh),url:url.href};
  }
  return {booking:publicRow(fresh)};
}
async function refresh(row){
  if(row.payment!=='awaiting'||!razorpayEnabled)return row;
  const link=await findLink(row);
  if(link)return sync(row,link);
  if(Date.now()>+row.expiresAt+120000){
    await Consultation.updateOne({_id:row._id,payment:'awaiting',razorpayLink:null},{$set:{payment:'expired'}});
    return Consultation.findById(row._id);
  }
  return row;
}
export async function reconcileConsultations(){
  if(!razorpayEnabled)return;
  const rows=await Consultation.find({payment:'awaiting',nextCheck:{$lte:new Date()}}).sort({nextCheck:1}).limit(5);
  await Promise.all(rows.map(async row=>{
    await Consultation.updateOne({_id:row._id},{$set:{nextCheck:new Date(Date.now()+60000)}});
    try{await refresh(row);}catch(e){console.error('Consultation payment reconciliation:',e.name);}
  }));
}
export function consultationRoutes(app){
  app.get('/api/consultation/config',async(req,res)=>res.json(await config()));
  app.get('/api/consultation/bookings',signed,async(req,res)=>res.json((await Consultation.find({user:req.user._id}).sort({createdAt:-1}).limit(100)).map(publicRow)));
  app.post('/api/consultation/bookings',signed,async(req,res)=>{
    await rate('consultation-create:'+req.user._id,10,60);
    if(!razorpayEnabled)fail(503,'Online consultation payment is currently unavailable.');
    const b=req.body||{},details=bookingDetails(b);
    const requestId=text(b.requestId,'Request ID',36,36);
    if(!/^[a-f0-9-]{36}$/i.test(requestId))fail(400,'Invalid request ID.');
    const fee=(await config()).fee;
    const found=await Consultation.findOne({user:req.user._id,requestId});
    if(found)return res.json({booking:publicRow(found)});
    if(b.fee!==fee)fail(409,'The consultation fee has changed. Review the current fee and try again.');
    const row=await Consultation.findOneAndUpdate({user:req.user._id,requestId},{$setOnInsert:{...details,fee,payment:'awaiting',status:'requested',expiresAt:new Date(Date.now()+30*60000),nextCheck:new Date()}},{upsert:true,returnDocument:'after'});
    res.status(201).json({booking:publicRow(row)});
  });
  const owned=async req=>{const row=await Consultation.findOne({_id:id(req.params.id),user:req.user._id});if(!row)fail(404,'Booking not found.');return row;};
  app.post('/api/consultation/bookings/:id/pay',signed,async(req,res)=>{await rate('consultation-pay:'+req.user._id,20,60);res.json(await open(await owned(req)));});
  app.post('/api/consultation/bookings/:id/refresh',signed,async(req,res)=>{await rate('consultation-refresh:'+req.user._id,60,60);res.json(publicRow(await refresh(await owned(req))));});
  app.get('/api/admin/consultations',signed,permit('admin','staff'),async(req,res)=>res.json({...(await config()),doctors:(await ConsultationSettings.findOne({key:'consultation'}).lean())?.doctors||[],bookings:(await Consultation.find().sort({createdAt:-1}).limit(200)).map(publicRow)}));
  app.patch('/api/admin/consultations/doctors',signed,permit('admin'),async(req,res)=>{
    const doctors=list(req.body?.doctors,'Doctor profiles',50).map(d=>({
      name:text(d.name,'Doctor name',120),degree:optional(d.degree,'Degree',250),specialization:optional(d.specialization,'Specialization',200),experience:optional(d.experience,'Experience',100),
      registration:optional(d.registration,'Registration number',100),description:optional(d.description,'Description',4000),photo:image(d.photo)
    }));
    await ConsultationSettings.findOneAndUpdate({key:'consultation'},{$set:{doctors},$setOnInsert:{fee:DEFAULT_FEE}},{upsert:true});
    res.json({doctors});
  });
  app.patch('/api/admin/consultations/settings',signed,permit('admin'),async(req,res)=>{
    const fee=integer(req.body?.fee,'Consultation fee (paise)',100,10000000);
    await ConsultationSettings.findOneAndUpdate({key:'consultation'},{$set:{fee}},{upsert:true,returnDocument:'after'});
    res.json(await config());
  });
  app.patch('/api/admin/consultations/:id',signed,permit('admin','staff'),async(req,res)=>{
    const status=req.body?.status;if(!['requested','confirmed','completed'].includes(status))fail(400,'Invalid appointment status.');
    const row=await txn(async session=>{
      const updated=await Consultation.findOneAndUpdate({_id:id(req.params.id),payment:'paid'},{$set:{status}},{returnDocument:'after',session});
      if(!updated)fail(409,'Only verified paid appointments can be updated.');
      if(status==='confirmed')await queueEmail(updated,'confirmed',session);
      return updated;
    });
    res.json(publicRow(row));
  });
  app.post('/api/admin/consultations/:id/refresh',signed,permit('admin','staff'),async(req,res)=>{
    const row=await Consultation.findById(id(req.params.id));if(!row)fail(404,'Booking not found.');
    res.json(publicRow(await refresh(row)));
  });
}
