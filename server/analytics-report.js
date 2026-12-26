// GA4 Data API integration. Service account credentials never leave the backend.
import {createSign} from 'node:crypto';

export const defaultMeasurementId='G-1Y4RWXGR0K';
export function measurementId(env=process.env){
  const id=String(env.GA4_MEASUREMENT_ID??defaultMeasurementId).trim();
  return /^G-[A-Z0-9]+$/.test(id)&&env.GA4_ENABLED!=='false'?id:'';
}
export function reportConfig(env=process.env){
  const property=String(env.GA4_PROPERTY_ID||'').trim();
  let email=env.GA4_CLIENT_EMAIL||'',key=env.GA4_PRIVATE_KEY||'';
  if(env.GA4_SERVICE_ACCOUNT_JSON){
    try{const json=JSON.parse(env.GA4_SERVICE_ACCOUNT_JSON);email=json.client_email;key=json.private_key;}
    catch{return {error:'GA4_SERVICE_ACCOUNT_JSON is not valid JSON.'};}
  }
  if(!/^\d+$/.test(property)||typeof email!=='string'||!email.includes('@')||typeof key!=='string'||!key.trim()){
    return {error:'Set GA4_PROPERTY_ID and GA4_SERVICE_ACCOUNT_JSON (or GA4_CLIENT_EMAIL and GA4_PRIVATE_KEY) on the server.'};
  }
  return {property,email,key:key.replace(/\\n/g,'\n')};
}
export const allowedDays=[7,14,30,90];
const scope='https://www.googleapis.com/auth/analytics.readonly';
const tokenUrl='https://oauth2.googleapis.com/token';
const base64=value=>Buffer.from(JSON.stringify(value)).toString('base64url');
export function serviceAssertion({email,key},now=Math.floor(Date.now()/1000)){
  const payload=base64({alg:'RS256',typ:'JWT'})+'.'+base64({iss:email,scope,aud:tokenUrl,iat:now,exp:now+3600});
  return payload+'.'+createSign('RSA-SHA256').update(payload).end().sign(key).toString('base64url');
}
const metrics=names=>names.map(name=>({name}));
export function reportRequests(days){
  if(!allowedDays.includes(days))throw new Error('Invalid report period.');
  const dateRanges=[{startDate:(days-1)+'daysAgo',endDate:'today'}];
  const make=(dimension,names,order,limit=12)=>({dateRanges,metrics:metrics(names),
    ...(dimension?{dimensions:[{name:dimension}],limit,orderBys:[order==='date'?{dimension:{dimensionName:dimension}}:{metric:{metricName:order},desc:true}]}:{})});
  return [
    make(null,['totalUsers','activeUsers','newUsers','sessions','screenPageViews','engagementRate','averageSessionDuration'],null),
    make('date',['sessions','screenPageViews','activeUsers'],'date',days),
    make('sessionDefaultChannelGroup',['sessions','activeUsers'],'sessions',20),
    make('sessionSourceMedium',['sessions','activeUsers'],'sessions',15),
    make('country',['activeUsers','sessions'],'activeUsers',15),
    make('city',['activeUsers','sessions'],'activeUsers',15),
    make('deviceCategory',['activeUsers','sessions'],'activeUsers',10),
    make('browser',['activeUsers','sessions'],'activeUsers',12),
    make('pagePath',['screenPageViews','activeUsers'],'screenPageViews',15)
  ];
}
// Only dimensions and metrics supported by the GA4 Realtime Data API.
export function realtimeRequests(){
  const group=(dimension,names,order,limit=15)=>({
    dimensions:[{name:dimension}],metrics:metrics(names),limit,
    orderBys:[{metric:{metricName:order},desc:true}]
  });
  return {
    countries:group('country',['activeUsers'],'activeUsers'),
    cities:group('city',['activeUsers'],'activeUsers'),
    devices:group('deviceCategory',['activeUsers'],'activeUsers',10),
    pages:group('unifiedScreenName',['screenPageViews'],'screenPageViews'),
    minutes:{dimensions:[{name:'minutesAgo'}],metrics:metrics(['activeUsers','eventCount']),limit:30,orderBys:[{dimension:{dimensionName:'minutesAgo'},desc:true}]}
  };
}
export function realtimeMinuteSeries(rows){
  const byMinute=new Map(rows.filter(r=>/^\d{1,2}$/.test(r.minutesAgo)&&Number(r.minutesAgo)<30).map(r=>[Number(r.minutesAgo),r]));
  return Array.from({length:30},(_,i)=>{
    const minutesAgo=29-i,row=byMinute.get(minutesAgo);
    return {minutesAgo,activeUsers:row?.activeUsers||0,eventCount:row?.eventCount||0};
  });
}
export function reportRows(report){
  const dimensions=report.dimensionHeaders||[], names=report.metricHeaders||[];
  return (report.rows||[]).map(row=>Object.fromEntries([
    ...dimensions.map((h,i)=>[h.name,row.dimensionValues?.[i]?.value||'(not set)']),
    ...names.map((h,i)=>[h.name,Number(row.metricValues?.[i]?.value||0)])
  ]));
}
function daySeries(rows,days,timeZone='UTC',now=new Date()){
  const parts=new Intl.DateTimeFormat('en-CA',{timeZone,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now);
  const part=type=>Number(parts.find(p=>p.type===type).value);
  const end=Date.UTC(part('year'),part('month')-1,part('day'));
  const map=new Map(rows.map(row=>[row.date,row]));
  return Array.from({length:days},(_,i)=>{
    const date=new Date(end-(days-1-i)*86400000).toISOString().slice(0,10);
    return {...(map.get(date.replaceAll('-',''))||{sessions:0,screenPageViews:0,activeUsers:0}),date};
  });
}
function error(status,message){return Object.assign(new Error(message),{status});}
export function createAnalyticsClient(config,{fetcher=fetch,now=()=>Date.now()}={}){
  let token,expires=0,tokenPending;
  const cache=new Map(),pending=new Map();
  async function accessToken(){
    if(token&&expires>now()+60000)return token;
    if(!tokenPending)tokenPending=(async()=>{
      let assertion;try{assertion=serviceAssertion(config,Math.floor(now()/1000));}catch{throw error(503,'Invalid service account private key. Check GA4 credentials.');}
      const response=await fetcher(tokenUrl,{method:'POST',body:new URLSearchParams({grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',assertion}),signal:AbortSignal.timeout(12000)});
      if(!response.ok)throw error(503,'Google sign-in failed. Check the GA4 service account credentials.');
      const data=await response.json();if(!data.access_token)throw error(503,'Google did not return an analytics access token.');
      token=data.access_token;expires=now()+Number(data.expires_in||3600)*1000;return token;
    })().finally(()=>{tokenPending=null;});
    return tokenPending;
  }
  async function call(method,body){
    const auth=await accessToken();
    const response=await fetcher('https://analyticsdata.googleapis.com/v1beta/properties/'+config.property+':'+method,{
      method:'POST',headers:{Authorization:'Bearer '+auth,'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(15000)
    });
    if(response.status===401){token=null;expires=0;throw error(503,'Google authorization expired. Refresh the report.');}
    if(response.status===403)throw error(503,'GA4 access denied. Enable the Analytics Data API and grant the service account Viewer access on the property.');
    if(response.status===404)throw error(503,'GA4 property not found. Check the numeric Property ID.');
    if(response.status===429)throw error(503,'Google Analytics quota reached. Try again later.');
    if(!response.ok)throw error(502,'Google Analytics could not return the report. Check the configuration and retry.');
    return response.json();
  }
  function cached(key,ttl,fn){
    const hit=cache.get(key);if(hit&&hit.until>now())return Promise.resolve(hit.value);
    if(pending.has(key))return pending.get(key);
    const task=Promise.resolve().then(fn).then(value=>{cache.set(key,{value,until:now()+ttl});return value;}).finally(()=>pending.delete(key));
    pending.set(key,task);return task;
  }
  return {
    history:days=>cached('history:'+days,120000,async()=>{
      const requests=reportRequests(days);
      const batches=await Promise.all([call('batchRunReports',{requests:requests.slice(0,5)}),call('batchRunReports',{requests:requests.slice(5)})]);
      const reports=batches.flatMap(b=>b.reports||[]);
      if(reports.length!==requests.length)throw error(502,'Google returned an incomplete analytics report.');
      const [summary,daily,channels,sources,countries,cities,devices,browsers,pages]=reports.map(reportRows);
      const totals=Object.fromEntries(requests[0].metrics.map(m=>[m.name,0]));
      const timeZone=reports[0].metadata?.timeZone||'UTC';
      return {totals:{...totals,...summary[0]},daily:daySeries(daily,days,timeZone,new Date(now())),channels,sources,countries,cities,devices,browsers,pages,timeZone,
        thresholded:reports.some(r=>r.metadata?.subjectToThresholding),updatedAt:new Date(now()).toISOString()};
    }),
    realtime:async()=>{
      const [summary,details]=await Promise.all([
        cached('realtime-summary',30000,async()=>{
          const report=await call('runRealtimeReport',{metrics:metrics(['activeUsers','screenPageViews','eventCount','keyEvents'])});
          return {...{activeUsers:0,screenPageViews:0,eventCount:0,keyEvents:0},...reportRows(report)[0],updatedAt:new Date(now()).toISOString()};
        }),
        cached('realtime-details',60000,async()=>{
          const entries=Object.entries(realtimeRequests());
          const reports=await Promise.allSettled(entries.map(([,request])=>call('runRealtimeReport',request)));
          const breakdowns={},unavailable=[];
          entries.forEach(([key],i)=>{
            const report=reports[i];
            if(report.status==='rejected'){breakdowns[key]=null;unavailable.push(key);return;}
            const rows=reportRows(report.value);
            breakdowns[key]=key==='minutes'?realtimeMinuteSeries(rows):rows;
          });
          return {breakdowns,unavailable,detailsUpdatedAt:new Date(now()).toISOString()};
        })
      ]);
      return {...summary,...details};
    }
  };
}
