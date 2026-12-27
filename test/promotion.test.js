import test from 'node:test';
import assert from 'node:assert/strict';
import {promotionEntry} from '../server/catalog.js';
import {settingsSections} from '../server/admin-metrics.js';
test('promotion settings normalize coupon, artwork and safe internal link',()=>{
  const p=promotionEntry({popup:true,bar:true,title:'Special offer',description:'Save on your routine.',code:'welcome10',link:'/shop',theme:'red',image:{src:'/media/0123456789abcdef01234567'},announcement:'Offer live'});
  assert.equal(p.code,'WELCOME10');assert.equal(p.theme,'red');assert.equal(p.popup,true);assert.equal(p.bar,true);
  assert.deepEqual(settingsSections.promotion,['promotion']);
  assert.equal(promotionEntry().popup,false);
  assert.throws(()=>promotionEntry({link:'//example.com'}));
  assert.throws(()=>promotionEntry({link:'javascript:alert(1)'}));
  assert.throws(()=>promotionEntry({code:'bad code'}));
});
