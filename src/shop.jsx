import {uniqueFaqs} from '../shared/commerce.js';
import React,{useState} from 'react';
import {usePageSEO} from './seo.jsx';
import {ProductReviews} from './reviews';
import {Link,useParams,useSearchParams} from 'react-router-dom';
import {ArrowUpRight,Heart,ShoppingBag,Search,Truck,Headphones,ShieldCheck,Play,ChevronLeft,ChevronRight} from 'lucide-react';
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
  const variants=!blog&&(soldOut?item.variants:item.variants.filter(v=>v.stock>0));
  const variant=!blog&&variants?.reduce((best,row)=>!best||row.price<best.price?row:best,null);
  return <article className={'card '+(blog?'blog-card':'product-card')}><Link to={(blog?'/journal/':'/shop/')+item.slug}>
    <div className="card-photo"><Image image={photo} fallback={blog?'/images/journal.jpg':'/images/collection.jpg'}/>{!blog&&soldOut?<span className="sale-tag coming-soon">Coming soon</span>:!blog&&variant?.compare&&<span className="sale-tag">{Math.round((1-variant.price/variant.compare)*100)}% off</span>}</div>
    <div className="card-copy"><p className="label">{item.category}</p><h3>{item.title}</h3>
      {blog?<><p className="blog-date">{item.publishAt?new Date(item.publishAt).toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric',timeZone:'Asia/Kolkata'}):''}</p><p>{plain(item.excerpt)}</p></>:variant&&<p className="card-price">{item.variants.length>1?'From ':''}{money(variant.price)} {variant.compare&&<del>{money(variant.compare)}</del>}</p>}
      {!blog&&<p className={'stock-label '+(soldOut?'out':'')}>{soldOut?'Out of stock':stock+' in stock'}</p>}{blog&&<span className="read-more">Read article <ArrowUpRight size={15}/></span>}
    </div></Link>{!blog&&<WishlistHeart item={item}/>}{!blog&&variant&&<div className="card-action">{soldOut?<button disabled>Coming soon</button>:item.variants.length===1?<button className="cart-add" disabled={!ready||!variant.stock} onClick={()=>setNotice(add(item._id,variant,1)?'Added to cart':'Quantity limit reached')}><ShoppingBag size={16}/>{variant.stock?'Add to Cart':'Coming soon'}</button>:<Link className="button outline" to={'/shop/'+item.slug}>Choose options</Link>}{notice&&<small role="status">{notice}</small>}{inCart&&<Link to="/cart" className="button outline view-bag"><ShoppingBag size={16}/> View Bag</Link>}</div>}</article>;
}
export function Cards({items,blog}){return items.length?<div className={'cards '+(blog?'blog-grid':'')}>{items.map(item=><Card key={item._id} item={item} blog={blog}/>)}</div>:
  <Empty>{blog?'No articles found.':'No products found.'}</Empty>;}
const defaultCategory=['Lighting','Textiles','Tableware'],defaultCollection=['The everyday edit','Quiet essentials'];
function TaxonomyTiles({collection=false,items=[]}){
  const {config}=useStore(),names=[...new Set([...(collection?(config.collections||defaultCollection):(config.categories||defaultCategory)),...items.map(p=>collection?p.collection:p.category)].filter(Boolean))];
  const media=collection?config.collectionMedia:config.categoryMedia;
  return <div className={collection?'collection-tiles':'category-tiles'}>{names.map((name,i)=>{const detail=media?.find(row=>row.name===name);const product=items.find(row=>(collection?row.collection:row.category)===name);return <Link className="taxonomy-tile" key={name} to={'/shop?'+(collection?'collection':'category')+'='+encodeURIComponent(name)}>
    <Image image={detail?.image||product?.images?.[0]} fallback={i%2?'/images/journal.jpg':'/images/collection.jpg'}/><div><h3>{name}</h3>{collection&&detail?.description&&<span className="taxonomy-description">{new DOMParser().parseFromString(detail.description,'text/html').body.textContent}</span>}<span>Explore <ArrowUpRight size={15}/></span></div></Link>;})}</div>;
}
export function TaxonomyPage({collection=false}){
  const products=useLoad('/products'),title=collection?'Explore our collections':'Shop by category';
  return <><p className="breadcrumb"><Link to="/">Home</Link> / {title}</p><Heading title={title}/><TaxonomyTiles collection={collection} items={products.data||[]}/></>;
}
export function Home(){
  const products=useLoad('/products'),posts=useLoad('/posts'),{config}=useStore(),[index,setIndex]=useState(0);
  const banners=config.banners?.length?config.banners:[{title:'Advance Skincare Solution',description:'Explore products for your everyday skincare routine.',image:{src:'/images/journal.jpg',alt:'Sunlit living space'},link:'/shop'},{title:'Find your skincare essentials.',description:'Explore our collections to build your personal routine.',image:{src:'/images/collection.jpg',alt:'Flowers in ceramic vases'},link:'/collections'}];
  const banner=banners[index%banners.length];
  return <>
    <section className="hero new-hero"><div className="hero-copy"><p className="label">SolveraDerma</p><h1>{banner.title}</h1><Rich html={banner.description}/><Link className="button" to={banner.link||'/shop'}>Explore now <ArrowUpRight size={18}/></Link></div><Image image={banner.image}/>{banners.length>1&&<div className="banner-controls"><button onClick={()=>setIndex((index+banners.length-1)%banners.length)} aria-label="Previous banner"><ChevronLeft size={20}/></button><button onClick={()=>setIndex((index+1)%banners.length)} aria-label="Next banner"><ChevronRight size={20}/></button></div>}</section>
    <div className="service-strip"><Link to="/shipping"><Truck size={22}/> Delivery information</Link><Link to="/help"><Headphones size={22}/> Customer support</Link><Link to="/returns"><ShieldCheck size={22}/> Returns &amp; refunds</Link></div>
    <section className="section"><div className="section-head"><h2>Shop by category</h2><Link to="/categories">View categories <ArrowUpRight size={17}/></Link></div><TaxonomyTiles items={products.data||[]}/></section>
    <section className="section"><div className="section-head"><h2>Explore our collections</h2><Link to="/collections">All collections <ArrowUpRight size={17}/></Link></div><TaxonomyTiles collection items={products.data||[]}/></section>
    <section className="section"><div className="section-head"><h2>New arrivals</h2><Link to="/shop">Shop all <ArrowUpRight size={17}/></Link></div><Load record={products}>{data=><Cards items={data.slice(0,8)}/>}</Load></section>
    <section className="story"><img src="/images/collection.jpg" alt="Ceramic vases with pink blossoms" loading="lazy"/><div><h2>SolveraDerma Journal</h2><p>Product guides and inspiration for your skincare routine.</p><Link className="button outline" to="/journal">Read the journal <ArrowUpRight size={16}/></Link></div></section>
    <section className="section"><div className="section-head"><h2>Latest from the journal</h2><Link to="/journal">All articles <ArrowUpRight size={17}/></Link></div><Load record={posts}>{data=><Cards items={data.slice(0,3)} blog/>}</Load></section>
  </>;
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
export function Shop({blog=false}){
  const record=useLoad(blog?'/posts':'/products'),[params]=useSearchParams(),{config}=useStore();
  const category=params.get('category'),collection=params.get('collection'),name=category||collection;
  const detail=(category?config.categoryMedia:config.collectionMedia)?.find(row=>row.name===name);
  return <><p className="breadcrumb"><Link to="/">Home</Link> / {blog?'Journal':name||'Shop'}</p>{blog?<div className="journal-banner"><div><h1>The Journal</h1><p>Explore product guides and everyday skincare inspiration.</p></div><img src="/images/journal.jpg" alt="Living room"/></div>:name?<div className="taxonomy-banner"><div><h1>{name}</h1><Rich html={detail?.description||'Discover pieces from this selection.'}/></div><Image image={detail?.banner||detail?.image} /></div>:<Heading title="Shop all"/>}<Load record={record}>{items=><Catalog items={items} blog={blog}/>}</Load></>;
}
export function ProductView({item,preview=false}){
  const {cart,add,ready}=useStore();
  const [position,setPosition]=useState(0);
  const gallery=[...(item.images||[]).map(x=>({...x,kind:"image"})),...(item.videos||[]).map(x=>({...x,kind:"video"}))];
  const active=gallery[position]||gallery[0];
  const [key,setKey]=useState(item.variants.find(v=>v.stock)?.id||item.variants[0]?.id);
  const [quantity,setQuantity]=useState(1),[message,setMessage]=useState({});
  const variant=item.variants.find(v=>v.id===key),inCart=cart.some(row=>row.product===item._id);
  return <>
    <section className="product-layout"><div className="gallery">{active?.kind==="video"?<video key={active.src} src={active.src} controls preload="metadata" className="gallery-video"/>:<Image image={active}/>}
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
