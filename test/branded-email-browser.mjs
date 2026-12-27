import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE||'/usr/bin/chromium',args:['--no-sandbox']});
const origin=process.env.TEST_FRONTEND||'http://127.0.0.1:5173';
const user={id:'admin1',role:'admin',name:'Admin',email:'admin@example.com',cart:[],wishlist:[]};
const inquiry={_id:'abcdef012345678901234567',name:'Customer',email:'customer@example.com',phone:'9876543210',message:'Please help with an order.',status:'new',createdAt:new Date().toISOString(),replies:[]};
try{
  for(const width of [390,1440]){
    inquiry.replies=[];
    const page=await browser.newPage({viewport:{width,height:900}});
    let admin=false,submitted=false;
    await page.route('**/api/**',async route=>{
      const path=new URL(route.request().url()).pathname;
      if(path==='/api/me')return route.fulfill({json:admin?user:null});
      if(path==='/api/config')return route.fulfill({json:{google:true,phoneAuth:true,social:{},categories:[],collections:[]}});
      if(path==='/api/admin/inquiries')return route.fulfill({json:[inquiry]});
      if(path==='/api/admin/inquiries/'+inquiry._id+'/reply'){
        const payload=route.request().postDataJSON();assert.equal(payload.message,'Thank you for your inquiry.');assert.match(payload.replyId,/^[a-f0-9-]{36}$/i);
        inquiry.replies=[{_id:'reply1',message:payload.message,status:'queued',createdAt:new Date().toISOString()}];submitted=true;return route.fulfill({status:202,json:{queued:true}});
      }
      if(path==='/api/admin/products')return route.fulfill({json:[]});
      return route.fulfill({json:[]});
    });
    await page.goto(origin+'/login');
    await page.getByRole('button',{name:'Continue with email'}).waitFor();
    await page.getByRole('button',{name:'Continue with mobile'}).click();
    await page.getByLabel('Mobile number',{exact:true}).waitFor();
    await page.getByRole('button',{name:'All sign-in options'}).click();
    await page.getByRole('button',{name:'Create an account'}).click();
    await page.getByRole('button',{name:'Continue with email'}).click();
    assert(await page.getByLabel('Email me about new products and collections').isVisible());
    const check=await page.getByLabel('Email me about new products and collections').boundingBox(),button=await page.getByRole('button',{name:'Email me a code'}).boundingBox(),password=await page.getByLabel('New password').boundingBox();
    assert(password.y+password.height<=check.y&&check.y+check.height<=button.y);
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    assert.equal(await page.getByRole('link',{name:'Developed by Samar Malik'}).getAttribute('href'),'https://wa.me/917417145279');
    admin=true;
    await page.goto(origin+'/admin/inquiries');
    await page.getByRole('button',{name:'Reply by email'}).click();
    await page.getByLabel('Your reply').fill('Thank you for your inquiry.');
    await page.getByRole('button',{name:'Send email reply'}).click();
    await page.getByText('Reply history',{exact:true}).waitFor();
    await page.locator('.inquiry-message').filter({hasText:'Thank you for your inquiry.'}).waitFor();
    assert(submitted);
    await page.goto(origin+'/admin/products');
    await page.getByRole('heading',{name:'Products',exact:true}).waitFor();
    assert.equal(await page.getByLabel('Select CSV file').count(),1);
    await page.close();
    console.log('Auth methods, consent order, footer, support replies and products verified at '+width+'px (mock API).');
  }
}finally{await browser.close();}
