import {uniqueFaqs} from '../shared/commerce.js';
import {developerName,whatsappUrl} from '../shared/branding.js';
import React,{lazy,Suspense,useEffect,useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {BrowserRouter,Link,NavLink,Navigate,Route,Routes,useLocation,useNavigate} from 'react-router-dom';
import {Wallet,Heart,ShoppingBag,UserRound,Search,Headphones,ScanFace,Users,Play,Mail,MessageCircle,Menu,X,ChevronDown,Phone,MapPin,Send} from 'lucide-react';
import {Store,useStore} from './state';
import {CartDrawer} from './cart-drawer';
import {Detail,Home,HomeConnection,Shop,TaxonomyPage,SkinConcernPage} from './shop';
import {AccountLayout,Addresses,Auth,SignOut,Cart,Checkout,OrderDetail,OrderHistory,PrintInvoice,Profile,Wishlist,Notifications,RewardsWallet} from './customer';
import {Empty,Message,Heading,Rich,Field,useLoad} from './ui';
import {request} from './api';
import {useAnalytics} from './analytics';
import {routeSEO,usePageSEO} from './seo.jsx';
import {ConsultationPage} from './consultation';
import {AboutPage} from './reviews';
import {BrandLogo} from './brand';
import './styles.css';
import './banners.css';
import './premium.css';
import './consultation.css';
import './home-layout.css';
import contactPhoto from './assets/skincare-campaign.png';

function WhatsAppIcon({size=24}){
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20.6 11.7a8.6 8.6 0 0 1-12.9 7.5L3 20.5l1.3-4.7a8.6 8.6 0 1 1 16.3-4.1Z"/><path d="m9 7-1.5.5c-.5.3-.5 1.4-.1 2.6 1 3 3.7 5.6 6.7 6 .9.1 1.8-.5 2-1.3l.3-1.1-3-1.5-.8 1c-1.6-.7-2.7-1.9-3.3-3.3l.9-.8L9 7Z"/></svg>;
}
function InstagramIcon(){return <svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.2" cy="6.9" r="1" fill="currentColor" stroke="none"/></svg>;}
function YoutubeIcon(){return <svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true"><rect x="2" y="5" width="20" height="14" rx="4"/><path d="m10 9 5 3-5 3Z" fill="currentColor" stroke="none"/></svg>;}
const Admin=lazy(()=>import('./admin-routes.jsx'));
const account=Component=><AccountLayout><Component/></AccountLayout>;
const pages={help:'Contact',faq:'Frequently asked questions',terms:'Terms & conditions',privacy:'Privacy policy',shipping:'Shipping & delivery',returns:'Returns & refunds'};
function ContactForm({social}){
  const {user}=useStore(),[busy,setBusy]=useState(false),[message,setMessage]=useState({});
  async function send(e){e.preventDefault();const form=e.currentTarget;setBusy(true);setMessage({});try{const result=await request('/contact','POST',Object.fromEntries(new FormData(form)));setMessage({note:'Message received. Your reference is '+result.id.slice(-8).toUpperCase()+'.'});form.reset();}catch(err){setMessage({error:err.message});}finally{setBusy(false);}}
  return <section className="contact-layout section"><div className="contact-info"><h2>Let's talk about your order or query.</h2><p>Our support team can help with store questions, orders and delivery.</p>
    {social.email&&<a className="contact-method" href={'mailto:'+social.email}><Mail size={23}/><div><strong>Email us</strong><span>{social.email}</span></div></a>}
    {social.phone&&<a className="contact-method" href={'tel:'+social.phone.replace(/[^+0-9]/g,'')}><Phone size={23}/><div><strong>Call us</strong><span>{social.phone}</span>{social.hours&&<small>{social.hours}</small>}</div></a>}
    {social.address&&<div className="contact-method"><MapPin size={23}/><div><strong>Business address</strong><span>{social.address}</span></div></div>}
    {social.whatsapp&&<a className="contact-method" href={'https://wa.me/'+social.whatsapp.replace(/\D/g,'')} target="_blank" rel="noreferrer"><MessageCircle size={23}/><div><strong>WhatsApp</strong><span>Chat with customer support</span></div></a>}
    <Link className="button outline" to="/account/orders">Track an order</Link></div>
    <form className="panel contact-form" onSubmit={send}><h2>Send us a message</h2><Message {...message}/><fieldset disabled={busy}><Field label="Full name" name="name" required maxLength={80} defaultValue={user?.name||''}/><Field label="Email address" name="email" required type="email" defaultValue={user?.email||''}/><Field label="Phone number" name="phone" required type="tel" defaultValue={user?.phone||''} maxLength={20} placeholder="+91 98765 43210"/><Field label="Message"><textarea required name="message" rows={5} maxLength={3000} placeholder="How can we help?"/></Field><button><Send size={18}/>{busy?'Sending…':'Send message'}</button></fieldset></form></section>;
}
function Support({kind}){
  const {config}=useStore(),social=config.social||{},policies=config.policies||{};
  const defaults=[['How can I track my order?','Sign in and open My orders to search your order reference and see its latest status.'],['How is delivery calculated?','Your postcode determines delivery fees and the expected delivery date when a zone estimate is configured.'],['How can I request a return?','Open the delivered order in your account to check return eligibility.']];
  const configured=uniqueFaqs(policies.faqItems),legacy=typeof policies.faq==='string'&&policies.faq.replace(/<[^>]*>/g,'').replace(/&nbsp;/g,' ').trim();
  const faqs=configured.length?configured:legacy?[]:defaults.map(([question,answer])=>({question,answer}));
  return <section className={'support-page support-refresh'+(kind==='help'?' contact-page':'')}><p className="breadcrumb"><Link to="/">Home</Link> / {pages[kind]}</p>
    {kind==='help'?<section className="contact-banner full-image-banner" aria-label="Contact"><img className="banner-background" src={contactPhoto} alt="" fetchPriority="high"/><div className="banner-copy"><h1>Contact</h1><p>Questions about your order or skincare essentials? Get in touch with our team.</p></div></section>:<Heading title={pages[kind]}/>}
    {(kind==='faq'?!configured.length&&legacy:(policies[kind]||kind!=='help'))&&<div className="panel policy">{policies[kind]?<Rich html={policies[kind]}/>:<p>Current store policy has not been provided. Contact the store for details.</p>}</div>}
    {kind==='faq'&&faqs.length>0&&<section className="faq-section">{faqs.map((row,i)=><details className="faq-card" key={i}><summary>{row.question}<ChevronDown size={19}/></summary><Rich html={row.answer}/></details>)}</section>}
    {kind==='help'&&<><ContactForm social={social}/><HomeConnection contactPage/></>}
  </section>;
}
function OfferBar({offer}){
  if(!offer?.bar||!offer.announcement)return null;
  return <div className="offer-bar"><Link to={offer.link||'/shop'} aria-label={offer.announcement}><div className="offer-track"><span>{offer.announcement}　 •　 {offer.announcement}　 •　 </span><span aria-hidden="true">{offer.announcement}　 •　 {offer.announcement}　 •　 </span></div></Link></div>;
}
function OfferPopup({offer}){
  const ref=useRef(null),[copied,setCopied]=useState(false);
  const signature=JSON.stringify(offer);
  useEffect(()=>{
    if(!offer?.popup||!offer.title)return;
    let seen=false;try{seen=sessionStorage.getItem('sd-offer')===signature;}catch{}
    if(seen)return;
    const timer=setTimeout(()=>{if(!ref.current?.open&&!document.querySelector('dialog[open],.cart-drawer[aria-modal="true"]')){ref.current?.showModal();try{sessionStorage.setItem('sd-offer',signature);}catch{}}},1200);
    return()=>{clearTimeout(timer);if(ref.current?.open)ref.current.close();};
  },[signature]);
  if(!offer?.popup||!offer.title)return null;
  const close=()=>ref.current?.close();
  return <dialog ref={ref} className="offer-dialog" aria-label={offer.title} onClick={e=>{if(e.target===e.currentTarget)close();}}>
    <div className={'offer-content offer-'+(offer.theme||'dark')}><button className="modal-close" onClick={close} aria-label="Close offer"><X size={21}/></button>
    {offer.image?.src&&<img src={offer.image.src} alt={offer.image.alt||''}/>}
    <div className="offer-copy"><h2>{offer.title}</h2><p>{offer.description}</p>{offer.code&&<button type="button" className="offer-code" onClick={async()=>{try{await navigator.clipboard.writeText(offer.code);setCopied(true);}catch{setCopied(false);}}}>{offer.code} <small>{copied?'Copied':'Copy code'}</small></button>}<Link className="button" to={offer.link||'/shop'} onClick={close}>{offer.button||'Shop now'}</Link></div></div>
  </dialog>;
}
function permittedAdmin(role,path){
  if(role==='admin')return true;
  const section=path.split('/')[2]||'';
  return role==='staff'?['','orders','inquiries','consultations','activity'].includes(section):role==='editor'?['','posts','media'].includes(section):false;
}
function WelcomeCoins({user}){
  const [coins,setCoins]=useState(0);
  const requested=useRef(null);
  useEffect(()=>{if(!user?.id){requested.current=null;setCoins(0);return;}if(requested.current===user.id)return;requested.current=user.id;request('/account/welcome-coins/claim','POST').then(data=>{if(requested.current===user.id)setCoins(data.coins||0);}).catch(()=>{requested.current=null;});},[user?.id]);
  useEffect(()=>{if(!coins)return;const close=e=>{if(e.key==='Escape')setCoins(0);};window.addEventListener('keydown',close);return()=>window.removeEventListener('keydown',close);},[coins]);
  if(!coins)return null;
  return <div className="welcome-coins-overlay" onClick={()=>setCoins(0)}><section role="dialog" aria-modal="true" aria-labelledby="welcome-coins-title" className="welcome-coins-modal" onClick={e=>e.stopPropagation()}><button className="welcome-coins-close" aria-label="Close" onClick={()=>setCoins(0)}><X size={22}/></button><div className="welcome-confetti" aria-hidden="true">{Array.from({length:18},(_,i)=><i key={i} style={{left:`${(i*37)%100}%`,animationDelay:`${i%6*.12}s`,background:['#b98a43','#e5c88b','#98715b'][i%3]}}/>)}</div><div className="welcome-coin-icon" aria-hidden="true">★</div><h2 id="welcome-coins-title">Congratulations!</h2><p>Welcome to SolveraDerma Rewards</p><strong>+{coins} Coins</strong><p>Your welcome coins have been added to your wallet.</p><button autoFocus className="welcome-coins-action" onClick={()=>setCoins(0)}>Start Shopping</button></section></div>;
}
function Layout(){
  const {user,ready,cart,error,config,openCart,closeCart}=useStore(),location=useLocation(),navigate=useNavigate();
  const wallet=useLoad(user&&!location.pathname.startsWith('/admin')?'/account/rewards':null);
  useEffect(()=>{if(user&&!location.pathname.startsWith('/admin'))wallet.reload();},[user?.id,location.pathname]);
  const seo=routeSEO(location.pathname,location.search);
  usePageSEO(seo.title,undefined,!seo.detail);
  useAnalytics(location,seo.detail?location.pathname.split('/').at(-1).replaceAll('-',' '):routeSEO(location.pathname).title||'SolveraDerma');
  const [query,setQuery]=useState(''),[mobile,setMobile]=useState(false);
  const social={...(config.social||{}),whatsapp:config.social?.whatsapp||''},admin=location.pathname.startsWith('/admin');
  useEffect(()=>{setMobile(false);closeCart();if(location.hash==='#skin-concerns'){const frame=requestAnimationFrame(()=>document.getElementById('skin-concerns')?.scrollIntoView());return ()=>cancelAnimationFrame(frame);}window.scrollTo(0,0);},[location.pathname,location.search,location.hash]);
  const search=e=>{e.preventDefault();navigate('/shop?q='+encodeURIComponent(query));};
  const protectedAccount=/^\/account(?:\/|$)/.test(location.pathname);
  if(ready&&((admin&&!permittedAdmin(user?.role,location.pathname))||(protectedAccount&&!user)))return <Navigate to="/" replace/>;
  return <>
    {!admin&&<WelcomeCoins user={user}/>}
    {!admin&&<header className="site-header"><div className="top-strip"><span>Advance Skincare Solution</span><Link to="/account/orders">Track order</Link><Link to="/help">Contact</Link></div>
    <OfferBar offer={config.promotion}/><div className="wrap header-row main-header">
      <Link className="brand brand-wordmark" to="/" aria-label="Solvera Derma home"><BrandLogo decorative/></Link>
      <form className="header-search" onSubmit={search}><Search size={20}/><input aria-label="Search products" placeholder="Search products, collections and more" value={query} onChange={e=>setQuery(e.target.value)}/><button type="submit" aria-label="Search"><Search size={18}/></button></form>
      <nav aria-label="Account navigation" className="quick-links">
        <NavLink to="/help"><Headphones size={21}/><span>Help</span></NavLink><NavLink to="/wishlist"><Heart size={21}/><span>Saved</span></NavLink>
        <NavLink className="header-wallet" to={user?'/account/rewards':'/register'}><Wallet size={21}/><span>{user?(wallet.data?Math.max(0,wallet.data.balance)+' coins':'Wallet'):'Wallet'}</span></NavLink><NavLink to={user?'/account':'/login'}><UserRound size={21}/><span>{user?'Profile':'Sign in'}</span></NavLink>
        <button type="button" className="bag header-bag" onClick={openCart} aria-label={'Open shopping bag, '+cart.reduce((sum,row)=>sum+row.quantity,0)+' items'} aria-haspopup="dialog"><ShoppingBag size={21}/><span>{cart.reduce((sum,row)=>sum+row.quantity,0)}</span></button>
        {user&&user.role!=='customer'&&<NavLink to="/admin">Admin</NavLink>}
      </nav><button className="menu-toggle outline" aria-label="Toggle navigation" onClick={()=>setMobile(!mobile)}>{mobile?<X/>:<Menu/>}</button>
    </div><nav className={'wrap category-nav '+(mobile?'open':'')} aria-label="Main navigation"><NavLink to="/">Home</NavLink><NavLink to="/shop">Shop all</NavLink>
      <div className="nav-dropdown"><Link to="/categories">Categories <ChevronDown size={15}/></Link><div className="nav-menu">{(config.categories||[]).map(name=><Link key={name} to={'/shop?category='+encodeURIComponent(name)}>{name}</Link>)}</div></div>
      <div className="nav-dropdown"><Link to="/collections">Collections <ChevronDown size={15}/></Link><div className="nav-menu">{(config.collections||[]).map(name=><Link key={name} to={'/shop?collection='+encodeURIComponent(name)}>{name}</Link>)}</div></div>
      <div className="nav-dropdown"><Link to="/skin-concerns">Skin concerns <ChevronDown size={15}/></Link><div className="nav-menu">{(config.skinConcerns||[]).length?(config.skinConcerns||[]).map(c=><Link key={c.name} to={'/shop?tag='+encodeURIComponent(c.tag)}>{c.name}</Link>):<Link to="/skin-concerns">Browse skin concerns</Link>}</div></div>
      <NavLink className="mobile-wallet-link" to={user?'/account/rewards':'/register'}>Wallet {user&&wallet.data?`(${Math.max(0,wallet.data.balance)} coins)`:null}</NavLink><NavLink to="/consultation">Doctor Consultation</NavLink><NavLink to="/journal">Journal</NavLink><NavLink to="/help">Contact</NavLink>
    </nav></header>}
    {admin&&<header className="admin-topbar"><div className="wrap admin-topbar-inner"><Link className="brand brand-wordmark" to="/admin" aria-label="Solvera Derma admin"><BrandLogo decorative/></Link><span className="admin-topbar-label">Admin workspace</span><div className="actions"><Link className="button outline" to="/">View store</Link><Link className="admin-profile-link" to="/account"><UserRound size={20}/><span>Account</span></Link></div></div></header>}
    <main className={'wrap '+(admin?'workspace-wrap':'')}>
      <Message error={error}/>
      <Suspense fallback={<p role="status">Loading workspace…</p>}><Routes>
        <Route path="/" element={<Home/>}/><Route path="/about" element={<AboutPage/>}/><Route path="/consultation" element={<ConsultationPage/>}/><Route path="/shop" element={<Shop/>}/><Route path="/shop/:slug" element={<Detail/>}/>
        <Route path="/skin-concerns" element={<SkinConcernPage/>}/><Route path="/categories" element={<TaxonomyPage/>}/><Route path="/collections" element={<TaxonomyPage collection/>}/>
        <Route path="/journal" element={<Shop blog/>}/><Route path="/journal/:slug" element={<Detail blog/>}/>
        <Route path="/wishlist" element={<Wishlist/>}/><Route path="/cart" element={<Cart/>}/><Route path="/checkout" element={<Checkout/>}/><Route path="/login" element={<Auth key="login"/>}/><Route path="/register" element={<Auth key="register" register/>}/><Route path="/signout" element={<SignOut/>}/>
        <Route path="/account" element={account(Profile)}/><Route path="/account/rewards" element={account(RewardsWallet)}/><Route path="/account/addresses" element={account(Addresses)}/><Route path="/account/notifications" element={account(Notifications)}/>
        <Route path="/account/orders" element={account(OrderHistory)}/><Route path="/account/orders/:id" element={account(OrderDetail)}/><Route path="/account/orders/:id/invoice" element={<PrintInvoice/>}/><Route path="/admin/orders/:id/invoice" element={<PrintInvoice admin/>}/>
        {Object.keys(pages).map(kind=><Route key={kind} path={'/'+kind} element={<Support kind={kind}/>}/>)}
        <Route path="/admin/*" element={<Admin/>}/>
        <Route path="*" element={<Navigate to="/" replace/>}/>
      </Routes></Suspense>
    </main>
    {!admin&&<CartDrawer/>}
    {location.pathname==='/'&&<OfferPopup offer={config.promotion}/>}
    {!admin&&<nav className="mobile-dock" aria-label="Mobile shopping"><NavLink to="/" end><span>⌂</span>Home</NavLink><NavLink to="/shop"><Search size={20}/>Shop</NavLink><NavLink to="/wishlist"><Heart size={20}/>Saved</NavLink><button onClick={openCart}><ShoppingBag size={20}/>Bag ({cart.reduce((sum,row)=>sum+row.quantity,0)})</button><NavLink to={user?'/account':'/login'}><UserRound size={20}/>{user?'Account':'Sign in'}</NavLink></nav>}
    {!admin&&<footer className="site-footer"><div className="wrap footer-grid"><div><Link className="brand brand-wordmark" to="/" aria-label="Solvera Derma home"><BrandLogo decorative/></Link><p>Discover skincare products and build your everyday routine.</p><div className="social-links">{[['instagram',InstagramIcon],['youtube',YoutubeIcon],['facebook',Users]].map(([key,Icon])=>social[key]&&<a key={key} href={social[key]} target="_blank" rel="noreferrer" aria-label={key}><Icon size={23}/></a>)}{social.email&&<a href={'mailto:'+social.email} aria-label="Email"><Mail size={21}/></a>}{social.whatsapp&&<a href={'https://wa.me/'+social.whatsapp.replace(/\D/g,'')} target="_blank" rel="noreferrer" aria-label="WhatsApp"><WhatsAppIcon size={23}/></a>}</div></div>
      <div><h3>Explore</h3><Link to="/shop">Shop all</Link><Link to="/categories">Categories</Link><Link to="/collections">Collections</Link><Link to="/journal">Journal</Link><Link to="/about">About Us</Link></div>
      <div><h3>Customer care</h3><Link to="/consultation">Doctor Consultation</Link><Link to="/help">Contact</Link><Link to="/faq">FAQs</Link><Link to="/account/orders">Track an order</Link><Link to="/shipping">Shipping</Link><Link to="/returns">Returns</Link></div>
      <div><h3>Information</h3><Link to="/terms">Terms & conditions</Link><Link to="/privacy">Privacy policy</Link><Link to="/account/notifications">Email preferences</Link></div>
    </div><div className="wrap footer-bottom"><span>© {new Date().getFullYear()} SolveraDerma</span><a className="developer-credit" href={whatsappUrl} target="_blank" rel="noreferrer">Developed by {developerName}</a></div></footer>}
    {!admin&&<a
      href="/skin-studio/"
      className={'skin-studio-float'+(social.whatsapp?' has-whatsapp':'')}
      title="Scan Your Skin — Skin Studio"
      aria-label="Open Skin Studio face scan"
    >
      <ScanFace size={29} strokeWidth={1.7} aria-hidden="true"/>
    </a>}
    {social.whatsapp&&!admin&&<a className="whatsapp-float" href={'https://wa.me/'+social.whatsapp.replace(/\D/g,'')+'?text='+encodeURIComponent('Hello SolveraDerma, I need assistance.')} target="_blank" rel="noreferrer" aria-label="Chat on WhatsApp"><WhatsAppIcon size={26}/></a>}
  </>;
}
createRoot(document.getElementById('root')).render(<BrowserRouter><Store><Layout/></Store></BrowserRouter>);
