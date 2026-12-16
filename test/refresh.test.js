import test from 'node:test';
import assert from 'node:assert/strict';
import {csvRecords,parseCsv} from '../server/csv.js';
import {productEntry} from '../server/catalog.js';
const item={slug:'linen',title:'Linen',category:'Textiles',body:'<p>Details</p>',images:[{src:'https://example.com/linen.webp'}],variants:[{label:'Natural',sku:'HH-01',price:10000,stock:12}]};
test('CSV handles UTF-8 BOM, escaped quotes and multiline HTML',()=>{
  const rows=csvRecords('\uFEFFtitle,category,price,sku,stock,description\r\n"Linen, natural",Textiles,100,HH-01,12,"<p>Line 1\nLine ""2""</p>"\r\n');
  assert.equal(rows[0].title,'Linen, natural');
  assert.equal(rows[0].description,'<p>Line 1\nLine "2"</p>');
  assert.throws(()=>parseCsv('"incomplete'),/Unclosed/);
  assert.throws(()=>csvRecords('title,category\nLamp,Lighting'),/requires/);
});
test('product scheduling, optional alt, and video URLs validated',()=>{
  const p=productEntry({...item,status:'scheduled',publishAt:new Date(Date.now()+60000).toISOString(),videos:[{src:'https://example.com/sample.mp4'}]});
  assert.equal(p.images[0].alt,'');
  assert.equal(p.videos[0].alt,'');
  assert.equal(p.status,'scheduled');
  assert.throws(()=>productEntry({...item,status:'scheduled',publishAt:'2001-01-01'}),/future/);
  assert.throws(()=>productEntry({...item,status:'active',videos:[{src:'javascript:alert(1)'}]}),/video/i);
  assert.throws(()=>productEntry({...item,status:'active',images:[{src:'http://example.com/unsafe.png'}]}),/HTTPS/);
});

import {calendarWindow,seriesForDays,settingsSections} from '../server/admin-metrics.js';
test('overview produces 30 consistent UTC day buckets and zero-fills empty days',()=>{
  const {start,days}=calendarWindow(new Date('2026-12-16T05:30:00Z'));
  assert.equal(start.toISOString(),'2026-11-17T00:00:00.000Z');
  assert.equal(days.length,30);
  const series=seriesForDays(days,[{_id:'2026-12-16',gross:10000}],[{_id:'2026-11-17',count:2}]);
  assert.equal(series[0].orders,2);
  assert.equal(series[29].gross,10000);
  assert.equal(series[10].gross,0);
});
test('settings modules own disjoint fields',()=>{
  const fields=Object.values(settingsSections).flat();
  assert.equal(fields.length,new Set(fields).size);
  assert.deepEqual(settingsSections.categories,['categories','categoryMedia']);
  assert.deepEqual(settingsSections.delivery,['zones','cod','returnDays']);
});

import {deliveryEstimate,orderSearch} from '../server/delivery.js';
import {validateLink} from '../server/razorpay.js';
import {readRich,richPlain} from '../server/core.js';
test('delivery estimate uses Indian calendar day and configured zone window',()=>{
  assert.deepEqual(deliveryEstimate({deliveryMinDays:2,deliveryMaxDays:4,zone:'North'},new Date('2026-12-16T20:00Z')),{from:'2026-12-19',to:'2026-12-21',minDays:2,maxDays:4,zone:'North'});
  assert.equal(deliveryEstimate({zone:'Legacy'}),null);
});
test('order search accepts exact full ID or eight hex characters only',()=>{
  assert.deepEqual(orderSearch(' #ABCDEF012345678901234567 '),{_id:'abcdef012345678901234567'});
  assert.equal(orderSearch('#ABCDEF01').$expr.$regexMatch.regex,'abcdef01$');
  assert.equal(orderSearch('.*'),null);
});
test('Razorpay reference, currency and exact amount verified',()=>{
  const order={_id:'abcdef012345678901234567',amounts:{total:129900}};
  const link={id:'plink_123',reference_id:'sd-'+order._id,currency:'INR',amount:129900,accept_partial:false};
  assert.equal(validateLink(order,link),true);
  for(const mismatch of [{amount:100},{currency:'USD'},{reference_id:'sd-other'},{accept_partial:true}])assert.throws(()=>validateLink(order,{...link,...mismatch}),/does not match/);
});
test('stored rich content sanitizes before rendering',()=>{
  assert.equal(readRich('<p>Hello<script>alert(1)</script></p>'),'<p>Hello</p>');
  assert.equal(richPlain('<p>Hello <strong>skin</strong></p>'),'Hello skin');
});
