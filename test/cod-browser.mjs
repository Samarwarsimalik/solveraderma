import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import {paymentChoices} from '../shared/commerce.js';
const adapter=process.env.CHROMIUM_ADAPTER?(await import(process.env.CHROMIUM_ADAPTER)).default:null;
const browser=await chromium.launch({executablePath:adapter?await adapter.executablePath():process.env.CHROMIUM_EXECUTABLE||'/usr/bin/chromium',args:adapter?adapter.args.filter(a=>a!=='--disable-web-security'):['--no-sandbox']});
const origin=process.env.TEST_FRONTEND||'http://127.0.0.1:4173';
const address={id:'a1',label:'Home',name:'Test Customer',house:'12',street:'Example Road',postal:'226001',city:'Lucknow',region:'Uttar Pradesh',phone:'+919876543210'};
const amounts={total:129900,subtotal:129900,discount:0,tax:0,shipping:0,cod:true};
const options=paymentChoices(amounts,{});
const user={id:'test',role:'customer',name:'Test Customer',email:'test@example.com',cart:[{product:'p1',variant:'v1',quantity:1}],addresses:[address],wishlist:[]};
try{for(const width of [1440,390]){
 const page=await browser.newPage({viewport:{width,height:900}});
 let placed,destination;let order={_id:'abcdef012345678901234567',method:'cod',paymentChoice:'cod',payment:'due',fulfillment:'placed',returns:'none',refund:'none',timeline:[],amounts,address,lines:[]};
 await page.route('**/api/**',async route=>{
  const path=new URL(route.request().url()).pathname;
  if(path==='/api/orders'&&route.request().method()==='POST'){placed=route.request().postDataJSON();return route.fulfill({json:{order}});}
  if(path.endsWith('/refund-destination')){destination=route.request().postDataJSON();order={...order,codRefundDestination:{type:'upi',masked:'te••@upi'}};return route.fulfill({json:{order}});}
  const result=path==='/api/me'?user:path==='/api/config'?{codRefundAvailable:true}:path==='/api/checkout/quote'?{amounts,lines:[],fingerprint:'test-fingerprint',codVerification:'account',paymentOptions:options}:path==='/api/orders/'+order._id?order:[];
  await route.fulfill({json:result});
 });
 await page.goto(origin+'/checkout');await page.getByLabel('Saved address').selectOption('a1');
 await page.getByRole('button',{name:'Review final total'}).click();
 await page.locator('input[value="cod"]').check();assert(await page.getByRole('button',{name:'Confirm COD order'}).isEnabled());
 await page.getByRole('button',{name:'Confirm COD order'}).click();
 await page.getByRole('heading',{name:'Payment details'}).waitFor();assert.equal(placed.method,'cod');
 order={...order,payment:'paid',fulfillment:'delivered',returns:'received'};
 await page.reload();await page.getByRole('heading',{name:'COD refund destination'}).waitFor();
 await page.getByLabel('Account holder name').fill('Test Customer');
 await page.getByLabel('UPI ID',{exact:true}).fill('test@upi');await page.getByLabel('Confirm UPI ID',{exact:true}).fill('test@upi');
 await page.getByLabel('I confirm that these details belong to me and are correct.').check();
 await page.getByRole('button',{name:'Save refund destination'}).click();
 await page.getByText('te••@upi',{exact:true}).first().waitFor();assert.equal(destination.vpa,'test@upi');assert.equal(destination.type,'upi');
 assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 await page.close();console.log('COD browser flow passed at '+width+'px');
}}finally{await browser.close();}
