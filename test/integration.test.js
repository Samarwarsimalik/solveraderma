import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import {createHmac} from 'node:crypto';

const testUri=process.env.MONGO_TEST_URI;
test('replica-set store: editor, COD, Razorpay webhook, inventory, roles, invoice, refund and scheduling',{skip:!testUri,timeout:110000},async()=>{
  const dbName='harbor_test_'+Date.now();
  const mongoUrl=new URL(testUri);
  mongoUrl.pathname='/'+dbName;
  const mongo=await mongoose.createConnection(mongoUrl.href).asPromise();
  const testKey='rzp_test_local_mock';
  const webhookKey='whsec_local_mock';
  const sessions=new Map(),payments=new Map(),refunds=new Map(),refundKeys=new Map();
  let n=0;
  const provider=createServer(async(req,res)=>{
    const raw=Buffer.concat(await Array.fromAsync(req)).toString();
    const requestUrl=new URL(req.url,'http://localhost');
    const path=requestUrl.pathname;
    const parts=path.split('/');
    if(path==='/geocoding'){
      res.setHeader('Content-Type','application/json');res.end(JSON.stringify({address:{house_number:'16',road:'Marine Road',city:'Mumbai',state:'Maharashtra',postcode:'400001'}}));return;
    }
    let result;
    const data=raw?JSON.parse(raw):{};
    if(parts[2]==='payment_links'){
      if(!parts[3]&&req.method==='GET'){
        result={payment_links:[...sessions.values()].filter(link=>link.reference_id===requestUrl.searchParams.get('reference_id'))};
      }else if(!parts[3]&&req.method==='POST'){
        result=[...sessions.values()].find(link=>link.reference_id===data.reference_id);
        if(!result){const id='plink_mock'+ ++n;assert(!data.options?.checkout?.prefill);
          result={...data,id,status:'created',amount_paid:0,short_url:'https://rzp.io/i/'+id,payments:[]};sessions.set(id,result);}
      }else{result=sessions.get(parts[3]);if(parts[4]==='cancel'&&result)result.status='cancelled';}
    }else if(parts[2]==='payments'){
      if(parts[4]==='refund'&&req.method==='POST'){
        const key=req.headers['x-refund-idempotency'];result=refundKeys.get(key);
        if(!result){result={id:'rfnd_mock'+ ++n,payment_id:parts[3],currency:'INR',status:'pending',amount:data.amount,receipt:data.receipt};refunds.set(result.id,result);refundKeys.set(key,result);}
      }else if(parts[4]==='refunds'&&parts[5])result=refunds.get(parts[5]);
      else result=payments.get(parts[3]);
    }
    res.writeHead(result?200:404,{'content-type':'application/json'});
    res.end(JSON.stringify(result||{error:{message:'Mock record missing'}}));
  });
  provider.listen(0,'127.0.0.1');await once(provider,'listening');
  const serverPort=4100, origin='http://localhost:'+serverPort;
  const env={...process.env,NODE_ENV:'test',PORT:String(serverPort),APP_ORIGIN:origin,MONGO_URI:mongoUrl.href,
    OTP_SECRET:'integration-test-secret-with-enough-length',DEMO_NOTIFICATIONS:'true',
    ADMIN_EMAIL:'admin@example.test',ADMIN_PASSWORD:'local administrator password',
    RAZORPAY_KEY_ID:testKey,RAZORPAY_KEY_SECRET:'mock_secret',RAZORPAY_WEBHOOK_SECRET:webhookKey,RAZORPAY_TEST_BASE:'http://127.0.0.1:'+provider.address().port+'/v1',RAZORPAY_OFFER_IDS:'',COD_VERIFICATION_MODE:'sms',
    REVERSE_GEOCODE_URL:`http://127.0.0.1:${provider.address().port}/geocoding`,SMTP_HOST:'',TWILIO_ACCOUNT_SID:''};
  const seed=spawn(process.execPath,['server/seed.js'],{env,stdio:'inherit'});
  let app;
  const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aGioAAAAASUVORK5CYII=','base64');
  try{
    assert.equal((await once(seed,'exit'))[0],0);
    app=spawn(process.execPath,['server/index.js'],{env,stdio:['ignore','pipe','inherit']});
    await Promise.race([once(app.stdout,'data'),once(app,'exit').then(()=>{throw Error('Application failed to start');})]);
    async function ask(path,method='GET',body,cookie,status=200){
      const raw=Buffer.isBuffer(body);
      const response=await fetch(origin+path,{method,headers:{origin,...(cookie?{cookie}:{}),...(body!==undefined?{'Content-Type':raw?'image/png':'application/json'}:{})},
        ...(body!==undefined?{body:raw?body:JSON.stringify(body)}:{})});
      const contentType=response.headers.get('content-type')||'';
      const data=contentType.includes('json')?await response.json():Buffer.from(await response.arrayBuffer());
      assert.equal(response.status,status,`${path} ${JSON.stringify(data).slice(0,300)}`);
      return {data,cookie:response.headers.get('set-cookie')?.split(';')[0]};
    }
    async function hook(type,object,valid=true){
      const payload=JSON.stringify({event:type,payload:{payment_link:{entity:object}}});
      const signed=createHmac('sha256',valid?webhookKey:'wrong').update(payload).digest('hex');
      return fetch(origin+'/api/webhooks/razorpay',{method:'POST',headers:{'Content-Type':'application/json','X-Razorpay-Signature':signed},body:payload});
    }
    const admin=(await ask('/api/auth/login','POST',{email:env.ADMIN_EMAIL,password:env.ADMIN_PASSWORD})).cookie;
    const password='a reliable customer password';
    const register=await ask('/api/auth/register','POST',{name:'Test Customer',email:'test@example.test',password});
    const buyer=(await ask('/api/auth/verify','POST',{email:'test@example.test',code:register.data.demoCode})).cookie;
    const guestLine={product:'0123456789abcdef01234567',variant:'standard',quantity:1};
    assert.deepEqual((await ask('/api/account/cart','PUT',{items:[guestLine],merge:true},buyer)).data,[guestLine]);
    await ask('/api/admin/products','GET',undefined,buyer,403);
    const photo=(await ask('/api/admin/media','POST',png,admin,201)).data;
    assert.deepEqual((await ask(photo.src)).data,png);
    const listed=(await ask('/api/admin/media','GET',undefined,admin)).data;
    assert(listed.some(row=>row.src===photo.src&&!Object.hasOwn(row,'data')));
    const disposable=(await ask('/api/admin/media','POST',png,admin,201)).data;
    await ask('/api/admin/media/'+disposable.id,'DELETE',undefined,buyer,403);
    await ask('/api/admin/media/'+disposable.id,'DELETE',undefined,admin);
    assert.equal((await fetch(origin+disposable.src)).status,404);
    assert(!(await ask('/api/admin/media','GET',undefined,admin)).data.some(row=>row.src===disposable.src));
    const image={src:photo.src,alt:'A lantern'};
    const editorHtml=`<h2>Why this lantern</h2><table><tbody><tr><td>Brass</td></tr></tbody></table><img src="${photo.src}" alt="Lantern" width="380" data-caption="Brass lantern">`;
    const validated=(await ask('/api/admin/html/validate','POST',{html:editorHtml+'<script>bad()</script>'},admin)).data.html;
    assert(!validated.includes('<script>'));
    const product=(await ask('/api/admin/products','POST',{title:'Test lantern',slug:'test-lantern',status:'active',category:'Lighting',body:validated,
      images:[image],variants:[{id:'brass',label:'Brass',sku:'T-LAMP',price:50000,compare:60000,stock:3}]},admin,201)).data;
    assert.equal((await ask('/api/products/test-lantern')).data.body,validated);
    await ask('/api/admin/media/'+photo.id,'DELETE',undefined,admin,409);

    const projected=(await ask('/api/checkout/reverse','POST',{lat:19.076,lng:72.8777},buyer)).data;
    assert.equal(projected.street,'Marine Road');
    const shipping={name:'Test Customer',house:'16',street:'Marine Road',city:'Mumbai',region:'Maharashtra',postal:'400001',phone:'+919999999999'};
    const input={items:[{product:product._id,variant:'brass',quantity:1}],address:shipping,coupon:'WELCOME10'};
    const first=(await ask('/api/checkout/quote','POST',input,buyer)).data;
    assert.equal(first.amounts.discount,5000);
    const code=(await ask('/api/checkout/cod','POST',input,buyer)).data.demoCode;
    await ask('/api/orders','POST',{...input,method:'cod',code:code==='000000'?'111111':'000000',fingerprint:first.fingerprint,requestId:randomUUID()},buyer,400);
    const requestId=randomUUID();
    const codInput={...input,method:'cod',code,fingerprint:first.fingerprint,requestId,saveAddress:true};
    const cod=(await ask('/api/orders','POST',codInput,buyer,201)).data.order;
    assert.equal((await ask('/api/orders','POST',codInput,buyer,201)).data.order._id,cod._id);
    assert.equal(cod.payment,'due');assert.equal(cod.address.point,null);
    assert.equal((await ask('/api/me','GET',undefined,buyer)).data.addresses.length,1);
    await ask('/api/checkout/quote','POST',input,buyer,409);
    const withPin={...input,coupon:'',address:{...shipping,point:{lat:19.076,lng:72.8777}}};
    const second=(await ask('/api/checkout/quote','POST',withPin,buyer)).data;
    await ask('/api/orders','POST',{...withPin,method:'stripe',fingerprint:second.fingerprint,requestId:randomUUID()},buyer,400);
    assert.deepEqual(second.paymentOptions.map(x=>x.id),['razorpay','cod']);
    const stripeInput={...withPin,method:'razorpay',fingerprint:second.fingerprint,requestId:randomUUID()};
    const [card,duplicate]=await Promise.all([ask('/api/orders','POST',stripeInput,buyer,201),ask('/api/orders','POST',stripeInput,buyer,201)]);
    assert.equal(card.data.order._id,duplicate.data.order._id);
    assert.equal(card.data.order.address.point.lat,19.076);assert.equal(sessions.size,1);
    const checkout=[...sessions.values()][0];
    Object.assign(checkout,{status:'paid',amount_paid:checkout.amount-100,order_id:'order_mock1',payments:[{payment_id:'pay_mock1'}]});
    payments.set('pay_mock1',{id:'pay_mock1',status:'captured',amount:checkout.amount_paid,currency:'INR',order_id:checkout.order_id,method:'upi'});
    assert.equal((await hook('payment_link.paid',checkout,false)).status,400);
    const orderId=card.data.order._id;
    // The authenticated refresh confirms from Razorpay API even before any webhook arrives.
    assert.equal((await ask('/api/orders/'+orderId+'/refresh','POST',{},buyer)).data.payment,'paid');
    for(let i=0;i<2;i++)assert.equal((await hook('payment_link.paid',checkout)).status,200);
    assert.equal((await ask('/api/orders/'+orderId,'GET',undefined,buyer)).data.payment,'paid');
    assert.equal((await ask('/api/orders/'+orderId+'/receipt','GET',undefined,buyer)).data.subarray(0,4).toString(),'%PDF');
    for(const action of ['processing','shipped','delivered']){
      await ask('/api/admin/orders/'+orderId,'PATCH',{action,carrier:'Test courier',number:'1234',url:'https://example.com/tracking'},admin);
    }
    await ask('/api/orders/'+orderId+'/request','POST',{kind:'return',reason:'Test return'},buyer);
    for(const action of ['approve_return','receive_return','refund'])await ask('/api/admin/orders/'+orderId,'PATCH',{action,restock:true},admin);
    const refund=[...refunds.values()][0];assert.equal(refund.amount,checkout.amount_paid);refund.status='processed';
    await ask('/api/orders/'+orderId+'/refresh','POST',{},buyer);
    assert.equal((await ask('/api/orders/'+orderId,'GET',undefined,buyer)).data.payment,'refunded');
    assert.equal((await ask('/api/products/test-lantern')).data.variants[0].stock,2);
    const expireInput={...input,coupon:''};
    const expiringQuote=(await ask('/api/checkout/quote','POST',expireInput,buyer)).data;
    const expiring=(await ask('/api/orders','POST',{...expireInput,method:'razorpay',fingerprint:expiringQuote.fingerprint,requestId:randomUUID()},buyer,201)).data.order;
    const expiredSession=sessions.get(expiring.razorpayLink);expiredSession.status='expired';
    for(let attempt=0;attempt<2;attempt++)assert.equal((await hook('payment_link.expired',expiredSession)).status,200);
    assert.equal((await ask('/api/orders/'+expiring._id,'GET',undefined,buyer)).data.payment,'expired');
    assert.equal((await ask('/api/products/test-lantern')).data.variants[0].stock,2);
    await ask('/api/orders/'+cod._id+'/request','POST',{kind:'cancel',reason:'Cancellation test'},buyer);
    await ask('/api/admin/orders/'+cod._id,'PATCH',{action:'accept_cancel'},admin);
    assert.equal((await ask('/api/products/test-lantern')).data.variants[0].stock,3);
    // Customer cancels a confirmed prepaid order; the server starts a source refund
    // without requiring an arbitrary UPI destination. A repeated submission is idempotent.
    const cancelQuote=(await ask('/api/checkout/quote','POST',input,buyer)).data;
    const cancelOrder=(await ask('/api/orders','POST',{...input,method:'razorpay',fingerprint:cancelQuote.fingerprint,requestId:randomUUID()},buyer,201)).data.order;
    const cancelLink=sessions.get(cancelOrder.razorpayLink);
    Object.assign(cancelLink,{status:'paid',amount_paid:cancelLink.amount,order_id:'order_autocancel',payments:[{payment_id:'pay_autocancel'}]});
    payments.set('pay_autocancel',{id:'pay_autocancel',status:'captured',amount:cancelLink.amount,currency:'INR',order_id:cancelLink.order_id,method:'upi'});
    await ask('/api/orders/'+cancelOrder._id+'/refresh','POST',{},buyer);
    const canceled=(await ask('/api/orders/'+cancelOrder._id+'/request','POST',{kind:'cancel',reason:'Customer automatic cancellation'},buyer)).data;
    assert.equal(canceled.fulfillment,'cancelled');assert.equal(canceled.refund,'pending');
    const auto=[...refunds.values()].find(x=>x.payment_id==='pay_autocancel');assert.equal(auto.amount,cancelLink.amount);
    await ask('/api/orders/'+cancelOrder._id+'/request','POST',{kind:'cancel',reason:'Repeat request'},buyer);
    assert.equal([...refunds.values()].filter(x=>x.payment_id==='pay_autocancel').length,1);
    auto.status='processed';await ask('/api/orders/'+cancelOrder._id+'/refresh','POST',{},buyer);
    assert.equal((await ask('/api/orders/'+cancelOrder._id,'GET',undefined,buyer)).data.payment,'refunded');
    assert.equal((await ask('/api/products/test-lantern')).data.variants[0].stock,3);
    const editorMail='editor@example.test';
    const editorCode=(await ask('/api/auth/register','POST',{name:'Blog Editor',email:editorMail,password})).data.demoCode;
    const editorCookie=(await ask('/api/auth/verify','POST',{email:editorMail,code:editorCode})).cookie;
    const editorUser=(await ask('/api/me','GET',undefined,editorCookie)).data;
    await ask('/api/admin/users/'+editorUser.id,'PATCH',{role:'editor'},admin);
    await ask('/api/admin/posts','GET',undefined,editorCookie);
    await ask('/api/admin/orders','GET',undefined,editorCookie,403);
    await ask('/api/admin/products','GET',undefined,editorCookie,403);
    await ask('/api/admin/users/'+editorUser.id,'PATCH',{role:'staff'},admin);
    await ask('/api/admin/orders','GET',undefined,editorCookie);
    await ask('/api/admin/posts','GET',undefined,editorCookie,403);
    await ask('/api/admin/settings','GET',undefined,editorCookie,403);

    assert.equal((await ask('/api/orders','GET',undefined,admin)).data.some(order=>order._id===orderId),false);
    const post=(await ask('/api/admin/posts','POST',{slug:'future-post',title:'Future post',category:'Guides',status:'scheduled',
      publishAt:new Date(Date.now()+60000).toISOString(),excerpt:'Test brief',author:'Editor',body:'<h2>Story</h2>',featured:image},admin,201)).data;
    await ask('/api/posts/future-post','GET',undefined,null,404);
    await mongo.collection('posts').updateOne({slug:post.slug},{$set:{publishAt:new Date(Date.now()-1000)}});
    assert.equal((await ask('/api/posts/future-post')).data.title,'Future post');
    assert.match((await ask('/shop/test-lantern')).data.toString(),/application\/ld\+json/);
    assert.match((await ask('/sitemap.xml')).data.toString(),/future-post/);
    assert(await mongo.collection('outboxes').countDocuments({to:'test@example.test'})>=4);

    if(process.env.RUN_BROWSER_TEST==='1'){
      const {browserSmoke}=await import('./browser-smoke.mjs');
      await browserSmoke({origin,admin,buyer,png,product});
    }
  }finally{
    if(app&&app.exitCode===null){app.kill();await once(app,'exit');}
    provider.close();
    await mongo.dropDatabase();await mongo.close();
  }
});
