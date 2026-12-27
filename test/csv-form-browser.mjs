import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import {csvProductEntry} from '../server/catalog.js';
import {csvRecords} from '../server/csv.js';
import {readFileSync} from 'node:fs';
const file=process.env.TEST_CSV||new URL('../public/product-import-template.csv',import.meta.url);
const raw=readFileSync(file,'utf8');
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE||'/usr/bin/chromium',args:['--no-sandbox']});
const origin=process.env.TEST_FRONTEND||'http://127.0.0.1:4173';
const user={id:'test',name:'Admin',email:'admin@example.com',role:'admin',addresses:[],wishlist:[],cart:[]};
const config={categories:['Skincare'],collections:['Daily Essentials'],banners:[],promotion:{},social:{},policies:{}};
try{
  for(const width of [1440,390]){
    const page=await browser.newPage({viewport:{width,height:900}});let saved;const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.route('**/api/**',async route=>{
      const req=route.request(),path=new URL(req.url()).pathname;
      if(path==='/api/admin/products/preview-csv'){
        const results=csvRecords(req.postDataJSON().csv).map((row,index)=>{const product=csvProductEntry(row);return {record:index+1,ok:true,title:product.title,product};});
        return route.fulfill({json:{results}});
      }
      if(path==='/api/admin/products'&&req.method()==='POST'){saved=req.postDataJSON();return route.fulfill({json:{...saved,_id:'0123456789abcdef01234567'}});}
      const data=path==='/api/me'?user:path==='/api/config'?config:path==='/api/admin/products'?[]:path.includes('/drafts/')?null:path==='/api/products'?[]:null;
      return route.fulfill({json:data});
    });
    await page.goto(origin+'/admin/products/new');
    await page.getByRole('heading',{name:'Fill product from CSV'}).waitFor();
    await page.getByLabel('Product CSV file').setInputFiles({name:'products.csv',mimeType:'text/csv',buffer:Buffer.from(raw)});
    await page.getByRole('button',{name:'Read CSV'}).click();
    await page.getByRole('button',{name:'Fill product fields'}).click();
    const expected=csvProductEntry(csvRecords(raw)[0]);
    assert.equal(await page.getByLabel('Title',{exact:true}).inputValue(),expected.title);
    assert.equal(await page.getByLabel('SEO title',{exact:true}).inputValue(),expected.seo.title);
    assert.equal(await page.getByLabel('Canonical HTTPS URL').inputValue(),expected.seo.canonical);
    assert.equal(await page.getByLabel('Features, one per line').inputValue(),expected.features.join('\n'));
    assert.equal(await page.getByLabel('Question',{exact:true}).count(),expected.faqs.length);
    assert.equal(await page.getByLabel('Specification',{exact:true}).count(),expected.specs.length);
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'Horizontal overflow at '+width);
    if(process.env.TEST_SCREENSHOT_DIR)await page.screenshot({path:process.env.TEST_SCREENSHOT_DIR+'/csv-form-'+width+'.png'});
    await page.getByRole('button',{name:'Save product',exact:true}).click();
    await page.waitForURL('**/admin/products');
    assert.equal(saved.faqs.length,expected.faqs.length);
    assert.deepEqual(saved.features,expected.features);
    assert.equal(saved.seo.title,expected.seo.title);
    assert.deepEqual(errors,[]);
    await page.close();console.log('PASS CSV preview/fill/save at '+width+'px');
  }
}finally{await browser.close();}
