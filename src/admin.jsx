import {rewardRules} from '../shared/rewards.js';
import {paymentLabel} from '../shared/commerce.js';
import React,{useEffect,useState} from 'react';
import {Link,NavLink,useNavigate,useParams} from 'react-router-dom';
import {Archive,ChartColumn,ImagePlus,LayoutDashboard,Package,PenLine,Settings,Truck,Users,Layers,Tags,Percent,Receipt,PanelTop,MessageCircle,FileText,ChevronDown,LogOut,UserRound,Wallet,ShoppingBag,TrendingUp,Trash2,ChevronLeft,ChevronRight} from 'lucide-react';
import {money,nice,request,slugify} from './api';
import {useStore} from './state';
import {AccountRequired,Empty,Field,Heading,Image,Load,Message,useLoad} from './ui';
import {MediaPicker,RichEditor} from './editor';
import {PostView,ProductView,JournalBanner} from './shop';
import {journalDefaults} from '../shared/journal.js';
import {OrderSummary,OrderSearch,OrderCard,dateTime,expectedDelivery} from './customer';

export function AdminLayout({children}){
  const {user,ready,logout}=useStore(),navigate=useNavigate();
  const [expanded,setExpanded]=useState(false),[error,setError]=useState('');
  if(!ready)return <p>Loading workspace…</p>;
  if(!user||user.role==='customer')return <AccountRequired/>;
  const groups=[
    ['Workspace',[
      ['Overview','/admin',LayoutDashboard,['admin','staff','editor']],
      ['Traffic Analytics','/admin/analytics',ChartColumn,['admin']],
      ['Orders','/admin/orders',Truck,['admin','staff']],
      ['Customers & team','/admin/users',Users,['admin']],
      ['Activity','/admin/activity',Archive,['admin','staff']],['Support inbox','/admin/inquiries',MessageCircle,['admin','staff']],['Doctor consultations','/admin/consultations',UserRound,['admin','staff']]
    ]],
    ['Catalog',[
      ['Products','/admin/products',Package,['admin']],
      ['Categories','/admin/categories',Layers,['admin']],
      ['Collections','/admin/collections',Tags,['admin']],
      ['Skin concerns','/admin/skin-concerns',Tags,['admin']],
      ['Coupons','/admin/coupons',Percent,['admin']],
      ['Journal','/admin/posts',PenLine,['admin','editor']],
      ['Media library','/admin/media',ImagePlus,['admin','editor']]
    ]],
    ['Store settings',[
      ['Reward coins','/admin/rewards',Wallet,['admin']],
      ['Tax','/admin/tax',Receipt,['admin']],
      ['Delivery','/admin/delivery',Truck,['admin']],
      ['Homepage banners','/admin/banners',PanelTop,['admin']],
      ['Offer popup & announcement','/admin/promotion',Percent,['admin']],
      ['Journal banner','/admin/journal-banner',PenLine,['admin']],
      ['Contact & social','/admin/social',MessageCircle,['admin']],
      ['Help & policies','/admin/policies',FileText,['admin']],['About Us','/admin/about',FileText,['admin']],['Customer testimonials','/admin/testimonials',MessageCircle,['admin']],['Product reviews','/admin/reviews',MessageCircle,['admin']]
    ]]
  ];
  return <div className="dashboard admin admin-refresh"><aside className="sidebar admin-sidebar">
    <div className="admin-identity"><div className="avatar">{user.avatar?<img src={user.avatar} alt=""/>:<UserRound size={24}/>}</div><div><strong>{user.name||'Administrator'}</strong><small>{nice(user.role)} workspace</small></div><button type="button" className="admin-mobile-toggle outline" aria-expanded={expanded} onClick={()=>setExpanded(x=>!x)} aria-label="Toggle admin navigation"><ChevronDown size={18}/></button></div>
    <div className={'admin-nav '+(expanded?'expanded':'')}>{groups.map(([label,links])=>{
      const allowed=links.filter(([,,,roles])=>roles.includes(user.role));
      return allowed.length?<div className="admin-nav-group" key={label}><p>{label}</p>{allowed.map(([name,path,Icon])=><NavLink key={path} to={path} end={path==='/admin'} onClick={()=>setExpanded(false)}><Icon size={18}/>{name}</NavLink>)}</div>:null;
    })}<div className="admin-nav-group"><p>Account</p><Link to="/account"><UserRound size={18}/> My profile</Link><Link className="admin-logout" to="/signout"><LogOut size={18}/> Sign out</Link><Message error={error}/></div></div>
  </aside><div className="admin-main">{children}</div></div>;
}
const dateLabel=date=>new Date(date+'T00:00:00Z').toLocaleDateString('en-IN',{day:'numeric',month:'short',timeZone:'UTC'});
function DailyChart({series=[],valueKey,title,format,color}){
  const maxValue=Math.max(0,...series.map(x=>x[valueKey]||0));
  const peak=valueKey==='orders'?Math.max(2,Math.ceil(maxValue/2)*2):Math.max(100,maxValue);
  const total=series.reduce((sum,x)=>sum+(x[valueKey]||0),0);
  return <section className="panel chart-panel"><div className="chart-heading"><div><h2>{title}</h2><p>Last 30 calendar days · UTC</p></div><strong>{format(total)}</strong></div>
    {series.length?<div className="daily-chart" role="img" aria-label={title+': '+format(total)+' across '+series.length+' days'}>
      <div className="chart-axis"><span>{format(peak)}</span><span>{format(peak/2)}</span><span>{format(0)}</span></div>
      <div className="chart-area"><div className="chart-bars">{series.map(row=><div className="chart-slot" key={row.date} title={dateLabel(row.date)+': '+format(row[valueKey]||0)}><span style={{height:((row[valueKey]||0)/peak*100)+'%',background:color,minHeight:row[valueKey]?3:0}}/></div>)}</div><div className="chart-dates">{series.filter((_,i)=>i===0||i===series.length-1||i%7===0).map(row=><span key={row.date}>{dateLabel(row.date)}</span>)}</div></div>
    </div>:<p className="muted">No activity to display yet.</p>}
    {total===0&&series.length>0&&<p className="chart-empty">No recorded activity in this period.</p>}
  </section>;
}
const statusColors=['#27806c','#78a99d','#d5a35b','#a8b8c9','#bd8b9d','#899a78','#65738a'];
function StatusChart({statuses=[]}){
  const total=statuses.reduce((s,r)=>s+r.count,0);let position=0;
  const colors=statuses.map((row,i)=>{const from=position;position+=total?row.count/total*100:0;return statusColors[i%statusColors.length]+' '+from+'% '+position+'%';});
  return <section className="panel status-chart"><h2>Order fulfillment</h2><p className="muted">Orders placed in the last 30 days</p><div className="status-chart-content"><div className="donut" role="img" aria-label={total+' orders by fulfillment status'} style={{background:total?'conic-gradient('+colors.join(',')+')':'#e8eeeb'}}><div><strong>{total}</strong><small>Orders</small></div></div><div className="donut-legend">{statuses.map((r,i)=><div key={r._id}><span style={{background:statusColors[i%statusColors.length]}}/><span>{nice(r._id||'unknown')}</span><strong>{r.count}</strong></div>)}{!total&&<p>No orders yet</p>}</div></div></section>;
}
export function Overview(){
  const {user}=useStore(),record=useLoad(user.role==='editor'?null:'/admin/metrics');
  if(user.role==='editor')return <><Heading title="Journal workspace"/><Link className="button" to="/admin/posts">Manage articles</Link></>;
  return <><div className="admin-overview-title"><div><p className="breadcrumb">Workspace / Overview</p><h1>Store overview</h1><p>Track sales, orders and catalog performance.</p></div><button className="outline" onClick={record.reload}>Refresh data</button></div><Load record={record}>{data=><>
    <div className="admin-metrics">{[
      ['Net collected',money(data.gross-data.refunded),'Last 30 days',Wallet],
      ['Orders',data.count,'Last 30 days',ShoppingBag],
      ['Active products',data.activeProducts??'—','Live catalog',Package],
      ['Verified customers',data.customers??'—','All time',Users],
    ].map(([label,value,description,Icon])=><article className="panel admin-metric" key={label}><div className="metric-icon"><Icon size={21}/></div><span>{label}</span><strong>{value}</strong><small>{description}</small></article>)}</div>
    <div className="admin-charts"><DailyChart series={data.series} valueKey="gross" title="Gross sales" format={money} color="#27806c"/><DailyChart series={data.series} valueKey="orders" title="Daily orders" format={n=>String(Math.round(n))} color="#82ada4"/></div>
    <div className="admin-charts"><StatusChart statuses={data.statuses}/><section className="panel"><h2>Best sellers</h2><p className="muted">Units in paid orders · last 30 days</p>
      {data.best.length?data.best.map(row=><div className="metric-bar" key={row._id}><label>{row._id} <strong>{row.quantity}</strong></label><progress value={row.quantity} max={data.best[0].quantity}/></div>):<p>No paid sales in this period.</p>}</section></div>
    <div className="admin-charts lower"><section className="panel"><div className="section-head"><h2>Recent orders</h2><Link to="/admin/orders">View all</Link></div><AdminOrderRows items={data.recent}/></section><section className="panel"><h2>Low-stock alerts</h2><p className="muted">Up to 12 variants with five or fewer units</p>{data.stock.length?data.stock.map(row=><div className="stock-alert" key={row._id+row.variants.id}><span>{row.title}<small>{row.variants.label}</small></span><strong>{row.variants.stock} left</strong></div>):<p>No low-stock options.</p>}</section></div>
  </>}</Load></>;
}
function AdminOrderRows({items}){
  return items.length?<div className="stack">{items.map(row=><OrderCard key={row._id} order={row} admin/>)}</div>:<Empty>No orders yet.</Empty>;
}
export function AdminOrders(){const [query,setQuery]=useState(''),record=useLoad('/admin/orders'+(query?'?q='+encodeURIComponent(query):''));return <><Heading title="Orders"/><OrderSearch value={query} onSearch={setQuery}/><Load record={record}>{data=><AdminOrderRows items={data}/>}</Load></>;}
function ManualRefundDestination({order,onLock}){
  const [details,setDetails]=useState(null),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  async function reveal(){if(!confirm('Prepare manual bank transfer? This locks the saved details and disables automatic payouts for this order.'))return;setBusy(true);setError('');try{const result=await request('/admin/orders/'+order._id+'/manual-destination','POST',{confirm:true});setDetails(result.destination);onLock();}catch(e){setError(e.message);}finally{setBusy(false);}}
  return <section className="panel"><h2>Manual COD refund</h2><p>Saved: {order.codRefundDestination.masked}. Reveal only to complete the bank transfer; then record its real transaction reference.</p>{details?<div className="refund-private"><strong>{details.name}</strong>{details.type==='upi'?<p>UPI ID: {details.vpa}</p>:<><p>Account: {details.account}</p><p>IFSC: {details.ifsc}</p></>}<button className="outline" onClick={()=>setDetails(null)}>Hide details</button></div>:<button className="outline" disabled={busy} onClick={reveal}>Prepare manual transfer & view details</button>}<Message error={error}/></section>;
}
export function AdminOrder(){
  const {id}=useParams(),record=useLoad('/admin/orders/'+id),{user,config}=useStore();
  const [busy,setBusy]=useState(false),[message,setMessage]=useState({}),[selected,setSelected]=useState('');
  async function update(event){
    event.preventDefault();const form=event.currentTarget,input=Object.fromEntries(new FormData(form));
    setBusy(true);setMessage({});
    try{await request('/admin/orders/'+id,'PATCH',{...input,action:selected==='refund_auto'?'refund':selected,payout:selected==='refund_auto'?'auto':undefined,restock:input.restock==='on'});setSelected('');record.reload();}
    catch(error){setMessage({error:error.message});record.reload();}
    finally{setBusy(false);}
  }
  return <Load record={record}>{order=>{
    const actions=[];
    if(order.cancellation?.state==='pending')actions.push(['accept_cancel','Approve cancellation'],['reject_cancel','Reject cancellation']);
    else {
      if(order.fulfillment==='confirmed')actions.push(['processing','Start processing']);
      if(order.fulfillment==='processing')actions.push(['shipped','Mark shipped']);
      if(order.fulfillment==='shipped')actions.push(['delivered','Mark delivered']);
    }
    if(order.fulfillment==='delivered'&&order.method==='cod'&&order.payment==='due')actions.push(['collect_cod','Confirm cash collected']);
    if(order.returns==='requested')actions.push(['approve_return','Approve return'],['reject_return','Reject return']);
    if(order.returns==='approved')actions.push(['receive_return','Mark return received']);
    if(user.role==='admin'&&order.payment==='paid'&&(order.fulfillment==='cancelled'||order.returns==='received')&&
      !['pending','requires_action','succeeded'].includes(order.refund)&&!(order.method==='cod'&&order.codPayoutKey)){
      if(order.method==='cod'&&config.codPayoutAvailable&&order.codRefundDestination&&!order.codManualLockedAt)actions.push(['refund_auto','Send refund to saved bank / UPI account']);
      actions.push(['refund',order.method==='cod'?'Record completed manual refund':'Issue / reconcile full refund']);
    }
    return <><Heading title={'Order #'+order._id.slice(-8).toUpperCase()}/><Message {...message}/>
      <p>{order.email||order.address?.phone}</p>{user.role==='admin'&&order.method==='cod'&&order.payment==='paid'&&(order.returns==='received'||order.fulfillment==='cancelled')&&order.refund==='none'&&order.codRefundDestination&&!order.codPayoutKey&&<ManualRefundDestination order={order} onLock={record.reload}/>}{order.method==='cod'&&order.codPayoutKey&&<p className='notice'>COD payout: {nice(order.codPayoutStatus||order.refund)}. Do not send a second manual transfer. Check the provider dashboard if unresolved.</p>}
      {actions.length>0&&<form className="panel order-actions" onSubmit={update}><fieldset disabled={busy}>
        <Field label="Order action"><select value={selected} onChange={e=>setSelected(e.target.value)} required>
          <option value="">Choose an action</option>{actions.map(([key,label])=><option value={key} key={key}>{label}</option>)}
        </select></Field>
        {selected==='shipped'&&<div className="field-grid"><Field label="Courier" name="carrier" required/><Field label="Tracking number" name="number" required/><Field label="HTTPS tracking link" name="url" type="url"/></div>}
        {selected==='receive_return'&&<label className="check"><input type="checkbox" name="restock"/> Return sellable units to inventory</label>}
        {selected==='refund_auto'&&<div className='notice'><p>Refund {money(order.amounts.total)} to {order.codRefundDestination?.masked}. This authorizes a real payout.</p><label className='check'><input type='checkbox' required/> I confirm the refund and the saved destination.</label></div>}
        {selected==='refund'&&['cod','razorpay'].includes(order.method)&&<Field label={order.method==='razorpay'?'Optional: processed Razorpay refund ID (leave blank to issue refund automatically)':'Completed transfer reference'} name="reference" required={order.method==='cod'}/>}
        <Field label="Customer-visible note"><textarea name="note" rows={2} maxLength={400}/></Field><button disabled={!selected}>Apply action</button>
      </fieldset></form>}
      <OrderSummary order={order} admin/>
    </>;
  }}</Load>;
}
function MetaCatalogPanel(){
  const record=useLoad('/admin/meta-catalog'),[busy,setBusy]=useState(false),[message,setMessage]=useState({});
  useEffect(()=>{const timer=setInterval(()=>record.reload(),10000);return()=>clearInterval(timer);},[]);
  async function sync(){
    setBusy(true);setMessage({});
    try{await request('/admin/meta-catalog/sync','POST',{});setMessage({note:'Sync queued. Results will refresh automatically.'});record.reload();}
    catch(error){setMessage({error:error.message});}
    finally{setBusy(false);}
  }
  return <section className="panel" style={{marginBottom:20}} aria-label="Meta Catalog synchronization">
    <div className="actions" style={{justifyContent:'space-between',alignItems:'center'}}><h2 style={{margin:0}}>Meta Catalog</h2>
      <button type="button" className="outline" disabled={busy||!record.data?.enabled} onClick={sync}>{busy?'Queuing…':'Sync to Meta Catalog'}</button></div>
    <Message {...message}/><Message error={record.error}/>
    {!record.data&&!record.error&&<p className="muted">Loading sync status…</p>}
    {record.data&&<><p className="muted">{record.data.enabled?'Automatic sync runs every minute for active products.':record.data.reason}</p>
      {record.data.configured&&<p><strong>Catalog:</strong> {record.data.catalogId} · <strong>API:</strong> {record.data.version}</p>}
      <p role="status">{record.data.running?'Sync in progress…':record.data.lastRun?'Last run: '+dateTime(record.data.lastRun):'No sync run recorded yet.'}</p>
      {record.data.stats&&<p className="muted">Active variants: {record.data.stats.total} · Updated: {record.data.stats.upserted} · Removed: {record.data.stats.removed} · Pending: {record.data.stats.pending} · Failed: {record.data.stats.failed}</p>}
      <Message error={record.data.error}/>
      {Boolean(record.data.issues?.length)&&<details><summary>Item sync errors ({record.data.issues.length})</summary><ul>{record.data.issues.map(item=><li key={item.retailerId}>{item.retailerId}: {item.error}</li>)}</ul></details>}
    </>}
  </section>;
}
function ProductCsvImport({onImported,blog=false}){
  const [file,setFile]=useState(null),[busy,setBusy]=useState(false),[result,setResult]=useState(null),[error,setError]=useState(''),[updateExisting,setUpdateExisting]=useState(false);
  const type=blog?'posts':'products',label=blog?'articles':'products';
  async function upload(e){
    e.preventDefault();if(!file)return;setBusy(true);setResult(null);setError('');
    try{
      if(file.size>400000)throw Error('Choose a CSV smaller than 400 KB.');
      const response=await request('/admin/'+type+'/import-csv','POST',{csv:await file.text(),updateExisting});
      setResult(response);if(response.imported)onImported();
    }catch(e){setError(e.message);}finally{setBusy(false);}
  }
  return <section className="panel csv-import-panel"><h2>Import {label} from CSV</h2><p>{blog?'Upload up to 200 articles with title, author, category, excerpt, full HTML content, featured image, tags, status, scheduling and SEO.':'Upload up to 200 products, including descriptions, variants, specifications, features, FAQs, gallery and SEO. Images are optional.'} Maximum file size: 400 KB.</p>
    <form onSubmit={upload} className="csv-import-controls"><Field label="Select CSV file"><input type="file" accept=".csv,text/csv" required disabled={busy} onChange={e=>{setFile(e.target.files[0]||null);setResult(null);setError('');}}/></Field><button disabled={busy||!file}>{busy?'Importing…':'Import '+label}</button><a className="button outline" href={blog?'/blog-import-template.csv':'/product-import-template.csv'} download>Download sample CSV</a></form>
    <label className="check"><input type="checkbox" checked={updateExisting} disabled={busy} onChange={e=>setUpdateExisting(e.target.checked)}/> {blog?'Update existing articles by slug (replaces their article fields, including status)':'Update existing product details by SKU (preserves live prices, inventory, variants, URL and status)'}</label>
    <Message error={error}/>
    {result&&<div className="csv-import-result" role="status"><h3>{result.created??result.imported} created · {result.updated??0} updated · {result.failed} failed</h3><ul>{result.results.map(row=><li key={row.record}>{row.ok?<><Link to={'/admin/'+type+'/'+row.id}>{row.title}</Link> — {row.action||row.status}{!blog&&!row.hasImages?' · No image':''}</>:<>Record {row.record}: {row.title||'Untitled'} — {row.error}</>}</li>)}</ul></div>}
  </section>;
}
export function ContentList({blog=false}){
  const type=blog?'posts':'products',record=useLoad('/admin/'+type),[query,setQuery]=useState(''),[filter,setFilter]=useState('all'),[selected,setSelected]=useState([]),[busy,setBusy]=useState(false),[message,setMessage]=useState({});
  const label=blog?'Articles':'Products',active=blog?'published':'active';
  useEffect(()=>{setQuery('');setFilter('all');setSelected([]);setMessage({});},[type]);
  const status=row=>blog&&row.status==='scheduled'&&+new Date(row.publishAt)<=Date.now()?'published':row.status;
  const rows=record.data||[],visible=rows.filter(r=>(filter==='all'||status(r)===filter)&&r.title.toLowerCase().includes(query.toLowerCase()));
  const allVisible=visible.length>0&&visible.every(r=>selected.includes(r._id));
  function toggle(id){setSelected(old=>old.includes(id)?old.filter(x=>x!==id):[...old,id]);}
  async function bulk(action,ids=selected){
    if(!ids.length)return;
    if(!confirm(action==='delete'?'Remove '+ids.length+' item(s)? Products with order history will be archived.':'Change '+ids.length+' item(s) to '+action+'?'))return;
    setBusy(true);setMessage({});try{const r=await request('/admin/'+type+'/bulk','POST',{action,ids});setSelected(old=>old.filter(x=>!ids.includes(x)));record.reload();setMessage({note:r.count+' item(s) updated'+(r.archived?' · '+r.archived+' archived':'')+'.'});}catch(e){setMessage({error:e.message});}finally{setBusy(false);}
  }
  async function exportCsv(onlySelected){setBusy(true);setMessage({});try{const r=await request('/admin/'+type+'/export','POST',onlySelected?{ids:selected}:{});const url=URL.createObjectURL(new Blob([r.csv],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download=type+'-'+new Date().toISOString().slice(0,10)+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}catch(e){setMessage({error:e.message});}finally{setBusy(false);}}
  const tabs=[['all','Total'],[active,blog?'Published / Active':'Active'],['draft','Draft'],['scheduled','Scheduled'],...(!blog?[['archived','Archived']]:[])];
  return <><Heading title={label}><Link className="button" to={'/admin/'+type+'/new'}>New {blog?'article':'product'}</Link></Heading>
    <Message {...message}/>
    <ProductCsvImport key={type} blog={blog} onImported={record.reload}/>{!blog&&<MetaCatalogPanel/>}
    <div className="catalog-admin-tabs">{tabs.map(([k,name])=><button key={k} type="button" className={filter===k?'':'outline'} onClick={()=>setFilter(k)}>{name} <strong>{k==='all'?rows.length:rows.filter(r=>status(r)===k).length}</strong></button>)}</div>
    <Field label={'Search '+label.toLowerCase()} value={query} onChange={e=>setQuery(e.target.value)}/>
    <div className="actions catalog-admin-tools"><strong>{selected.length} selected</strong><button className="outline" disabled={busy||!selected.length} onClick={()=>bulk(active)}>Set {active}</button><button className="outline" disabled={busy||!selected.length} onClick={()=>bulk('draft')}>Set draft</button><button className="outline danger" disabled={busy||!selected.length} onClick={()=>bulk('delete')}>Delete selected</button><button className="outline" disabled={busy||!selected.length} onClick={()=>exportCsv(true)}>Export selected CSV</button><button className="outline" disabled={busy||!rows.length} onClick={()=>exportCsv(false)}>Export all CSV</button>{selected.length>0&&<button className="text" onClick={()=>setSelected([])}>Clear selection</button>}</div>
    <Load record={record}>{()=> <div className="table-wrap"><table><thead><tr><th><input type="checkbox" aria-label="Select all visible items" checked={allVisible} disabled={!visible.length||busy} onChange={()=>setSelected(old=>allVisible?old.filter(x=>!visible.some(r=>r._id===x)):[...new Set([...old,...visible.map(r=>r._id)])])}/></th><th>Title</th><th>Category</th><th>Status</th><th>{blog?'Publication date':'Stock'}</th><th></th></tr></thead>
      <tbody>{visible.map(row=><tr key={row._id}><td><input type="checkbox" aria-label={'Select '+row.title} checked={selected.includes(row._id)} onChange={()=>toggle(row._id)} disabled={busy}/></td><td><div className="admin-item-title"><Image image={blog?row.featured:row.images?.[0]}/><span>{row.title}</span></div></td><td>{row.category}</td><td>{status(row)}</td><td>{blog?dateTime(row.publishAt||row.createdAt):(row.variants||[]).reduce((sum,v)=>sum+(v.stock||0),0)}</td>
        <td className="actions"><Link to={'/admin/'+type+'/'+row._id}>Edit</Link><button className="text danger" disabled={busy} onClick={()=>bulk('delete',[row._id])}>Remove</button></td></tr>)}</tbody></table>{!visible.length&&<p className="empty">No matching {label.toLowerCase()}.</p>}</div>}</Load>
  </>;
}
const blankProduct=()=>({title:'',slug:'',category:'',status:'draft',collection:'',tags:[],body:'',summary:'',images:[],videos:[],publishAt:'',versions:0,
  variants:[{id:crypto.randomUUID(),label:'Standard',sku:'',price:0,compare:null,stock:0}],features:[],faqs:[],specs:[],seo:{},related:[],returnsEligible:true});
const blankPost=()=>({title:'',slug:'',category:'',status:'draft',tags:[],body:'',excerpt:'',author:'',featured:null,publishAt:'',related:[],seo:{}});
const localTime=value=>{
  if(!value)return '';
  const d=new Date(value);
  return new Date(+d-d.getTimezoneOffset()*60000).toISOString().slice(0,16);
};
function GalleryFields({images,onChange}){
  const [media,setMedia]=useState(false);
  const change=(index,patch)=>onChange(images.map((item,i)=>i===index?{...item,...patch}:item));
  function move(index,offset){const copy=[...images];[copy[index],copy[index+offset]]=[copy[index+offset],copy[index]];onChange(copy);}
  return <><button type="button" className="outline" onClick={()=>setMedia(true)}><ImagePlus size={16}/> Add gallery images</button>
    <div className="gallery-editor">{images.map((item,index)=><div key={item.src} className="panel">
      <Image image={item}/><Field label={index?'Gallery alt text (optional)':'Primary image alt text (optional)'} value={item.alt||''} onChange={e=>change(index,{alt:e.target.value})}/>
      <div className="actions">
        <button type="button" className="outline" disabled={!index} onClick={()=>move(index,-1)}>Earlier</button>
        <button type="button" className="outline" disabled={index===images.length-1} onClick={()=>move(index,1)}>Later</button>
        <button type="button" className="text" onClick={()=>onChange(images.filter((_,i)=>i!==index))}>Remove</button>
      </div>
    </div>)}</div>
    {media&&<MediaPicker multiple onClose={()=>setMedia(false)} onPick={selected=>{
      const next=new Map([...images,...selected].map(row=>[row.src,row]));onChange([...next.values()].slice(0,12));setMedia(false);
    }}/>}
  </>;
}
function VideoFields({videos,onChange}){
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),[url,setUrl]=useState('');
  async function upload(e){const f=e.target.files[0];e.target.value='';if(!f)return;setBusy(true);setError('');try{const response=await fetch('/api/admin/video',{method:'POST',headers:{'Content-Type':f.type,'X-File-Name':f.name.replace(/[^a-z0-9_. -]/gi,'_')},body:f});const data=await response.json();if(!response.ok)throw Error(data.error);onChange([...videos,data]);}catch(e){setError(e.message);}finally{setBusy(false);}}
  return <div className="stack"><h3>Gallery videos</h3><Message error={error}/><Field label="Upload MP4 / WebM (up to 10 MB)"><input type="file" accept="video/mp4,video/webm" disabled={busy||videos.length>=6} onChange={upload}/></Field>
    <Field label="Or direct HTTPS video URL" value={url} onChange={e=>setUrl(e.target.value)}/><button type="button" className="outline" disabled={!url.startsWith('https://')||videos.length>=6} onClick={()=>{onChange([...videos,{src:url,alt:''}]);setUrl('');}}>Add video URL</button>
    {videos.map((v,i)=><div className="panel" key={i}><video src={v.src} controls preload="metadata" className="video-preview"/><Field label="Video label (optional)" value={v.alt||''} onChange={e=>onChange(videos.map((x,j)=>i===j?{...x,alt:e.target.value}:x))}/><button type="button" className="text" onClick={()=>onChange(videos.filter((_,j)=>j!==i))}>Remove video</button></div>)}</div>;
}
function SingleImage({item,label,onChange}){
  const [open,setOpen]=useState(false);
  return <><button type="button" className="outline" onClick={()=>setOpen(true)}><ImagePlus size={16}/> {label}</button>
    {item&&<div className="single-media"><Image image={item}/><Field label="Image alt text (optional)" value={item.alt||''} onChange={e=>onChange({...item,alt:e.target.value})}/>
      <button type="button" className="text" onClick={()=>onChange(null)}>Remove</button></div>}
    {open&&<MediaPicker onClose={()=>setOpen(false)} onPick={image=>{onChange(image);setOpen(false);}}/>}</>;
}
function Rows({items,onChange,label,fields,empty={}}){
  const update=(index,key,value)=>onChange(items.map((item,i)=>i===index?{...item,[key]:value}:item));
  return <div className="stack">
    {items.map((row,index)=><div className="row-editor" key={row.id||index}>
      {fields.map(([key,caption,type])=>type==='rich'?<div className="row-rich" key={key}><h3>{caption}</h3><RichEditor initial={row[key]||''} onChange={value=>update(index,key,value)}/></div>:type==='checkbox'?
        <label className="check" key={key}><input type="checkbox" checked={Boolean(row[key])} onChange={e=>update(index,key,e.target.checked)}/>{caption}</label>:
        type==='select'?<Field label={caption} key={key}><select value={row[key]||'fixed'} onChange={e=>update(index,key,e.target.value)}><option value="fixed">Fixed</option><option value="percent">Percent</option></select></Field>:
          <Field key={key} label={caption} type={type==='money'?'number':type||'text'} min={['money','number'].includes(type)?0:undefined} step={type==='money'?'0.01':undefined}
            value={row[key]==null?'':type==='money'?row[key]/100:type==='datetime-local'?localTime(row[key]):row[key]}
            onChange={e=>update(index,key, type==='money'?(e.target.value===''?null:Math.round(Number(e.target.value)*100)):type==='number'?(e.target.value===''?null:Number(e.target.value)):type==='datetime-local'?(e.target.value?new Date(e.target.value).toISOString():null):e.target.value)}/>)}
      <button type="button" className="text" onClick={()=>onChange(items.filter((_,i)=>i!==index))}>Remove</button>
    </div>)}
    <button type="button" className="outline" onClick={()=>onChange([...items,typeof empty==='function'?empty():{...empty}])}>Add {label}</button>
  </div>;
}
function ProductCsvFill({onFill,busy:disabled}){
  const [file,setFile]=useState(null),[busy,setBusy]=useState(false),[results,setResults]=useState([]),[selected,setSelected]=useState(''),[error,setError]=useState('');
  async function preview(){
    if(!file)return;
    setBusy(true);setError('');setResults([]);setSelected('');
    try{
      if(file.size>400000)throw Error('Choose a CSV smaller than 400 KB.');
      const data=await request('/admin/products/preview-csv','POST',{csv:await file.text()});
      const rows=data.results||[];setResults(rows);setSelected(String(rows.find(r=>r.ok)?.record||''));
    }catch(e){setError(e.message);}finally{setBusy(false);}
  }
  const row=results.find(item=>item.ok&&String(item.record)===selected);
  return <section className="panel csv-import-panel csv-form-fill">
    <div><h2>Fill product from CSV</h2><p>Load a CSV, select a product, and review all fields below before saving. Nothing is published until you save.</p></div>
    <div className="csv-import-controls">
      <Field label="Product CSV file"><input type="file" accept=".csv,text/csv" disabled={busy||disabled} onChange={e=>{setFile(e.target.files[0]||null);setResults([]);setSelected('');setError('');}}/></Field>
      <button type="button" disabled={!file||busy||disabled} onClick={preview}>{busy?'Reading CSV…':'Read CSV'}</button>
      <a className="button outline" href="/product-import-template.csv" download>Download sample CSV</a>
    </div>
    <Message error={error}/>
    {!!results.length&&<div className="csv-import-result">
      <Field label="Select product from CSV"><select value={selected} disabled={busy||disabled} onChange={e=>setSelected(e.target.value)}><option value="">Select a product</option>{results.filter(r=>r.ok).map(r=><option key={r.record} value={r.record}>{r.title}</option>)}</select></Field>
      {row&&<div className="csv-field-summary"><span>{row.product.variants.length} variants</span><span>{row.product.specs.length} specifications</span><span>{row.product.features.length} features</span><span>{row.product.faqs.length} FAQs</span><span>{row.product.images.length} images</span><span>{row.product.seo.title?'SEO included':'No SEO title'}</span></div>}
      {results.filter(r=>!r.ok).map(r=><p key={r.record} className="danger">Record {r.record}: {r.error}</p>)}
      <button type="button" disabled={!row||busy||disabled} onClick={()=>onFill(row.product)}>Fill product fields</button>
      <p className="muted">For bulk import, use <Link to="/admin/products">Products</Link>.</p>
    </div>}
  </section>;
}
function EditContent({blog,initial,routeId}){
  const type=blog?'posts':'products';
  const related=useLoad(blog?'/posts':'/admin/products');
  const {config}=useStore(),navigate=useNavigate();
  const draftKey=type+'-'+routeId;
  const [form,setForm]=useState(()=>initial),[snapshot,setSnapshot]=useState(()=>JSON.stringify(initial)),
    [recover,setRecover]=useState(null),[bodyKey,setBodyKey]=useState(0),[message,setMessage]=useState({}),
    [busy,setBusy]=useState(false),[preview,setPreview]=useState(null),[draftStatus,setDraftStatus]=useState(''),[sourceMode,setSourceMode]=useState(false);
  const dirty=JSON.stringify(form)!==snapshot;
  const field=(key,value)=>setForm(old=>({...old,[key]:value}));
  useEffect(()=>{let active=true;request('/admin/drafts/'+draftKey).then(value=>{if(active&&value)setRecover(value);}).catch(()=>{});return()=>{active=false;};},[draftKey]);
  useEffect(()=>{
    if(!dirty||busy)return;
    const timer=setTimeout(()=>{
      setDraftStatus('Autosaving…');
      request('/admin/drafts/'+draftKey,'PUT',form).then(()=>setDraftStatus('Draft backup saved.')).catch(()=>setDraftStatus('Could not save draft backup.'));
    },800);
    return()=>clearTimeout(timer);
  },[form,dirty,busy,draftKey]);
  useEffect(()=>{
    if(!dirty)return;
    const warning=event=>{event.preventDefault();event.returnValue='';};
    const internal=event=>{
      const link=event.target.closest?.('a[href]');
      if(link&&!link.target&&link.origin===location.origin&&link.pathname!==location.pathname&&!window.confirm('Leave without saving your latest changes?')){
        event.preventDefault();event.stopPropagation();
      }
    };
    window.addEventListener('beforeunload',warning);document.addEventListener('click',internal,true);
    return()=>{window.removeEventListener('beforeunload',warning);document.removeEventListener('click',internal,true);};
  },[dirty]);
  async function save(event){
    event.preventDefault();setBusy(true);setMessage({});
    try{
      const payload={...form,slug:form.slug||slugify(form.title),tags:form.tags.map(x=>x.trim()).filter(Boolean),...(!blog&&{features:form.features.map(x=>x.trim()).filter(Boolean)})};
      const item=await request('/admin/'+type+(routeId==='new'?'':'/'+routeId),routeId==='new'?'POST':'PUT',payload);
      setSnapshot(JSON.stringify(item));setForm(item);
      await request('/admin/drafts/'+draftKey,'DELETE').catch(()=>{});
      navigate('/admin/'+type,{replace:true});
    }catch(error){setMessage({error:error.message});}finally{setBusy(false);}
  }
  async function openPreview(){
    setMessage({});
    try{
      const {html}=await request('/admin/html/validate','POST',{html:form.body});
      setPreview({...form,body:html,title:form.title||'Untitled preview'});
    }catch(error){setMessage({error:error.message});}
  }
  return <><Heading title={routeId==='new'?(blog?'New article':'New product'):(blog?'Edit article':'Edit product')}>
      <button className="outline" onClick={openPreview}>Preview page</button></Heading>
    {!blog&&routeId==='new'&&<ProductCsvFill busy={busy} onFill={product=>{
      if(dirty&&!window.confirm('Replace the current unsaved product fields with CSV data?'))return;
      setForm({...blankProduct(),...product});setBodyKey(n=>n+1);setSourceMode(false);setRecover(null);setMessage({note:'CSV fields loaded. Review the product and save when ready.'});
    }}/>}
    <Message {...message}/>
    {recover&&<div className="notice row"><span>An autosaved draft backup is available.</span><div className="actions">
      <button onClick={()=>{setForm(recover);setBodyKey(n=>n+1);setSourceMode(false);setRecover(null);}}>Restore</button>
      <button className="outline" onClick={()=>{setRecover(null);request('/admin/drafts/'+draftKey,'DELETE').catch(()=>{});}}>Discard</button>
    </div></div>}
    <form onSubmit={save} className={blog?undefined:"product-admin-form"}><fieldset disabled={busy}><div className="editor-layout">
      <div className="stack">
        <section className="panel">{!blog&&<h2>Product information</h2>}<Field label="Title" value={form.title} required maxLength={150} onChange={e=>field('title',e.target.value)}/>
          <Field label="URL slug" value={form.slug} placeholder={slugify(form.title)} onChange={e=>field('slug',e.target.value)}/>
          <Field label={blog?'Excerpt':'Short description'}><RichEditor key={bodyKey+'-summary'} initial={(blog?form.excerpt:form.summary)||''} onChange={value=>field(blog?'excerpt':'summary',value)}/></Field>
          <h2>{blog?'Article content':'Product description'}</h2>
          <RichEditor key={bodyKey} initial={form.body} onMode={setSourceMode} onChange={value=>field('body',value)}/>
        </section>
        {!blog&&<>
          <section className="panel"><h2>Variants, prices and inventory</h2>
            <Rows items={form.variants} onChange={v=>field('variants',v)} label="variant"
              empty={()=>({id:crypto.randomUUID(),label:'',sku:'',price:0,stock:0,compare:null})}
              fields={ [['label','Size / colour / option'],['sku','SKU'],['price','Selling price (₹)','money'],['compare','Compare-at price (₹)','money'],['stock','Stock','number']] }/>
          </section>
          <section className="panel"><h2>Specifications</h2>
            <Rows items={form.specs} onChange={v=>field('specs',v)} fields={ [['name','Specification'],['value','Value']] } label="specification"/>
          </section>
          <section className="panel"><h2>Product features</h2><Field label="Features, one per line"><textarea rows={6} value={form.features.join('\n')} onChange={e=>field('features',e.target.value.split('\n'))}/></Field><p className="muted">{form.features.filter(x=>x.trim()).length} / 30 features</p></section>
          <section className="panel"><h2>Frequently asked questions</h2><Rows key={bodyKey+'-faqs'} items={form.faqs} onChange={v=>field('faqs',v)} fields={ [['question','Question'],['answer','Answer','rich']] } label="FAQ"/>
          </section>
        </>}
        <section className="panel"><h2>{blog?'Featured image':'Product gallery (optional)'}</h2>
          {blog?<SingleImage label="Choose featured image" item={form.featured} onChange={item=>field('featured',item)}/>:
            <><GalleryFields images={form.images} onChange={value=>field('images',value)}/><VideoFields videos={form.videos||[]} onChange={value=>field('videos',value)}/></>}</section>
      </div>
      <div className="stack">
        <section className="panel"><h2>{blog?'Publishing':'Catalog'}</h2>
          <Field label="Status"><select aria-label="Status" value={form.status} onChange={e=>field('status',e.target.value)}>
            {(blog?['draft','published','scheduled']:['draft','active','scheduled','archived']).map(value=><option key={value}>{value}</option>)}
          </select></Field>
          {form.status==='scheduled'&&<Field label="Publication time (your local time)" required type="datetime-local" value={localTime(form.publishAt)} onChange={e=>field('publishAt',e.target.value?new Date(e.target.value).toISOString():'')}/>}
          <Field label="Category" value={form.category} list="admin-categories" required onChange={e=>field('category',e.target.value)}/>
          <datalist id="admin-categories">{config.categories?.map(value=><option value={value} key={value}/>)}</datalist>
          {!blog&&<><Field label="Collection" value={form.collection} list="admin-collections" onChange={e=>field('collection',e.target.value)}/>
            <datalist id="admin-collections">{config.collections?.map(value=><option value={value} key={value}/>)}</datalist>
            <label className="check"><input type="checkbox" checked={form.returnsEligible} onChange={e=>field('returnsEligible',e.target.checked)}/> Eligible for return</label></>}
          {blog&&<Field label="Author" value={form.author} required onChange={e=>field('author',e.target.value)}/>}
          <Field label="Tags, separated by comma" value={form.tags.join(',')} onChange={e=>field('tags',e.target.value.split(','))}/>{!blog&&<small className="muted">Use a matching tag from Skin concerns (e.g. concern: Acne) or best-seller for a featured pick.</small>}
          <Field label={blog?'Related articles':'Related products'}><select multiple size={5} value={form.related} onChange={e=>field('related',[...e.target.selectedOptions].map(option=>option.value))}>
            {(related.data||[]).filter(row=>row._id!==form._id).map(row=><option value={row._id} key={row._id}>{row.title}</option>)}
          </select></Field>
        </section>
        <section className="panel"><h2>Search & social</h2>
          {[['title','SEO title',70],['description','Meta description',160],['canonical','Canonical HTTPS URL',500]].map(([key,label,max])=>
            <div key={key}><Field label={label}>{key==='description'?<textarea rows={3} maxLength={max} value={form.seo?.[key]||''} onChange={e=>field('seo',{...form.seo,[key]:e.target.value})}/>:<input maxLength={max} value={form.seo?.[key]||''} onChange={e=>field('seo',{...form.seo,[key]:e.target.value})}/>}</Field>{key!=='canonical'&&<small className="muted seo-count">{(form.seo?.[key]||'').length} / {max}</small>}</div>)}
          <SingleImage label="Choose social image" item={form.seo?.social} onChange={item=>field('seo',{...form.seo,social:item})}/>
        </section>
        {sourceMode&&<p className="muted">HTML source is validated by the server on save.</p>}
        <p className="muted" role="status">{draftStatus}</p>
        <button>{busy?'Saving…':'Save '+(blog?'article':'product')}</button>
      </div>
    </div></fieldset></form>
    {preview&&<div className="overlay"><section className="modal panel" role="dialog" aria-label="Page preview" aria-modal="true">
      <button className="outline" onClick={()=>setPreview(null)}>Close preview</button>
      {blog?<PostView item={preview} preview/>:<ProductView item={preview} preview/>}
    </section></div>}
  </>;
}
export function ContentEditor({blog=false}){
  const {id}=useParams(),type=blog?'posts':'products';
  const record=useLoad(id==='new'?null:`/admin/${type}/${id}`);
  return id==='new'?<EditContent key={type+id} blog={blog} initial={blog?blankPost():blankProduct()} routeId={id}/>:
    <Load record={record}>{data=><EditContent key={type+id} blog={blog} initial={data} routeId={id}/>}</Load>;
}
export function LibraryPage(){
  const {user}=useStore();
  const [open,setOpen]=useState(false),[pages,setPages]=useState(['']),[busy,setBusy]=useState(''),[confirm,setConfirm]=useState(null),[message,setMessage]=useState({});
  const cursor=pages.at(-1),record=useLoad('/admin/media'+(cursor?'?before='+encodeURIComponent(cursor):''));
  const canDelete=user?.role==='admin';
  function reset(){setPages(['']);record.reload();}
  async function remove(){
    if(!confirm||busy)return;
    const key=String(confirm._id||confirm.id);
    setBusy(key);setMessage({});
    try{
      await request('/admin/media/'+encodeURIComponent(key),'DELETE');
      setConfirm(null);setMessage({note:'Image deleted.'});record.reload();
    }catch(error){setConfirm(null);setMessage({error:error.message});}
    finally{setBusy('');}
  }
  return <><Heading title="Media library"><button onClick={()=>setOpen(true)} disabled={!!busy}>Upload or edit media</button></Heading>
    <Message {...message}/>
    {record.error&&<button type="button" className="outline" onClick={record.reload}>Retry loading images</button>}
    <Load record={record}>{data=><>
      {data.length?<div className="media-grid library-grid">{data.map(item=><article className="panel library-image-card" key={item._id||item.id}>
        <Image image={item}/><p title={item.name}>{item.name||'Image'}</p>
        <small className="muted">{item.bytes?Math.round(item.bytes/1024)+' KB':''}</small>
        {canDelete&&<button type="button" className="media-delete outline" disabled={!!busy} onClick={()=>{setMessage({});setConfirm(item);}} aria-label={'Delete '+(item.name||'image')}><Trash2 size={16}/> Delete</button>}
      </article>)}</div>:<Empty>No images on this page.</Empty>}
      {(pages.length>1||data.length===60)&&<nav className="media-library-pages" aria-label="Media library pages">
        <button type="button" className="outline" disabled={pages.length===1||!!busy} onClick={()=>setPages(old=>old.slice(0,-1))}><ChevronLeft size={16}/> Previous</button>
        <span className="muted">Page {pages.length}</span>
        <button type="button" className="outline" disabled={data.length<60||!!busy} onClick={()=>setPages(old=>[...old,String(data.at(-1)._id||data.at(-1).id)])}>Next <ChevronRight size={16}/></button>
      </nav>}
    </>}</Load>
    {confirm&&<div className="overlay"><section className="panel modal media-delete-dialog" role="alertdialog" aria-modal="true" aria-labelledby="media-delete-title">
      <h2 id="media-delete-title">Delete this image?</h2><p><strong>{confirm.name||'Image'}</strong> will be permanently removed from the media library. Images used in saved content or orders cannot be deleted.</p>
      <div className="actions"><button type="button" className="outline" disabled={!!busy} onClick={()=>setConfirm(null)}>Cancel</button><button type="button" className="media-delete-confirm" disabled={!!busy} onClick={remove}>{busy?'Deleting…':'Delete image'}</button></div>
    </section></div>}
    {open&&<MediaPicker multiple onClose={()=>{setOpen(false);reset();}} onPick={()=>{setOpen(false);reset();}}/>}
  </>;
}
function TaxonomyMedia({names,rows,onChange}){
  const change=(name,patch)=>onChange([...rows.filter(r=>r.name!==name),{...(rows.find(r=>r.name===name)||{name}),...patch}]);
  return <div className="stack">{[...new Set(names.map(n=>n.trim()).filter(Boolean))].map(name=>{const row=rows.find(r=>r.name===name)||{};return <div key={name} className="panel"><h3>{name}</h3><div className="field-grid"><SingleImage item={row.image} label="Choose tile image" onChange={image=>change(name,{image})}/><SingleImage item={row.banner} label="Choose page banner" onChange={banner=>change(name,{banner})}/></div><h3>Description</h3><RichEditor initial={row.description||''} onChange={value=>change(name,{description:value})}/></div>;})}</div>;
}
const settingsTabs={
  categories:{title:'Categories',description:'Organize products by type and manage category images.',fields:['categories','categoryMedia'],icon:Layers},
  collections:{title:'Collections',description:'Curate product groups and their storefront imagery.',fields:['collections','collectionMedia'],icon:Tags},
  'skin-concerns':{title:'Skin concerns',description:'Manage the homepage skin concern tiles and their matching product tags.',fields:['skinConcerns'],icon:Tags},
  rewards:{title:'Reward coins',description:'Manage purchase rewards, redemption value and eligibility.',fields:['rewards'],icon:Wallet},
  coupons:{title:'Coupons',description:'Manage discount codes, minimum spends and expiration.',fields:['coupons'],icon:Percent},
  tax:{title:'Tax',description:'Configure the tax rate applied at checkout.',fields:['taxBps'],icon:Receipt},
  delivery:{title:'Delivery',description:'Manage shipping zones, fees, COD and return window.',fields:['zones','cod','returnDays'],icon:Truck},
  banners:{title:'Homepage banners',description:'Manage the storefront carousel and campaign links.',fields:['banners'],icon:PanelTop},
  promotion:{title:'Offer popup & announcement',description:'Design home page promotions and the moving red offer bar.',fields:['promotion'],icon:Percent},
  'journal-banner':{title:'Journal banner',description:'Customize the headline, description and image at the top of the public journal.',fields:['journalBanner'],icon:PenLine},
  social:{title:'Contact & social',description:'Configure customer support and social channels.',fields:['social'],icon:MessageCircle},
  policies:{title:'Help & policies',description:'Manage information and policy pages.',fields:['policies'],icon:FileText}
};
function PromotionEditor({value,onChange}){
  const change=(key,v)=>onChange({...value,[key]:v});
  return <section className="panel promotion-editor"><div className="stack"><h2>Homepage offer popup</h2>
    <label className="check"><input type="checkbox" checked={!!value.popup} onChange={e=>change('popup',e.target.checked)}/> Enable popup</label>
    <Field label="Offer heading" maxLength={100} value={value.title||''} onChange={e=>change('title',e.target.value)}/>
    <Field label="Offer description"><textarea rows={3} maxLength={500} value={value.description||''} onChange={e=>change('description',e.target.value)}/></Field>
    <Field label="Coupon code (create it under Coupons first)" maxLength={40} value={value.code||''} onChange={e=>change('code',e.target.value.toUpperCase())}/>
    <Field label="Button text" maxLength={40} value={value.button||''} onChange={e=>change('button',e.target.value)}/>
    <Field label="Internal destination" placeholder="/shop" value={value.link||''} onChange={e=>change('link',e.target.value)}/>
    <Field label="Theme"><select value={value.theme||'dark'} onChange={e=>change('theme',e.target.value)}><option value="dark">Warm brown</option><option value="cream">Ivory</option><option value="red">Deep red</option></select></Field>
    <SingleImage label="Choose offer artwork" item={value.image} onChange={v=>change('image',v)}/>
    <h2>Moving announcement bar</h2><label className="check"><input type="checkbox" checked={!!value.bar} onChange={e=>change('bar',e.target.checked)}/> Enable red offer bar</label>
    <Field label="Announcement text" maxLength={220} value={value.announcement||''} onChange={e=>change('announcement',e.target.value)}/>
    </div><div><h2>Live preview</h2>{value.bar&&<div className="offer-bar preview">{value.announcement||'Your offer announcement'}</div>}<div className={'offer-content offer-'+(value.theme||'dark')}>{value.image?.src&&<img src={value.image.src} alt={value.image.alt||''}/>}<div className="offer-copy"><h2>{value.title||'Your offer heading'}</h2><p>{value.description}</p>{value.code&&<strong className="offer-code">{value.code}</strong>}<span className="button">{value.button||'Shop now'}</span></div></div></div>
  </section>;
}
function CouponEditor({items,onChange}){
  const products=useLoad('/admin/products');
  const update=(i,key,value)=>onChange(items.map((r,j)=>i===j?{...r,[key]:value}:r));
  return <div className="stack">{items.map((c,i)=>{
    const product=products.data?.find(p=>p._id===c.giftProduct);
    return <div className="panel stack" key={i}><div className="field-grid">
      <Field label="Coupon code" required value={c.code||''} onChange={e=>update(i,'code',e.target.value.toUpperCase())}/>
      <Field label="Offer type"><select value={c.type} onChange={e=>update(i,'type',e.target.value)}><option value="fixed">Fixed discount</option><option value="percent">Percentage discount</option><option value="gift">Free product</option></select></Field>
      {c.type!=='gift'&&<Field label={c.type==='percent'?'Discount (%)':'Discount (₹)'} type="number" min="0" step={c.type==='percent'?1:0.01} value={c.type==='fixed'?(c.amount||0)/100:c.amount||0} onChange={e=>update(i,'amount',Math.round(Number(e.target.value)*(c.type==='fixed'?100:1)))}/>}
      <Field label="Minimum subtotal (₹)" type="number" min="0" step=".01" value={(c.minimum||0)/100} onChange={e=>update(i,'minimum',Math.round(Number(e.target.value)*100))}/>
      <Field label="Minimum paid item quantity" type="number" min="0" step="1" value={c.minQuantity||0} onChange={e=>update(i,'minQuantity',Number(e.target.value))}/>
      <Field label="Usage limit per account (0 = unlimited)" type="number" min="0" max="1000000" step="1" value={c.perAccountLimit??1} onChange={e=>update(i,'perAccountLimit',Number(e.target.value))}/>
      <Field label="Total usage limit (0 = unlimited)" type="number" min="0" max="100000000" step="1" value={c.totalLimit??0} onChange={e=>update(i,'totalLimit',Number(e.target.value))}/>
      <Field label="Expires (local time)" type="datetime-local" value={localTime(c.expiresAt)} onChange={e=>update(i,'expiresAt',e.target.value?new Date(e.target.value).toISOString():null)}/>
      {c.type==='gift'&&<><Field label="Free product"><select required value={c.giftProduct||''} onChange={e=>{const p=products.data?.find(p=>p._id===e.target.value);onChange(items.map((r,j)=>i===j?{...r,giftProduct:e.target.value,giftVariant:p?.variants?.[0]?.id||''}:r));}}><option value="">Select product</option>{(products.data||[]).filter(p=>p.status==='active'||p._id===c.giftProduct).map(p=><option key={p._id} value={p._id}>{p.title}</option>)}</select></Field><Field label="Gift variant"><select required value={c.giftVariant||''} onChange={e=>update(i,'giftVariant',e.target.value)}><option value="">Select variant</option>{(product?.variants||[]).map(v=><option key={v.id} value={v.id}>{v.label} · {v.stock} in stock</option>)}</select></Field></>}
    </div><div className="actions"><label className="check"><input type="checkbox" checked={c.active===true} onChange={e=>update(i,'active',e.target.checked)}/> Active</label><label className="check"><input type="checkbox" checked={c.showAtCheckout!==false} onChange={e=>update(i,'showAtCheckout',e.target.checked)}/> Show at checkout</label><button type="button" className="text danger" onClick={()=>onChange(items.filter((_,j)=>i!==j))}>Remove coupon</button></div>{c.type==='gift'&&<p className="muted">One free unit per order. Set quantity, subtotal, or both (both must be met when configured).</p>}</div>;
  })}<button type="button" className="outline" disabled={items.length>=100} onClick={()=>onChange([...items,{code:'',type:'fixed',amount:0,minimum:0,minQuantity:0,perAccountLimit:1,totalLimit:0,active:false,showAtCheckout:true}])}>Add coupon</button><Message error={products.error}/></div>;
}
function SkinConcernEditor({items,onChange,products}){
  const tags=[...new Set((products||[]).flatMap(p=>p.tags||[]))].sort();
  const update=(i,key,value)=>onChange(items.map((r,j)=>i===j?{...r,[key]:value}:r));
  return <section className="panel stack"><h2>Homepage skin concerns</h2><p className="muted">Add a concern, choose its tile photo, and enter a matching product tag. Products with that exact tag open when the customer clicks the tile. If nothing is configured, concern tags or existing product collections supply the tiles.</p>
    <datalist id="skin-concern-tags">{tags.map(tag=><option value={tag} key={tag}/>)}</datalist>
    {items.map((c,i)=><div className="panel stack" key={i}><div className="field-grid"><Field label="Concern name" required maxLength={80} value={c.name||''} onChange={e=>update(i,'name',e.target.value)}/><Field label="Matching product tag" required maxLength={40} list="skin-concern-tags" value={c.tag||''} placeholder="concern: Acne" onChange={e=>update(i,'tag',e.target.value)}/></div>
      <SingleImage item={c.image} label="Choose concern tile image" onChange={v=>update(i,'image',v)}/><small className="muted">{(products||[]).filter(p=>p.status==='active'&&p.tags?.includes(c.tag)).length} active matching products</small><button type="button" className="text danger" onClick={()=>onChange(items.filter((_,j)=>i!==j))}>Remove concern</button></div>)}
    <button type="button" className="outline" disabled={items.length>=30} onClick={()=>onChange([...items,{name:'',tag:'',image:null}])}>Add skin concern</button></section>;
}
function BannerProductPicker({ids=[],products=[],onChange}){
  return <div className="stack"><h3>Clickable product cards</h3><p className="muted">Choose up to three active products to display over this banner. Leave blank to use recent products automatically.</p>
    {[0,1,2].map(i=><Field key={i} label={'Product '+(i+1)}><select value={ids[i]||''} onChange={e=>{const next=[...ids];next[i]=e.target.value;onChange([...new Set(next.filter(Boolean))]);}}><option value="">Automatic / none</option>{ids[i]&&!products.some(p=>p._id===ids[i])&&<option value={ids[i]}>Unavailable product</option>}{products.filter(p=>(p.status==='active'||p._id===ids[i])&&(!ids.includes(p._id)||p._id===ids[i])).map(p=><option key={p._id} value={p._id}>{p.title}</option>)}</select></Field>)}
  </div>;
}
function SettingsForm({initial,section}){
  const [form,setForm]=useState(initial),[message,setMessage]=useState({}),[busy,setBusy]=useState(false);
  const {refreshConfig}=useStore(),tab=settingsTabs[section];
  const catalog=useLoad(['banners','skin-concerns'].includes(section)?'/admin/products':null);
  const field=(key,value)=>setForm(old=>({...old,[key]:value}));
  async function save(event){
    event.preventDefault();setBusy(true);setMessage({});
    try{
      const payload=Object.fromEntries(tab.fields.map(key=>[key,form[key]??(['categoryMedia','collectionMedia','skinConcerns','coupons','zones','banners'].includes(key)?[]:{})]));
      if(section==='rewards')payload.rewards=rewardRules(form.rewards);
      if(section==='categories'||section==='collections')payload[section]=[...new Set(payload[section].map(x=>x.trim()).filter(Boolean))];
      const result=await request('/admin/settings/'+section,'PATCH',payload);
      setForm(result);refreshConfig?.();setMessage({note:tab.title+' saved.'});
    }catch(error){setMessage({error:error.message});}finally{setBusy(false);}
  }
  const reward=rewardRules(form.rewards);
  const rewardField=(key,value)=>field('rewards',{...reward,[key]:value});
  const taxonomy=section==='categories'||section==='collections',mediaKey=section==='categories'?'categoryMedia':'collectionMedia';
  return <form onSubmit={save}><fieldset className="stack" disabled={busy}>
    <Message {...message}/>
    {taxonomy&&<><section className="panel"><h2>{tab.title} list</h2><Field label={tab.title+' · one per line'}><textarea rows={4} value={(form[section]||[]).join('\n')} onChange={e=>field(section,e.target.value.split('\n'))}/></Field><p className="muted">Use the same name in each product to include it in this group.</p></section>
    <section className="panel"><h2>Images & banners</h2><TaxonomyMedia names={form[section]||[]} rows={form[mediaKey]||[]} onChange={v=>field(mediaKey,v)}/></section></>}
    {section==='rewards'&&<section className="panel stack"><h2>Reward programme</h2>
      <label className="check"><input type="checkbox" checked={reward.enabled} onChange={e=>rewardField('enabled',e.target.checked)}/> Enable reward coins</label>
      <label className="check"><input type="checkbox" checked={reward.welcomeEnabled} onChange={e=>rewardField('welcomeEnabled',e.target.checked)}/> Enable new account bonus</label>
      <div className="field-grid"><Field label="Welcome coins" type="number" min="0" max="1000000" step="1" required value={reward.welcomeCoins} onChange={e=>rewardField('welcomeCoins',Number(e.target.value))}/>
        <Field label="Coins earned per ₹100" type="number" min="0" max="100" step="1" required value={reward.coinsPer100} onChange={e=>rewardField('coinsPer100',Number(e.target.value))}/>
        <Field label="Redemption value (₹ per coin)" type="number" min="1" max="100" step="1" required value={reward.coinValue} onChange={e=>rewardField('coinValue',Number(e.target.value))}/>
        <Field label="Minimum wallet balance to redeem (0 = anytime)" type="number" min="0" max="1000000" step="1" required value={reward.minBalance} onChange={e=>rewardField('minBalance',Number(e.target.value))}/>
        <Field label="Minimum purchase amount in ₹ (0 = no minimum)" type="number" min="0" max="1000000" step="1" required value={reward.minOrder} onChange={e=>rewardField('minOrder',Number(e.target.value))}/>
      </div>
      <p>Example: {['250','500','750','1000'].map(n=>'₹'+n+' = '+Math.floor(Number(n)*reward.coinsPer100/100)+' coins').join(' · ')}</p>
      <p className="muted">Coins are earned on merchandise actually paid for, excluding delivery and tax. A minimum ₹1 merchandise payment remains. Turning the programme off prevents new earnings and redemption without deleting saved balances. Existing orders retain their original reward rules.</p>
    </section>}
    {section==='skin-concerns'&&<SkinConcernEditor items={form.skinConcerns||[]} onChange={v=>field('skinConcerns',v)} products={catalog.data||[]}/>}
    {section==='banners'&&<section className="panel"><h2>Carousel banners</h2>{(form.banners||[]).map((b,i)=>{const change=(key,value)=>field('banners',form.banners.map((x,j)=>i===j?{...x,[key]:value}:x));return <div key={i} className="panel"><div className="field-grid"><div><h3>Desktop image</h3><SingleImage label="Upload desktop banner" item={b.image} onChange={v=>change('image',v)}/></div><div><h3>Mobile image (optional)</h3><SingleImage label="Upload mobile banner" item={b.mobileImage} onChange={v=>change('mobileImage',v)}/></div></div><Field label="Headline" value={b.title} onChange={e=>change('title',e.target.value)}/><h3>Description</h3><RichEditor initial={b.description||''} onChange={value=>change('description',value)}/><Field label="Internal link (e.g. /shop)" value={b.link} onChange={e=>change('link',e.target.value)}/><BannerProductPicker ids={b.products||[]} products={catalog.data||[]} onChange={v=>change('products',v)}/><button type="button" className="text" onClick={()=>field('banners',form.banners.filter((_,j)=>i!==j))}>Remove banner</button></div>;})}<button type="button" className="outline" disabled={(form.banners||[]).length>=8} onClick={()=>field('banners',[...(form.banners||[]),{title:'',description:'',link:'/shop',image:null}])}>Add banner</button></section>}
    {section==='promotion'&&<><PromotionEditor value={form.promotion||{}} onChange={v=>field('promotion',v)}/>{form.promotion?.code&&!form.coupons?.some(c=>c.code===form.promotion.code.trim().toUpperCase()&&c.active&&c.showAtCheckout!==false&&(!c.expiresAt||+new Date(c.expiresAt)>Date.now()))&&<p className="notice error">The advertised code is not an active, visible, unexpired coupon. <Link to="/admin/coupons">Configure it under Coupons</Link> before advertising it.</p>}</>}
    {section==='journal-banner'&&<section className="panel journal-settings">
      <div className="journal-settings-fields"><h2>Banner content</h2>
        <Field label="Headline" maxLength={100} placeholder={journalDefaults.title} value={form.journalBanner?.title||''} onChange={e=>field('journalBanner',{...form.journalBanner,title:e.target.value})}/>
        <Field label="Description"><textarea rows={4} maxLength={500} placeholder={journalDefaults.description} value={form.journalBanner?.description||''} onChange={e=>field('journalBanner',{...form.journalBanner,description:e.target.value})}/></Field>
        <SingleImage label="Upload / choose banner image" item={form.journalBanner?.image} onChange={v=>field('journalBanner',{...form.journalBanner,image:v})}/>
        <p className="muted">Choose a landscape image. Leave fields blank or remove the image to use the default design. Save below to publish.</p>
        <button type="button" className="outline" onClick={()=>field('journalBanner',{title:'',description:'',image:null})}>Restore default banner</button>
      </div>
      <div className="journal-settings-preview"><h2>Live preview</h2><JournalBanner banner={form.journalBanner} preview/></div>
    </section>}
    {section==='social'&&<section className="panel"><h2>Contact and social channels</h2>{['email','phone','hours','address','whatsapp','instagram','facebook','youtube'].map(key=><Field key={key} label={key==='whatsapp'?'WhatsApp number with country code':key} value={form.social?.[key]||''} onChange={e=>field('social',{...form.social,[key]:e.target.value})}/>)}</section>}
    {section==='policies'&&<section className="panel"><h2>Help and policy pages</h2><p>Enter your actual store terms and support information before launch.</p>{['help','faq','terms','privacy','shipping','returns'].map(key=><section className="policy-editor" key={key}><h3>{key==='faq'?'Legacy FAQ content (used only when no FAQ questions are entered)':nice(key)}</h3><RichEditor initial={form.policies?.[key]||''} onChange={value=>field('policies',{...form.policies,[key]:value})}/></section>)}<h2>FAQ questions & answers</h2><Rows items={form.policies?.faqItems||[]} onChange={faqItems=>field('policies',{...form.policies,faqItems})} fields={ [['question','Question'],['answer','Answer','rich']] } label="FAQ" empty={()=>({id:crypto.randomUUID(),question:'',answer:''})}/></section>}
    {section==='tax'&&<section className="panel"><h2>Checkout tax</h2><Field label="Tax percent" type="number" min="0" max="100" step="0.01" value={form.taxBps/100} onChange={e=>field('taxBps',Math.round(Number(e.target.value)*100))}/><p className="muted">This is a store-wide rate. Configure the rate applicable to your store and products.</p></section>}
    {section==='delivery'&&<section className="panel"><h2>Shipping & returns</h2>
      <Field label="Return window in days" type="number" min="1" max="365" value={form.returnDays} onChange={e=>field('returnDays',Number(e.target.value))}/>
      <label className="check"><input type="checkbox" checked={form.cod} onChange={e=>field('cod',e.target.checked)}/> Enable cash on delivery</label>
      <p className="muted">Specific PIN code prefixes take priority. The All Over India zone covers other valid Indian PIN codes. Set the shipping fee, COD and delivery days before saving.</p>
      <div className="actions india-zone-tools"><button type="button" className="outline" disabled={(form.zones||[]).length>=60&&!(form.zones||[]).some(z=>!String(z.prefix||'').trim())} onClick={()=>{
        const zones=form.zones||[],index=zones.findIndex(z=>!String(z.prefix||'').trim());
        field('zones',index<0?[...zones,{name:'All Over India',prefix:'',fee:null,freeAbove:null,cod:false,deliveryMinDays:3,deliveryMaxDays:7}]:zones.map((z,i)=>i===index?{...z,name:'All Over India',prefix:''}:z));
      }}>Add All Over India zone</button>{(form.zones||[]).some(z=>!String(z.prefix||'').trim()&&z.name==='All Over India')&&<span className="muted">All Over India zone added. Save delivery settings to enable it.</span>}</div>
      <Rows items={form.zones||[]} onChange={value=>field('zones',value)} label="zone" empty={{name:'',prefix:'',fee:0,freeAbove:null,cod:false,deliveryMinDays:3,deliveryMaxDays:5}}
        fields={ [['name','Zone name'],['prefix','PIN code prefix (blank = All India)'],['fee','Delivery fee (₹)','money'],['freeAbove','Free shipping above (₹)','money'],['deliveryMinDays','Earliest delivery (calendar days)','number'],['deliveryMaxDays','Latest delivery (calendar days)','number'],['cod','Allow COD','checkbox']] }/>
    </section>}
    {section==='coupons'&&<section className="panel"><h2>Coupons & free gifts</h2><p className="muted">Create fixed or percentage discounts, or award a selected free product on qualifying orders. Set per-account and total usage limits; 0 means unlimited. Order creation counts as a use, even if payment is later cancelled.</p><CouponEditor items={form.coupons||[]} onChange={value=>field('coupons',value)}/>
    </section>}<div className="admin-save"><button>{busy?'Saving…':'Save '+tab.title.toLowerCase()}</button></div>
  </fieldset></form>;
}
export function SettingsPage({section}){
  const {user}=useStore(),record=useLoad(section&&user.role==='admin'?'/admin/settings':null);
  if(user.role!=='admin')return <Empty>Administrator access required.</Empty>;
  if(!section)return <><Heading title="Store settings"/><div className="settings-cards">{Object.entries(settingsTabs).map(([key,{title,description,icon:Icon}])=><Link className="panel settings-card" to={'/admin/'+key} key={key}><div className="metric-icon"><Icon size={22}/></div><h2>{title}</h2><p>{description}</p></Link>)}</div></>;
  const tab=settingsTabs[section];
  return <><p className="breadcrumb"><Link to="/admin/settings">Store settings</Link> / {tab.title}</p><div className="admin-overview-title"><div><h1>{tab.title}</h1><p>{tab.description}</p></div></div><Load record={record}>{data=><SettingsForm key={section} initial={data} section={section}/>}</Load></>;
}
export function People(){
  const record=useLoad('/admin/users'),{user}=useStore(),[message,setMessage]=useState({}),[busy,setBusy]=useState('');
  async function update(id,role){
    setBusy(id);setMessage({});
    try{await request('/admin/users/'+id,'PATCH',{role});record.reload();setMessage({note:'Role saved.'});}
    catch(error){setMessage({error:error.message});}finally{setBusy('');}
  }
  return <><Heading title="People & permissions"/><Message {...message}/><Load record={record}>{rows=><div className="table-wrap"><table>
    <thead><tr><th>Name</th><th>Email</th><th>Reward coins</th><th>Role</th></tr></thead><tbody>{rows.map(row=><tr key={row._id}><td>{row.name}</td><td>{row.email||row.phone||'—'}</td><td>{row.rewardBalance||0}</td>
      <td><select aria-label={'Role for '+row.name} disabled={row._id===user.id||busy===row._id} value={row.role} onChange={e=>update(row._id,e.target.value)}>
        {['customer','staff','editor','admin'].map(role=><option key={role}>{role}</option>)}
      </select></td></tr>)}</tbody></table></div>}</Load></>;
}
export function Activity(){
  const record=useLoad('/admin/audit');
  return <><Heading title="Inventory and order activity"/><Load record={record}>{rows=>rows.length?<div className="table-wrap"><table>
    <thead><tr><th>Event</th><th>Record</th><th>Time</th><th>Details</th></tr></thead><tbody>{rows.map(row=><tr key={row._id}><td>{nice(row.type)}</td>
      <td>{row.entity||'—'}</td><td>{new Date(row.createdAt).toLocaleString()}</td><td>{JSON.stringify(row.detail)}</td></tr>)}</tbody>
  </table></div>:<Empty>No activity yet.</Empty>}</Load></>;
}

function InquiryCard({row,onChange}){
  const [draft,setDraft]=useState(''),[open,setOpen]=useState(false),[busy,setBusy]=useState(false),[feedback,setFeedback]=useState({}),[replyId,setReplyId]=useState(()=>crypto.randomUUID());
  async function update(){
    setBusy(true);setFeedback({});
    try{await request('/admin/inquiries/'+row._id,'PATCH',{status:row.status==='resolved'?'new':'resolved'});onChange();}
    catch(e){setFeedback({error:e.message});}finally{setBusy(false);}
  }
  async function reply(e){
    e.preventDefault();setBusy(true);setFeedback({});
    try{
      await request('/admin/inquiries/'+row._id+'/reply','POST',{message:draft,replyId});
      setDraft('');setReplyId(crypto.randomUUID());setOpen(false);setFeedback({note:'Reply queued for email delivery. Refresh to check its status.'});onChange();
    }catch(err){setFeedback({error:err.message});}finally{setBusy(false);}
  }
  return <article className="panel inquiry-card">
    <div className="section-head"><h3>{row.name}</h3><span>{dateTime(row.createdAt)} IST · {row.status}</span></div>
    <p><a href={'mailto:'+row.email}>{row.email}</a> · {row.phone}</p>
    <p className="inquiry-message">{row.message}</p>
    <Message {...feedback}/>
    <div className="actions"><button disabled={busy} onClick={()=>setOpen(v=>!v)}>{open?'Close reply':'Reply by email'}</button><button disabled={busy} className="outline" onClick={update}>{row.status==='resolved'?'Reopen':'Mark resolved'}</button></div>
    {open&&<form className="inquiry-reply" onSubmit={reply}>
      <p><strong>To:</strong> {row.email}</p>
      <Field label="Your reply"><textarea required rows={5} maxLength={4000} value={draft} onChange={e=>{setDraft(e.target.value);setReplyId(crypto.randomUUID());}} placeholder="Write your response to this customer…"/></Field>
      <button disabled={busy||!draft.trim()}>{busy?'Queueing…':'Send email reply'}</button>
    </form>}
    {!!row.replies?.length&&<section className="inquiry-history"><h3>Reply history</h3>{row.replies.map(reply=><div className="inquiry-reply-item" key={reply._id}><div className="section-head"><small>{dateTime(reply.createdAt)} IST</small><span className={'reply-status '+reply.status}>{reply.status==='sent'?'Sent via SMTP':reply.status==='simulated'?'Demo only (not sent)':reply.status==='failed'?'Delivery failed':reply.status==='retrying'?'Retrying':'Queued'}</span></div><p className="inquiry-message">{reply.message}</p></div>)}</section>}
  </article>;
}
export function Inquiries(){
  const record=useLoad('/admin/inquiries');
  return <><Heading title="Support inbox"><button className="outline" onClick={record.reload}>Refresh</button></Heading><Load record={record}>{rows=>rows.length?<div className="stack">{rows.map(row=><InquiryCard key={row._id} row={row} onChange={record.reload}/>)}</div>:<Empty>No inquiries yet.</Empty>}</Load></>;
}
