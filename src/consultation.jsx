import React,{useEffect,useRef,useState} from 'react';
import {Link,useSearchParams,useLocation} from 'react-router-dom';
import {Stethoscope,CalendarDays,ShieldCheck,ArrowUpRight,ArrowRight,Clock} from 'lucide-react';
import {request,money} from './api';
import {useStore} from './state';
import {Field,Heading,Load,Message,useLoad,Empty,Image} from './ui';

import {MediaPicker} from './editor';

const today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const maxDate=()=>new Date(Date.now()+90*86400000).toISOString().slice(0,10);
export function ConsultationBanner({editorial=false}={}){
  const {data}=useLoad('/consultation/config');
  if(editorial)return <section className="consultation-banner home-doctor-banner"><div className="home-doctor-visual"><img src="/images/consultation-editorial.png" alt="Illustrative portrait of a clinician in a skincare clinic" loading="lazy"/><small>Illustrative image</small></div><div className="home-doctor-copy"><p className="home-section-kicker">Doctor consultation</p><h2>Personalised skincare guidance by a dermatologist</h2><p>Book a consultation for guidance on your skin and hair concerns and a skincare routine suited to you.</p>{data&&<p className="home-consultation-fee">Consultation fee: <strong>{money(data.fee)}</strong></p>}<Link className="button" to="/consultation">Book consultation <ArrowRight size={18}/></Link></div></section>;
  return <section className="consultation-banner"><span className="consultation-icon"><Stethoscope size={32}/></span><div><h2>Doctor consultation</h2><p>Book a consultation for personalized skincare guidance.{data&&<> Consultation fee: <strong>{money(data.fee)}</strong>.</>}</p></div><Link className="button" to="/consultation">Book consultation <ArrowUpRight size={18}/></Link></section>;
}
export function ConsultationPage(){
  const {user,ready}=useStore(),config=useLoad('/consultation/config'),record=useLoad(user?'/consultation/bookings':null),[params]=useSearchParams(),location=useLocation();
  const [busy,setBusy]=useState(false),[feedback,setFeedback]=useState({}),requestId=useRef(null);
  const bookingId=params.get('booking');
  useEffect(()=>{if(!user||!bookingId)return;let active=true;request('/consultation/bookings/'+bookingId+'/refresh','POST').then(row=>{if(active){record.reload();setFeedback({note:row.payment==='paid'?'Payment verified. Our team will contact you to confirm your appointment.':'Payment is not yet verified. Use Refresh payment to check again.'});}}).catch(e=>{if(active)setFeedback({error:e.message});});return()=>{active=false;};},[user?.id,bookingId]);
  async function pay(id){
    const result=await request('/consultation/bookings/'+id+'/pay','POST');
    if(result.url){window.location.assign(result.url);return;}
    record.reload();setFeedback({note:result.booking.payment==='paid'?'Payment verified.':'Payment link is not available. Check your booking status.'});
  }
  async function submit(e){
    e.preventDefault();setBusy(true);setFeedback({});
    const form=e.currentTarget;
    try{
      if(!requestId.current)requestId.current=crypto.randomUUID();
      const {booking}=await request('/consultation/bookings','POST',{...Object.fromEntries(new FormData(form)),fee:config.data.fee,requestId:requestId.current});
      requestId.current=null;record.reload();await pay(booking.id);
    }catch(err){setFeedback({error:err.message});if(err.status===409){requestId.current=null;config.reload();}record.reload();}
    finally{setBusy(false);}
  }
  async function action(row,kind){
    setBusy(true);setFeedback({});
    try{if(kind==='pay')await pay(row.id);else{const fresh=await request('/consultation/bookings/'+row.id+'/refresh','POST');record.reload();setFeedback({note:fresh.payment==='paid'?'Payment verified.':'Payment status: '+fresh.payment});}}
    catch(err){setFeedback({error:err.message});}finally{setBusy(false);}
  }
  return <div className="consultation-page">
    <p className="breadcrumb"><Link to="/">Home</Link> / Doctor Consultation</p>
    <div className="consultation-layout">
      <section className="consultation-intro"><span className="consultation-icon"><Stethoscope size={34}/></span><h1>Doctor consultation</h1><p>Request a consultation for your skincare concerns. Choose your preferred date and exact time, pay online, and our team will confirm availability with you.</p><Load record={config}>{data=><div className="consultation-fee"><small>Consultation fee</small><strong>{money(data.fee)}</strong><span>Per appointment</span></div>}</Load><ul><li><CalendarDays size={20}/> Choose your preferred appointment time</li><li><ShieldCheck size={20}/> Secure online payment via Razorpay</li><li><Clock size={20}/> Appointment timing confirmed by our team</li></ul></section>
      <section className="panel consultation-form"><h2>Book your consultation</h2><Message {...feedback}/>
      {!ready?<p>Loading your account…</p>:!user?<><p>Please sign in to book and securely view your payment status.</p><Link className="button" to="/login" state={{from:location.pathname+location.search}}>Sign in</Link> <Link className="button outline" to="/register" state={{from:location.pathname+location.search}}>Register</Link></>:<Load record={config}>{data=><form onSubmit={submit}><fieldset disabled={busy||!data.onlinePayment}>
        <Field label="Full name" name="name" required maxLength={80} defaultValue={user.name||''}/>
        <Field label="Email address" name="email" type="email" required maxLength={160} defaultValue={user.email?.endsWith('.invalid')?'':user.email||''}/>
        <Field label="Phone number" name="phone" type="tel" required maxLength={20} defaultValue={user.phone||''}/>
        <Field label="Preferred date" name="date" type="date" min={today()} max={maxDate()} required/>
        <Field label="Preferred time (IST)" type="time" name="slot" required step={60}/>
        <label className="consultation-consent"><input type="checkbox" required/> <span>I agree to be contacted to arrange my appointment. I understand the preferred date and time are not guaranteed until confirmed. <Link to="/privacy">Privacy policy</Link></span></label>
        <button type="submit" className="consultation-pay" disabled={!data.onlinePayment||busy}>{busy?'Please wait…':'Pay '+money(data.fee)+' & book'}</button>
        </fieldset>{!data.onlinePayment&&<Message error="Online payment is currently unavailable. Please contact our team."/>}</form>}</Load>}
      </section>
    </div>
    {user&&<section className="consultation-history"><Heading title="My consultations"><button className="outline" onClick={record.reload}>Refresh list</button></Heading><Load record={record}>{rows=>rows.length?<div className="stack">{rows.map(row=><article className="panel consultation-record" key={row.id}><div><strong>{row.date} · {row.slot} IST</strong><p>{money(row.fee)} · Payment: {row.payment} · Appointment: {row.payment==='paid'?row.status:'awaiting payment'}</p><small>Reference: {row.id.slice(-8).toUpperCase()}</small></div>{row.payment==='awaiting'&&<div className="actions"><button disabled={busy} onClick={()=>action(row,'pay')}>Pay now</button><button className="outline" disabled={busy} onClick={()=>action(row,'refresh')}>Refresh payment</button></div>}</article>)}</div>:<Empty>No consultations booked yet.</Empty>}</Load></section>}
  </div>;
}

function DoctorProfiles({initial,onSaved}){
  const [doctors,setDoctors]=useState(initial||[]),[pick,setPick]=useState(null),[busy,setBusy]=useState(false),[feedback,setFeedback]=useState({});
  const update=(i,key,value)=>setDoctors(old=>old.map((d,j)=>i===j?{...d,[key]:value}:d));
  async function save(e){e.preventDefault();setBusy(true);setFeedback({});try{const r=await request('/admin/consultations/doctors','PATCH',{doctors});setDoctors(r.doctors);setFeedback({note:'Doctor profiles saved.'});onSaved();}catch(e){setFeedback({error:e.message});}finally{setBusy(false);}}
  return <section className="panel"><h2>Doctor profiles</h2><p className="muted">Internal records only. These details are not displayed on the public booking page.</p><Message {...feedback}/><form onSubmit={save}><fieldset className="stack" disabled={busy}>
    {doctors.map((d,i)=><div className="panel stack" key={i}><div className="actions">{d.photo&&<Image image={d.photo} className="doctor-admin-photo"/>}<button type="button" className="outline" onClick={()=>setPick(i)}>Choose / upload photo</button>{d.photo&&<button type="button" className="text" onClick={()=>update(i,'photo',null)}>Remove photo</button>}</div>
      <div className="field-grid">{[['name','Doctor name'],['degree','Degree / qualifications'],['specialization','Specialization'],['experience','Experience'],['registration','Registration number']].map(([k,label])=><Field key={k} label={label} required={k==='name'} value={d[k]||''} onChange={e=>update(i,k,e.target.value)}/>)}</div>
      <Field label="Description / biography"><textarea rows={4} maxLength={4000} value={d.description||''} onChange={e=>update(i,'description',e.target.value)}/></Field><button type="button" className="text danger" onClick={()=>setDoctors(old=>old.filter((_,j)=>i!==j))}>Remove doctor</button></div>)}
    <div className="actions"><button type="button" className="outline" disabled={doctors.length>=50} onClick={()=>setDoctors(old=>[...old,{name:'',degree:'',description:''}])}>Add doctor</button><button>Save doctor profiles</button></div>
  </fieldset></form>{pick!==null&&<MediaPicker onClose={()=>setPick(null)} onPick={photo=>{update(pick,'photo',photo);setPick(null);}}/>}</section>;
}
export function AdminConsultations(){
  const {user}=useStore(),record=useLoad('/admin/consultations'),[fee,setFee]=useState(''),[busy,setBusy]=useState(false),[feedback,setFeedback]=useState({}),[filter,setFilter]=useState('all');
  useEffect(()=>{if(record.data)setFee(String(record.data.fee/100));},[record.data?.fee]);
  async function save(e){e.preventDefault();setBusy(true);setFeedback({});try{const amount=Math.round(Number(fee)*100);await request('/admin/consultations/settings','PATCH',{fee:amount});record.reload();setFeedback({note:'Consultation fee updated. Existing bookings retain their original fee.'});}catch(e){setFeedback({error:e.message});}finally{setBusy(false);}}
  async function change(row,status){setBusy(true);setFeedback({});try{await request('/admin/consultations/'+row.id,'PATCH',{status});record.reload();setFeedback({note:'Appointment updated.'});}catch(e){setFeedback({error:e.message});}finally{setBusy(false);}}
  async function refresh(row){setBusy(true);setFeedback({});try{await request('/admin/consultations/'+row.id+'/refresh','POST');record.reload();}catch(e){setFeedback({error:e.message});}finally{setBusy(false);}}
  return <><Heading title="Doctor consultations"><button className="outline" onClick={record.reload}>Refresh</button></Heading><Message {...feedback}/><Load record={record}>{data=><div className="stack">
    <section className="panel"><h2>Consultation fee</h2><p>Current fee: <strong>{money(data.fee)}</strong> · Razorpay: {data.onlinePayment?'Configured':'Not configured'}</p>{user?.role==='admin'&&<form onSubmit={save} className="consultation-fee-editor"><Field label="Fee in INR"><input type="number" min="1" max="100000" step=".01" required value={fee} onChange={e=>setFee(e.target.value)}/></Field><button disabled={busy}>Save fee</button></form>}</section>
    {user?.role==='admin'&&<DoctorProfiles initial={data.doctors} onSaved={record.reload}/>}
    <div className="section-head"><h2>Appointments</h2><select aria-label="Filter by payment" value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">All bookings</option><option value="paid">Paid</option><option value="awaiting">Awaiting payment</option><option value="expired">Expired</option><option value="cancelled">Cancelled payment</option></select></div>
    {data.bookings.filter(row=>filter==='all'||row.payment===filter).length?data.bookings.filter(row=>filter==='all'||row.payment===filter).map(row=><article className="panel consultation-record" key={row.id}><div><h3>{row.name}</h3><p><a href={'mailto:'+row.email}>{row.email}</a> · <a href={'tel:'+row.phone}>{row.phone}</a></p><p><strong>{row.date} · {row.slot} IST</strong></p><p>{money(row.fee)} · Payment: <strong>{row.payment}</strong></p><small>Booking: {row.id}{row.reference&&<> · Payment: {row.reference}</>}</small></div><div className="actions">{row.payment==='paid'?<Field label="Appointment status"><select disabled={busy} value={row.status} onChange={e=>change(row,e.target.value)}><option value="requested">Requested</option><option value="confirmed">Confirmed</option><option value="completed">Completed</option></select></Field>:row.payment==='awaiting'?<button className="outline" disabled={busy} onClick={()=>refresh(row)}>Verify payment</button>:null}</div></article>):<Empty>No matching consultations.</Empty>}
  </div>}</Load></>;
}
