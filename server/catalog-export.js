import {origin} from './core.js';
const absolute=src=>src?.startsWith('/')?origin+src:src||'';
const photo=x=>x?{...x,src:absolute(x.src)}:null;
const json=x=>JSON.stringify(x??[]);
const money=x=>x==null?'':(x/100).toFixed(2);
const safeCell=x=>{let v=String(x??'');if(/^[\t\r\n ]*[=+@-]/.test(v))v="'"+v;return '"'+v.replaceAll('"','""')+'"';};
export function catalogCsv(rows,blog=false){
  const records=rows.map(p=>{
    const common={title:p.title,slug:p.slug,category:p.category,status:p.status,publish_at:p.publishAt?new Date(p.publishAt).toISOString():'',tags:json(p.tags),description:p.body,seo_title:p.seo?.title,meta_description:p.seo?.description,canonical_url:p.seo?.canonical,social_image_url:absolute(p.seo?.social?.src),social_image_alt:p.seo?.social?.alt};
    if(blog)return {...common,author:p.author,excerpt:p.excerpt,image_url:absolute(p.featured?.src),image_alt:p.featured?.alt,related_products:json(p.related)};
    const v=p.variants?.[0]||{};
    return {...common,collection:p.collection,summary:p.summary,sku:v.sku,price:money(v.price),stock:v.stock,compare_at_price:money(v.compare),image_url:absolute(p.images?.[0]?.src),image_alt:p.images?.[0]?.alt,images:json((p.images||[]).map(photo)),gallery_videos:json((p.videos||[]).map(photo)),variants:json((p.variants||[]).map(v=>({label:v.label,sku:v.sku,price:money(v.price),compare_at_price:money(v.compare),stock:v.stock}))),features:json(p.features),specifications:json(p.specs),faqs:json(p.faqs),related_products:json(p.related),returns_eligible:p.returnsEligible!==false};
  });
  const headers=Object.keys(records[0]|| (blog?{title:'',slug:'',status:'',image_url:''}:{title:'',slug:'',category:'',price:'',sku:'',stock:'',image_url:''}));
  return '\uFEFF'+[headers,...records.map(r=>headers.map(k=>r[k]))].map(r=>r.map(safeCell).join(',')).join('\r\n');
}
