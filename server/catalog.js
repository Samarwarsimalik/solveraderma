import {rewardRules} from '../shared/rewards.js';
import {createCloudMedia,serveMedia,cleanupCloud} from './media-storage.js';
import {withOrderImages} from "./orders.js";
import {smsEnabled,emailEnabled} from "./notify.js";
import {codPayoutEnabled,refundStorageEnabled} from './cod-payout.js';
import {uniqueFaqs} from '../shared/commerce.js';
import express from 'express';
import {calendarWindow,seriesForDays,settingsSections} from './admin-metrics.js';
import { randomUUID } from 'node:crypto';
import { Audit,Draft,Media,Order,Post,Product,Settings,User,Inquiry,Outbox,About,Testimonial,Review,defaults,getSettings,postPublic,productPublic } from './models.js';
import { env,fail,id,image,images,integer,list,optional,rate,richHtml,readRich,richPlain,seo,slug,text,txn,safeHttps,email,origin } from './core.js';
import { permit,signed,current } from './accounts.js';
import {catalogCsv} from './catalog-export.js';
import {ConsultationSettings} from './models.js';
import {csvRecords} from './csv.js';

const content=permit('admin','editor'),admin=permit('admin');
const productFields={body:0,faqs:0,specs:0,features:0,related:0};
const twoFields=(values,label,max,key1,key2)=>list(values??[],label,max).map(row=>({
  [key1]:text(row?.[key1],key1,120),[key2]:text(row?.[key2],key2,800)
}));
export function productEntry(input) {
  const variants=list(input.variants,'variants',40).map(row=>({
    id:row.id?text(row.id,'Variant ID',80):randomUUID(),label:text(row.label,'Variant label',80),sku:text(row.sku,'SKU',80),
    price:integer(row.price,'Price',1,100000000),stock:integer(row.stock,'Stock',0,1000000),
    compare:row.compare==null?null:integer(row.compare,'Compare-at price',row.price+1,100000000)
  }));
  if(!variants.length)fail(400,'Add at least one variant.');
  if(new Set(variants.map(row=>row.id)).size!==variants.length||new Set(variants.map(row=>row.sku.toLowerCase())).size!==variants.length)fail(400,'Use unique variant SKUs and identifiers.');
  const status=input.status;
  if(!['draft','active','archived','scheduled'].includes(status))fail(400,'Choose a product status.');
  const body=richHtml(input.body),gallery=images(input.images);
  const publishAt=status==='scheduled'?new Date(input.publishAt):null;
  if(status==='scheduled'&&(!Number.isFinite(+publishAt)||+publishAt<=Date.now()))fail(400,'Choose a future publication date.');
  const videos=list(input.videos??[],'videos',6).map(v=>{if(!/^\/media\/[a-f0-9]{24}$/i.test(v.src||'')&&!safeHttps(v.src))fail(400,'Choose uploaded video or HTTPS video URL.');return {src:v.src,alt:optional(v.alt,'Video label',180)};});
  if(['active','scheduled'].includes(status)&&!body)fail(400,'Active products require a description. Gallery images are optional.');
  return {slug:slug(input.slug),title:text(input.title,'Product title',150),status,publishAt,videos,category:text(input.category,'Category',80),
    collection:optional(input.collection,'Collection',80),tags:list(input.tags??[],'tags',20).map(tag=>text(tag,'Tag',40)),
    summary:richHtml(input.summary),body,images:gallery,variants,
    features:list(input.features??[],'features',30).map(row=>text(row,'Feature',250)),
    specs:twoFields(input.specs,'specifications',30,'name','value'),faqs:uniqueFaqs(list(input.faqs??[],'FAQs',20).map(row=>({question:text(row.question,'Question',120),answer:richHtml(row.answer)}))),
    related:list(input.related??[],'related items',12).map(id),seo:seo(input.seo),returnsEligible:input.returnsEligible!==false};
}
// CSV prices are in INR, converted exactly to the internal minor units.
function csvMoney(value,label,optional=false){
  if(!value&&optional)return null;
  if(!/^\d+(?:\.\d{1,2})?$/.test(value||''))fail(400,label+' must be an INR amount (e.g. 499.99).');
  const [whole,fraction='']=value.split('.');
  return Number(whole)*100+Number(fraction.padEnd(2,'0'));
}
// Structured cells accept JSON; human-friendly cells accept one item per line.
function csvJson(value,label){
  if(!value||!/^\s*[\[{]/.test(value))return null;
  try{return JSON.parse(value);}catch{fail(400,'Invalid JSON in '+label+'.');}
}
const csvLines=value=>String(value||'').split(/\r?\n|\|/).map(s=>s.trim()).filter(Boolean);
function csvItems(value,label){
  const parsed=csvJson(value,label);
  if(parsed!==null){if(!Array.isArray(parsed))fail(400,label+' must be a JSON array.');return parsed;}
  return csvLines(value);
}
function csvSpecs(value){
  const parsed=csvJson(value,'specifications');
  if(parsed!==null){
    if(Array.isArray(parsed))return parsed;
    if(typeof parsed==='object')return Object.entries(parsed).map(([name,v])=>({name,value:String(v)}));
    fail(400,'Specifications must be name: value lines or JSON.');
  }
  return csvLines(value).map(line=>{const i=line.indexOf(':');if(i<1)fail(400,'Use Name: value for each specification.');return {name:line.slice(0,i).trim(),value:line.slice(i+1).trim()};});
}
function csvFaqs(value){
  const parsed=csvJson(value,'FAQs');
  if(parsed!==null){if(!Array.isArray(parsed))fail(400,'FAQs must be a JSON array.');return parsed;}
  if(!value)return [];
  const result=[];let current=null,answer=false;
  for(const line of value.split(/\r?\n/)){
    if(/^\s*Q(?:uestion)?\s*:/i.test(line)){
      if(current){if(!current.answer.trim())fail(400,'Each FAQ needs an answer.');result.push(current);}
      current={question:line.replace(/^\s*Q(?:uestion)?\s*:\s*/i,''),answer:''};answer=false;
    }else if(/^\s*A(?:nswer)?\s*:/i.test(line)&&current){
      current.answer=line.replace(/^\s*A(?:nswer)?\s*:\s*/i,'');answer=true;
    }else if(line.trim()&&current&&answer){current.answer+='\n'+line;}
    else if(line.trim())fail(400,'Use Q: question followed by A: answer on separate lines.');
  }
  if(current){if(!current.answer.trim())fail(400,'Each FAQ needs an answer.');result.push(current);}
  return result;
}
function csvPictures(value,label,alt=''){
  return csvItems(value,label).map((item,i)=>typeof item==='string'?{src:item,alt:alt+(i&&alt?' — '+(i+1):'')}:item);
}
function csvBool(value){
  if(!value)return true;
  if(/^(true|yes|1)$/i.test(value))return true;
  if(/^(false|no|0)$/i.test(value))return false;
  fail(400,'Returns eligible must be true or false.');
}
function csvVariant(row){
  const stock=String(row.stock??'');
  if(!/^\d+$/.test(stock))fail(400,'Stock must be a non-negative whole number.');
  return {label:row.label||row.variant||'Standard',sku:row.sku,price:csvMoney(String(row.price??''),'Price'),compare:csvMoney(String(row.compare_at_price??row.compare_price??row.compare??''),'Compare price',true),stock:Number(stock)};
}
const csvCompact=(value,max)=>String(value||'').length>max?String(value).slice(0,max).replace(/\s+\S*$/,'').replace(/[ ,;]+$/,''):String(value||'');
export function csvProductEntry(row,related=[]){
  const makeSlug=value=>String(value||'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
  const body=row.description||row.body||row.summary||'';
  const rawImages=row.images||row.image_url||row.image||'';
  const gallery=csvPictures(rawImages,'images',row.image_alt||String(row.title||'').slice(0,160));
  const generated=makeSlug(row.title+'-'+row.sku).slice(0,100).replace(/-$/,'');
  const variants=row.variants?csvJson(row.variants,'variants'):[row];
  if(!Array.isArray(variants)||!variants.length)fail(400,'Variants must be a non-empty JSON array.');
  return productEntry({title:row.title,slug:row.slug||generated,category:row.category,collection:row.collection||'',status:row.status||(richPlain(body)?'active':'draft'),publishAt:row.publish_at,body,summary:row.summary||'',images:gallery,
    tags:row.tags?csvItems(row.tags,'tags').flatMap(tag=>typeof tag==='string'?tag.split(',').map(s=>s.trim()).filter(Boolean):[tag]):[],
    variants:variants.map(csvVariant),specs:csvSpecs(row.specifications||row.specs),features:csvItems(row.features,'features'),faqs:csvFaqs(row.faqs),
    videos:csvPictures(row.gallery_videos||row.videos,'gallery videos'),related,returnsEligible:csvBool(row.returns_eligible),
    seo:{title:csvCompact(row.seo_title,70),description:csvCompact(row.meta_description||row.seo_description,160),canonical:row.canonical_url||row.canonical||'',social:row.social_image_url?{src:row.social_image_url,alt:row.social_image_alt||''}:null}});
}
async function csvRelated(row,session){
  const items=csvItems(row.related_products||row.related,'related products');
  if(items.length>12)fail(400,'Use at most 12 related products.');
  const ids=[];
  for(const key of items){
    if(typeof key!=='string')fail(400,'Related products must contain existing slugs or record IDs.');
    const filter=/^[a-f0-9]{24}$/i.test(key)?{$or:[{_id:key},{slug:key}]}:{slug:key};
    const found=await Product.findOne(filter).select('_id').session(session||null).lean();
    if(!found)fail(400,'Related product not found: '+key);
    if(!ids.includes(String(found._id)))ids.push(String(found._id));
  }
  return ids;
}
// Explicit enrichment of previously imported products. Do not replace commercial data
// or erase existing values because optional CSV cells are blank.
export function csvEnrichment(row,fields,previous){
  const patch={};
  for(const [key,headers] of Object.entries({
    summary:['summary'],body:['description','body'],specs:['specifications','specs'],features:['features'],faqs:['faqs'],
    images:['images','image_url','image'],videos:['gallery_videos','videos'],related:['related_products','related'],tags:['tags'],
    title:['title'],category:['category'],collection:['collection'],returnsEligible:['returns_eligible']
  }))if(headers.some(h=>row[h]))patch[key]=fields[key];
  const seoPatch={};
  for(const [key,headers] of Object.entries({title:['seo_title'],description:['meta_description','seo_description'],canonical:['canonical_url','canonical'],social:['social_image_url']}))
    if(headers.some(h=>row[h]))seoPatch[key]=fields.seo[key];
  if(Object.keys(seoPatch).length)patch.seo={...previous.seo,...seoPatch};
  if(patch.related)patch.related=patch.related.filter(key=>String(key)!==String(previous._id));
  return patch;
}
export function postEntry(input,previous) {
  const status=input.status;
  if(!['draft','published','scheduled'].includes(status))fail(400,'Choose a publication status.');
  const body=richHtml(input.body), featured=image(input.featured);
  if(!richPlain(input.excerpt))fail(400,'Enter an excerpt.');
  const publishAt=status==='scheduled'?new Date(input.publishAt):status==='published'?(previous?.publishAt&&+previous.publishAt<=Date.now()?previous.publishAt:new Date()):null;
  if(status==='scheduled'&&(!Number.isFinite(+publishAt)||+publishAt<=Date.now()))fail(400,'Choose a future publication date.');
  if(status!=='draft'&&(!body||!featured))fail(400,'Published articles require content and a featured image.');
  return {slug:slug(input.slug),title:text(input.title,'Post title',150),status,publishAt,category:text(input.category,'Category',80),
    tags:list(input.tags??[],'tags',20).map(tag=>text(tag,'Tag',40)),body,excerpt:richHtml(input.excerpt),
    author:text(input.author,'Author',100),featured,related:list(input.related??[],'related items',12).map(id),seo:seo(input.seo)};
}
// Import uses the same validation and sanitization as the article editor.
export function csvPostEntry(row,related=[],previous){
  const title=row.title||'',makeSlug=value=>String(value).normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,100).replace(/-$/,'');
  const slugValue=row.slug||makeSlug(title);
  const body=row.description||row.body||row.content||'';
  const excerpt=row.excerpt||row.summary||'';
  const src=row.image_url||row.featured_image||row.image||'';
  const status=String(row.status||'draft').toLowerCase();
  const publishDate=row.publish_at?new Date(row.publish_at):null;
  if(['published','active'].includes(status)&&publishDate&&(!Number.isFinite(+publishDate)||+publishDate>Date.now()))fail(400,'Published articles need a valid publication date in the past or present.');
  const publicationBase= ['published','active'].includes(status)&&publishDate?{...previous,publishAt:publishDate}:previous;
  const mediaUrl=value=>value?.startsWith(origin+'/media/')?value.slice(origin.length):value;
  const tags=row.tags?csvItems(row.tags,'tags').flatMap(tag=>typeof tag==='string'?tag.split(',').map(x=>x.trim()).filter(Boolean):[tag]):[];
  return postEntry({title,slug:slugValue,category:row.category,author:row.author,body,excerpt,tags,related,
    status:status==='active'?'published':status,publishAt:row.publish_at,featured:src?{src:mediaUrl(src),alt:row.image_alt||title.slice(0,180)}:null,
    seo:{title:csvCompact(row.seo_title,70),description:csvCompact(row.meta_description||row.seo_description,160),canonical:row.canonical_url||row.canonical||'',social:row.social_image_url?{src:mediaUrl(row.social_image_url),alt:row.social_image_alt||''}:null}},publicationBase);
}
async function csvPostRelated(row,session){
  const values=csvItems(row.related_articles||row.related_products||row.related,'related articles');
  if(values.length>12)fail(400,'Use at most 12 related articles.');
  const ids=[];
  for(const key of values){
    if(typeof key!=='string')fail(400,'Related articles must contain existing slugs or record IDs.');
    const found=await Post.findOne(/^[a-f0-9]{24}$/i.test(key)?{$or:[{_id:key},{slug:key}]}:{slug:key},'_id').session(session||null).lean();
    if(!found)fail(400,'Related article not found: '+key);
    if(!ids.includes(String(found._id)))ids.push(String(found._id));
  }
  return ids;
}
export function skinConcernEntries(value){
  const rows=list(value??[],'skin concerns',30).map(row=>({name:text(row.name,'Skin concern',80),tag:text(row.tag,'Matching product tag',40),image:image(row.image)}));
  if(new Set(rows.map(r=>r.name.toLowerCase())).size!==rows.length)fail(400,'Use unique skin concern names.');
  return rows;
}
function deliveryDays(row){
  if(row.deliveryMinDays==null&&row.deliveryMaxDays==null)return {};
  const min=integer(row.deliveryMinDays,'Earliest delivery days',0,90),max=integer(row.deliveryMaxDays,'Latest delivery days',min,90);
  return {deliveryMinDays:min,deliveryMaxDays:max};
}
// Optional so older settings documents and clients remain compatible.
export function journalBannerEntry(value){
  if(value==null)return {title:'',description:'',image:null};
  if(typeof value!=='object'||Array.isArray(value))fail(400,'Invalid journal banner.');
  return {title:optional(value.title,'Journal headline',100),description:optional(value.description,'Journal description',500),image:image(value.image)};
}
export function promotionEntry(value={}) {
  const link=optional(value?.link,'Offer link',500);
  if(link&&(!/^\/(?![\/\\])[^\\]*$/.test(link)||/[\x00-\x20]/.test(link)))fail(400,'Offer link must be an internal path.');
  const code=optional(value?.code,'Offer coupon code',40).toUpperCase();
  if(code&&!/^[A-Z0-9_-]+$/.test(code))fail(400,'Invalid offer coupon code.');
  return {popup:value?.popup===true,bar:value?.bar===true,title:optional(value?.title,'Offer title',100),description:optional(value?.description,'Offer message',500),code,link,button:optional(value?.button,'Button label',40),image:image(value?.image),announcement:optional(value?.announcement,'Announcement',220),theme:['dark','cream','red'].includes(value?.theme)?value.theme:'dark'};
}
function settings(input) {
  const r=rewardRules(input.rewards);
  const rewards={enabled:r.enabled===true,welcomeEnabled:r.welcomeEnabled===true,welcomeCoins:integer(r.welcomeCoins,"Welcome coins",0,1000000),coinsPer100:integer(r.coinsPer100,'Coins per ₹100',0,100),coinValue:integer(r.coinValue,'Rupees per coin',1,100),minBalance:integer(r.minBalance,'Minimum coin balance',0,1000000),minOrder:integer(r.minOrder,'Minimum shopping amount (₹)',0,1000000)};
  const categories=list(input.categories??[],'categories',80).map(value=>text(value,'Category',80));
  const collections=list(input.collections??[],'collections',80).map(value=>text(value,'Collection',80));
  const zones=list(input.zones??[],'shipping zones',60).map(row=>({
    name:text(row.name,'Zone name',80),prefix:optional(row.prefix,'Postcode prefix',15).toUpperCase(),fee:integer(row.fee,'Shipping fee',0,10000000),
    freeAbove:row.freeAbove==null?null:integer(row.freeAbove,'Free shipping threshold',0,100000000),cod:row.cod===true,...deliveryDays(row)
  })).sort((a,b)=>b.prefix.length-a.prefix.length);
  const coupons=list(input.coupons??[],'coupons',100).map(row=>{
    const code=text(row.code,'Coupon code',40).toUpperCase();
    if(!/^[A-Z0-9_-]+$/.test(code)||!['fixed','percent','gift'].includes(row.type))fail(400,'Use a valid coupon code and type.');
    const expiresAt=row.expiresAt?new Date(row.expiresAt):null;
    if(expiresAt&&!Number.isFinite(+expiresAt))fail(400,'Invalid coupon expiry.');
    const gift=row.type==='gift';
    const minimum=integer(row.minimum??0,'Minimum subtotal',0,100000000);
    const minQuantity=integer(row.minQuantity??0,'Minimum paid items',0,1000);
    if(gift&&!minimum&&!minQuantity)fail(400,'A free gift needs a minimum quantity or subtotal.');
    return {code,type:row.type,amount:gift?0:integer(row.amount,'Discount',1,row.type==='percent'?100:10000000),
      minimum,minQuantity,perAccountLimit:integer(row.perAccountLimit??1,'Uses per account',0,1000000),totalLimit:integer(row.totalLimit??0,'Total coupon uses',0,100000000),expiresAt,active:row.active===true,showAtCheckout:row.showAtCheckout!==false,
      ...(gift?{giftProduct:String(id(row.giftProduct)),giftVariant:text(row.giftVariant,'Gift variant',80)}:{})};
  });
  if(new Set(coupons.map(row=>row.code)).size!==coupons.length||new Set(zones.map(row=>row.prefix)).size!==zones.length)fail(400,'Coupon codes and zone prefixes must be unique.');
  const taxonomy=(value,names)=>list(value??[],'catalog images',80).filter(row=>names.includes(row.name)).map(row=>({name:row.name,image:image(row.image),banner:image(row.banner),description:richHtml(row.description)}));
  const social={};for(const key of ['instagram','facebook','youtube']){const v=optional(input.social?.[key],key,500);if(v&&!safeHttps(v))fail(400,'Use HTTPS social links.');social[key]=v;}
  social.whatsapp=optional(input.social?.whatsapp,'WhatsApp',18);if(social.whatsapp&&!/^\+?[1-9]\d{7,14}$/.test(social.whatsapp))fail(400,'Enter WhatsApp number with country code.');
  social.phone=optional(input.social?.phone,'Support phone',30);if(social.phone&&!/^\+?[0-9 -]{7,25}$/.test(social.phone))fail(400,'Enter valid support phone.');social.address=optional(input.social?.address,'Support address',500);social.hours=optional(input.social?.hours,'Support hours',120);
  social.email=optional(input.social?.email,'Support email',254);if(social.email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(social.email))fail(400,'Enter a valid support email.');
  const banners=list(input.banners??[],'banners',8).map(row=>({image:image(row.image,true),mobileImage:image(row.mobileImage),title:text(row.title,'Banner title',100),description:richHtml(row.description),link:optional(row.link,'Banner link',500),products:[...new Set(list(row.products??[],'Banner products',3).map(x=>String(id(x))))]})).map(row=>{if(row.link&&!/^\/(?![\/\\])[^\\]*$/.test(row.link))fail(400,'Banner link must be an internal path.');return row;});
  const policies={};for(const key of ['terms','privacy','shipping','returns','help','faq'])policies[key]=richHtml(input.policies?.[key]);
  policies.faqItems=uniqueFaqs(list(input.policies?.faqItems??[],'FAQs',40).map(row=>({question:text(row.question,'Question',180),answer:richHtml(row.answer)})));
  return {...(Object.hasOwn(input,'rewards')?{rewards}:{}),skinConcerns:skinConcernEntries(input.skinConcerns),categoryMedia:taxonomy(input.categoryMedia,categories),collectionMedia:taxonomy(input.collectionMedia,collections),banners,promotion:promotionEntry(input.promotion),...(Object.hasOwn(input,'journalBanner')?{journalBanner:journalBannerEntry(input.journalBanner)}:{}),social,policies,categories:[...new Set(categories)],collections:[...new Set(collections)],zones,coupons,taxBps:integer(input.taxBps,'Tax basis points',0,10000),
    returnDays:integer(input.returnDays,'Return days',1,365),cod:input.cod===true};
}
export const MEDIA_PAGE_SIZE=60;
const libraryImageFilter={owner:null,mime:/^image\//};
export function mediaMetadata(row){
  const key=String(row._id||row.id);
  return {_id:key,id:key,src:'/media/'+key,name:row.name||'Image',mime:row.mime||'',bytes:row.bytes||0,alt:row.alt||'',caption:row.caption||'',createdAt:row.createdAt,updatedAt:row.updatedAt};
}
export function mediaReferenceChecks(mediaId){
  const key=String(id(mediaId));
  // Match references inside HTML as well as URL fields; do not match longer hex IDs.
  const ref=new RegExp('/media/'+key+'(?![a-f0-9])','i');
  const query=(fields,extra={})=>({...extra,$or:fields.map(field=>({[field]:ref}))});
  const productFields=['images.src','videos.src','summary','body','features','specs.value','faqs.answer','seo.social.src'];
  const postFields=['featured.src','excerpt','body','seo.social.src'];
  const settingsFields=['skinConcerns.image.src','banners.image.src','banners.mobileImage.src','promotion.image.src','banners.description','journalBanner.image.src','categoryMedia.image.src','categoryMedia.banner.src','categoryMedia.description','collectionMedia.image.src','collectionMedia.banner.src','collectionMedia.description','policies.terms','policies.privacy','policies.shipping','policies.returns','policies.help','policies.faq','policies.faqItems.answer'];
  return [
    {model:ConsultationSettings,label:'a doctor profile',query:query(['doctors.photo.src'])},
    {model:Product,label:'a product',query:query(productFields)},
    {model:Post,label:'a journal article',query:query(postFields)},
    {model:Settings,label:'store settings or banners',query:query(settingsFields)},
    {model:About,label:'the About Us page',query:query(['photo.src','story','mission','vision','values'])},
    {model:Testimonial,label:'a testimonial',query:query(['photo.src','description'])},
    {model:Review,label:'a review',query:query(['photos','avatarPath'])},
    {model:User,label:'a customer profile',query:query(['avatar'])},
    {model:Order,label:'an existing order or invoice',query:query(['lines.image.src'])},
    {model:Draft,label:'an editor draft',query:query([...new Set([...productFields,...postFields])].map(field=>'value.'+field),{expires:{$gt:new Date()}})},
    {model:Outbox,label:'a queued email',query:query(['data.image.src','data.lines.image.src'],{sentAt:null,failed:{$ne:true}})}
  ];
}
function imageMagic(bytes,mime) {
  return Buffer.isBuffer(bytes)&&(
    (mime==='image/png'&&bytes.subarray(0,8).toString('hex')==='89504e470d0a1a0a')||
    (mime==='image/jpeg'&&bytes.subarray(0,3).toString('hex')==='ffd8ff')||
    (mime==='image/webp'&&bytes.subarray(0,4).toString()==='RIFF'&&bytes.subarray(8,12).toString()==='WEBP'));
}

function publicPolicies(value={}){
  const result={};for(const key of ['terms','privacy','shipping','returns','help','faq'])result[key]=readRich(value[key]||'');
  result.faqItems=uniqueFaqs(value.faqItems||[]).map(row=>({question:row.question,answer:readRich(row.answer)}));return result;
}
export function catalog(app){
  app.post('/api/contact',async(req,res)=>{
    await rate('contact-ip:'+req.ip,6,60);
    const input=req.body||{},mail=email(input.email);
    await rate('contact-mail:'+mail,4,60);
    const entry={name:text(input.name,'Name',80),email:mail,phone:text(input.phone,'Phone',20),message:text(input.message,'Message',3000),status:'new'};
    if(!/^\+?[0-9 -]{8,20}$/.test(entry.phone))fail(400,'Enter a valid phone number.');
    const cfg=await getSettings();
    const saved=await txn(async session=>{const [item]=await Inquiry.create([entry],{session});
      const supportEmail=cfg.social?.email||env.ADMIN_EMAIL;
      if(supportEmail)await Outbox.create([{key:'inquiry:'+item._id,to:supportEmail,subject:'SolveraDerma support inquiry',text:entry.name+'\n'+entry.email+'\n'+entry.phone+'\n\n'+entry.message,template:'support_inquiry',replyTo:entry.email,attempts:0,nextAt:new Date()}],{session});
      return item;
    });
    res.status(201).json({id:saved._id});
  });
  app.get('/api/admin/inquiries',signed,permit('admin','staff'),async(req,res)=>{
    const items=await Inquiry.find().sort({createdAt:-1}).limit(200).lean();
    const replies=await Outbox.find({inquiry:{$in:items.map(item=>item._id)},template:'support_reply'},'inquiry text data.message createdAt sentAt simulated failed attempts').sort({createdAt:1}).lean();
    const byInquiry=new Map();
    for(const reply of replies){
      const key=String(reply.inquiry);
      if(!byInquiry.has(key))byInquiry.set(key,[]);
      byInquiry.get(key).push({_id:reply._id,message:reply.data?.message||reply.text,createdAt:reply.createdAt,sentAt:reply.sentAt,status:reply.sentAt?(reply.simulated?'simulated':'sent'):reply.failed?'failed':reply.attempts?'retrying':'queued'});
    }
    res.json(items.map(item=>({...item,replies:byInquiry.get(String(item._id))||[]})));
  });
  app.post('/api/admin/inquiries/:id/reply',signed,permit('admin','staff'),async(req,res)=>{
    const inquiryId=id(req.params.id),message=text(req.body?.message,'Reply',4000);
    const replyId=text(req.body?.replyId,'Reply ID',36,36);
    if(!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(replyId))fail(400,'Invalid reply ID.');
    if(!emailEnabled())fail(503,'Email delivery is not configured. Set SMTP and MAIL_FROM.');
    await rate('support-reply:'+req.user._id,30,60);
    const item=await Inquiry.findById(inquiryId).lean();
    if(!item)fail(404,'Inquiry not found.');
    const to=email(item.email),ref=String(item._id).slice(-8).toUpperCase();
    const key='support-reply:'+item._id+':'+replyId;
    const existing=await Outbox.findOne({key}).lean();
    if(existing){if(existing.data?.message!==message)fail(409,'Reply ID has already been used.');return res.json({queued:true,id:existing._id});}
    if(await Outbox.countDocuments({inquiry:inquiryId,template:'support_reply'})>=100)fail(409,'This inquiry has reached the reply limit.');
    const queued=await txn(async session=>{
      const job=await Outbox.findOneAndUpdate({key},{$setOnInsert:{to,subject:'Re: SolveraDerma support inquiry #'+ref,text:'Hello '+item.name+',\n\n'+message+'\n\nYour inquiry reference: #'+ref+'\nTeam SolveraDerma',template:'support_reply',data:{name:item.name,message,ref},inquiry:inquiryId,attempts:0,nextAt:new Date()}},{upsert:true,returnDocument:'after',session});
      if(job.data?.message!==message)fail(409,'Reply ID has already been used.');
      await Audit.create([{actor:req.user._id,type:'inquiry_reply_queued',entity:inquiryId,detail:{reply:job._id}}],{session});
      return job;
    });
    res.status(202).json({queued:true,id:queued._id});
  });
  app.patch('/api/admin/inquiries/:id',signed,permit('admin','staff'),async(req,res)=>{const status=req.body?.status;if(!['new','resolved'].includes(status))fail(400,'Invalid status.');const item=await Inquiry.findByIdAndUpdate(id(req.params.id),{status},{returnDocument:'after'});if(!item)fail(404,'Inquiry not found.');res.json(item);});

  app.get('/api/products',async(req,res)=>{
    const ids=req.query.ids===undefined?null:list(String(req.query.ids).split(','),'products',100).map(id);
    res.json(await Product.find(ids?{...productPublic,_id:{$in:ids}}:productPublic,productFields).sort({createdAt:-1,_id:-1}).limit(400).lean());
  });
  app.get('/api/home/best-sellers',async(req,res)=>{
    const ranked=await Order.aggregate([{$match:{payment:'paid',paidAt:{$gte:new Date(Date.now()-90*86400000)},demo:{$ne:true},fulfillment:{$ne:'cancelled'},returns:{$nin:['received','refunded']},refund:{$in:['none',null]}}},{$unwind:'$lines'},{$match:{'lines.gift':{$ne:true},'lines.price':{$gt:0},'lines.quantity':{$gt:0}}},{$group:{_id:{$toString:'$lines.product'},units:{$sum:'$lines.quantity'}}},{$sort:{units:-1,_id:1}},{$limit:200}]);
    const ids=ranked.map(r=>r._id).filter(v=>/^[a-f0-9]{24}$/i.test(v));
    const rows=await Product.find({...productPublic,_id:{$in:ids}},productFields).lean();
    const byId=new Map(rows.map(p=>[String(p._id),p]));
    res.json(ids.map(i=>byId.get(i)).filter(Boolean).slice(0,12));
  });
  app.get('/api/products/:slug',async(req,res)=>{
    const item=await Product.findOne({...productPublic,slug:req.params.slug}).lean();
    if(!item)fail(404,'Product not found.');
    const filter=item.related.length?{_id:{$in:item.related}}:{category:item.category,_id:{$ne:item._id}};
    res.json({...item,summary:readRich(item.summary),faqs:uniqueFaqs(item.faqs||[]).map(row=>({...row,answer:readRich(row.answer)})),relatedItems:await Product.find({...productPublic,...filter},productFields).limit(4).lean()});
  });
  app.get('/api/posts',async(req,res)=>res.json(await Post.find(postPublic(),{body:0}).sort({publishAt:-1}).limit(250).lean()));
  app.get('/api/posts/:slug',async(req,res)=>{
    const item=await Post.findOne({...postPublic(),slug:req.params.slug}).lean();
    if(!item)fail(404,'Article not found.');
    const filter=item.related.length?{_id:{$in:item.related}}:{category:item.category,_id:{$ne:item._id}};
    res.json({...item,excerpt:readRich(item.excerpt),relatedItems:await Post.find({...postPublic(),...filter},{body:0}).limit(4).lean()});
  });
  app.get('/api/config',async(req,res)=>{
    const cfg=await getSettings();
    res.json({rewards:cfg.rewards,skinConcerns:cfg.skinConcerns||[],collections:cfg.collections,categories:cfg.categories,categoryMedia:(cfg.categoryMedia||[]).map(r=>({...r,description:readRich(r.description)})),collectionMedia:(cfg.collectionMedia||[]).map(r=>({...r,description:readRich(r.description)})),banners:(cfg.banners||[]).map(r=>({...r,description:readRich(r.description)})),promotion:cfg.promotion||null,journalBanner:cfg.journalBanner||null,social:cfg.social||{},policies:publicPolicies(cfg.policies),returnDays:cfg.returnDays,razorpay:Boolean(env.RAZORPAY_KEY_ID&&env.RAZORPAY_KEY_SECRET),google:Boolean(env.GOOGLE_CLIENT_ID&&env.GOOGLE_CLIENT_SECRET),online:Boolean(env.RAZORPAY_KEY_ID&&env.RAZORPAY_KEY_SECRET),phoneAuth:smsEnabled(),codRefundAvailable:refundStorageEnabled(),codPayoutAvailable:codPayoutEnabled(),cod:cfg.cod,
      map:{tile:env.MAP_TILE_URL||'https://tile.openstreetmap.org/{z}/{x}/{y}.png',attribution:env.MAP_TILE_ATTRIBUTION||'© OpenStreetMap contributors',reverse:Boolean(env.REVERSE_GEOCODE_URL)}});
  });
  app.post('/api/checkout/reverse',signed,async(req,res)=>{
    await rate('reverse-global',12,1);
    await rate('reverse:'+req.user._id,5,1);
    const {lat,lng}=req.body||{};
    if(!Number.isFinite(lat)||Math.abs(lat)>90||!Number.isFinite(lng)||Math.abs(lng)>180)fail(400,'Invalid pin.');
    if(!env.REVERSE_GEOCODE_URL)fail(503,'Address lookup is unavailable. Manually enter the address.');
    const url=new URL(env.REVERSE_GEOCODE_URL);
    if(url.protocol!=='https:'&&env.NODE_ENV!=='test')fail(503,'Address lookup requires a secure endpoint.');
    url.searchParams.set('lat',String(lat));url.searchParams.set('lon',String(lng));url.searchParams.set('format','jsonv2');url.searchParams.set('addressdetails','1');url.searchParams.set('accept-language','en');
    if(env.REVERSE_GEOCODE_KEY)url.searchParams.set('key',env.REVERSE_GEOCODE_KEY);
    try{
      const result=await fetch(url,{headers:{'User-Agent':'SolveraDermaCheckout/1.0'},signal:AbortSignal.timeout(6500),redirect:'error'});
      if(!result.ok)throw Error();
      const {address:a}=await result.json();if(!a)throw Error();
      const clean=value=>typeof value==='string'?value.trim():'';
      const country=clean(a.country_code).toLowerCase();
      if(country&&country!=='in')fail(400,'Delivery is currently available in India only.');
      const postal=clean(a.postcode);
      res.json({house:clean(a.house_number),street:clean(a.road||a.pedestrian||a.residential||a.suburb||a.neighbourhood),city:clean(a.city||a.town||a.village||a.municipality||a.city_district||a.county||a.state_district),region:clean(a.state||a.region),postal:/^[1-9]\d{5}$/.test(postal)?postal:''});
    }catch{fail(502,'Could not look up this pin. Enter the address manually.');}
  });
  app.get('/media/:id',async(req,res)=>{
    const item=await Media.findById(id(req.params.id)).select('+data');
    if(!item)return res.sendStatus(404);
    if(item.owner){const viewer=await current(req);if(!viewer||viewer.avatar!='/media/'+item._id)return res.sendStatus(404);res.set('Cache-Control','private, no-store');}else res.set('Cache-Control','public, max-age=31536000, immutable');
    if(item.cloud?.publicId)return serveMedia(item,res);
    if(!item.data)return res.sendStatus(404);res.type(item.mime);
    const range=req.get('range');if(item.mime.startsWith('video/')&&range){const m=/^bytes=(\d+)-(\d*)$/.exec(range);const start=m?Number(m[1]):-1,end=m&&m[2]?Math.min(Number(m[2]),item.data.length-1):item.data.length-1;if(start<0||start>end||start>=item.data.length)return res.status(416).set('Content-Range','bytes */'+item.data.length).end();return res.status(206).set({'Accept-Ranges':'bytes','Content-Range':`bytes ${start}-${end}/${item.data.length}`}).send(item.data.subarray(start,end+1));}res.send(item.data);
  });
  app.post('/api/admin/html/validate',signed,content,(req,res)=>res.json({html:richHtml(req.body?.html)}));
  app.get('/api/admin/media',signed,content,async(req,res)=>{
    const before=req.query.before===undefined?null:id(req.query.before);
    // _id already has an index. Do not sort full binary images by an unindexed field.
    // Explicit projection keeps image/Buffer data out of the list response.
    const rows=await Media.find({...libraryImageFilter,...(before?{_id:{$lt:before}}:{})})
      .select('name mime bytes alt caption createdAt updatedAt').sort({_id:-1}).limit(MEDIA_PAGE_SIZE).lean();
    res.json(rows.map(mediaMetadata));
  });
  app.post('/api/admin/media',signed,content,express.raw({type:['image/png','image/jpeg','image/webp'],limit:'5mb'}),async(req,res)=>{
    const mime=req.get('content-type'),data=req.body;
    if(!imageMagic(data,mime))fail(400,'Choose a JPG, PNG or WebP image under 5 MB.');
    const item=await createCloudMedia({mime,data,name:optional(req.get('X-File-Name'),'Filename',180)||'Image',alt:'',caption:''});
    res.status(201).json({id:item._id,src:'/media/'+item._id,name:item.name,alt:'',caption:''});
  });
  app.post('/api/admin/video',signed,content,express.raw({type:['video/mp4','video/webm'],limit:'10mb'}),async(req,res)=>{
    const mime=req.get('content-type'),data=req.body;
    if(!Buffer.isBuffer(data)||!(mime==='video/mp4'&&data.subarray(4,8).toString()==='ftyp'||mime==='video/webm'&&data.subarray(0,4).toString('hex')==='1a45dfa3'))fail(400,'Choose a valid MP4 or WebM video under 10 MB.');
    const item=await createCloudMedia({mime,data,name:optional(req.get('X-File-Name'),'Filename',180)||'Video'});
    res.status(201).json({src:'/media/'+item._id,alt:''});
  });
  app.patch('/api/admin/media/:id',signed,content,async(req,res)=>{
    const item=await Media.findOneAndUpdate({_id:id(req.params.id),...libraryImageFilter},{alt:optional(req.body?.alt,'Alt text',180),caption:optional(req.body?.caption,'Caption',250)},{returnDocument:'after'}).select('name mime bytes alt caption createdAt updatedAt').lean();
    if(!item)fail(404,'Image not found.');
    res.json(mediaMetadata(item));
  });
  app.delete('/api/admin/media/:id',signed,admin,async(req,res)=>{
    const mediaId=id(req.params.id),filter={_id:mediaId,...libraryImageFilter};
    const removed=await txn(async session=>{
      const item=await Media.findOne(filter,'_id name cloud').session(session).lean();
      if(!item)fail(404,'Image not found.');
      for(const check of mediaReferenceChecks(String(mediaId))){
        const used=await check.model.collection.findOne(check.query,{projection:{_id:1},session});
        if(used)fail(409,'Image is used in '+check.label+'. Remove or replace the reference before deleting.');
      }
      const deleted=await Media.deleteOne(filter,{session});
      if(!deleted.deletedCount)fail(404,'Image not found.');
      await Audit.create([{actor:req.user._id,type:'media_deleted',entity:mediaId,detail:{name:item.name||'Image'}}],{session});
      return item;
    });
    await cleanupCloud(removed);
    res.json({ok:true});
  });

  app.get('/api/admin/drafts/:key',signed,content,async(req,res)=>{
    const record=await Draft.findOne({user:req.user._id,key:text(req.params.key,'Draft ID',90),expires:{$gt:new Date()}}).lean();
    res.json(record?.value||null);
  });
  app.put('/api/admin/drafts/:key',signed,content,async(req,res)=>{
    await Draft.updateOne({user:req.user._id,key:text(req.params.key,'Draft ID',90)},{$set:{value:req.body,expires:new Date(Date.now()+30*86400000)}},{upsert:true});
    res.json({ok:true});
  });
  app.delete('/api/admin/drafts/:key',signed,content,async(req,res)=>{
    await Draft.deleteOne({user:req.user._id,key:text(req.params.key,'Draft ID',90)});res.json({ok:true});
  });
  function importRows(source,kind="products"){
    if(typeof source!=='string'||Buffer.byteLength(source,'utf8')>400000)fail(400,'Choose a CSV file smaller than 400 KB.');
    let rows;try{rows=csvRecords(source,kind);}catch(error){fail(400,error.message);}
    if(!rows.length)fail(400,kind==='posts'?'No article records found.':'No product records found.');
    return rows;
  }
  // Preview is read-only; the normal product save endpoint validates again.
  app.post('/api/admin/products/preview-csv',signed,admin,async(req,res)=>{
    await rate('csv-preview:'+req.user._id,30);
    const rows=importRows(req.body?.csv),results=[];
    for(const [index,row] of rows.entries()){
      try{
        const product=csvProductEntry(row,await csvRelated(row));
        results.push({record:index+1,title:product.title,ok:true,product});
      }catch(error){results.push({record:index+1,title:row.title,ok:false,error:error.status?error.message:'Could not validate record.'});}
    }
    res.json({results});
  });
  // Create is the default. Explicit enrichment matches an existing SKU and
  // preserves live variants, prices, inventory, slug and publication status.
  app.post('/api/admin/products/import-csv',signed,admin,async(req,res)=>{
    await rate('csv-import:'+req.user._id,12);
    const rows=importRows(req.body?.csv),updateExisting=req.body?.updateExisting===true;
    const results=[];
    for(const [index,row] of rows.entries()){
      try{
        const saved=await txn(async session=>{
          const fields=csvProductEntry(row,await csvRelated(row,session));
          const skus=fields.variants.map(v=>v.sku);
          const matches=await Product.find({$or:[{slug:fields.slug},{'variants.sku':{$in:skus}}]}).session(session);
          if(matches.length){
            if(!updateExisting)fail(409,'A product with this slug or SKU already exists. Enable Update existing product details to enrich it.');
            if(matches.length!==1||!matches[0].variants.some(v=>skus.includes(v.sku)))fail(409,'Slug belongs to another product or the SKUs match multiple products.');
            const previous=matches[0],patch=csvEnrichment(row,fields,previous);
            const item=await Product.findOneAndUpdate({_id:previous._id,version:previous.version},{$set:patch,$inc:{version:1}},{session,returnDocument:'after'});
            if(!item)fail(409,'Product changed. Try again.');
            await Audit.create([{actor:req.user._id,type:'products_update',entity:item._id,detail:{status:item.status,source:'csv',fields:Object.keys(patch)}}],{session});
            return {item,action:'updated'};
          }
          const [item]=await Product.create([{...fields,announcePending:false}],{session});
          await Audit.create([{actor:req.user._id,type:'products_create',entity:item._id,detail:{status:item.status,source:'csv'}}],{session});
          return {item,action:'created'};
        });
        results.push({record:index+1,title:saved.item.title,slug:saved.item.slug,status:saved.item.status,ok:true,id:String(saved.item._id),hasImages:saved.item.images.length>0,action:saved.action});
      }catch(error){
        results.push({record:index+1,title:String(row.title||'').slice(0,150),ok:false,error:error.code===11000?'A product with this slug already exists.':error.status?error.message:'Product could not be saved. Try again.'});
      }
    }
    res.json({imported:results.filter(r=>r.ok).length,created:results.filter(r=>r.action==='created').length,updated:results.filter(r=>r.action==='updated').length,failed:results.filter(r=>!r.ok).length,results});
  });
  app.post('/api/admin/posts/import-csv',signed,content,async(req,res)=>{
    await rate('post-csv-import:'+req.user._id,12);
    const rows=importRows(req.body?.csv,'posts'),updateExisting=req.body?.updateExisting===true,results=[];
    for(const [index,row] of rows.entries()){
      try{
        const saved=await txn(async session=>{
          const related=await csvPostRelated(row,session),fields=csvPostEntry(row,related);
          const previous=await Post.findOne({slug:fields.slug}).session(session);
          if(previous&&!updateExisting)fail(409,'An article with this slug already exists. Enable update by slug to replace it.');
          const item=previous?await Post.findByIdAndUpdate(previous._id,csvPostEntry(row,related,previous),{session,returnDocument:'after'}):(await Post.create([fields],{session}))[0];
          const action=previous?'updated':'created';
          await Audit.create([{actor:req.user._id,type:previous?'posts_update':'posts_create',entity:item._id,detail:{status:item.status,source:'csv'}}],{session});
          return {item,action};
        });
        results.push({record:index+1,title:saved.item.title,status:saved.item.status,ok:true,id:String(saved.item._id),action:saved.action});
      }catch(error){results.push({record:index+1,title:String(row.title||'').slice(0,150),ok:false,error:error.code===11000?'An article with this slug already exists.':error.status?error.message:'Article could not be saved. Try again.'});}
    }
    res.json({imported:results.filter(r=>r.ok).length,created:results.filter(r=>r.action==='created').length,updated:results.filter(r=>r.action==='updated').length,failed:results.filter(r=>!r.ok).length,results});
  });
  for(const [key,Model,parse,guard] of [['products',Product,productEntry,admin],['posts',Post,postEntry,content]]){
    app.get('/api/admin/'+key,signed,guard,async(req,res)=>res.json(await Model.find().sort({updatedAt:-1}).lean()));
    app.post('/api/admin/'+key+'/export',signed,guard,async(req,res)=>{
      const ids=req.body?.ids;
      const filter=ids===undefined?{}:{_id:{$in:list(ids,'Selected items',10000).map(id)}};
      const rows=await Model.find(filter).sort({updatedAt:-1}).lean();
      res.json({csv:catalogCsv(rows,key==='posts')});
    });
    app.post('/api/admin/'+key+'/bulk',signed,guard,async(req,res)=>{
      const ids=[...new Set(list(req.body?.ids,'Selected items',10000).map(x=>String(id(x))))];
      const action=req.body?.action,product=key==='products';
      if(!ids.length||!['delete','draft',product?'active':'published'].includes(action))fail(400,'Choose items and a valid action.');
      const result=await txn(async session=>{
        const rows=await Model.find({_id:{$in:ids}}).session(session);
        if(rows.length!==ids.length)fail(409,'Some selected items no longer exist. Refresh the list.');
        let archived=0;
        for(const row of rows){
          if(action==='delete'){
            if(product&&await Order.exists({'lines.product':String(row._id)}).session(session)){
              await Model.updateOne({_id:row._id},{$set:{status:'archived'},$inc:{version:1}},{session});archived++;
            }else await Model.deleteOne({_id:row._id},{session});
          }else{
            const fields=action==='draft'?{status:'draft',publishAt:null}:parse({...row.toObject(),related:(row.related||[]).map(String),status:action},row);
            await Model.updateOne({_id:row._id},{$set:{status:fields.status,publishAt:fields.publishAt},...(product?{$inc:{version:1}}:{})},{session});
          }
          await Audit.create([{actor:req.user._id,type:key+'_bulk_'+action,entity:row._id}],{session});
        }
        return {count:rows.length,archived};
      });
      res.json(result);
    });
    app.get('/api/admin/'+key+'/:id',signed,guard,async(req,res)=>{
      const item=await Model.findById(id(req.params.id)).lean();if(!item)fail(404,'Item not found.');res.json(item);
    });
    app.post('/api/admin/'+key,signed,guard,async(req,res)=>{
      const created=await txn(async session=>{
        const [item]=await Model.create([{...parse(req.body||{}),...(key==='products'?{announcePending:true}:{})}],{session});
        await Audit.create([{actor:req.user._id,type:key+'_create',entity:item._id,detail:{status:item.status}}],{session});
        return item;
      });res.status(201).json(created);
    });
    app.delete('/api/admin/'+key+'/:id',signed,guard,async(req,res)=>{
      const itemId=id(req.params.id);
      await txn(async session=>{const item=await Model.findById(itemId).session(session);if(!item)fail(404,'Item not found.');
        if(key==='products'&&await Order.exists({'lines.product':String(itemId)}).session(session)){await Model.updateOne({_id:itemId},{$set:{status:'archived'},$inc:{version:1}},{session});}
        else await Model.deleteOne({_id:itemId},{session});
        await Audit.create([{actor:req.user._id,type:key+'_remove',entity:itemId}],{session});});
      res.json({ok:true});
    });
    app.put('/api/admin/'+key+'/:id',signed,guard,async(req,res)=>{
      const itemId=id(req.params.id),input=req.body||{};
      const updated=await txn(async session=>{
        const previous=await Model.findById(itemId).session(session);
        if(!previous)fail(404,'Item not found.');
        const fields=parse(input,previous);
        if(key==='products'){
          if(input.version!==previous.version)fail(409,'Inventory or content changed. Reload before saving.');
          const removed=previous.variants.filter(row=>!fields.variants.some(v=>v.id===row.id));
          if(removed.length&&await Order.exists({lines:{$elemMatch:{product:String(itemId),variant:{$in:removed.map(row=>row.id)}}}}).session(session)){
            fail(409,'Variants with order history cannot be removed. Set stock to zero.');
          }
          fields.version=previous.version+1;
        }
        await Audit.create([{actor:req.user._id,type:key+'_update',entity:itemId,detail:{status:fields.status,
          ...(key==='products'&&{stock:fields.variants.map(row=>({sku:row.sku,stock:row.stock}))})}}],{session});
        return Model.findByIdAndUpdate(itemId,fields,{session,returnDocument:'after'});
      });
      res.json(updated);
    });
  }
  app.get('/api/admin/settings',signed,admin,async(req,res)=>res.json(await getSettings()));
  app.put('/api/admin/settings',signed,admin,async(req,res)=>res.json(await Settings.findOneAndUpdate({key:'store'},{$set:settings(req.body||{})},{upsert:true,returnDocument:'after'})));
  app.patch('/api/admin/settings/:section',signed,admin,async(req,res)=>{
    const fields=settingsSections[req.params.section];
    if(!Array.isArray(fields))fail(404,'Settings section not found.');
    const body=req.body||{};
    if(!fields.every(key=>Object.hasOwn(body,key))||Object.keys(body).some(key=>!fields.includes(key)))fail(400,'Submit only the fields for this settings section.');
    const data=await txn(async session=>{
      const existing=await getSettings(session);
      const validated=settings({...existing,...body});
      const patch=Object.fromEntries(fields.map(key=>[key,validated[key]]));
      if(req.params.section==='coupons')for(const c of patch.coupons.filter(c=>c.type==='gift'&&c.active)){
        if(!await Product.exists({_id:c.giftProduct,status:'active','variants.id':c.giftVariant}).session(session))fail(400,'Choose an active gift product and valid variant for '+c.code+'.');
      }
      // Preserve unrelated sections even when two administrators save separate tabs.
      return Settings.findOneAndUpdate({key:'store'},{$set:patch,$setOnInsert:Object.fromEntries(Object.entries(settings(defaults)).filter(([key])=>!fields.includes(key)))},{upsert:true,returnDocument:'after',session});
    });
    res.json(data);
  });
  app.get('/api/admin/users',signed,admin,async(req,res)=>res.json((await User.find({},'name email phone role verified rewardBalance').sort({createdAt:-1}).limit(200).lean()).map(u=>({...u,email:u.email?.endsWith('.invalid')?'':u.email}))));
  app.patch('/api/admin/users/:id',signed,admin,async(req,res)=>{
    const target=id(req.params.id),role=req.body?.role;
    if(!['customer','staff','editor','admin'].includes(role))fail(400,'Invalid role.');
    if(String(target)===String(req.user._id))fail(409,'You cannot change your own role.');
    if(role!=='customer'&&await User.exists({_id:target,email:/\.invalid$/}))fail(409,'Verify an email before assigning a staff role.');
    const user=await User.findByIdAndUpdate(target,{role},{returnDocument:'after'}).select('name email role verified');
    if(!user)fail(404,'Account not found.');
    await Audit.create({actor:req.user._id,type:'role_change',entity:target,detail:{role}});res.json(user);
  });
  app.get('/api/admin/metrics',signed,permit('admin','staff'),async(req,res)=>{
    const {start:since,days}=calendarWindow();
    const [paid,count,best,recent,stock,dailyPaid,dailyOrders,statuses,activeProducts,customers]=await Promise.all([
      Order.aggregate([{$match:{paidAt:{$gte:since}}},{$group:{_id:null,gross:{$sum:'$amounts.total'},refunded:{$sum:{$cond:[{$eq:['$payment','refunded']},'$amounts.total',0]}}}}]),
      Order.countDocuments({createdAt:{$gte:since}}),
      Order.aggregate([{$match:{paidAt:{$gte:since},payment:'paid'}},{$unwind:'$lines'},{$group:{_id:'$lines.title',quantity:{$sum:'$lines.quantity'}}},{$sort:{quantity:-1}},{$limit:6}]),
      Order.find().sort({createdAt:-1}).limit(8).lean(),
      Product.aggregate([{$match:{status:'active'}},{$unwind:'$variants'},{$match:{'variants.stock':{$lte:5}}},{$sort:{'variants.stock':1}},{$limit:12},{$project:{title:1,variants:1}}]),
      Order.aggregate([{$match:{paidAt:{$gte:since}}},{$group:{_id:{$dateToString:{format:'%Y-%m-%d',date:'$paidAt',timezone:'UTC'}},gross:{$sum:'$amounts.total'}}}]),
      Order.aggregate([{$match:{createdAt:{$gte:since}}},{$group:{_id:{$dateToString:{format:'%Y-%m-%d',date:'$createdAt',timezone:'UTC'}},count:{$sum:1}}}]),
      Order.aggregate([{$match:{createdAt:{$gte:since}}},{$group:{_id:'$fulfillment',count:{$sum:1}}},{$sort:{count:-1,_id:1}}]),
      Product.countDocuments({status:'active'}),User.countDocuments({role:'customer',verified:true})
    ]);
    res.json({gross:paid[0]?.gross||0,refunded:paid[0]?.refunded||0,count,best,recent:await withOrderImages(recent),stock,series:seriesForDays(days,dailyPaid,dailyOrders),statuses,activeProducts,customers});
  });
  app.get('/api/admin/audit',signed,permit('admin','staff'),async(req,res)=>res.json(await Audit.find().sort({createdAt:-1}).limit(80).lean()));
}
