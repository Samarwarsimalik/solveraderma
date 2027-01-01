// Adapt the real public SolveraDerma MERN catalog (server/catalog.js /api/products).
const ORIGIN='https://solveraderma.com';
export const STORE_ENDPOINT=ORIGIN+'/api/products';
const denied=/\b(prescription|medicated|medicine|hydroquinone|adapalene|tretinoin|benzoyl peroxide|ketoconazole|luliconazole|antifungal|corticosteroid|clobetasol|retinol|retinoid|azelaic acid|skin lightening|hair care|scalp care|supplement|capsules|body care)\b/i;
const plain=x=>String(x||'').replace(/<[^>]*>/g,' ').replace(/&amp;/g,'&').replace(/&nbsp;/g,' ').replace(/&quot;/g,'"').replace(/\s+/g,' ').trim();
const slugOk=s=>typeof s==='string'&&/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(s)&&s.length<=220;
const imageUrl=x=>{if(typeof x!=='string'||!x.trim())return null;try{const u=new URL(x,ORIGIN);return u.protocol==='https:'?u.href:null;}catch{return null}};
export function classifyProduct(p,local){
 if(!p||p.status!=='active'||!slugOk(p.slug)||typeof p.title!=='string'||!p.title.trim()||p.title.length>180||!Array.isArray(p.variants))return null;
 const url=ORIGIN+'/shop/'+p.slug, original=local.find(x=>x.url===url);
 const category=String(p.category||'').toLowerCase(), title=p.title.toLowerCase(), summary=plain(p.summary), source=[p.title,category,p.collection,...(Array.isArray(p.tags)?p.tags:[]),summary,p.seo?.description].join(' ');
 // Never promote prescription/medicated products, supplements or unrelated hair/body items.
 if(denied.test(source)||/\b(combo|bundle)\b/i.test(p.title))return null;
 const variants=p.variants.filter(v=>Number.isInteger(v?.stock)&&v.stock>0&&Number.isInteger(v.price)&&v.price>=0);
 const cheapest=variants.sort((a,b)=>a.price-b.price)[0];
 const exfoliating=/\b(salicylic acid|glycolic acid|lactic acid|aha|bha|exfoliat\w*)\b/i.test(source);
 let kind,tags=[];
 if(/sun protection|sunscreen/.test(category)&&/sunscreen|\bspf\b/i.test(title)){kind='Sun protection';tags=['all','basic','spots','lines'];}
 else if(/facewash|face wash|cleanser/.test(category)&&/facewash|face wash|cleanser|cleansing/i.test(title)){kind='Cleanser';tags=/oil.control|oily skin/i.test(source)||exfoliating?['oily','combination','shine']:['all','basic'];}
 else if(/moisturi[sz]er|dryness|hydration/.test(category)&&/moisturi[sz]er|moisturi[sz]ing|face cream|face gel/i.test(title)&&!exfoliating){kind='Moisturizer';tags=['all','dry','hydration','normal','combination','oily'];}
 else if(/skin serums|pigmentation|dark spots|dryness|hydration|glow/.test(category)&&/serum|hyaluronic acid solution/i.test(title)&&!exfoliating){
   kind='Serum';
   if(/hyaluronic acid|hydration|dryness/i.test(source))tags.push('hydration','dry');
   if(/niacinamide|pore refining|oil.control/i.test(source))tags.push('shine','pores','texture','oily','combination');
   if(/alpha arbutin|tranexamic acid|uneven skin tone|dark spots|vitamin c/i.test(source))tags.push('spots');
   if(!tags.length)return null;
 }
 else if(original){kind=original.category;tags=original.tags;}
 else return null;
 // Company-reviewed matching metadata survives refresh, but live status, stock, price, title and URL always win.
 const reviewed=original?.reviewed===true, match=reviewed?original:null;
 return {id:original?.id||String(p._id||p.slug).toLowerCase(),name:p.title,category:match?.category||kind,tags:match?.tags||((original&&!original.reviewed)?[...new Set([...original.tags,...tags])]:[...new Set(tags)]),
  description:original?.description||({Cleanser:'Facial cleanser listed on SolveraDerma.',Moisturizer:'Moisturizer listed for daily hydration care.','Sun protection':'Sun-care product listed on SolveraDerma.',Serum:'Optional cosmetic serum listed on SolveraDerma.'}[kind]),
  url,image:imageUrl(p.images?.[0]?.src||original?.image),price:cheapest?cheapest.price/100:null,active:original?.active!==false,reviewed,storeListed:true,exfoliating:exfoliating||!!original?.exfoliating,sensitiveSuitable:reviewed&&!!original.sensitiveSuitable,inStock:!!cheapest,ingredients:original?.ingredients||[],placeholder:false,step:{Cleanser:'Cleanse',Moisturizer:'Moisturize','Sun protection':'Morning · sun protection',Serum:'Optional care'}[kind]};
}
export function adaptStore(rows,local){
 if(!Array.isArray(rows)||rows.length>400||rows.some(p=>!p||typeof p.slug!=='string'||!Array.isArray(p.variants)||typeof p.title!=='string'))throw Error('Unexpected store catalog response');
 const byUrl=new Map();
 for(const p of rows){const row=classifyProduct(p,local);if(row)byUrl.set(row.url,row);}
 return [...byUrl.values()];
}
// Inventory contains every active public listing, even when unsuitable for automated matching.
export function inventoryFromStore(rows,eligible){
 const matches=new Map(eligible.map(p=>[p.url,p]));
 return rows.filter(p=>p.status==='active').map(p=>{
  const url=ORIGIN+'/shop/'+p.slug,m=matches.get(url);
  const variants=p.variants.filter(v=>Number.isInteger(v.price)&&v.price>=0);
  const available=variants.filter(v=>v.stock>0);
  const priced=available.length?available:variants;
  return {slug:p.slug,title:p.title,category:p.category||'Uncategorized',url,image:imageUrl(p.images?.[0]?.src),price:priced.length?Math.min(...priced.map(v=>v.price))/100:null,inStock:available.length>0,status:p.status,eligible:!!(m?.active&&m?.inStock),reviewed:!!m?.reviewed};
 });
}
// One in-flight fetch shared by concurrent customers; refresh on demand at most once per minute.
// Failure preserves last successful catalog, clearly labelled as cached (never pretend live).
export function createStoreSync({fetcher=fetch,ttl=60000,retry=15000,enabled=true,now=Date.now}={}){
 let rows=null, lastSuccess=null, lastAttempt=null, pending=null, failed=false;
 async function refresh(){
   if(!enabled)return;
   if(pending)return pending;
   const time=now();if(lastAttempt!==null&&time-lastAttempt<(failed?retry:ttl))return;
   lastAttempt=time;
   pending=(async()=>{try{
     const res=await fetcher(STORE_ENDPOINT,{headers:{accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(4500)});
     if(!res.ok)throw Error('Catalog unavailable');
     // Limit response size before JSON parse.
     const declared=Number(res.headers?.get?.('content-length'));if(declared>8000000)throw Error('Catalog too large');
     const reader=res.body.getReader();let total=0;const chunks=[];
     try{for(;;){const {done,value}=await reader.read();if(done)break;total+=value.length;if(total>8000000){await reader.cancel();throw Error('Catalog too large');}chunks.push(value);}}finally{reader.releaseLock();}
     const data=JSON.parse(Buffer.concat(chunks).toString('utf8'));
     adaptStore(data,[]);rows=data;lastSuccess=now();failed=false;
   }catch{failed=true;}finally{pending=null;}})();
   await pending;
 }
 return {async get(local,snapshot=[]){await refresh();if(rows!==null){const products=adaptStore(rows,local);return {products,inventory:inventoryFromStore(rows,products),source:failed?'cached':'live',syncedAt:new Date(lastSuccess).toISOString()};}return {products:local,inventory:inventoryFromStore(snapshot,local),source:enabled?'snapshot':'local',syncedAt:null};}};
}
