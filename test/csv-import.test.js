import test from 'node:test';
import assert from 'node:assert/strict';
import {csvProductEntry,productEntry,csvEnrichment} from '../server/catalog.js';
import {csvRecords} from '../server/csv.js';
import {readFileSync} from 'node:fs';
test('CSV import accepts active product with empty images and converts INR to paise',()=>{
 const row={title:'Daily Serum',category:'Skincare',price:'499.99',sku:'DS-30',stock:'10',description:'<p>Daily skincare.</p>',status:'active',compare_at_price:'699.99'};
 const item=csvProductEntry(row);
 assert.equal(item.status,'active');assert.deepEqual(item.images,[]);assert.equal(item.variants[0].price,49999);assert.equal(item.variants[0].compare,69999);
 assert.equal(productEntry(item).status,'active');
 assert.equal(csvProductEntry({...row,description:'',status:''}).status,'draft');
 assert.throws(()=>csvProductEntry({...row,price:'499.999'}),/INR/);
 assert.throws(()=>csvProductEntry({...row,stock:''}),/Stock/);
 assert.throws(()=>csvProductEntry({...row,image_url:'http://example.com/img.jpg'}),/HTTPS/);
 const template=csvRecords(readFileSync(new URL('../public/product-import-template.csv',import.meta.url),'utf8'));
 assert.equal(template.length,2);for(const r of template)csvProductEntry(r);
});

test('CSV imports full product details from text and structured JSON cells',()=>{
 const rows=csvRecords(readFileSync(new URL('../public/product-import-template.csv',import.meta.url),'utf8'));
 const first=csvProductEntry({...rows[0],gallery_videos:'https://example.com/demo.mp4',social_image_url:'https://example.com/social.jpg'});
 assert.equal(first.specs.length,2);
 assert.equal(first.features.length,2);
 assert.equal(first.faqs.length,2);
 assert.equal(first.faqs[0].question,'What is the pack size?');
 assert.equal(first.seo.title,'Example Hydration Serum | SolveraDerma');
 assert.match(first.seo.canonical,/^https:/);
 assert.match(first.seo.social.src,/social.jpg/);
 assert.equal(first.videos[0].src,'https://example.com/demo.mp4');
 assert.equal(first.returnsEligible,true);
 const second=csvProductEntry(rows[1]);
 assert.equal(second.specs[0].name,'Pack size');
 assert.equal(second.faqs[0].question,'What is the format?');
 assert.equal(second.returnsEligible,false);
 const multiple=csvProductEntry({...rows[0],variants:JSON.stringify([{label:'30 ml',sku:'SKU-1',price:400,stock:5},{label:'60 ml',sku:'SKU-2',price:'799.99',stock:3}])});
 assert.equal(multiple.variants.length,2);
 assert.equal(multiple.variants[1].price,79999);
 assert.throws(()=>csvProductEntry({...rows[0],faqs:'Q: Missing answer'}),/answer/);
 assert.throws(()=>csvProductEntry({...rows[0],specifications:'Missing colon'}),/Name: value/);
});

test('explicit CSV enrichment preserves existing commercial data and empty cells',()=>{
 const row={title:'Example',category:'Skin',price:'1',sku:'SKU-1',stock:'0',status:'draft',features:'First feature',seo_title:'New SEO',description:'<p>New description</p>'};
 const fields=csvProductEntry(row);
 const patch=csvEnrichment(row,fields,{seo:{title:'Old',description:'Keep this'},variants:[{price:90000,stock:4}],status:'active'});
 assert.deepEqual(patch.features,['First feature']);
 assert.equal(patch.seo.description,'Keep this');
 assert.equal(patch.seo.title,'New SEO');
 for(const key of ['variants','status','slug','images','videos','returnsEligible'])assert.equal(Object.hasOwn(patch,key),false);
});
