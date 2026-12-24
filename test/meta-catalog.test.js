import test from 'node:test';
import assert from 'node:assert/strict';
import {metaSettings,metaProductRows,metaClient} from '../server/meta-catalog.js';
const source={META_ACCESS_TOKEN:'test-only-token',META_CATALOG_ID:'2007837833531985',META_BUSINESS_ID:'2412428659582167',META_API_VERSION:'v27.0'};
const site='https://example.com',settings=metaSettings(source,site);
const product={_id:'123456789012345678901234',slug:'daily-serum',title:'Daily serum',category:'Skincare',body:'<p>Daily skincare serum.</p>',images:[{src:'/media/abcdef0123456789abcdef01'},{src:'https://example.net/image.jpg'}],variants:[{id:'v1',label:'30ml',price:129900,compare:199900,stock:4},{id:'v2',label:'60ml',price:199900,stock:0}]};
const reply=json=>new Response(JSON.stringify(json),{status:200,headers:{'Content-Type':'application/json'}});
test('Meta configuration requires real token, IDs, version and public HTTPS origin',()=>{
  assert(settings.enabled);assert(!metaSettings({...source,META_ACCESS_TOKEN:'YOUR_NEW_ACCESS_TOKEN'},site).enabled);
  assert(!metaSettings(source,'http://localhost:4000').enabled);assert(!metaSettings({...source,META_SYNC_ENABLED:'false'},site).enabled);
});
test('Variant rows map stable IDs, current selling price in paise, stock, public images and landing URLs',()=>{
  const [first,second]=metaProductRows(product,site);
  assert.notEqual(first.retailer_id,second.retailer_id);assert.equal(first.data.price,129900);assert.equal(first.data.currency,'INR');
  assert.equal(first.data.description,'Daily skincare serum.');assert.equal(first.data.inventory,4);assert.equal(second.data.availability,'out of stock');
  assert.equal(first.data.image_url,site+product.images[0].src);assert.equal(first.data.url,site+'/shop/daily-serum?variant=v1');
  assert.equal(first.data.retailer_product_group_id,second.data.retailer_product_group_id);
  const changed=metaProductRows({...product,variants:[{...product.variants[0],price:119900,stock:3},product.variants[1]]},site)[0];
  assert.equal(changed.retailer_id,first.retailer_id);assert.notEqual(changed.fingerprint,first.fingerprint);
  assert(metaProductRows({...product,images:[{}]},site)[0].error);
});
test('Meta client verifies business then uses authenticated upsert and deletion without token in URL',async()=>{
  const calls=[];
  const client=metaClient(settings,async(url,options)=>{
    calls.push({url,options});
    if(options.method==='GET')return reply({id:settings.catalog,business:{id:settings.business}});
    if(options.method==='POST')return reply({id:'987654321'});
    return reply({success:true});
  });
  const row=metaProductRows(product,site)[0];await client.verify();const remote=await client.upsert(row.data);await client.remove(row.retailer_id,remote);
  assert.equal(calls.length,3);assert.equal(calls[1].url.pathname,'/v27.0/'+settings.catalog+'/products');
  assert.equal(calls[1].options.body.get('price'),'129900');assert.equal(calls[1].options.body.get('allow_upsert'),'true');
  assert.equal(calls[2].url.pathname,'/v27.0/987654321');assert.equal(calls[2].options.method,'DELETE');
  for(const call of calls){assert(!call.url.href.includes(settings.token));assert.equal(call.options.headers.Authorization,'Bearer '+settings.token);}
  await assert.rejects(()=>client.remove('external-retailer-id','123'),/Refusing/);
});
test('Mismatched catalog ownership and credential errors stop the operation without exposing token',async()=>{
  const client=metaClient(settings,async()=>reply({id:settings.catalog,business:{id:'111'}}));
  await assert.rejects(()=>client.verify(),/does not belong/);
  const denied=metaClient(settings,async()=>new Response(JSON.stringify({error:{code:190,message:settings.token}}),{status:400}));
  await assert.rejects(()=>denied.verify(),e=>e.metaCode===190&&!e.message.includes(settings.token));
});
test('Uncertain upsert can be recovered by exact retailer ID lookup before deletion',async()=>{
  const row=metaProductRows(product,site)[0];const calls=[];
  const client=metaClient(settings,async(url,options)=>{
    calls.push({url,options});
    if(options.method==='GET')return reply({data:[{retailer_id:'unrelated',id:'123'},{retailer_id:row.retailer_id,id:'456'}]});
    return reply({success:true});
  });
  await client.remove(row.retailer_id);
  assert.equal(calls[1].url.pathname,'/v27.0/456');
});
