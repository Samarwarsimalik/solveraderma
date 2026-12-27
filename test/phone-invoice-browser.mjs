import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
const adapter=process.env.CHROMIUM_ADAPTER?(await import(process.env.CHROMIUM_ADAPTER)).default:null;
const browser=await chromium.launch({executablePath:adapter?await adapter.executablePath():process.env.CHROMIUM_EXECUTABLE||'/usr/bin/chromium',args:adapter?adapter.args.filter(a=>a!=='--disable-web-security'):['--no-sandbox']});
const origin=process.env.TEST_FRONTEND||'http://127.0.0.1:4173';
const address={name:'Test Customer',house:'12',street:'Test Lane',city:'Lucknow',region:'Uttar Pradesh',postal:'226001',phone:'+919876543210'};
const user={id:'test',name:'Test Customer',email:'',phone:address.phone,phoneVerified:true,role:'customer',cart:[],addresses:[],wishlist:[]};
const order={_id:'abcdef012345678901234567',method:'cod',paymentChoice:'cod',payment:'paid',paidAt:'2026-12-16T01:00:00Z',fulfillment:'delivered',returns:'received',refund:'none',createdAt:'2026-12-16T00:00:00Z',timeline:[],address,lines:[{product:'p1',variant:'v1',title:'Daily Serum',option:'30 ml',sku:'SER30',quantity:2,price:39900,image:{src:'/images/collection.jpg',alt:'Serum'}}],amounts:{subtotal:79800,discount:0,tax:0,shipping:0,total:79800}};
try{for(const width of [1440,390]){
 const page=await browser.newPage({viewport:{width,height:900}});let signed=false,admin=false,start,verified,manual=false;let saved={...order};
 await page.route('**/api/**',async route=>{
 const path=new URL(route.request().url()).pathname;
 if(path==='/api/auth/phone/start'){start=route.request().postDataJSON();return route.fulfill({json:{sent:true}});}
 if(path==='/api/auth/phone/verify'){verified=route.request().postDataJSON();signed=true;return route.fulfill({json:user});}
 if(path.includes('/refund-destination')){saved={...saved,codRefundDestination:{type:'bank',masked:'•••• 1234'}};return route.fulfill({json:{destination:saved.codRefundDestination}});}
 if(path.includes('/manual-destination')){manual=true;saved={...saved,codManualLockedAt:new Date().toISOString()};return route.fulfill({json:{destination:{type:'bank',name:'Test Customer',account:'123451234',ifsc:'ABCD0123456'}}});}
 const result=path==='/api/config'?{phoneAuth:true,codRefundAvailable:true,codPayoutAvailable:false}:path==='/api/me'?(signed?{...user,role:admin?'admin':'customer'}:null):path==='/api/orders'||path==='/api/admin/orders'?[saved]:path.endsWith(order._id)?saved:[];
 return route.fulfill({json:result});
 });
 await page.goto(origin+'/login');await page.getByRole('button',{name:'Continue with mobile'}).click();await page.getByLabel('Mobile number').fill('9876543210');await page.getByRole('button',{name:'Send SMS code'}).click();for(let i=1;i<=6;i++)await page.getByLabel('Digit '+i,{exact:true}).fill(String(i));await page.getByRole('button',{name:'Verify code'}).click();await page.getByRole('heading',{name:'My details'}).waitFor();assert.equal(start.phone,'9876543210');assert.equal(verified.code,'123456');
 await page.goto(origin+'/account/orders');await page.getByText('Daily Serum',{exact:true}).waitFor();await page.getByAltText('Serum').waitFor();await page.getByText('30 ml · Qty 2').waitFor();
 await page.getByText('Daily Serum',{exact:true}).click();await page.getByRole('heading',{name:'COD refund destination'}).waitFor();await page.getByLabel('Refund method').selectOption('bank');await page.getByLabel('Account holder name').fill('Test Customer');await page.getByLabel('Bank account number',{exact:true}).fill('123451234');await page.getByLabel('Confirm bank account number').fill('123451234');await page.getByLabel('IFSC code').fill('ABCD0123456');await page.getByLabel('I confirm that these details belong to me and are correct.').check();await page.getByRole('button',{name:'Save refund destination'}).click();await page.getByText('•••• 1234',{exact:true}).first().waitFor();
 await page.getByRole('link',{name:'View / print invoice'}).click();await page.getByText('ORDER INVOICE',{exact:true}).waitFor();await page.getByAltText('Serum').waitFor();assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 admin=true;await page.goto(origin+'/admin/orders/'+order._id);await page.getByRole('heading',{name:'Manual COD refund'}).waitFor();page.on('dialog',d=>d.accept());await page.getByRole('button',{name:'Prepare manual transfer & view details'}).click();await page.getByText('Account: 123451234',{exact:true}).waitFor();assert(manual);
 await page.close();console.log('Phone auth, order card, manual COD refund and invoice passed at '+width+'px');
}}finally{await browser.close();}
