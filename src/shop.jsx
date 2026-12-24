import {uniqueFaqs} from '../shared/commerce.js';
import {journalDefaults} from '../shared/journal.js';
import React,{useEffect,useState} from 'react';
import {usePageSEO} from './seo.jsx';
import {ProductReviews,TestimonialCard} from './reviews';
import {HomeCarousel} from './home-carousel';
import skincareFallback from './assets/skincare-fallback.png';
import storyPhoto from './assets/skincare-story.png';
import campaignPhoto from './assets/skincare-campaign.png';
import {Link,useParams,useSearchParams} from 'react-router-dom';
import {ArrowUpRight,Heart,ShoppingBag,Search,Truck,Headphones,ShieldCheck,Play,Pause,ChevronLeft,ChevronRight,Mail,MessageCircle,Camera,Users,ArrowRight,ImageIcon} from 'lucide-react';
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
  const {add,cart,ready}=useStore(),[notice,setNotice]=useState('');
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
    </div></Link>{!blog&&<WishlistHeart item={item}/>}{!blog&&variant&&<div className="card-action">{soldOut?<button disabled>Coming soon</button>:item.variants.length===1?<button className="cart-add" disabled={!ready||!variant.stock} onClick={()=>setNotice(add(item._id,variant,1)?'Added to cart':'Quantity limit reached')}><ShoppingBag size={16}/>{variant.stock?'Add to Cart':'Coming soon'}</button>:<Link className="button outline" to={'/shop/'+item.slug}>Choose options</Link>}{notice&&<small role="status">{notice}</small>}{inCart&&<Link to="/cart" className="button outline view-bag"><ShoppingBag size={16}/> View Bag</Link>}</div>}</article>;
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
  {title:'Make skincare a daily ritual.',description:'Discover skincare essentials and find the right additions to your everyday routine.',image:{src:campaignPhoto,alt:'Woman enjoying her skincare routine'},link:'/shop'},
  {title:'Your routine starts here.',description:'Explore our product collections and find your everyday essentials.',image:{src:skincareFallback,alt:'Skincare essentials'},link:'/collections'}
];
function HomeHero({banners}){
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
  const move=delta=>setIndex(i=>(i+delta+banners.length)%banners.length);
  return <section className="home-hero full-image-banner" aria-label="Homepage promotions" onMouseEnter={()=>setHover(true)} onMouseLeave={()=>setHover(false)} onFocusCapture={()=>setFocus(true)} onBlurCapture={e=>{if(!e.currentTarget.contains(e.relatedTarget))setFocus(false);}}>
    <div className="home-hero-inner" key={active}>
      <Link className="home-hero-image-link" to={banner.link||'/shop'} aria-label={banner.title||'Shop skincare'}><img className="home-hero-image banner-background" src={src} alt={banner.image?.alt||banner.title||''} fetchPriority="high"/></Link>
    </div>
    {banners.length>1&&<div className="home-hero-arrows"><button type="button" onClick={()=>move(-1)} aria-label="Previous banner"><ChevronLeft size={24}/></button><button type="button" onClick={()=>move(1)} aria-label="Next banner"><ChevronRight size={24}/></button></div>}
    <div className="home-hero-caption"><div className="home-hero-copy"><h1>{banner.title}</h1><Rich html={banner.description}/></div><Link className="button home-primary" to={banner.link||'/shop'}>Explore now <ArrowRight size={18}/></Link></div>
    {banners.length>1&&<div className="home-hero-controls"><div className="home-hero-dots" aria-label="Choose banner">{banners.map((_,i)=><button type="button" key={i} aria-label={'Show banner '+(i+1)} aria-current={i===active?'true':undefined} onClick={()=>setIndex(i)}/>)}</div>{!reduced&&<button type="button" className="home-pause" onClick={()=>setPaused(p=>!p)} aria-label={paused?'Play banner slideshow':'Pause banner slideshow'}>{paused?<Play size={15}/>:<Pause size={15}/>}</button>}</div>}
  </section>;
}
function HomeHeading({title,link,text}){
  return <div className="home-section-heading"><h2>{title}</h2>{link&&<Link to={link}>{text} <ArrowUpRight size={17}/></Link>}</div>;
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
export function Home(){
  const products=useLoad('/products'),posts=useLoad('/posts'),about=useLoad('/about'),{config}=useStore();
  const banners=config.banners?.length?config.banners:fallbackBanners;
  const categoryHeading=<HomeHeading title="Shop by category" link="/categories" text="View all"/>;
  const collectionHeading=<HomeHeading title="Explore our collections" link="/collections" text="View all"/>;
  const productHeading=<HomeHeading title="New arrivals" link="/shop" text="Shop all"/>;
  const blogHeading=<HomeHeading title="The skincare journal" link="/journal" text="All articles"/>;
  return <div className="home-refresh">
    <HomeHero banners={banners}/>
    <div className="home-services"><Link to="/shipping"><Truck size={25} strokeWidth={1.5}/><div><strong>Shipping &amp; delivery</strong><span>Delivery information</span></div></Link><Link to="/help"><Headphones size={25} strokeWidth={1.5}/><div><strong>Customer support</strong><span>We're here to help</span></div></Link><Link to="/returns"><ShieldCheck size={25} strokeWidth={1.5}/><div><strong>Returns &amp; refunds</strong><span>View our policy</span></div></Link></div>
    <div className="home-content">
      <section className="home-section home-categories"><TaxonomyTiles items={products.data||[]} slider heading={categoryHeading}/></section>
      <section className="home-section home-products"><Load record={products}>{data=>data.length?<HomeCarousel label="products" heading={productHeading}>{data.slice(0,8).map(item=><Card key={item._id} item={item}/>)}</HomeCarousel>:<>{productHeading}<Empty>No products available yet.</Empty></>}</Load></section>
      <section className="home-section home-collections"><TaxonomyTiles collection items={products.data||[]} slider heading={collectionHeading}/></section>
      <section className="home-story"><div className="home-story-visual"><img src={about.data?.page?.photo?.src||storyPhoto} alt={about.data?.page?.photo?.alt||'Daily skincare routine'} loading="lazy"/></div><div className="home-story-copy"><p className="home-eyebrow">About SolveraDerma</p><h2>Make time for your skin.</h2><p>Discover our story and find skincare essentials for your daily routine.</p><Link className="button home-primary" to="/about">Discover our story <ArrowUpRight size={17}/></Link></div></section>
      {about.data?.testimonials?.length>0&&<section className="home-section home-testimonials"><HomeCarousel columns={3} label="testimonials" heading={<HomeHeading title="What our customers say" link="/about" text="About us"/>}>{about.data.testimonials.map(row=><TestimonialCard key={row._id} row={row}/>)}</HomeCarousel></section>}
      <section className="home-section home-journal"><Load record={posts}>{data=>data.length===1?<>{blogHeading}<div className="home-journal-feature"><Card item={data[0]} blog/></div></>:data.length?<HomeCarousel label="articles" heading={blogHeading}>{data.map(item=><Card key={item._id} item={item} blog/>)}</HomeCarousel>:<>{blogHeading}<Empty>No articles available yet.</Empty></>}</Load></section>
      <HomeConnection/>
    </div>
  </div>;
}
function Catalog({items,blog}){
  const [params,setParams]=useSearchParams();
  const query=params.get('q')||'',category=params.get('category')||'',collection=params.get('collection')||'',tag=params.get('tag')||'',sort=params.get('sort')||'';
  const set=(name,value)=>{const next=new URLSearchParams(params);if(value)next.set(name,value);else next.delete(name);setParams(next,{replace:true});};
  const values=key=>[...new Set(items.flatMap(i=>i[key]||[]))].sort();
  const found=items.filter(i=>(!category||i.category===category)&&(!collection||i.collection===collection)&&(!tag||i.tags.includes(tag))&&
    [i.title,i.category,i.collection,i.summary,i.excerpt,...(i.tags||[])].some(value=>value?.toLowerCase().includes(query.trim().toLowerCase())));
  if(!blog&&sort){
    const min=i=>Math.min(...i.variants.map(v=>v.price));
    found.sort((a,b)=>sort==='low'?min(a)-min(b):min(b)-min(a));
  }
  return <><div className="filters"><div className="search"><Search size={17}/><input aria-label="Search" placeholder={blog?'Search the journal':'Search the shop'} value={query} onChange={e=>set('q',e.target.value)}/></div>
    {[['category','Category',category],...(!blog?[['collection','Collection',collection]]:[]),['tags','Tag',tag]].map(([key,label,value])=>values(key).length>0&&
      <select key={key} aria-label={label} value={value} onChange={e=>set(key==='tags'?'tag':key,e.target.value)}>
        <option value="">All {label.toLowerCase()}s</option>{values(key).map(name=><option key={name}>{name}</option>)}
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
export function ProductView({item,preview=false}){
  const {cart,add,ready}=useStore();
  const [position,setPosition]=useState(0);
  const gallery=[...(item.images||[]).map(x=>({...x,kind:"image"})),...(item.videos||[]).map(x=>({...x,kind:"video"}))];
  const active=gallery[position]||gallery[0];
  const [variantParams]=useSearchParams();
  const linkedVariant=preview?null:variantParams.get('variant');
  const [key,setKey]=useState(()=>item.variants.find(v=>v.id===linkedVariant)?.id||item.variants.find(v=>v.stock)?.id||item.variants[0]?.id);
  const [quantity,setQuantity]=useState(1),[message,setMessage]=useState({});
  useEffect(()=>{if(linkedVariant&&item.variants.some(v=>v.id===linkedVariant)){setKey(linkedVariant);setQuantity(1);}},[linkedVariant]);
  const variant=item.variants.find(v=>v.id===key),inCart=cart.some(row=>row.product===item._id);
  return <>
    <section className="product-layout"><div className="gallery">{active?.kind==="video"?<video key={active.src} src={active.src} controls preload="metadata" className="gallery-video"/>:<Image image={active} fallback={skincareFallback}/>}
      {gallery.length>1&&<div className="thumbnails">{gallery.map((photo,index)=><button type="button" key={index} aria-label={photo.alt||'Product image '+(index+1)} aria-pressed={index===position} onClick={()=>setPosition(index)}>{photo.kind==="video"?<span className="video-thumb"><Play size={24}/></span>:<Image image={photo}/>}</button>)}</div>}
    </div><div>
      <p className="label">{item.category}{item.collection?' · '+item.collection:''}</p><h1>{item.title}</h1><Rich html={item.summary}/>
      {variant&&<>
        <Field label="Option"><select value={key} onChange={e=>{setKey(e.target.value);setQuantity(1);}}>{item.variants.map(row=><option value={row.id} key={row.id}>{row.label}{row.stock?'':' — Sold out'}</option>)}</select></Field>
        <p className="price">{money(variant.price)} {variant.compare&&<del>{money(variant.compare)}</del>}</p>
        <p className="muted">SKU {variant.sku} · {variant.stock?variant.stock+' in stock':'Coming soon — out of stock'}</p>
        {!preview&&<div className="actions"><input className="qty" aria-label="Quantity" type="number" min="1" max={Math.min(25,variant.stock)||1} value={quantity} onChange={e=>setQuantity(Number(e.target.value))}/>
          <button className="cart-add" disabled={!ready||!variant.stock||!Number.isInteger(quantity)||quantity<1||quantity>Math.min(25,variant.stock)}
            onClick={()=>setMessage(add(item._id,variant,quantity)?{note:'Added to cart.'}:{error:'Maximum available quantity reached.'})}><ShoppingBag size={17}/> {variant.stock?'Add to Cart':'Coming soon'}</button>
          <WishlistHeart item={item} detail/>
        </div>}
      </>}
      <Message {...message}/>
      {!preview&&inCart&&<Link className="button outline view-bag" to="/cart"><ShoppingBag size={18}/> View Bag</Link>}
    </div></section>
    <section className="detail-content"><Rich html={item.body}/>
      {Boolean(item.features.length)&&<section><h2>Features</h2><ul>{item.features.map((item,i)=><li key={i}>{item}</li>)}</ul></section>}
      {Boolean(item.specs.length)&&<section><h2>Specifications</h2><dl>{item.specs.map((row,i)=><div key={i}><dt>{row.name}</dt><dd>{row.value}</dd></div>)}</dl></section>}
      {Boolean(item.faqs.length)&&<section><h2>FAQs</h2>{uniqueFaqs(item.faqs).map((row,i)=><details key={i}><summary>{row.question}</summary><Rich html={row.answer}/></details>)}</section>}
    </section>
    {!preview&&<ProductReviews product={item._id}/>}
    {Boolean(item.relatedItems?.length)&&<section className="section"><h2>Related products</h2><Cards items={item.relatedItems}/></section>}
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
