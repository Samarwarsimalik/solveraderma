import React,{useState} from 'react';
import {Link,useParams,useNavigate} from 'react-router-dom';
import {Star,UserRound,CheckCircle2,Search,Plus,Pencil,ArrowLeft,ArrowUpRight,Target,Eye,Heart,Quote} from 'lucide-react';
import {request,uploadImage} from './api';
import {useStore} from './state';
import {Field,Heading,Load,Message,useLoad,Image} from './ui';

function Stars({rating=0,onChange}){
  return <span className="review-stars" aria-label={rating+' out of 5 stars'}>{[1,2,3,4,5].map(n=>onChange?<button type="button" className="star-button" key={n} aria-label={'Rate '+n+' stars'} aria-pressed={n===rating} onClick={()=>onChange(n)}><Star size={23} fill={n<=rating?'currentColor':'none'}/></button>:<Star key={n} size={18} fill={n<=rating?'currentColor':'none'}/>)}</span>;
}
function ReviewCard({row,testimonial=false}){
  return <article className="panel review-card">
    <div className="review-person">{row.avatar||row.photo?.src?<img className="review-avatar" src={row.avatar||row.photo.src} alt="" onError={e=>{e.currentTarget.hidden=true;}}/>:<span className="review-avatar review-placeholder"><UserRound size={22}/></span>}<div><strong>{row.name}</strong>{!testimonial&&<small className="verified-review"><CheckCircle2 size={14}/> Verified purchase</small>}</div></div>
    <Stars rating={row.rating}/>{row.title&&<h3>{row.title}</h3>}<p className="review-copy">{row.description}</p>
    {(row.photos||[]).length>0&&<div className="review-photos">{row.photos.map((src,i)=><img key={i} src={src} alt={'Customer product photo '+(i+1)}/>)}</div>}
    {row.createdAt&&<small className="muted">{new Date(row.createdAt).toLocaleDateString('en-IN')}</small>}
    {row.reply&&<div className="review-reply"><strong>SolveraDerma</strong><p>{row.reply}</p></div>}
  </article>;
}
function TestimonialCard({row}){
  return <article className="about-testimonial"><Quote className="testimonial-quote" size={31}/><Stars rating={row.rating}/>{row.title&&<h3>{row.title}</h3>}<p className="review-copy">{row.description}</p><div className="testimonial-author">{row.photo?.src?<img className="review-avatar" src={row.photo.src} alt=""/>:<span className="review-avatar review-placeholder"><UserRound size={22}/></span>}<strong>{row.name}</strong></div></article>;
}
export function AboutPage(){
  const record=useLoad('/about');
  return <Load record={record}>{({page,testimonials=[]})=><div className="about-page">
    <p className="breadcrumb"><Link to="/">Home</Link> / About Us</p>
    <section className="about-hero about-hero-premium"><div className="about-intro"><p className="label">Our story</p><h1>{page.heading}</h1><p className="review-copy">{page.story}</p><Link className="button" to="/shop">Explore skincare <ArrowUpRight size={18}/></Link></div><div className={'about-visual '+(!page.photo?'brand-visual':'')}>{page.photo?<Image image={page.photo}/>:<img src="/favicon.png" alt="SolveraDerma brand logo"/>}</div></section>
    {[page.mission,page.vision,page.values].some(Boolean)&&<section className="about-principles"><div className="about-section-heading"><h2>What guides us</h2></div><div className="about-values">{[['Our Mission',page.mission,Target],['Our Vision',page.vision,Eye],['Our Values',page.values,Heart]].filter(x=>x[1]).map(([title,body,Icon])=><article className="about-value-card" key={title}><span className="about-value-icon"><Icon size={25}/></span><h3>{title}</h3><p className="review-copy">{body}</p></article>)}</div></section>}
    {testimonials.length>0&&<section className="about-feedback"><div className="about-section-heading"><h2>What our customers say</h2></div><div className="about-testimonial-grid">{testimonials.map(row=><TestimonialCard key={row._id} row={row}/>)}</div></section>}
    <section className="about-contact"><div><h2>Need help with your skincare routine?</h2><p>Explore our skincare products or get in touch with our team.</p></div><div className="actions"><Link className="button" to="/shop">Shop skincare <ArrowUpRight size={17}/></Link><Link className="button outline" to="/help">Contact us</Link></div></section>
  </div>}</Load>;
}
const blankReview={title:'',description:'',rating:5,photos:[],showAvatar:false};
async function smallPhoto(file){
  if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>8*1024*1024)throw Error('Choose a JPG, PNG or WebP image under 8 MB.');
  const bitmap=await createImageBitmap(file);
  try{
    const canvas=document.createElement('canvas'),scale=Math.min(1,800/Math.max(bitmap.width,bitmap.height));
    canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
    const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
    for(const quality of [.75,.55,.35,.2]){const value=canvas.toDataURL('image/jpeg',quality);if(value.length<=180000)return value;}
    throw Error('Photo is too large after compression. Choose a smaller image.');
  }finally{bitmap.close();}
}
function CustomerReviewForm({product,mine,reload,user}){
  const [form,setForm]=useState(()=>mine?{title:mine.title,description:mine.description,rating:mine.rating,photos:mine.photos||[],showAvatar:mine.showAvatar}:blankReview),[message,setMessage]=useState({}),[busy,setBusy]=useState(false);
  const change=(key,value)=>setForm(old=>({...old,[key]:value}));
  async function save(e){e.preventDefault();setBusy(true);setMessage({});try{await request('/products/'+product+'/reviews','PUT',form);setMessage({note:'Review submitted for moderation.'});reload();}catch(e){setMessage({error:e.message});}finally{setBusy(false);}}
  async function remove(){if(!window.confirm('Delete your review?'))return;setBusy(true);try{await request('/products/'+product+'/reviews','DELETE');setForm(blankReview);reload();setMessage({note:'Review deleted.'});}catch(e){setMessage({error:e.message});}finally{setBusy(false);}}
  async function files(e){const selected=Array.from(e.target.files).slice(0,2-form.photos.length);e.target.value='';setBusy(true);try{const photos=await Promise.all(selected.map(smallPhoto));change('photos',[...form.photos,...photos]);}catch(e){setMessage({error:e.message});}finally{setBusy(false);}}
  return <form className="panel review-form" onSubmit={save}><h3>{mine?'Edit your review':'Write a review'}</h3>{mine&&<p className="muted">Status: {mine.status}</p>}<Message {...message}/><fieldset disabled={busy}><Stars rating={form.rating} onChange={x=>change('rating',x)}/><Field label="Review title (optional)" value={form.title} maxLength={120} onChange={e=>change('title',e.target.value)}/><Field label="Your experience"><textarea required rows={4} maxLength={2500} value={form.description} onChange={e=>change('description',e.target.value)}/></Field>
    <Field label="Product photos (up to two, optional)"><input type="file" accept="image/jpeg,image/png,image/webp" multiple disabled={form.photos.length>=2} onChange={files}/></Field><div className="review-photos">{form.photos.map((src,i)=><div key={i}><img src={src} alt="Review photo"/><button type="button" className="text" onClick={()=>change('photos',form.photos.filter((_,j)=>j!==i))}>Remove</button></div>)}</div>
    <p className="muted">Your profile name will be visible with the published review.</p>{user.avatar&&<label className="check-row"><input type="checkbox" checked={form.showAvatar} onChange={e=>change('showAvatar',e.target.checked)}/> Include my profile photo publicly</label>}<div className="actions"><button>{busy?'Please wait…':'Submit review'}</button>{mine&&<button type="button" className="outline" onClick={remove}>Delete my review</button>}</div></fieldset></form>;
}
export function ProductReviews({product}){
  const {user,ready}=useStore(),[version,setVersion]=useState(0),[open,setOpen]=useState(false);
  const record=useLoad(ready?'/products/'+product+'/reviews?viewer='+encodeURIComponent(user?.id||'guest')+'&v='+version:null);
  if(!record.data)return null;
  const data=record.data,count=data.counts.reduce((sum,x)=>sum+x.count,0),avg=count?data.counts.reduce((sum,x)=>sum+x._id*x.count,0)/count:0;
  const canReview=Boolean(user&&data.eligible);
  if(!count&&!canReview)return null;
  const reviewAction=canReview&&<div className="review-action"><button type="button" className="outline" onClick={()=>setOpen(v=>!v)}>{open?'Close review form':data.mine?'Edit your review':'Write a review'}</button>{data.mine&&<span className="muted">Your review: {data.mine.status}</span>}</div>;
  const form=canReview&&open&&<CustomerReviewForm key={product+':'+user.id+':'+(data.mine?data.mine._id:'new')} product={product} mine={data.mine} user={user} reload={()=>{setVersion(v=>v+1);setOpen(false);}}/>;
  if(!count)return <div className="product-review-entry">{reviewAction}{form}</div>;
  return <section className="section product-reviews"><div className="review-section-heading"><h2>Customer reviews</h2>{reviewAction}</div>
    <div className="review-summary panel"><strong className="review-average">{avg.toFixed(1)}</strong><div><Stars rating={Math.round(avg)}/><p>{count} verified customer {count===1?'review':'reviews'}</p></div><div className="review-bars">{[5,4,3,2,1].map(n=>{const total=data.counts.find(x=>x._id===n)?.count||0;return <div key={n}><span>{n} ★</span><progress value={total} max={count}/><span>{total}</span></div>;})}</div></div>
    {form}<div className="reviews-grid">{data.reviews.map(row=><ReviewCard key={row._id} row={row}/>)}</div>
  </section>;
}
function PhotoField({value,onChange}){
  const [message,setMessage]=useState(''),[busy,setBusy]=useState(false);
  async function upload(e){const file=e.target.files[0];if(!file)return;setBusy(true);try{onChange(await uploadImage(file,()=>{}));setMessage('');}catch(e){setMessage(e.message);}finally{setBusy(false);}}
  return <div><Field label="Upload photo (optional)"><input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={upload}/></Field><Message error={message}/>{value&&<div className="single-media"><Image image={value}/><button className="outline" type="button" onClick={()=>onChange(null)}>Remove photo</button></div>}</div>;
}
function AboutEditor({data,reload}){
  const [form,setForm]=useState(data),[message,setMessage]=useState({}),[busy,setBusy]=useState(false);
  const change=(k,v)=>setForm(old=>({...old,[k]:v}));
  async function save(e){e.preventDefault();setBusy(true);try{await request('/admin/about','PUT',form);setMessage({note:'About page saved.'});}catch(e){setMessage({error:e.message});}finally{setBusy(false);}}
  return <form className="panel" onSubmit={save}><Message {...message}/><fieldset disabled={busy}><Field label="Heading" required value={form.heading} maxLength={120} onChange={e=>change('heading',e.target.value)}/>{[['story','Brand story'],['mission','Mission'],['vision','Vision'],['values','Values']].map(([k,label])=><Field key={k} label={label}><textarea rows={5} required={k==='story'} maxLength={k==='story'?10000:3000} value={form[k]||''} onChange={e=>change(k,e.target.value)}/></Field>)}<PhotoField value={form.photo} onChange={v=>change('photo',v)}/><button>Save About Us</button></fieldset></form>;
}
export function AdminAbout(){const r=useLoad('/admin/about');return <><Heading title="About Us"/><Load record={r}>{data=><AboutEditor data={data}/>}</Load></>;}
const fresh=()=>({name:'',title:'',description:'',rating:5,photo:null,published:false,position:0});
function TestimonialEditor({row,reload,onDeleted}){
  const [form,setForm]=useState(row||fresh),[message,setMessage]=useState({}),[busy,setBusy]=useState(false);
  const change=(k,v)=>setForm(old=>({...old,[k]:v}));
  async function save(e){e.preventDefault();setBusy(true);try{await request('/admin/testimonials/'+(row?row._id:'new'),'PUT',form);if(!row)setForm(fresh());setMessage({note:'Testimonial saved.'});reload();}catch(e){setMessage({error:e.message});}finally{setBusy(false);}}
  async function remove(){if(!window.confirm('Delete testimonial?'))return;setBusy(true);try{await request('/admin/testimonials/'+row._id,'DELETE');onDeleted();}catch(e){setMessage({error:e.message});}finally{setBusy(false);}}
  return <form className="panel" onSubmit={save}><h3>{row?'Edit '+row.name:'Add testimonial'}</h3><Message {...message}/><fieldset disabled={busy}><Field label="Customer name" required maxLength={100} value={form.name} onChange={e=>change('name',e.target.value)}/><Field label="Title" maxLength={120} value={form.title} onChange={e=>change('title',e.target.value)}/><Field label="Genuine customer feedback"><textarea required rows={4} maxLength={2500} value={form.description} onChange={e=>change('description',e.target.value)}/></Field><Stars rating={form.rating} onChange={v=>change('rating',v)}/><PhotoField value={form.photo} onChange={v=>change('photo',v)}/><Field label="Display order" type="number" min="0" max="10000" value={form.position} onChange={e=>change('position',Number(e.target.value))}/><label><input type="checkbox" checked={form.published} onChange={e=>change('published',e.target.checked)}/> Published on About Us</label><div className="actions"><button>Save testimonial</button>{row&&<button type="button" className="outline" onClick={remove}>Delete</button>}</div></fieldset></form>;
}
function ReviewAdminList({rows,kind}){
  const [query,setQuery]=useState(''),[status,setStatus]=useState('all'),[rating,setRating]=useState('all');
  const isTestimonial=kind==='testimonials',root='/admin/'+kind;
  const filtered=rows.filter(row=>{
    const rowStatus=isTestimonial?(row.published?'published':'draft'):row.status;
    return (status==='all'||rowStatus===status)&&(rating==='all'||String(row.rating)===rating)&&[row.name,row.title,row.description,row.productTitle].some(value=>String(value||'').toLowerCase().includes(query.trim().toLowerCase()));
  });
  return <section className="panel review-admin-list">
    <div className="review-filters"><label className="review-search"><Search size={19}/><input aria-label={isTestimonial?'Search testimonials':'Search product reviews'} placeholder={isTestimonial?'Search customer name or feedback…':'Search product, customer or review…'} value={query} onChange={e=>setQuery(e.target.value)}/></label><select aria-label="Filter by status" value={status} onChange={e=>setStatus(e.target.value)}><option value="all">All statuses</option><option value="published">Published</option>{isTestimonial?<option value="draft">Draft</option>:<><option value="pending">Pending</option><option value="hidden">Hidden</option></>}</select><select aria-label="Filter by rating" value={rating} onChange={e=>setRating(e.target.value)}><option value="all">All ratings</option>{[5,4,3,2,1].map(n=><option key={n} value={n}>{n} stars</option>)}</select></div>
    <p className="list-count">{filtered.length} of {rows.length} {isTestimonial?'testimonials':'reviews'}</p>
    {!filtered.length?<div className="review-empty"><Search size={25}/><p>{rows.length?'No matching results.':'No '+(isTestimonial?'testimonials':'reviews')+' yet.'}</p></div>:<div className="review-table-wrap"><table className="review-table"><thead><tr><th>Customer</th>{!isTestimonial&&<th>Product</th>}<th>Feedback</th><th>Rating</th><th>Status</th><th>Action</th></tr></thead><tbody>{filtered.map(row=>{const rowStatus=isTestimonial?(row.published?'published':'draft'):row.status;return <tr key={row._id}><td><div className="review-list-person">{row.photo?.src||row.avatar?<img src={row.photo?.src||row.avatar} alt=""/>:<div className="review-placeholder"><UserRound size={19}/></div>}<strong>{row.name}</strong></div></td>{!isTestimonial&&<td>{row.productTitle}</td>}<td><strong>{row.title||'Feedback'}</strong><p className="review-excerpt">{row.description}</p></td><td><Stars rating={row.rating}/></td><td><span className={'review-status status-'+rowStatus}>{rowStatus}</span></td><td><Link className="button outline review-edit-link" to={root+'/'+row._id}><Pencil size={15}/> Edit</Link></td></tr>;})}</tbody></table></div>}
  </section>;
}
export function AdminTestimonials(){const r=useLoad('/admin/testimonials');return <><div className="review-admin-head"><Heading title="Customer testimonials"/><Link className="button" to="/admin/testimonials/new"><Plus size={18}/> Add testimonial</Link></div><p className="muted">Published feedback appears on the About Us page. Use genuine customer feedback and authorized photos.</p><Load record={r}>{rows=><ReviewAdminList rows={rows} kind="testimonials"/>}</Load></>;}
export function AdminTestimonialDetail(){
  const {id}=useParams(),navigate=useNavigate(),r=useLoad(id==='new'?null:'/admin/testimonials');
  const back=<Link className="review-back" to="/admin/testimonials"><ArrowLeft size={17}/> All testimonials</Link>;
  const editor=row=><>{back}<Heading title={row?'Edit testimonial':'Add testimonial'}/><TestimonialEditor key={id} row={row} reload={()=>{if(id==='new')navigate('/admin/testimonials');else r.reload();}} onDeleted={()=>navigate('/admin/testimonials')}/></>;
  if(id==='new')return editor(null);
  return <Load record={r}>{rows=>{const row=rows.find(x=>x._id===id);return row?editor(row):<>{back}<p>Testimonial not found.</p></>;}}</Load>;
}
function Moderate({row,reload,onDeleted}){
  const [status,setStatus]=useState(row.status),[reply,setReply]=useState(row.reply||''),[message,setMessage]=useState({}),[busy,setBusy]=useState(false);
  async function save(e){e.preventDefault();setBusy(true);try{await request('/admin/reviews/'+row._id,'PATCH',{status,reply});setMessage({note:'Review updated.'});reload();}catch(e){setMessage({error:e.message});}finally{setBusy(false);}}
  async function remove(){if(!window.confirm('Permanently delete review?'))return;setBusy(true);try{await request('/admin/reviews/'+row._id,'DELETE');onDeleted();}catch(e){setMessage({error:e.message});}finally{setBusy(false);}}
  return <div className="panel"><h3>{row.productTitle}</h3><ReviewCard row={row}/><form onSubmit={save}><Message {...message}/><fieldset disabled={busy}><Field label="Moderation status"><select value={status} onChange={e=>setStatus(e.target.value)}><option value="pending">Pending</option><option value="published">Published</option><option value="hidden">Hidden</option></select></Field><Field label="Public reply"><textarea rows={3} maxLength={2000} value={reply} onChange={e=>setReply(e.target.value)}/></Field><div className="actions"><button>Save moderation</button><button type="button" className="outline" onClick={remove}>Delete review</button></div></fieldset></form></div>;
}
export function AdminReviews(){const r=useLoad('/admin/reviews');return <><Heading title="Verified product reviews"/><Load record={r}>{rows=><ReviewAdminList rows={rows} kind="reviews"/>}</Load></>;}
export function AdminReviewDetail(){
  const {id}=useParams(),navigate=useNavigate(),r=useLoad('/admin/reviews');
  return <><Link className="review-back" to="/admin/reviews"><ArrowLeft size={17}/> All product reviews</Link><Heading title="Review details"/><Load record={r}>{rows=>{const row=rows.find(x=>x._id===id);return row?<Moderate key={id} row={row} reload={r.reload} onDeleted={()=>navigate('/admin/reviews')}/>:<p>Review not found.</p>;}}</Load></>;
}
