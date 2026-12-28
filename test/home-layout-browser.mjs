import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE||'/usr/bin/chromium',args:['--no-sandbox']});
const origin=process.env.TEST_FRONTEND||'http://127.0.0.1:4173';
const img={src:'/images/collection.jpg',alt:'Skincare product'};
const products=Array.from({length:9},(_,i)=>({_id:i.toString(16).padStart(24,'0'),title:'Skincare product '+i,slug:'product-'+i,status:'active',category:['Serums','Cleansers','Moisturizers','Sunscreen'][i%4],collection:'Daily care',tags:['concern: '+(i%2?'Dryness':'Acne')],createdAt:new Date(2025,0,10-i).toISOString(),images:[img],variants:[{id:'v1',price:49900+i*100,stock:5,label:'30 ml',sku:'SKU'+i}],summary:'Skincare essentials'}));
const articles=Array.from({length:5},(_,i)=>({_id:'article'+i,title:'Article '+i+' about everyday skincare and building a routine with a very long title',slug:'article-'+i,category:'Skincare',featured:img,excerpt:'A short description. '.repeat(20),publishAt:new Date(2025,0,i+1).toISOString()}));
const cfg={categories:[...new Set(products.map(p=>p.category))],collections:['Daily care'],skinConcerns:[{name:'Dryness',tag:'concern: Dryness',image:img},{name:'Acne',tag:'concern: Acne',image:img}],banners:[{title:'Your daily skincare routine',description:'Find products that fit your daily ritual.',image:img,link:'/shop',products:products.slice(4,7).map(p=>p._id)}],social:{}};
try{
 for(const width of [1440,768,390,320]){
  const page=await browser.newPage({viewport:{width,height:850}});const errors=[];let account=null,imported=null;
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/api/**',async r=>{
    const path=new URL(r.request().url()).pathname;
    if(path==='/api/me')return r.fulfill({json:account});
    if(path==='/api/config')return r.fulfill({json:cfg});
    if(path==='/api/products'||path==='/api/admin/products')return r.fulfill({json:products});
    if(path.startsWith('/api/products/'))return r.fulfill({json:{...products.find(p=>p.slug===path.split('/').pop()),body:'<p>Product details</p>',faqs:[],specifications:[],features:[],related:[]}});
    if(path==='/api/home/best-sellers')return r.fulfill({json:[products[5],products[2]]});
    if(path==='/api/posts'||path==='/api/admin/posts')return r.fulfill({json:articles});
    if(path==='/api/about')return r.fulfill({json:{testimonials:[{_id:'t1',name:'Customer',title:'My experience',description:'Great customer experience',rating:5}]}}); 
    if(path==='/api/consultation/config')return r.fulfill({json:{fee:70000,onlinePayment:true}});
    if(path==='/api/admin/settings')return r.fulfill({json:cfg});
    if(path==='/api/admin/posts/import-csv'){imported=r.request().postDataJSON();return r.fulfill({json:{imported:1,created:1,updated:0,failed:0,results:[{record:1,title:'CSV article',ok:true,id:'article1',action:'created'}]}});}
    return r.fulfill({json:[]});
  });
  await page.goto(origin);
  await page.locator('.hero-product-card').first().waitFor();
  await page.locator('.home-bestsellers .product-card').first().waitFor();
  await page.locator('.home-journal .blog-card').first().waitFor();
  const sections=await page.locator('.home-content').evaluate(el=>[...el.children].map(e=>e.className));
  assert.deepEqual(sections.map(s=>s.includes('consultation-banner')?'consultation-banner':s.split(' ').at(-1)),['home-categories','home-bestsellers','home-concerns','consultation-banner','home-arrivals','home-testimonials','home-journal','home-connect']);
  assert.equal(await page.locator('.hero-product-card').first().getAttribute('href'),'/shop/product-4');
  assert.equal(await page.locator('.home-bestsellers .product-card h3').first().innerText(),products[5].title);
  const firstCard=page.locator('.home-bestsellers .product-card').first(),quick=firstCard.getByRole('button',{name:'Quick view',exact:true});
  await firstCard.locator('.card-photo').hover();
  await page.waitForFunction(()=>Number(getComputedStyle(document.querySelector('.home-bestsellers .product-quick-view')).opacity)>.95);
  const heartBox=await firstCard.locator('.product-heart').boundingBox(),eyeBox=await quick.boundingBox();
  assert(eyeBox.y>=heartBox.y+heartBox.height,'Quick view must be below the wishlist heart');
  assert(Math.abs(eyeBox.x-heartBox.x)<2,'Quick view and wishlist must be aligned');
  assert.equal(await firstCard.locator('.card-action .quick-view-button').count(),0);
  await quick.click();
  await page.locator('.quick-view-dialog[open]').waitFor();
  await page.getByRole('button',{name:'Close quick view'}).click();
  assert.equal(await page.locator('.quick-view-dialog[open]').count(),0);

  assert.equal(await page.locator('.home-circle-photo').first().evaluate(el=>getComputedStyle(el).borderRadius),'50%');
  assert.equal(await page.locator('.concern-tile').first().getAttribute('href'),'/shop?tag=concern%3A%20Dryness');
  await page.locator('.home-arrival-tabs').getByRole('button',{name:'Cleansers',exact:true}).click();
  const labels=await page.locator('.home-arrivals .product-card .label').allTextContents();assert(labels.length&&labels.every(x=>x==='Cleansers'));
  const clamp=await page.locator('.home-journal .blog-card h3').first().evaluate(el=>getComputedStyle(el).webkitLineClamp);assert.equal(clamp,'1');
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Horizontal page overflow at '+width);
  if(process.env.TEST_SCREENSHOT_DIR)await page.screenshot({path:process.env.TEST_SCREENSHOT_DIR+'/home-'+width+'.png',fullPage:true});
  if(width===1440){
    account={id:'admin',name:'Admin',role:'admin',cart:[],addresses:[],wishlist:[]};
    await page.goto(origin+'/admin/posts');
    await page.getByLabel('Select CSV file').setInputFiles({name:'blogs.csv',mimeType:'text/csv',buffer:Buffer.from('title,category,author,excerpt\nCSV article,Skincare,Team,Excerpt')});
    await page.getByRole('button',{name:'Import articles',exact:true}).click();
    await page.getByText('1 created · 0 updated · 0 failed').waitFor();
    assert(imported.csv.includes('CSV article'));
    await page.goto(origin+'/admin/skin-concerns');
    await page.getByLabel('Concern name').first().waitFor();
    await page.goto(origin+'/admin/banners');
    await page.getByLabel('Product 1',{exact:true}).waitFor();
    assert.equal(await page.getByLabel('Product 1',{exact:true}).inputValue(),products[4]._id);
  }
  assert.deepEqual(errors,[]);await page.close();console.log('Home layout and interactions passed at '+width+'px');
 }
}finally{await browser.close();}
