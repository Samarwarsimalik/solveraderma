import test from 'node:test';
import assert from 'node:assert/strict';
import {renderEmail} from '../server/emailTemplates.js';
test('all HTML emails have matching storefront branding and developer WhatsApp link',()=>{
  for(const [subject,template,data] of [
    ['Verify email','otp',{code:'123456'}],['Welcome to SolveraDerma','welcome',{}],
    ['Order','order',{id:'abc',ref:'123',event:'order_shipped',tracking:{carrier:'Courier',number:'XYZ'},lines:[{title:'Cleanser',quantity:2,price:30000,image:{src:'/media/example'}}],amounts:{total:60000}}],
    ['Product','product',{title:'Serum',slug:'serum',price:10000}],['Reply','support_reply',{name:'Customer',message:'Thanks',ref:'123'}],['Support','support_inquiry',{}],['General',undefined,{}]
  ]){
    const html=renderEmail(subject,'Plain fallback',template,data);
    assert.match(html,/Solvera<span/);assert.match(html,/Developed by/);assert.match(html,/Samar Malik/);assert.match(html,/https:\/\/wa.me\/917417145279/);
    if(template==='otp'){assert.match(html,/123456/);assert.match(html,/10 minutes/);}
    if(template==='order'){assert.match(html,/Cleanser/);assert.match(html,/XYZ/);assert.match(html,/account\/orders\/abc/);}
    if(template==='product')assert.match(html,/shop\/serum/);
  }
});
test('email template escapes customer text and rejects unsafe image URLs',()=>{
  const html=renderEmail('<script>','<img src=x onerror=alert(1)>');
  assert.doesNotMatch(html,/<script>|<img src=x/);assert.match(html,/&lt;script&gt;/);
  const product=renderEmail('Product','', 'product',{slug:'test',title:'<b>Unsafe</b>',image:{src:'javascript:alert(1)'}});
  assert.doesNotMatch(product,/src="javascript:|<b>Unsafe/);
});
