// Offline browser smoke test with mocked Google tag and GA4 report responses.
import assert from 'node:assert/strict';
import express from 'express';
import {chromium} from 'playwright-core';
import {readFileSync} from 'node:fs';
const app=express();
const source=readFileSync(new URL('../server/index.js',import.meta.url),'utf8');
const csp=source.match(/'Content-Security-Policy':"([^"]+)"/)[1];
let connected=false,role='admin';
const mock={configured:true,measurementId:'G-TEST123',days:7,timeZone:'Asia/Kolkata',updatedAt:new Date().toISOString(),
  totals:{totalUsers:25,sessions:42,screenPageViews:60,newUsers:15,activeUsers:23,engagementRate:.5,averageSessionDuration:90},
  daily:Array.from({length:7},(_,i)=>({date:'2026-12-'+(20+i),sessions:i,screenPageViews:i*2,activeUsers:i})),
  channels:[{sessionDefaultChannelGroup:'Organic Search',sessions:20,activeUsers:15}],sources:[{sessionSourceMedium:'google / organic',sessions:20,activeUsers:15}],countries:[{country:'India',sessions:20,activeUsers:15}],cities:[],devices:[],browsers:[],pages:[]};
app.use((_req,res,next)=>{res.set('Content-Security-Policy',csp);next();});
app.get('/api/me',(_req,res)=>res.json({id:'admin',name:'Test Admin',role,cart:[],wishlist:[]}));
app.get('/api/config',(_req,res)=>res.json({categories:[],collections:[],social:{}}));
app.get('/api/analytics/config',(_req,res)=>res.json({measurementId:'G-TEST123'}));
app.get('/api/admin/analytics',(_req,res)=>res.json(connected?mock:{configured:false,measurementId:'G-TEST123',setup:'Set environment variables'}));
app.get('/api/admin/analytics/realtime',(_req,res)=>res.json(connected?{configured:true,activeUsers:4}:{configured:false}));
app.get('/api/about',(_req,res)=>res.json({}));
app.get('/api/{*path}',(_req,res)=>res.json([]));
app.use(express.static('dist'));app.get('/{*path}',(_req,res)=>res.sendFile('index.html',{root:'dist'}));
const server=app.listen(0,'127.0.0.1');await new Promise(resolve=>server.once('listening',resolve));
const origin='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE||'/usr/bin/chromium',args:['--no-sandbox']});
try{
  const page=await browser.newPage({viewport:{width:1280,height:900}});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route('https://www.googletagmanager.com/**',r=>r.fulfill({contentType:'text/javascript',body:'window.mockTagLoaded=true;'}));
  await page.goto(origin+'/?utm_source=instagram&private=secret');
  await page.waitForFunction(()=>window.mockTagLoaded===true);
  const pageViews=()=>page.evaluate(()=>window.dataLayer.filter(e=>e[0]==='event'&&e[1]==='page_view').map(e=>e[2]));
  assert.equal((await pageViews()).length,1);
  assert.ok((await pageViews())[0].page_location.includes('utm_source=instagram'));
  assert.ok(!(await pageViews())[0].page_location.includes('private='));
  await page.locator('.category-nav').getByRole('link',{name:'Shop all',exact:true}).click();
  await page.waitForFunction(()=>window.dataLayer.filter(e=>e[0]==='event'&&e[1]==='page_view').length===2);
  await page.getByRole('link',{name:'Admin',exact:true}).click();
  await page.getByRole('link',{name:'Traffic Analytics',exact:true}).click();
  await page.getByRole('heading',{name:'Connect Google Analytics reports'}).waitFor();
  assert.equal((await pageViews()).length,2);
  connected=true;
  await page.getByRole('button',{name:'Refresh',exact:true}).click();
  await page.getByRole('heading',{name:'Traffic over time'}).waitFor();
  await page.getByText('google / organic',{exact:true}).waitFor();
  await page.getByText('India',{exact:true}).waitFor();
  await page.getByRole('combobox',{name:'Date range'}).selectOption('7');
  await page.getByRole('heading',{name:'Traffic over time'}).waitFor();
  await page.setViewportSize({width:390,height:844});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'mobile layout does not overflow');
  assert.deepEqual(errors,[]);
  role='staff';await page.reload();await page.getByText('Administrator access required.').waitFor();
  assert.equal(await page.getByRole('link',{name:'Traffic Analytics',exact:true}).count(),0);
  console.log('Analytics browser smoke passed: setup, live report, navigation, CSP, mobile and role guard.');
}finally{await browser.close();server.close();}
