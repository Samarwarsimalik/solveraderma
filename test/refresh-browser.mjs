import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
const adapter=process.env.CHROMIUM_ADAPTER?(await import(process.env.CHROMIUM_ADAPTER)).default:null;
const browser=await chromium.launch({executablePath:adapter?await adapter.executablePath():process.env.CHROMIUM_EXECUTABLE||'/usr/bin/chromium',args:adapter?adapter.args.filter(a=>a!=='--disable-web-security'):['--no-sandbox']});
const origin=process.env.TEST_FRONTEND||'http://127.0.0.1:5173';
const user={id:'abc',name:'Taylor Morgan',email:'sample@example.com',role:'admin',phone:'+919876543210',dob:'1995-03-01',gender:'',marketing:true,addresses:[],wishlist:[],cart:[]};
const item={_id:'p1',slug:'linen',title:'Linen throw',category:'Textiles',collection:'Quiet essentials',images:[{src:'/images/collection.jpg'}],videos:[{src:'https://example.com/video.mp4'}],variants:[{id:'standard',label:'Natural',price:129900,compare:159900,sku:'HH001',stock:10}],summary:'A soft throw for everyday living.',body:'<p>Soft natural linen.</p>',tags:[],features:[],faqs:[],specs:[],related:[],status:'active'};
const sold={...item,_id:'p2',slug:'sold',title:'Sold out cleanser',variants:[{...item.variants[0],stock:0}]};
const post={_id:'b1',slug:'skin-routine',title:'Skin routine',category:'Skin',featured:{src:'/images/journal.jpg'},publishAt:'2026-12-16T05:00:00Z',excerpt:'<p>Simple routine.</p>',body:'<p>Article details.</p>',author:'SolveraDerma',tags:[],related:[],relatedItems:[]};
const order={_id:'abcdef012345678901234567',createdAt:'2026-12-16T05:00:00Z',updatedAt:'2026-12-16T07:00:00Z',payment:'paid',fulfillment:'processing',returns:'none',refund:'none',method:'cod',timeline:[{status:'confirmed',at:'2026-12-16T05:00:00Z'},{status:'processing',at:'2026-12-16T07:00:00Z'}],deliveryEstimate:{from:'2026-12-19',to:'2026-12-21',zone:'North'},amounts:{total:129900,subtotal:129900,discount:0,tax:0,shipping:0},address:{name:'Test',phone:'1234567890'},lines:[]};
const cfg={categories:['Lighting','Textiles','Tableware'],collections:['The everyday edit','Quiet essentials'],categoryMedia:[],collectionMedia:[],banners:[],social:{email:'support@example.com'},policies:{},returnDays:14};
const settings={...cfg,taxBps:0,zones:[{name:'North',prefix:'22',fee:5000,freeAbove:null,cod:true,deliveryMinDays:3,deliveryMaxDays:5}],coupons:[],cod:false};
const metrics={gross:4600000,refunded:400000,count:90,activeProducts:32,customers:286,series:Array.from({length:30},(_,i)=>({date:new Date(Date.UTC(2026,10,17+i)).toISOString().slice(0,10),gross:(i%7+1)*40000,orders:(i%5+1)})),statuses:[{_id:'delivered',count:44},{_id:'shipped',count:22},{_id:'processing',count:16},{_id:'cancelled',count:8}],best:[{_id:'Daily cleanser',quantity:35},{_id:'Face serum',quantity:23}],recent:[],stock:[]};
const scopedFields={categories:['categories','categoryMedia'],collections:['collections','collectionMedia'],coupons:['coupons'],tax:['taxBps'],delivery:['zones','cod','returnDays'],banners:['banners'],social:['social'],policies:['policies']};
try{
  for(const width of [1440,390]){
    const page=await browser.newPage({viewport:{width,height:900}});
    const issues=[];page.on('pageerror',e=>issues.push(e.message));
    await page.route('**/api/**',async route=>{
      const url=new URL(route.request().url()),path=url.pathname;
      if(path==='/api/contact'){assert.equal(route.request().postDataJSON().message,'Test contact message');return route.fulfill({json:{id:'inquiry1'}});}
      if(['/api/orders','/api/admin/orders'].includes(path)){return route.fulfill({json:url.searchParams.has('q')&&url.searchParams.get('q')!=='01234567'?[]:[order]});}
      if(path==='/api/orders/'+order._id)return route.fulfill({json:order});
      if(path.startsWith('/api/admin/settings/')&&route.request().method()==='PATCH'){const section=path.split('/').at(-1),body=route.request().postDataJSON();assert.deepEqual(Object.keys(body).sort(),scopedFields[section].slice().sort());Object.assign(settings,body);return route.fulfill({json:settings});}
      const data=path==='/api/admin/metrics'?metrics:path==='/api/me'?user:path==='/api/config'?cfg:path==='/api/products'?[item,sold]:path==='/api/products/linen'?item:path==='/api/posts'?[post]:path==='/api/posts/skin-routine'?post:path==='/api/admin/products'?[item]:path==='/api/admin/settings'?settings:path.includes('/drafts/')?null:path==='/api/admin/products/import'?[{row:2,title:'Example',status:'created'}]:path==='/api/account'?{...user,...route.request().postDataJSON()}:null;
      await route.fulfill({json:data});
    });
    for(const [path,heading] of [['/','Shop by category'],['/categories','Shop by category'],['/collections','Explore our collections'],['/shop/linen','Linen throw'],['/account','My details'],['/account/notifications','Notifications'],['/account/orders','Orders'],['/account/orders/'+order._id,'Order #01234567'],['/admin/orders','Orders'],['/journal','The Journal'],['/journal/skin-routine','Skin routine'],['/help','Contact'],['/admin/products','Products'],['/admin','Store overview'],['/admin/settings','Store settings'],...Object.entries({categories:'Categories',collections:'Collections',coupons:'Coupons',tax:'Tax',delivery:'Delivery',banners:'Homepage banners',social:'Contact & social',policies:'Help & policies'}).map(([k,v])=>['/admin/'+k,v]),['/admin/products/new','New product']]){
      await page.goto(origin+path);
      await page.getByRole('heading',{name:heading,exact:true}).first().waitFor({timeout:12000});
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),path+' has horizontal overflow at '+width);
      if(path==='/'){await page.getByText('Coming soon',{exact:true}).first().waitFor();}
      if(path==='/journal')await page.getByText('16 Dec 2026',{exact:true}).first().waitFor();
      if(path==='/account/orders'||path==='/admin/orders'){await page.getByLabel('Order ID').fill('01234567');await page.getByRole('button',{name:'Search order'}).click();await page.getByText(/01234567/).first().waitFor();}
      if(path==='/account/orders/'+order._id)await page.getByText('19 Dec 2026 – 21 Dec 2026',{exact:true}).waitFor();
      if(path==='/help'){await page.getByLabel('Full name').fill('Test customer');await page.getByLabel('Email address').fill('test@example.com');await page.getByLabel(/Phone/).fill('9876543210');await page.getByLabel('Message',{exact:true}).fill('Test contact message');await page.getByRole('button',{name:'Send message',exact:false}).click();}
      if(path==='/account')await page.getByRole('button',{name:'Update details'}).click();
      if(path==='/shop/linen')await page.getByRole('button',{name:'Product image 2'}).click();
      if(path==='/admin/products')await page.getByLabel('CSV file').setInputFiles({name:'sample.csv',mimeType:'text/csv',buffer:Buffer.from('title,category,price,sku,stock\nExample,Textiles,100,X1,1')});
      if(path==='/admin')await page.getByRole('heading',{name:'Gross sales'}).waitFor();
      if(path.startsWith('/admin/')&&scopedFields[path.split('/').at(-1)]){await page.getByRole('button',{name:/^Save /}).click();await page.getByRole('status').filter({hasText:/saved/}).waitFor();}
      if(path==='/admin'&&process.env.CAPTURE_REFRESH)await page.screenshot({path:process.env.CAPTURE_REFRESH+'-'+width+'.png',fullPage:true});
    }
    assert.deepEqual(issues,[]);
    await page.close();
    console.log('Responsive storefront and admin route smoke test passed at '+width+'px (mock API).');
  }
}finally{await browser.close();}
