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
const user={id:'test',role:'admin',name:'Test',email:'test@example.com',cart:[{product:'p1',variant:'v1',quantity:1}],addresses:[address],wishlist:[]};
try{for(const width of [1440,390]){
 const page=await browser.newPage({viewport:{width,height:900}});let placed;
 await page.route('**/api/**',async route=>{
  const path=new URL(route.request().url()).pathname;
  if(path==='/api/orders'){placed=route.request().postDataJSON();return route.fulfill({json:{order}});}
  const result=path==='/api/me'?user:path==='/api/config'?{online:true,razorpay:true,policies:{faqItems:[{question:'Can I return?',answer:'Yes'},{question:'can i return',answer:'Duplicate'}]}}:path==='/api/checkout/quote'?{amounts,lines:[],fingerprint:'test-fingerprint',paymentOptions:options}:path==='/api/orders/'+order._id?order:[];
  await route.fulfill({json:result});
 });
 await page.goto(origin+'/checkout');await page.getByLabel('Saved address').selectOption('a1');
 await page.getByRole('button',{name:'Review final total'}).click();
 for(const opt of options)assert(await page.locator('input[value="'+opt.id+'"]').isEnabled());
 await page.locator('input[value="razorpay"]').check();
 assert.equal(await page.locator('input[value="gpay"]').count(),0);
 assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 await page.getByRole('button',{name:/Pay Now/}).click();
 await page.getByRole('heading',{name:'Payment details'}).waitFor();
 assert.equal(placed.paymentChoice,'razorpay');assert.equal(placed.method,'razorpay');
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
