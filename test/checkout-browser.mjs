import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import {paymentChoices} from '../shared/commerce.js';
const adapter=process.env.CHROMIUM_ADAPTER?(await import(process.env.CHROMIUM_ADAPTER)).default:null;
const browser=await chromium.launch({executablePath:adapter?await adapter.executablePath():process.env.CHROMIUM_EXECUTABLE||'/usr/bin/chromium',args:adapter?adapter.args.filter(a=>a!=='--disable-web-security'):['--no-sandbox']});
const origin=process.env.TEST_FRONTEND||'http://127.0.0.1:4173';
const address={id:'a1',label:'Home',name:'Test Customer',house:'12',street:'Example Road',postal:'226001',city:'Lucknow',region:'Uttar Pradesh',phone:'+919876543210'};
const amounts={total:129900,subtotal:129900,discount:0,tax:0,shipping:0,cod:true};
const options=paymentChoices(amounts,{stripe:true,razorpay:true});
const order={_id:'abcdef012345678901234567',method:'razorpay',paymentChoice:'razorpay',paymentDetails:{type:'upi'},razorpayPayment:'pay_mock123',payment:'paid',paidAt:'2026-12-16T05:00:00Z',fulfillment:'delivered',returns:'received',refund:'succeeded',refundId:'rfnd_mock123',timeline:[],amounts,address,lines:[]};
const gift={product:'p2',variant:'v2',quantity:1,title:'Face Wash (Free gift)',price:0,gift:true,option:'60 ml'};
const offer={code:'NEWYEAR2027',type:'gift',eligible:true,minQuantity:2,giftTitle:gift.title};
const user={id:'test',role:'admin',name:'Test',email:'test@example.com',cart:[{product:'p1',variant:'v1',quantity:2}],addresses:[address],wishlist:[]};
try{for(const width of [1440,390]){
 const page=await browser.newPage({viewport:{width,height:900}});let placed,quoted;
 await page.route('**/api/**',async route=>{
  const path=new URL(route.request().url()).pathname;
  if(path==='/api/orders'){placed=route.request().postDataJSON();return route.fulfill({json:{order}});}
  if(path==='/api/checkout/coupons')return route.fulfill({json:[offer]});
  if(path==='/api/checkout/coupon'){
   assert.equal(route.request().postDataJSON().coupon,'NEWYEAR2027');
   return route.fulfill({json:{code:offer.code,gift,discount:0}});
  }
  if(path==='/api/checkout/quote'){
   quoted=route.request().postDataJSON();
   return route.fulfill({json:{amounts:{...amounts,coupon:quoted.coupon||null},lines:quoted.coupon?[gift]:[],fingerprint:'test-fingerprint',paymentOptions:options}});
  }
  if(path==='/api/account/addresses'){
   return route.fulfill({json:{...route.request().postDataJSON(),id:'a2'}});
  }
  const result=path==='/api/me'?user:path==='/api/config'?{online:true,razorpay:true,policies:{faqItems:[{question:'Can I return?',answer:'Yes'},{question:'can i return',answer:'Duplicate'}]}}:path==='/api/checkout/quote'?{amounts,lines:[],fingerprint:'test-fingerprint',paymentOptions:options}:path==='/api/orders/'+order._id?order:[];
  await route.fulfill({json:result});
 });
 await page.goto(origin+'/checkout');await page.getByLabel('Saved address').selectOption('a1');
 assert.equal(await page.getByLabel('Recipient name').count(),0);
 await page.getByRole('button',{name:'Add new address'}).click();
 await page.getByLabel('Recipient name').fill('New Customer');
 await page.getByLabel('Contact number (+ country code)').fill('+919876543210');
 await page.getByLabel('Flat or house number').fill('42');
 await page.getByLabel('Street',{exact:true}).fill('New Road');
 await page.getByLabel('Postcode').fill('226002');
 await page.getByLabel('City',{exact:true}).fill('Lucknow');
 await page.getByLabel('State',{exact:true}).fill('Uttar Pradesh');
 await page.getByRole('button',{name:'Save address',exact:true}).click();
 await page.getByText('Address saved and selected.').waitFor();
 assert.equal(await page.getByLabel('Saved address').inputValue(),'a2');
 assert.equal(await page.getByLabel('Recipient name').count(),0);
 await page.getByLabel('Saved address').selectOption('a1');
 await page.locator('.checkout-payment').getByRole('button',{name:'Apply',exact:true}).click();
 await page.getByText('Free gift applied to your order.').waitFor();
 await page.getByText('FREE',{exact:true}).waitFor();
 await page.getByRole('button',{name:'Review final total'}).click();
 assert.equal(quoted.coupon,'NEWYEAR2027');
 for(const opt of options)assert(await page.locator('input[value="'+opt.id+'"]').isEnabled());
 await page.locator('input[value="razorpay"]').check();
 assert.equal(await page.locator('input[value="gpay"]').count(),0);
 assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 await page.getByRole('button',{name:/Pay Now/}).click();
 await page.getByRole('heading',{name:'Payment details'}).waitFor();
 assert.equal(placed.coupon,'NEWYEAR2027');assert.equal(placed.paymentChoice,'razorpay');assert.equal(placed.method,'razorpay');
 await page.getByText('pay_mock123',{exact:true}).waitFor();
 await page.getByRole('heading',{name:'Return & refund'}).waitFor();
 await page.goto(origin+'/faq');await page.getByText('Can I return?',{exact:true}).waitFor();
 assert.equal(await page.locator('.faq-card').count(),1);
 assert.equal(await page.getByRole('heading',{name:'Send us a message'}).count(),0);
 await page.goto(origin+'/help');await page.getByRole('heading',{name:'Contact',exact:true}).waitFor();
 await page.getByRole('heading',{name:'Send us a message'}).waitFor();
 await page.close();
 console.log('Checkout, payment details, refund, FAQ and Contact passed at '+width+'px (mock API).');
}}finally{await browser.close();}
