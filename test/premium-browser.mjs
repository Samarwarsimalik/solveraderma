import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE||'/usr/bin/chromium',args:['--no-sandbox']});
const origin=process.env.TEST_FRONTEND||'http://127.0.0.1:4173';
const id='0123456789abcdef01234567';
const img={src:'/images/collection.jpg',alt:'Skincare'};
const photo={src:'/images/solveraderma-logo.webp',alt:'Packaging'};
const item={_id:id,slug:'daily-serum',title:'Daily Hydration Serum',category:'Skincare',collection:'Essentials',summary:'Daily skincare for your routine.',images:[img,photo],variants:[{id:'v1',label:'30 ml',price:59900,compare:79900,sku:'SD-01',stock:5}],tags:[],faqs:[],specs:[],features:[]};
const promo={bar:true,popup:true,title:'Special offer',description:'Save on your next order.',code:'SAVE10',announcement:'Special offer • Save with SAVE10',link:'/shop',image:img,theme:'dark'};
const cfg={google:true,phoneAuth:true,razorpay:true,cod:true,categories:['Skincare'],collections:['Essentials'],banners:[{title:'Your daily routine',description:'Discover your skincare essentials.',image:img,mobileImage:photo,link:'/shop'}],promotion:promo};
try{
for(const width of [1440,390]){
 const page=await browser.newPage({viewport:{width,height:850}});let account=null,submitted=null,savedOffer=null,importedCsv=null;const errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/api/**',async r=>{
  const path=new URL(r.request().url()).pathname;
  if(path==='/api/me')return r.fulfill({json:account});
  if(path==='/api/config')return r.fulfill({json:cfg});
  if(path==='/api/admin/products/import-csv'){importedCsv=r.request().postDataJSON().csv;return r.fulfill({json:{imported:1,failed:0,results:[{record:1,title:'No image serum',status:'active',hasImages:false,ok:true,id}]}});}
  if(path==='/api/admin/settings')return r.fulfill({json:{promotion:promo,banners:cfg.banners}});
  if(path==='/api/admin/settings/promotion'){savedOffer=r.request().postDataJSON();return r.fulfill({json:savedOffer});}
  if(path==='/api/products')return r.fulfill({json:[item]});
  if(path==='/api/products/daily-serum')return r.fulfill({json:item});
  if(path.endsWith('/reviews'))return r.fulfill({json:{counts:[],reviews:[],eligible:false}});
  if(path==='/api/auth/phone/start')return r.fulfill({json:{sent:true}});
  if(path==='/api/auth/phone/verify'){submitted=r.request().postDataJSON();account={id:'test',name:'Test',role:'customer',cart:[],addresses:[],wishlist:[]};return r.fulfill({json:account});}
  if(path==='/api/auth/logout'){account=null;return r.fulfill({json:{ok:true}});}
  if(path==='/api/account/cart')return r.fulfill({json:r.request().postDataJSON().items});
  return r.fulfill({json:[]});
 });
 await page.goto(origin);
 await page.getByText('Your daily routine',{exact:true}).waitFor();
 await page.locator('.offer-dialog[open]').waitFor();
 assert(await page.locator('.offer-bar').isVisible());
 assert.equal(await page.locator('.home-hero-image').evaluate(e=>new URL(e.currentSrc).pathname),width===390?photo.src:img.src);
 if(process.env.TEST_SCREENSHOT_DIR)await page.screenshot({path:process.env.TEST_SCREENSHOT_DIR+'/offer-'+width+'.png'});
 await page.getByRole('button',{name:'Close offer'}).click();
 await page.getByRole('button',{name:'Quick view'}).first().click();
 await page.locator('.quick-view-dialog[open] .zoom-photo').waitFor();
 assert.equal(await page.locator('.quick-view-dialog .thumbnails button').count(),2);
 await page.locator('.quick-view-dialog .zoom-photo').click();
 assert.equal(await page.locator('.quick-view-dialog .zoom-photo').getAttribute('aria-pressed'),'true');
 if(process.env.TEST_SCREENSHOT_DIR)await page.screenshot({path:process.env.TEST_SCREENSHOT_DIR+'/quick-'+width+'.png'});
 await page.locator('.quick-view-dialog').getByRole('button',{name:'Add to Cart',exact:true}).click();
 await page.locator('.side-cart[open]').waitFor();
 assert.equal(await page.locator('.quick-view-dialog[open]').count(),0);
 await page.getByRole('button',{name:'Close cart'}).click();
 await page.locator('.product-card').first().getByRole('link',{name:'View Bag'}).waitFor();
 assert.equal(await page.locator('.product-card').first().getByRole('button',{name:'Add to Cart',exact:true}).count(),0);
 await page.goto(origin+'/shop/daily-serum');
 await page.locator('.premium-gallery .thumbnails').waitFor();
 await page.locator('.product-info').getByRole('link',{name:'View Bag'}).waitFor();
 assert.equal(await page.locator('.product-info').getByRole('button',{name:'Add to Cart',exact:true}).count(),0);
 const thumbs=await page.locator('.premium-gallery .thumbnails').boundingBox(),main=await page.locator('.premium-gallery .gallery-main').boundingBox();
 assert(width===1440?thumbs.x<main.x:thumbs.y>main.y);
 if(process.env.TEST_SCREENSHOT_DIR)await page.screenshot({path:process.env.TEST_SCREENSHOT_DIR+'/product-'+width+'.png'});
 await page.goto(origin+'/account');
 await page.waitForURL(origin+'/');
 await page.goto(origin+'/checkout');
 await page.waitForURL('**/login?next=checkout');
 await page.getByRole('button',{name:'Continue with Google'}).waitFor();
 await page.getByRole('button',{name:'Continue with email'}).click();
 await page.getByLabel('Email',{exact:true}).waitFor();
 await page.getByRole('button',{name:'All sign-in options'}).click();
 if(process.env.TEST_SCREENSHOT_DIR)await page.screenshot({path:process.env.TEST_SCREENSHOT_DIR+'/login-'+width+'.png'});
 await page.getByRole('button',{name:'Continue with mobile'}).click();
 await page.getByLabel('Mobile number').fill('9876543210');
 await page.getByRole('button',{name:'Send SMS code'}).click();
 await page.getByLabel('Digit 1',{exact:true}).waitFor();
 for(let i=1;i<=6;i++)await page.getByLabel('Digit '+i,{exact:true}).fill(String(i));
 await page.getByRole('button',{name:'Verify code'}).click();
 await page.waitForURL('**/checkout');
 assert.equal(submitted.code,'123456');
 await page.goto(origin+'/admin');
 await page.waitForURL(origin+'/');
 await page.goto(origin+'/signout');
 await page.getByRole('button',{name:'Yes, sign out'}).click();
 await page.waitForURL(origin+'/');
 account={id:'admin',name:'Admin',role:'admin',cart:[],addresses:[],wishlist:[]};
 await page.goto(origin+'/admin/promotion');
 await page.getByLabel('Offer heading').fill('Updated offer');
 await page.getByRole('button',{name:'Save offer popup & announcement'}).click();
 await page.getByText('Offer popup & announcement saved.').waitFor();
 assert.equal(savedOffer.promotion.title,'Updated offer');
 await page.goto(origin+'/admin/products');
 await page.getByLabel('Select CSV file').setInputFiles({name:'products.csv',mimeType:'text/csv',buffer:Buffer.from('title,category,price,sku,stock,description\nNo image serum,Skincare,499.99,NOIMG,5,Daily use')});
 await page.getByRole('button',{name:'Import products',exact:true}).click();
 await page.getByText('1 imported · 0 failed').waitFor();
 assert(importedCsv.includes('No image serum'));
 await page.goto(origin+'/admin/banners');
 await page.getByRole('button',{name:'Upload mobile banner'}).waitFor();
 assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 assert.deepEqual(errors,[]);
 await page.close();
 console.log('Premium storefront mock browser passed at '+width+'px');
}
}finally{await browser.close();}
