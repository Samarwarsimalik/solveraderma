import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
const adapter=process.env.CHROMIUM_ADAPTER?(await import(process.env.CHROMIUM_ADAPTER)).default:null;
const browser=await chromium.launch({executablePath:adapter?await adapter.executablePath():process.env.CHROMIUM_EXECUTABLE||'/usr/bin/chromium',args:adapter?adapter.args.filter(a=>a!=='--disable-web-security'):['--no-sandbox']});
const origin=process.env.TEST_FRONTEND||'http://127.0.0.1:4173';
try{
 for(const width of [1440,390]){
  const page=await browser.newPage({viewport:{width,height:800}});
  const errors=[];page.on('pageerror',err=>errors.push(err.message));
  let user=null,attempt=null;
  await page.route('**/api/**',async route=>{
    const path=new URL(route.request().url()).pathname;
    if(path==='/api/auth/google/start'){attempt=route.request().postDataJSON();return route.fulfill({json:{url:origin+'/login?google=cancelled'}});}
    return route.fulfill({json:path==='/api/me'?user:path==='/api/config'?{google:true}:[]});
  });
  await page.goto(origin+'/login');
  await page.getByRole('button',{name:'Continue with Google'}).waitFor();
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  await page.getByRole('button',{name:'Create an account'}).click();
  await page.getByRole('button',{name:'Continue with Google'}).click();
  await page.waitForURL('**/login?google=cancelled');
  await page.getByText('Google sign-in was cancelled.').waitFor();
  assert(attempt);
  user={id:'customer',role:'customer',name:'Test',email:'test@example.com',addresses:[],wishlist:[],cart:[],googleLinked:false,hasPassword:true};
  await page.goto(origin+'/account');
  await page.getByRole('button',{name:'Connect Google'}).waitFor();
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  await page.getByRole('button',{name:'Connect Google'}).click();
  await page.waitForURL('**/login?google=cancelled');
  assert.equal(attempt.link,true);
  assert.deepEqual(errors,[]);
  await page.close();
  console.log('Google sign-in/register and account connection UI passed at '+width+'px with mock API.');
 }
}finally{await browser.close();}
