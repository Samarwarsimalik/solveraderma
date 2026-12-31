import {uniqueFaqs} from '../shared/commerce.js';
import {journalDefaults} from '../shared/journal.js';
import React,{useEffect,useRef,useState} from 'react';
import {usePageSEO} from './seo.jsx';
import {ProductReviews,TestimonialCard} from './reviews';
import {ConsultationBanner} from './consultation';
import {HomeCarousel} from './home-carousel';
import skincareFallback from './assets/skincare-fallback.png';
import storyPhoto from './assets/skincare-story.png';
import campaignPhoto from './assets/skincare-campaign.png';
import {Link,useParams,useSearchParams} from 'react-router-dom';
import {ArrowUpRight,Heart,ShoppingBag,Search,Truck,Headphones,ShieldCheck,Play,Pause,ChevronLeft,ChevronRight,Mail,MessageCircle,Camera,Users,ArrowRight,ImageIcon,Eye,X,ZoomIn} from 'lucide-react';
import {useStore} from './state';
import {money} from './api';
import {Empty,Field,Heading,Image,Load,Message,Rich,useLoad} from './ui';

const plain=value=>new DOMParser().parseFromString(value||'','text/html').body.textContent;
function WishlistHeart({item,detail=false}){
  const {savedIds,wishlist,ready}=useStore(),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const saved=savedIds.includes(item._id);
  async function toggle(){
    setBusy(true);setError('');
    try{await wishlist(item._id,!saved);}catch(e){setError(e.message);}finally{setBusy(false);}
  }
  return <><button type="button" className={detail?'outline product-save':'product-heart '+(saved?'is-saved':'')} aria-label={(saved?'Remove from wishlist: ':'Add to wishlist: ')+item.title} title={saved?'Remove from wishlist':'Add to wishlist'} aria-pressed={saved} disabled={!ready||busy} onClick={toggle}><Heart size={20} fill={saved?'currentColor':'none'}/>{detail&&(saved?'Saved':'Save')}</button>{error&&<span role="alert" className={detail?'notice error':'wishlist-error'}>{error}</span>}</>;
}
export function Card({item,blog}){
  const photo=blog?item.featured:item.images?.[0];
  const {add,cart,ready}=useStore(),[notice,setNotice]=useState(''),[quick,setQuick]=useState(false);
  const inCart=cart.some(row=>row.product===item._id);
  const soldOut=!blog&&!(item.variants||[]).some(v=>v.stock>0);
  const stock=!blog?(item.variants||[]).reduce((sum,v)=>sum+Math.max(0,v.stock||0),0):0;
  const variants=!blog&&(soldOut?(item.variants||[]):(item.variants||[]).filter(v=>v.stock>0));
  const variant=!blog&&variants?.reduce((best,row)=>!best||row.price<best.price?row:best,null);
  return <article className={'card '+(blog?'blog-card':'product-card')}><Link to={(blog?'/journal/':'/shop/')+item.slug}>
    <div className="card-photo">{photo?.src?<Image image={photo}/>:blog?<Image image={{src:storyPhoto,alt:"Skincare routine"}}/>:<div className="card-placeholder"><ImageIcon size={30}/><span>Image coming soon</span></div>}{!blog&&soldOut?<span className="sale-tag coming-soon">Coming soon</span>:!blog&&variant?.compare>variant?.price&&<span className="sale-tag">{Math.round((1-variant.price/variant.compare)*100)}% off</span>}</div>
    <div className="card-copy"><p className="label">{item.category}</p><h3>{item.title}</h3>
      {blog?<><p className="blog-date">{item.publishAt?new Date(item.publishAt).toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric',timeZone:'Asia/Kolkata'}):''}</p><p>{plain(item.excerpt)}</p></>:variant&&<p className="card-price">{item.variants.length>1?'From ':''}{money(variant.price)} {variant.compare&&<del>{money(variant.compare)}</del>}</p>}
      {!blog&&<p className={'stock-label '+(soldOut?'out':'')}>{soldOut?'Out of stock':stock+' in stock'}</p>}{blog&&<span className="read-more">Read article <ArrowUpRight size={15}/></span>}
    </div></Link>{!blog&&<><WishlistHeart item={item}/><button type="button" className="quick-view-button product-quick-view" title="Quick view" aria-label="Quick view" onClick={()=>setQuick(true)}><Eye size={19}/></button></>}{!blog&&variant&&<div className="card-action">{inCart?<Link to="/cart" className="button product-cta view-bag"><ShoppingBag size={17}/> View Bag <ArrowRight size={15}/></Link>:soldOut?<button className="product-cta" disabled>Coming soon</button>:item.variants.length===1?<button className="cart-add product-cta" disabled={!ready||!variant.stock} onClick={()=>{const success=add(item._id,variant,1);setNotice(success?'':'Quantity limit reached');}}><ShoppingBag size={17}/> Add to Cart</button>:<button className="product-cta cart-add" onClick={()=>setQuick(true)}>Choose options <ArrowRight size={16}/></button>}{notice&&!inCart&&<small role="status">{notice}</small>}</div>}{quick&&<QuickView item={item} onClose={()=>setQuick(false)}/>}</article>;
}
export function Cards({items,blog}){return items.length?<div className={'cards '+(blog?'blog-grid':'')}>{items.map(item=><Card key={item._id} item={item} blog={blog}/>)}</div>:
  <Empty>{blog?'No articles found.':'No products found.'}</Empty>;}
function TaxonomyTiles({collection=false,items=[],slider=false,heading}){
  const {config}=useStore(),names=[...new Set([...(collection?(config.collections||[]):(config.categories||[])),...items.map(p=>collection?p.collection:p.category)].filter(Boolean))];
  const media=collection?config.collectionMedia:config.categoryMedia;
  const tiles=names.map((name,i)=>{const detail=media?.find(row=>row.name===name);const product=items.find(row=>(collection?row.collection:row.category)===name);return <Link className={'taxonomy-tile '+(collection?'home-collection-tile':'home-category-tile')} key={name} to={'/shop?'+(collection?'collection':'category')+'='+encodeURIComponent(name)}>
    {slider?<div className="taxonomy-media"><Image image={detail?.image||detail?.banner||product?.images?.[0]} fallback={i%2?storyPhoto:skincareFallback}/></div>:<Image image={detail?.image||detail?.banner||product?.images?.[0]} fallback={i%2?storyPhoto:skincareFallback}/>}<div className="taxonomy-copy"><h3>{name}</h3>{collection&&detail?.description&&<span className="taxonomy-description">{plain(detail.description)}</span>}<span className="taxonomy-link">{collection?'Shop collection':'Explore'} <ArrowUpRight size={15}/></span></div></Link>;});
  return names.length?(slider?<HomeCarousel heading={heading} columns={collection?2:4} label={collection?'collections':'categories'}>{tiles}</HomeCarousel>:<div className={collection?'collection-tiles':'category-tiles'}>{tiles}</div>):<>{heading}<Empty>No {collection?'collections':'categories'} available yet.</Empty></>;
}
export function TaxonomyPage({collection=false}){
  const products=useLoad('/products'),title=collection?'Explore our collections':'Shop by category';
  return <><p className="breadcrumb"><Link to="/">Home</Link> / {title}</p><Heading title={title}/><TaxonomyTiles collection={collection} items={products.data||[]}/></>;
}
const fallbackBanners=[
  {title:'Healthy skin. Confident you.',description:'Discover skincare essentials for your everyday routine.',image:{src:campaignPhoto,alt:'Woman enjoying her skincare routine'},link:'/shop'},
  {title:'Your routine starts here.',description:'Explore our product collections and find your everyday essentials.',image:{src:skincareFallback,alt:'Skincare essentials'},link:'/collections'}
];
function HomeHero({banners,products=[]}){
  const [index,setIndex]=useState(0),[paused,setPaused]=useState(false),[hover,setHover]=useState(false),[focus,setFocus]=useState(false);
  const [reduced,setReduced]=useState(()=>window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  useEffect(()=>{const media=window.matchMedia('(prefers-reduced-motion: reduce)');const update=()=>setReduced(media.matches);media.addEventListener('change',update);return()=>media.removeEventListener('change',update);},[]);
  useEffect(()=>{
    if(paused||hover||focus||reduced||banners.length<2)return;
    const timer=setInterval(()=>setIndex(i=>(i+1)%banners.length),6500);
    return ()=>clearInterval(timer);
  },[banners.length,paused,hover,focus,reduced]);
  const active=index%banners.length,banner=banners[active];
  const src=banner.image?.src||skincareFallback;
  const selected=(banner.products||[]).map(id=>products.find(p=>p._id===id)).filter(Boolean);
  const linked=products.find(p=>banner.link==='/shop/'+p.slug);
  const featured=selected.length?selected:[...new Map([...(linked?[linked]:[]),...products.filter(p=>p.variants?.some(v=>v.stock>0)),...products].map(p=>[p._id,p])).values()].slice(0,3);
  const move=delta=>setIndex(i=>(i+delta+banners.length)%banners.length);
  return <section className="home-hero full-image-banner" aria-label="Homepage promotions" onMouseEnter={()=>setHover(true)} onMouseLeave={()=>setHover(false)} onFocusCapture={()=>setFocus(true)} onBlurCapture={e=>{if(!e.currentTarget.contains(e.relatedTarget))setFocus(false);}}>
    <div className="home-hero-inner" key={active}>
      <Link className="home-hero-image-link" to={banner.link||'/shop'} aria-label={banner.title||'Shop skincare'}><picture>{banner.mobileImage?.src&&<source media="(max-width: 700px)" srcSet={banner.mobileImage.src}/>}<img className="home-hero-image banner-background" src={src} alt={banner.image?.alt||banner.title||''} fetchPriority="high"/></picture></Link>
    </div>
    {banners.length>1&&<div className="home-hero-arrows"><button type="button" onClick={()=>move(-1)} aria-label="Previous banner"><ChevronLeft size={24}/></button><button type="button" onClick={()=>move(1)} aria-label="Next banner"><ChevronRight size={24}/></button></div>}
    <div className={'home-hero-caption'+(featured.length?' hero-has-products':'')}><div className="home-hero-message"><div className="home-hero-copy"><h1>{banner.title}</h1><Rich html={banner.description}/></div><div className="hero-editorial-actions"><Link className="button home-primary" to={banner.link||'/shop'}>Shop Products <ArrowRight size={17}/></Link><Link className="button outline hero-consult-link" to="/consultation">Consult a doctor</Link></div></div>
      {featured.length>0&&<aside className="hero-product-rail" aria-label="Featured products">{featured.map(p=>{const available=p.variants?.filter(v=>v.stock>0)||[],variants=available.length?available:p.variants||[],price=variants.length?Math.min(...variants.map(v=>v.price)):null;return <Link className="hero-product-card" key={p._id} to={'/shop/'+p.slug}><div className="hero-product-image">{p.images?.[0]?.src?<Image image={p.images[0]}/>:<ImageIcon size={24}/>}</div><div className="hero-product-info"><strong>{p.title}</strong>{price!==null&&<span>{money(price)}</span>}</div><ArrowUpRight size={18} className="hero-product-arrow"/></Link>;})}</aside>}
    </div>
    {banners.length>1&&<div className="home-hero-controls"><div className="home-hero-dots" aria-label="Choose banner">{banners.map((_,i)=><button type="button" key={i} aria-label={'Show banner '+(i+1)} aria-current={i===active?'true':undefined} onClick={()=>setIndex(i)}/>)}</div>{!reduced&&<button type="button" className="home-pause" onClick={()=>setPaused(p=>!p)} aria-label={paused?'Play banner slideshow':'Pause banner slideshow'}>{paused?<Play size={15}/>:<Pause size={15}/>}</button>}</div>}
  </section>;
}
function HomeHeading({title,eyebrow,link,text}){
  return <div className="home-section-heading"><div className="home-heading-copy">{eyebrow&&<p className="home-section-kicker">{eyebrow}</p>}<h2>{title}</h2></div>{link&&<Link to={link}>{text} <ArrowRight size={17}/></Link>}</div>;
}
export function HomeConnection({contactPage=false}){
  const {config,user}=useStore(),social=config.social||{};
  const links=[['instagram','Instagram',Camera],['facebook','Facebook',Users],['youtube','YouTube',Play]].filter(([key])=>social[key]);
  return <section className="home-connect">
    <div className="home-connect-main"><span className="home-connect-icon"><Mail size={29} strokeWidth={1.5}/></span><div><h2>Stay connected</h2><p>Be the first to hear about new products, collections and skincare updates.</p></div></div>
    <div className="home-connect-actions"><Link className="button home-primary" to={user?'/account/notifications':'/login'} state={user?undefined:{from:'/account/notifications'}}>{user?'Email preferences':'Sign in for updates'} <ArrowRight size={19}/></Link>
      <div className="home-social-list" aria-label="Connect with SolveraDerma">{links.map(([key,label,Icon])=><a key={key} href={social[key]} target="_blank" rel="noreferrer" aria-label={label} title={label}><Icon size={21}/></a>)}{social.whatsapp&&<a href={'https://wa.me/'+social.whatsapp.replace(/\D/g,'')} target="_blank" rel="noreferrer" aria-label="WhatsApp" title="WhatsApp"><MessageCircle size={21}/></a>}{social.email&&<a href={'mailto:'+social.email} aria-label="Email us" title="Email us"><Mail size={21}/></a>}{!contactPage&&<Link to="/help" aria-label="Contact our team" title="Contact our team"><Headphones size={21}/></Link>}</div>
    </div>
  </section>;
}
function CircularCategories({items,config}){
  const names=[...new Set([...(config.categories||[]),...items.map(p=>p.category)].filter(Boolean))];
  return <section className="home-section home-categories"><HomeHeading eyebrow="Shop by category" title="Explore our skincare range" link="/categories" text="View all"/>
    {names.length?<HomeCarousel columns={6} label="categories">{names.map((name,i)=>{
      const detail=config.categoryMedia?.find(row=>row.name===name),product=items.find(row=>row.category===name&&row.images?.[0]);
      return <Link key={name} to={'/shop?category='+encodeURIComponent(name)} className="home-circle-category"><span className="home-circle-photo"><Image image={detail?.image||detail?.banner||product?.images?.[0]} fallback={i%2?storyPhoto:skincareFallback}/></span><h3>{name}</h3></Link>;
    })}</HomeCarousel>:<Empty>No categories available yet.</Empty>}
  </section>;
}
function SkinConcerns({items,config,standalone=false}){
  const configured=config.skinConcerns||[];
  const tags=[...new Set(items.flatMap(p=>p.tags||[]))].filter(t=>/^concern:\s*\S/i.test(t));
  const autoTags=tags.map(tag=>({name:tag.replace(/^concern:\s*/i,''),tag}));
  const collections=[...new Set(items.map(p=>p.collection).filter(Boolean))].map(name=>({name,collection:name,image:config.collectionMedia?.find(r=>r.name===name)?.image}));
  // Existing collections provide an initial fallback; dedicated settings override this.
  const concerns=configured.length?configured:autoTags.length?autoTags:collections;
  const cards=concerns.map((c,i)=>{
    const item=items.find(p=>c.tag?(p.tags||[]).includes(c.tag)&&p.images?.[0]:p.collection===c.collection&&p.images?.[0]);
    return <Link key={c.name+":"+i} className="concern-tile" to={'/shop?'+(c.tag?'tag':'collection')+'='+encodeURIComponent(c.tag||c.collection)}><Image image={c.image||item?.images?.[0]} fallback={i%2?storyPhoto:skincareFallback}/><div className="concern-tile-copy"><h3>{c.name}</h3><ArrowRight size={16}/></div></Link>;
  });
  if(standalone)return <section className="home-section home-concerns" aria-label="Skin concerns"><div className="concern-page-grid">{cards}</div></section>;
  return <section id="skin-concerns" className="home-section home-concerns"><HomeHeading eyebrow="Shop by skin concern" title="Targeted care for your skin & hair goals" link="/skin-concerns" text="View all concerns"/>
    {concerns.length?<HomeCarousel columns={5} label="skin concerns">{cards}</HomeCarousel>:<Empty>Explore our shop to find products for your routine. <Link to="/shop">Browse skincare</Link></Empty>}
  </section>;
}
export function SkinConcernPage(){const products=useLoad('/products'),{config}=useStore();return <div className="concern-page"><Load record={products}>{items=><SkinConcerns items={items} config={config} standalone/>}</Load></div>;}
function NewArrivals({items}){
  const [active,setActive]=useState('');
  const tabs=[...new Set(items.map(p=>p.category).filter(Boolean))];
  const selected=tabs.includes(active)?active:'';
  const filtered=items.filter(p=>!selected||p.category===selected).slice(0,12);
  return <section className="home-section home-products home-arrivals"><HomeHeading eyebrow="New arrivals" title="Just in: New to SolveraDerma" link="/shop" text="View new arrivals"/>
    <div className="home-arrival-tabs" aria-label="Filter new arrivals by category">{['',...tabs].map(name=><button type="button" key={name} className={selected===name?'is-active':''} aria-pressed={selected===name} onClick={()=>setActive(name)}>{name||'All products'}</button>)}</div>
    {filtered.length?<HomeCarousel key={selected} label="new arrivals">{filtered.map(p=><Card key={p._id} item={p}/>)}</HomeCarousel>:<Empty>No products available yet.</Empty>}
  </section>;
}
export function Home(){
  const products=useLoad('/products'),best=useLoad('/home/best-sellers'),posts=useLoad('/posts'),about=useLoad('/about'),{config}=useStore();
  const banners=config.banners?.length?config.banners:fallbackBanners;
  const ids=[...new Set(banners.flatMap(b=>b.products||[]))].join(',');
  const chosen=useLoad(ids?'/products?ids='+encodeURIComponent(ids):null);
  const items=[...(products.data||[])].sort((a,b)=>+new Date(b.createdAt||0)-+new Date(a.createdAt||0));
  const heroItems=[...new Map([...items,...(chosen.data||[])].map(p=>[p._id,p])).values()];
  const featured=items.filter(p=>p.tags?.some(t=>/^best[-_ ]?sellers?$/i.test(t)));
  const ranked=best.data?.length?best.data:featured.length?featured:items;
  const rankedReady=best.data!==undefined||best.error;
  return <div className="home-refresh home-structured">
    <HomeHero banners={banners} products={heroItems}/>
    <div className="home-service-band"><div className="home-services" aria-label="Store services">
      <Link to="/consultation"><ShieldCheck size={26}/><strong>Doctor consultation</strong></Link>
      <Link to="/shop"><ShoppingBag size={26}/><strong>Skincare essentials</strong></Link>
      <Link to="/checkout"><ShieldCheck size={26}/><strong>Secure checkout</strong></Link>
      <Link to="/help"><Truck size={27}/><strong>Delivery &amp; support</strong></Link>
    </div></div>
    <div className="home-content">
      <CircularCategories items={items} config={config}/>
      <section className="home-section home-products home-bestsellers">
        {!rankedReady?<><HomeHeading eyebrow="Best sellers" title="Customer favourites"/><p role="status">Loading best sellers…</p></>:ranked.length?<HomeCarousel label="best sellers" heading={<HomeHeading eyebrow="Best sellers" title={!best.data?.length?'Featured skincare picks':'Customer favourites'} link="/shop" text="View all"/>}>{ranked.slice(0,12).map(item=><Card key={item._id} item={item}/>)}</HomeCarousel>:<><HomeHeading eyebrow="Best sellers" title="Customer favourites"/><Empty>No products available yet.</Empty></>}
      </section>
      <SkinConcerns items={items} config={config}/>
      <ConsultationBanner editorial/>
      <NewArrivals items={items}/>
      <section className="home-section home-testimonials"><HomeHeading title="What our customers say" link="/about" text="About us"/>
        {about.data?.testimonials?.length?<HomeCarousel columns={3} label="testimonials">{about.data.testimonials.map(row=><TestimonialCard key={row._id} row={row}/>)}</HomeCarousel>:<Empty>{about.data===undefined&&!about.error?'Loading customer reviews…':'Customer testimonials will appear here when published.'}</Empty>}
      </section>
      <section className="home-section home-journal"><HomeHeading eyebrow="Skincare journal" title="Expert tips for healthier skin & hair" link="/journal" text="View all articles"/><Load record={posts}>{data=>data.length?<HomeCarousel columns={3} label="articles">{data.slice(0,12).map(item=><Card key={item._id} item={item} blog/>)}</HomeCarousel>:<Empty>No articles available yet.</Empty>}</Load></section>
      <HomeConnection/>
    </div>
  </div>;
}
function Catalog({items,blog}){
  const [params,setParams]=useSearchParams();
  const query=params.get('q')||'',category=params.get('category')||'',collection=params.get('collection')||'',tag=params.get('tag')||'',sort=params.get('sort')||'';
  const set=(name,value)=>{const next=new URLSearchParams(params);if(value)next.set(name,value);else next.delete(name);setParams(next,{replace:true});};
  const values=key=>[...new Set(items.flatMap(i=>i[key]||[]))].sort();
  const found=items.filter(i=>(!category||i.category===category)&&(!collection||i.collection===collection)&&(!tag||(i.tags||[]).includes(tag))&&
    [i.title,i.category,i.collection,i.summary,i.excerpt,...(i.tags||[])].some(value=>value?.toLowerCase().includes(query.trim().toLowerCase())));
  if(!blog&&sort){
    const min=i=>Math.min(...i.variants.map(v=>v.price));
    found.sort((a,b)=>sort==='low'?min(a)-min(b):min(b)-min(a));
  }
  return <><div className="filters"><div className="search"><Search size={17}/><input aria-label="Search" placeholder={blog?'Search the journal':'Search the shop'} value={query} onChange={e=>set('q',e.target.value)}/></div>
    {[['category','Category',category],...(!blog?[['collection','Collection',collection]]:[]),['tags','Tag',tag]].map(([key,label,value])=>values(key).length>0&&
      <select key={key} aria-label={label} value={value} onChange={e=>set(key==='tags'?'tag':key,e.target.value)}>
        <option value="">
  All {key === 'category' ? 'Categories' : label.toLowerCase() + 's'}
</option>{values(key).map(name=><option key={name}>{name}</option>)}
      </select>)}
    {!blog&&<select aria-label="Sort" value={sort} onChange={e=>set('sort',e.target.value)}><option value="">Newest</option><option value="low">Price low to high</option><option value="high">Price high to low</option></select>}
  </div><Cards items={found} blog={blog}/></>;
}
export function JournalBanner({banner,preview=false}){
  const title=banner?.title||journalDefaults.title, description=banner?.description||journalDefaults.description;
  return <section className={'journal-banner editorial-banner full-image-banner'+(preview?' journal-banner-preview':'')} aria-label="Journal banner">
    <div className="editorial-banner-copy">{preview?<h2>{title}</h2>:<h1>{title}</h1>}<p>{description}</p></div>
    <img className="banner-background editorial-banner-image" src={banner?.image?.src||storyPhoto} alt={banner?.image?.src?(banner.image.alt||''):'Skincare essentials'} loading={preview?'lazy':'eager'}/>
  </section>;
}
export function Shop({blog=false}){
  const record=useLoad(blog?'/posts':'/products'),[params]=useSearchParams(),{config}=useStore();
  const category=params.get('category'),collection=params.get('collection'),name=category||collection;
  const detail=(category?config.categoryMedia:config.collectionMedia)?.find(row=>row.name===name);
  return <><p className="breadcrumb"><Link to="/">Home</Link> / {blog?'Journal':name||'Shop'}</p>{blog?<JournalBanner banner={config.journalBanner}/>:name?<div className="taxonomy-banner full-image-banner"><div className="banner-copy"><h1>{name}</h1><Rich html={detail?.description||'Explore products in this selection.'}/></div><Image className="banner-background" image={detail?.banner||detail?.image} fallback={skincareFallback}/></div>:<Heading title="Shop all"/>}<Load record={record}>{items=><Catalog items={items} blog={blog}/>}</Load></>;
}
function QuickView({item,onClose}){
  const dialog=useRef(null),record=useLoad('/products/'+item.slug);
  useEffect(()=>{const el=dialog.current;el.showModal();return()=>{if(el.open)el.close();};},[]);
  return <dialog ref={dialog} className="quick-view-dialog" aria-label={'Quick view: '+item.title} onCancel={onClose} onClick={e=>{if(e.target===e.currentTarget)onClose();}}>
    <div className="quick-view-inner"><button type="button" className="modal-close" aria-label="Close quick view" onClick={onClose}><X size={22}/></button>
    <Load record={record}>{data=><ProductView item={data} quick onAdded={onClose}/>}</Load>
    <Link to={'/shop/'+item.slug} className="quick-details" onClick={onClose}>View full product details <ArrowRight size={17}/></Link></div>
  </dialog>;
}
function ZoomPhoto({image}){
  const [zoom,setZoom]=useState(false);
  return <button type="button" className={'zoom-photo '+(zoom?'is-zoomed':'')} aria-label={zoom?'Zoom out':'Zoom product image'} aria-pressed={zoom} onClick={()=>setZoom(v=>!v)} onPointerMove={e=>{if(e.pointerType==='touch')return;const r=e.currentTarget.getBoundingClientRect();e.currentTarget.style.setProperty('--zoom-x',((e.clientX-r.left)/r.width*100)+'%');e.currentTarget.style.setProperty('--zoom-y',((e.clientY-r.top)/r.height*100)+'%');}} onPointerLeave={e=>{if(e.pointerType!=='touch')setZoom(false);}}>
    <Image image={image} fallback={skincareFallback}/><span className="zoom-hint"><ZoomIn size={18}/></span>
  </button>;
}
export function ProductView({item,preview=false,quick=false,onAdded}){
  const {cart,add,ready}=useStore();
  const [position,setPosition]=useState(0);
  const gallery=[...(item.images||[]).map(x=>({...x,kind:"image"})),...(item.videos||[]).map(x=>({...x,kind:"video"}))];
  const active=gallery[position]||gallery[0];
  const [variantParams]=useSearchParams();
  const linkedVariant=preview||quick?null:variantParams.get('variant');
  const [key,setKey]=useState(()=>item.variants.find(v=>v.id===linkedVariant)?.id||item.variants.find(v=>v.stock)?.id||item.variants[0]?.id);
  const [quantity,setQuantity]=useState(1),[message,setMessage]=useState({});
  useEffect(()=>{if(linkedVariant&&item.variants.some(v=>v.id===linkedVariant)){setKey(linkedVariant);setQuantity(1);}},[linkedVariant]);
  const variant=item.variants.find(v=>v.id===key),inCart=cart.find(row=>row.product===item._id&&row.variant===key);
  return <>
    <section className="product-layout"><div className="gallery premium-gallery"><div className="gallery-main">{active?.kind==="video"?<video key={active.src} src={active.src} controls preload="metadata" className="gallery-video"/>:active?<ZoomPhoto key={active.src} image={active}/>:<div className="card-placeholder product-empty-image"><ImageIcon size={42}/><span>Image coming soon</span></div>}</div>
      {gallery.length>1&&<div className="thumbnails">{gallery.map((photo,index)=><button type="button" key={index} aria-label={photo.alt||'Product image '+(index+1)} aria-pressed={index===position} onClick={()=>setPosition(index)}>{photo.kind==="video"?<span className="video-thumb"><Play size={24}/></span>:<Image image={photo}/>}</button>)}</div>}
    </div><div className="product-info">
      <p className="label">{item.category}{item.collection?' · '+item.collection:''}</p><h1>{item.title}</h1><Rich html={item.summary}/>
      {variant&&<>
        <div className="product-pricing"><p className="price">{money(variant.price)} {variant.compare&&<del>{money(variant.compare)}</del>}</p>{variant.compare>variant.price&&<span className="product-saving">Save {Math.round((1-variant.price/variant.compare)*100)}%</span>}</div>
        <div className="product-stock"><span className={variant.stock?'in-stock-dot':'out-stock-dot'}/>{variant.stock?variant.stock+' in stock':'Coming soon — out of stock'}<small>SKU {variant.sku}</small></div>
        <Field label="Select option"><select value={key} onChange={e=>{setKey(e.target.value);setQuantity(1);setMessage({});}}>{item.variants.map(row=><option value={row.id} key={row.id}>{row.label}{row.stock?'':' — Sold out'}</option>)}</select></Field>
        {!preview&&<div className="product-purchase">
          {inCart?<div className="product-bag-status"><ShoppingBag size={17}/> {inCart.quantity} in your bag</div>:<label className="purchase-quantity">Quantity<input className="qty" aria-label="Quantity" type="number" min="1" max={Math.min(25,variant.stock)||1} value={quantity} onChange={e=>setQuantity(Number(e.target.value))}/></label>}
          <div className="purchase-actions">{inCart?<Link className="button product-cta view-bag" to="/cart" onClick={onAdded}><ShoppingBag size={19}/> View Bag <ArrowRight size={17}/></Link>:<button className="cart-add product-cta" disabled={!ready||!variant.stock||!Number.isInteger(quantity)||quantity<1||quantity>Math.min(25,variant.stock)}
            onClick={()=>{if(add(item._id,variant,quantity)){setMessage({});onAdded?.();}else setMessage({error:'Maximum available quantity reached.'});}}><ShoppingBag size={19}/> {variant.stock?'Add to Cart':'Coming soon'}</button>}
          <WishlistHeart item={item} detail/></div>
        </div>}
      </>}
      <Message {...message}/>
    </div></section>
    {!quick&&<section className="detail-content"><Rich html={item.body}/>
      {Boolean(item.features.length)&&<section><h2>Features</h2><ul>{item.features.map((item,i)=><li key={i}>{item}</li>)}</ul></section>}
      {Boolean(item.specs.length)&&<section><h2>Specifications</h2><dl>{item.specs.map((row,i)=><div key={i}><dt>{row.name}</dt><dd>{row.value}</dd></div>)}</dl></section>}
      {Boolean(item.faqs.length)&&<section><h2>FAQs</h2>{uniqueFaqs(item.faqs).map((row,i)=><details key={i}><summary>{row.question}</summary><Rich html={row.answer}/></details>)}</section>}
    </section>}
    {!preview&&!quick&&<ProductReviews product={item._id}/>}
    {!quick&&Boolean(item.relatedItems?.length)&&<section className="section"><h2>Related products</h2><Cards items={item.relatedItems}/></section>}
  </>;
}
export function PostView({item,preview=false}){
  return <article className="article">
    <p className="label">{item.category}</p><h1>{item.title}</h1><div className="lede"><Rich html={item.excerpt}/></div>
    <p className="muted">{item.author}{item.publishAt?' · '+new Date(item.publishAt).toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric',timeZone:'Asia/Kolkata'}):''}</p>
    {item.featured&&<Image image={item.featured}/>}<Rich html={item.body}/>
    {Boolean(item.tags.length)&&<div className="tag-row">{item.tags.map(tag=><Link key={tag} to={'/journal?tag='+encodeURIComponent(tag)}>{tag}</Link>)}</div>}
    {Boolean(item.relatedItems?.length)&&<section className="section"><h2>Related stories</h2><Cards items={item.relatedItems} blog/></section>}
  </article>;
}
export function Detail({blog}){
  const {slug}=useParams(),record=useLoad((blog?'/posts/':'/products/')+slug);
  const item=record.data;
  usePageSEO(
    record.error?'Page Not Found':item?.seo?.title||item?.title||(blog?'Loading Article…':'Loading Product…'),
    item?.seo?.description||plain(item?.excerpt||item?.summary)
  );
  return <><Link className="back" to={blog?'/journal':'/shop'}>← Back to {blog?'journal':'shop'}</Link>
    <Load record={record}>{item=>blog?<PostView key={item._id} item={item}/>:<ProductView key={item._id} item={item}/>}</Load></>;
}
