import test from 'node:test';
import assert from 'node:assert/strict';
import {couponEligibility,couponEligibilityReason,couponLimitReason,priceBreakdown} from '../server/orders.js';
import {catalogCsv} from '../server/catalog-export.js';
import {csvRecords,parseCsv} from '../server/csv.js';
import {csvProductEntry,mediaReferenceChecks} from '../server/catalog.js';
const paid=[{price:50000,quantity:2}];
const gift={code:'GIFT',type:'gift',minQuantity:2,minimum:100000,active:true,amount:0};
const settings={coupons:[gift],zones:[{name:'India',prefix:'',fee:0}],taxBps:0};
test('free gift requires both thresholds and does not discount paid items',()=>{
  assert.equal(couponEligibility(gift,paid),true);
  assert.equal(couponEligibility(gift,[{price:100000,quantity:1}]),false);
  assert.equal(couponEligibility(gift,[{price:49999,quantity:2}]),false);
  assert.equal(couponEligibility(gift,[{price:50000,quantity:1},{price:0,quantity:1,gift:true}]),false);
  assert.equal(priceBreakdown(paid,settings,'221001','GIFT').total,100000);
  assert.throws(()=>priceBreakdown([{price:50000,quantity:1}],settings,'221001','GIFT'));
  assert.equal(couponEligibility({...gift,expiresAt:new Date(0)},paid),false);
});
test('product export includes gallery URLs, variants and rich content',()=>{
  const p={title:'Serum, daily',slug:'serum',status:'active',category:'Skin',body:'<p>Serum</p>',images:[{src:'https://example.com/serum.png',alt:'Front'},{src:'https://example.com/rear.png',alt:'Rear'}],variants:[{label:'30 ml',sku:'S30',price:39999,stock:3},{label:'60 ml',sku:'S60',price:69999,stock:1}],features:['Light'],specs:[],faqs:[],tags:[]};
  const [row]=csvRecords(catalogCsv([p]));
  assert.equal(row.image_url,p.images[0].src);
  assert.equal(JSON.parse(row.images).length,2);
  const restored=csvProductEntry(row);
  assert.equal(restored.variants[1].price,69999);
  assert.equal(restored.images[1].alt,'Rear');
});
test('blog CSV exports image and neutralizes spreadsheet formulas',()=>{
  const csv=catalogCsv([{title:'=1+1',slug:'blog',featured:{src:'/media/123456789012345678901234'},body:'<p>Article</p>'}],true);
  const [header,values]=parseCsv(csv.replace(/^\uFEFF/,''));
  assert.equal(values[header.indexOf('title')],"'=1+1");
  assert.match(values[header.indexOf('image_url')],/^https?:\/\/.+\/media\//);
});
test('doctor profile photos are protected from media deletion',()=>{
  assert.ok(mediaReferenceChecks('123456789012345678901234').some(x=>x.label==='a doctor profile'));
});

test('New Year gift applies to two paid units worth Rs 1100.50, with normalized code',()=>{
  const items=[{price:62550,quantity:1},{price:47500,quantity:1}];
  const campaign={...gift,code:'NEWYEAR2027',minimum:0};
  const config={...settings,coupons:[campaign]};
  assert.equal(priceBreakdown(items,config,'226543',' newyear2027 ').coupon,'NEWYEAR2027');
  assert.equal(priceBreakdown(items,config,'226543','NEWYEAR2027').total,110050);
  assert.match(couponEligibilityReason(campaign,items.slice(0,1)),/Add 1 more paid item/);
  assert.match(couponEligibilityReason({...campaign,minimum:120000},items),/99\.50 more/);
  assert.match(couponEligibilityReason({...campaign,active:false},items),/not active/);
  assert.match(couponEligibilityReason({...campaign,expiresAt:new Date(0)},items),/expired/);
  assert.match(couponEligibilityReason(null,items),/not found/);
});
test('coupon redemption uses configurable per-account and storewide limits',()=>{
  assert.equal(couponLimitReason(gift,0,0),'');
  assert.match(couponLimitReason(gift,1,1),/per account/);
  assert.equal(couponLimitReason({...gift,perAccountLimit:3,totalLimit:10},2,9),'');
  assert.match(couponLimitReason({...gift,perAccountLimit:3,totalLimit:10},3,9),/per account/);
  assert.match(couponLimitReason({...gift,perAccountLimit:0,totalLimit:10},99,10),/total usage/);
  assert.equal(couponLimitReason({...gift,perAccountLimit:0,totalLimit:0},100,100),'');
});
