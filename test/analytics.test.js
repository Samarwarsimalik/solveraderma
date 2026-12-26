import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,createVerify} from 'node:crypto';
import {measurementId,reportConfig,reportRequests,realtimeRequests,realtimeMinuteSeries,reportRows,serviceAssertion,createAnalyticsClient} from '../server/analytics-report.js';

const {privateKey,publicKey}=generateKeyPairSync('rsa',{modulusLength:2048});
const pem=privateKey.export({type:'pkcs8',format:'pem'}).toString();
const credentials={property:'12345',email:'test@project.iam.gserviceaccount.com',key:pem};

test('analytics collection and reporting use independent configuration',()=>{
  assert.equal(measurementId({}),'G-1Y4RWXGR0K');
  assert.equal(measurementId({GA4_ENABLED:'false'}),'');
  assert.equal(measurementId({GA4_MEASUREMENT_ID:'INVALID'}),'');
  assert.ok(reportConfig({}).error);
  assert.deepEqual(reportConfig({GA4_PROPERTY_ID:'12345',GA4_SERVICE_ACCOUNT_JSON:JSON.stringify({client_email:credentials.email,private_key:pem})}),credentials);
  assert.equal(reportConfig({GA4_PROPERTY_ID:'G-TEST'}).error!==undefined,true);
});
test('service account token signs only Analytics readonly scope',()=>{
  const jwt=serviceAssertion(credentials,1000);
  const [header,payload,signature]=jwt.split('.');
  const claims=JSON.parse(Buffer.from(payload,'base64url'));
  assert.equal(claims.scope,'https://www.googleapis.com/auth/analytics.readonly');
  assert.equal(claims.exp,4600);
  assert.ok(createVerify('RSA-SHA256').update(header+'.'+payload).end().verify(publicKey,Buffer.from(signature,'base64url')));
});
test('report request periods are bounded and row values are numeric',()=>{
  const requests=reportRequests(7);assert.equal(requests.length,9);
  assert.equal(requests[0].dateRanges[0].startDate,'6daysAgo');
  assert.throws(()=>reportRequests(100));
  assert.deepEqual(reportRows({dimensionHeaders:[{name:'country'}],metricHeaders:[{name:'activeUsers'}],rows:[{dimensionValues:[{value:'India'}],metricValues:[{value:'15'}]}]}),[{country:'India',activeUsers:15}]);
});
test('GA API batches, caches, zero-fills dates and handles realtime',async()=>{
  const calls=[];
  const fetcher=async(url,options)=>{
    calls.push(url);
    if(url.includes('oauth2'))return Response.json({access_token:'test-token',expires_in:3600});
    assert.equal(options.headers.Authorization,'Bearer test-token');
    const body=JSON.parse(options.body);
    const report=req=>({dimensionHeaders:req.dimensions||[],metricHeaders:req.metrics,
      rows:req.dimensions?.[0]?.name==='date'?[]:[{dimensionValues:(req.dimensions||[]).map(()=>({value:'Example'})),metricValues:req.metrics.map(()=>({value:'5'}))}],metadata:{timeZone:'Asia/Kolkata'}});
    if(url.endsWith(':batchRunReports')){
      assert.ok(body.requests.length<=5);return Response.json({reports:body.requests.map(report)});
    }
    assert.ok(url.endsWith(':runRealtimeReport'));return Response.json(report(body));
  };
  const client=createAnalyticsClient(credentials,{fetcher,now:()=>Date.UTC(2026,11,25,23)});
  const result=await client.history(7);
  assert.equal(result.totals.sessions,5);assert.equal(result.daily.length,7);
  assert.equal(result.daily.at(-1).date,'2026-12-26');assert.equal(result.daily[0].sessions,0);
  assert.equal(result.sources[0].sessions,5);await client.history(7);
  assert.equal(calls.length,3);
  const live=await client.realtime();assert.equal(live.activeUsers,5);assert.equal(live.breakdowns.countries[0].activeUsers,5);assert.equal(live.breakdowns.minutes.length,30);await client.realtime();
  assert.equal(calls.length,9);
});
test('permission failure presents actionable message without secret leaks',async()=>{
  const client=createAnalyticsClient(credentials,{fetcher:async url=>url.includes('oauth2')?Response.json({access_token:'test-token'}):new Response('private info',{status:403})});
  await assert.rejects(client.history(7),err=>err.status===503&&err.message.includes('Viewer')&&!err.message.includes('private info'));
});

test('realtime requests use only supported dimensions and fill minute buckets',()=>{
  assert.deepEqual(Object.values(realtimeRequests()).map(r=>r.dimensions[0].name),['country','city','deviceCategory','unifiedScreenName','minutesAgo']);
  const minutes=realtimeMinuteSeries([{minutesAgo:'00',activeUsers:4,eventCount:7},{minutesAgo:'29',activeUsers:1,eventCount:2},{minutesAgo:'99',activeUsers:100,eventCount:100}]);
  assert.equal(minutes.length,30);
  assert.deepEqual(minutes[0],{minutesAgo:29,activeUsers:1,eventCount:2});
  assert.deepEqual(minutes[29],{minutesAgo:0,activeUsers:4,eventCount:7});
  assert.deepEqual(minutes[1],{minutesAgo:28,activeUsers:0,eventCount:0});
});
test('realtime failures are not reported as zero and do not hide other sections',async()=>{
  let clock=0;const calls=[];
  const client=createAnalyticsClient(credentials,{now:()=>clock,fetcher:async(url,options)=>{
    if(url.includes('oauth2'))return Response.json({access_token:'test-token'});
    const body=JSON.parse(options.body),name=body.dimensions?.[0]?.name||'summary';calls.push(name);
    if(name==='city')return new Response('quota',{status:429});
    return Response.json({dimensionHeaders:body.dimensions||[],metricHeaders:body.metrics,rows:[{dimensionValues:body.dimensions?.map(()=>({value:'India'}))||[],metricValues:body.metrics.map(()=>({value:'3'}))}]});
  }});
  const live=await client.realtime();
  assert.equal(live.activeUsers,3);
  assert.equal(live.breakdowns.countries[0].country,'India');
  assert.equal(live.breakdowns.cities,null);
  assert.deepEqual(live.unavailable,['cities']);
  assert.equal(calls.length,6);
  clock=31000;await client.realtime();assert.equal(calls.length,7);
  clock=61000;await client.realtime();assert.equal(calls.length,13);
});
