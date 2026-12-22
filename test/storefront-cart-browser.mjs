import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {paymentChoices} from '../shared/commerce.js';
const adapter=process.env.CHROMIUM_ADAPTER?(await import(process.env.CHROMIUM_ADAPTER)).default:null;
const browser=await chromium.launch({executablePath:adapter?await adapter.executablePath():process.env.CHROMIUM_EXECUTABLE||'/usr/bin/chromium',args:adapter?adapter.args.filter(a=>a!=='--disable-web-security'):['--no-sandbox']});
const origin=process.env.TEST_FRONTEND||'http://127.0.0.1:4173';
const id='0123456789abcdef01234567';
const product={_id:id,slug:'daily-serum',title:'Daily Hydration Serum',category:'Skincare',collection:'Essentials',summary:'Daily skincare for your routine.',images:[{src:'/images/collection.jpg',alt:'Serum'}],variants:[{id:'v1',label:'30 ml',price:59900,compare:79900,sku:'SD-01',stock:5}],tags:[],faqs:[],specs:[],features:[]};
const address={id:'a1',label:'Home',name:'Test Customer',house:'12',street:'Example Road',postal:'226001',city:'Lucknow',region:'Uttar Pradesh',phone:'+919876543210'};
const amounts={subtotal:59900,discount:0,tax:0,shipping:5000,total:64900,cod:true};
const quote={amounts,lines:[{product:id,variant:'v1',quantity:1,title:product.title,option:'30 ml',price:59900,image:product.images[0]}],fingerprint:'test-fingerprint',codVerification:'account',paymentOptions:paymentChoices(amounts,{razorpay:true})};
try{
 for(const width of [1440,390]){
  const page=await browser.newPage({viewport:{width,height:900}});let places=0,quotes=0,account=false,wishlist=[],cart=[];
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/api/**',async r=>{
   const path=new URL(r.request().url()).pathname;const method=r.request().method();
   if(path==='/api/me')return r.fulfill({json:account?{id:'test',name:'Test',email:'test@example.com',role:'customer',cart,addresses:[address],wishlist}:null});
   if(path==='/api/config')return r.fulfill({json:{razorpay:true,cod:true,categories:['Skincare'],collections:['Essentials']}});
   if(path==='/api/products')return r.fulfill({json:[product]});
   if(path==='/api/products/daily-serum')return r.fulfill({json:product});
   if(path.startsWith('/api/account/wishlist/')){const {saved}=r.request().postDataJSON();wishlist=saved?[id]:[];return r.fulfill({json:wishlist});}
   if(path==='/api/account/cart'){cart=r.request().postDataJSON()?.items||[];return r.fulfill({json:cart});}
   if(path==='/api/checkout/quote'){quotes++;return r.fulfill({json:quote});}
   if(path==='/api/orders'&&method==='POST'){places++;return r.fulfill({json:{order:{_id:'abcdef012345678901234567',method:'cod',payment:'due',fulfillment:'confirmed',returns:'none',refund:'none',timeline:[],address,amounts,lines:[]}}});}
   return r.fulfill({json:[]});
  });
  await page.goto(origin);
  await page.getByRole('button',{name:'Add to wishlist: '+product.title}).click();
  await page.getByRole('button',{name:'Remove from wishlist: '+product.title}).waitFor();
  await page.goto(origin+'/wishlist');
  await page.getByRole('button',{name:'Remove from wishlist: '+product.title}).waitFor();
  await page.getByRole('button',{name:'Add to Cart',exact:true}).click();
  await page.getByRole('dialog',{name:/Your Bag/}).waitFor();
  await page.getByRole('button',{name:'Increase quantity of '+product.title}).click();
  assert.equal(await page.locator('.drawer-quantity span').textContent(),'2');
  await page.getByRole('button',{name:'Decrease quantity of '+product.title}).click();
  assert.equal(await page.locator('.drawer-quantity span').textContent(),'1');
  if(process.env.TEST_SCREENSHOT_DIR)await page.screenshot({path:join(process.env.TEST_SCREENSHOT_DIR,'solveraderma-drawer-'+width+'.png')});
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('dialog[open]').count(),0);
  await page.getByRole('button',{name:/Open shopping bag/}).click();
  await page.getByRole('dialog').getByRole('link',{name:'View Bag',exact:true}).click();
  await page.waitForURL('**/cart');
  await page.getByRole('link',{name:'Continue to checkout'}).waitFor();
  account=true;cart=[{product:id,variant:'v1',quantity:1}];
  await page.goto(origin+'/checkout');
  await page.getByRole('heading',{name:'Payment method'}).waitFor();
  await page.getByRole('button',{name:'Pay Now',exact:true}).click();
  await page.getByText('Please complete your delivery address before making payment.').waitFor();
  assert.equal(places,0);assert.equal(quotes,0);
  if(process.env.TEST_SCREENSHOT_DIR)await page.screenshot({path:join(process.env.TEST_SCREENSHOT_DIR,'solveraderma-checkout-'+width+'.png')});
  await page.getByLabel('Saved address').selectOption('a1');
  await page.getByRole('button',{name:'Review final total'}).click();
  await page.getByRole('button',{name:/Pay Now ·/}).waitFor();
  assert.equal(places,0);assert.equal(quotes,1);
  await page.locator('input[value="cod"]').check();
  await page.getByRole('button',{name:'Confirm COD order'}).waitFor();
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  assert.deepEqual(errors,[]);
  await page.close();console.log('PASS storefront cart, guest wishlist, address-gated checkout at '+width+'px');
 }
}finally{await browser.close();}
