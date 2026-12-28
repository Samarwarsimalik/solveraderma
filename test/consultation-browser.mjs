import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE||'/usr/bin/chromium',args:['--no-sandbox']});
const origin=process.env.TEST_FRONTEND||'http://127.0.0.1:4173';
const img={src:'/images/collection.jpg',alt:'Skincare'},base={id:'test',name:'Test Customer',email:'test@example.com',phone:'9876543210',role:'customer',cart:[],wishlist:[]};
const item={_id:'0123456789abcdef01234567',slug:'daily-serum',title:'Daily Hydration Serum',category:'Skincare',collection:'Essentials',summary:'Daily skincare for your routine.',images:[img],variants:[{id:'v1',label:'30 ml',price:59900,compare:79900,sku:'SD-01',stock:5}],tags:[],faqs:[],specs:[],features:[]};
const products=Array.from({length:8},(_,i)=>({...item,_id:i.toString(16).padStart(24,'0'),slug:'product-'+i,category:'Category '+i,collection:'Collection '+i}));
const cfg={razorpay:true,categories:products.map(p=>p.category),collections:products.map(p=>p.collection),banners:[{title:'Your daily routine',description:'Discover skincare',image:img,link:'/shop'}]};
try{
let fee=70000,account=base,bookings=[],posted=null;
for(const width of [320,390,768,1440]){
 const page=await browser.newPage({viewport:{width,height:850}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/api/**',async r=>{
  const path=new URL(r.request().url()).pathname,method=r.request().method();
  if(path==='/api/me')return r.fulfill({json:account});
  if(path==='/api/config')return r.fulfill({json:cfg});
  if(path==='/api/products')return r.fulfill({json:products});
  if(path==='/api/posts')return r.fulfill({json:[]});
  if(path==='/api/about')return r.fulfill({json:{page:{heading:'Our Story',story:'Made for your skincare routine.',photo:img},testimonials:[]}});
  if(path==='/api/consultation/config')return r.fulfill({json:{fee,onlinePayment:true}});
  if(path==='/api/consultation/bookings'&&method==='POST'){posted=r.request().postDataJSON();const booking={id:'0123456789abcdef01234567',...posted,payment:'awaiting',status:'requested'};bookings=[booking];return r.fulfill({json:{booking}});}
  if(path==='/api/consultation/bookings')return r.fulfill({json:bookings});
  if(path.endsWith('/pay')){bookings[0].payment='paid';return r.fulfill({json:{booking:bookings[0]}});}
  if(path==='/api/admin/consultations/settings'){fee=r.request().postDataJSON().fee;return r.fulfill({json:{fee,onlinePayment:true}});}
  if(path==='/api/admin/consultations')return r.fulfill({json:{fee,onlinePayment:true,bookings}});
  return r.fulfill({json:[]});
 });
 await page.goto(origin);
 await page.locator('.consultation-banner').waitFor();
 await page.locator('.home-products .home-carousel-track').waitFor();
 assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Homepage has horizontal overflow at '+width);
 const hero=await page.locator('.home-hero').boundingBox();assert(hero.width>=width-1,'Hero is not full width '+width);
 await page.goto(origin+'/about');
 await page.locator('.about-split-banner .about-visual img').waitFor();
 const photo=await page.locator('.about-visual').boundingBox(),copy=await page.locator('.about-intro').boundingBox();
 assert(width>760?photo.x>=copy.x+copy.width:photo.y>=copy.y+copy.height);
 if(width===390){
  await page.goto(origin+'/consultation');
  await page.getByRole('button',{name:/Pay ₹700/}).waitFor();
  await page.getByLabel('Preferred date').fill(new Date(Date.now()+86400000).toISOString().slice(0,10));
  await page.getByLabel('Preferred time (IST)').fill('11:30');
  await page.getByRole('checkbox').check();
  await page.getByRole('button',{name:/Pay ₹700/}).click();
  await page.getByText('Payment verified.',{exact:true}).waitFor();
  assert.equal(posted.fee,70000);
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  account={...base,role:'admin'};
  await page.goto(origin+'/admin/consultations');
  await page.getByLabel('Fee in INR').fill('850');
  await page.getByRole('button',{name:'Save fee'}).click();
  await page.getByText('Consultation fee updated. Existing bookings retain their original fee.').waitFor();
  assert.equal(fee,85000);assert.equal(bookings[0].fee,70000);
  await page.goto(origin+'/consultation');
  await page.getByRole('button',{name:/Pay ₹850/}).waitFor();
  account=base;
 }
 assert.deepEqual(errors,[]);
 await page.close();console.log('Consultation and responsive layout browser checks passed '+width+'px');
}
}finally{await browser.close();}
