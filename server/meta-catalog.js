import {createHash,randomUUID} from 'node:crypto';
import {env,origin,richPlain,fail,rate} from './core.js';
import {MetaCatalogItem,MetaCatalogState,Product,productPublic} from './models.js';
import {signed,permit} from './accounts.js';

const digest=value=>createHash('sha256').update(value).digest('hex');
const numeric=value=>/^\d+$/.test(String(value||''));
export function metaSettings(source=env,appOrigin=origin){
  const token=String(source.META_ACCESS_TOKEN||'').trim(),catalog=String(source.META_CATALOG_ID||'').trim(),
    business=String(source.META_BUSINESS_ID||'').trim(),version=String(source.META_API_VERSION||'v27.0').trim();
  const configured=Boolean(token&&!/^YOUR_|^REPLACE_/i.test(token)&&numeric(catalog)&&numeric(business)&&/^v\d+\.\d+$/.test(version));
  let publicOrigin=false;
  try{const u=new URL(appOrigin);publicOrigin=u.protocol==='https:'&&!['localhost','127.0.0.1','[::1]'].includes(u.hostname);}catch{}
  const enabled=configured&&publicOrigin&&source.META_SYNC_ENABLED!=='false';
  return {token,catalog,business,version,appOrigin,configured,enabled,
    reason:!configured?'Configure the Meta catalog, business ID, API version and access token on the server.':!publicOrigin?'Set APP_ORIGIN to the live public HTTPS website URL.':!enabled?'Meta sync is disabled.':''};
}
const keyFor=(product,variant)=>'solveraderma-'+String(product._id)+'-'+digest(String(variant.id)).slice(0,20);
const absoluteImage=(src,appOrigin)=>{
  if(typeof src!=='string'||!src.trim())return '';
  try{const url=new URL(src,appOrigin);if(url.protocol==='https:'&&!url.username&&!url.password)return url.href;}catch{}
  return '';
};
export function metaProductRows(product,appOrigin){
  const gallery=[...new Set((product.images||[]).map(i=>absoluteImage(i?.src,appOrigin)).filter(Boolean))];
  const description=(richPlain(product.body||'')||richPlain(product.summary||'')||product.title||'').slice(0,5000);
  return (product.variants||[]).map(variant=>{
    const retailer_id=keyFor(product,variant),url=new URL('/shop/'+encodeURIComponent(product.slug),appOrigin);
    url.searchParams.set('variant',String(variant.id));
    if(!gallery.length||!description||!Number.isSafeInteger(variant.price)||variant.price<=0||!Number.isSafeInteger(variant.stock)||variant.stock<0)
      return {retailer_id,error:'Missing public image, description, valid price or inventory.'};
    const name=(product.variants.length>1?product.title+' – '+variant.label:product.title).slice(0,200);
    // Meta's product-item endpoint uses integer minor currency units, just like the store.
    // Use actual current selling price (no stale compare-at sale price when a sale ends).
    const data={retailer_id,name,description,brand:'SolveraDerma',condition:'new',currency:'INR',
      price:variant.price,availability:variant.stock>0?'in stock':'out of stock',inventory:variant.stock,
      image_url:gallery[0],additional_image_urls:gallery.slice(1,10),url:url.href,
      product_type:product.category||'Skincare',allow_upsert:true,visibility:'published',
      retailer_product_group_id:'solveraderma-'+String(product._id),additional_variant_attributes:{Option:String(variant.label)}};
    return {retailer_id,data,fingerprint:digest(JSON.stringify(data))};
  });
}

export function metaClient(settings,fetcher=fetch){
  async function graph(path,method='GET',params={}){
    if(!/^[\d]+(?:\/[a-z_]+)?$/.test(path))throw Error('Invalid Meta API path.');
    const url=new URL('https://graph.facebook.com/'+settings.version+'/'+path);
    const encoded=new URLSearchParams();
    for(const [key,val] of Object.entries(params))if(val!==undefined&&val!==null)
      encoded.set(key,typeof val==='object'?JSON.stringify(val):String(val));
    const options={method,headers:{Authorization:'Bearer '+settings.token},signal:AbortSignal.timeout(10000),redirect:'error'};
    if(method==='GET')url.search=encoded.toString();
    else if(method==='POST'){options.headers['Content-Type']='application/x-www-form-urlencoded';options.body=encoded;}
    let response,json;
    try{response=await fetcher(url,options);json=await response.json();}
    catch{throw Error('Meta API connection failed. Check network and retry.');}
    if(!response.ok||json?.error){
      const code=Number(json?.error?.code)||response.status;
      const subcode=Number(json?.error?.error_subcode)||0;
      // Do not expose Graph request URLs, raw errors or credentials.
      const hint=code===190?'Access token invalid or expired.':code===200||code===10?'Token lacks catalog permission.':code===100?'Invalid catalog or product data.':'Meta rejected the request. Retry or check Commerce Manager.';
      throw Object.assign(Error('Meta API '+code+(subcode?'/'+subcode:'')+': '+hint),{metaCode:code,metaSubcode:subcode});
    }
    return json;
  }
  return {
    async verify(){
      const c=await graph(settings.catalog,'GET',{fields:'id,business'});
      if(String(c.id)!==settings.catalog||String(c.business?.id)!==settings.business)throw Error('Catalog does not belong to the configured Meta business, or business ownership is not visible to this token.');
    },
    async upsert(data){
      const result=await graph(settings.catalog+'/products','POST',data);
      if(!numeric(result?.id))throw Error('Meta did not return an item ID.');
      return String(result.id);
    },
    async lookup(retailerId){
      // Only exact retailer IDs generated by this integration may be removed. Use
      // cursors instead of following arbitrary URLs returned by an upstream service.
      let after;
      for(let pages=0;pages<100;pages++){
        const result=await graph(settings.catalog+'/products','GET',{fields:'id,retailer_id',limit:100,after});
        if(!Array.isArray(result.data))throw Error('Unable to read Meta catalog products.');
        const item=result.data.find(row=>row.retailer_id===retailerId);
        if(item&&numeric(item.id))return String(item.id);
        if(!result.paging?.next)return null;
        const next=result.paging?.cursors?.after;if(!next||next===after)throw Error('Invalid Meta catalog pagination.');after=next;
      }
      throw Error('Catalog is too large to verify the deleted item automatically.');
    },
    async remove(retailerId,remoteId){
      if(!retailerId.startsWith('solveraderma-'))throw Error('Refusing to remove an item not owned by this integration.');
      const itemId=remoteId||await this.lookup(retailerId);
      if(!itemId)return;
      try{
        const result=await graph(itemId,'DELETE');
        if(result?.success!==true)throw Error('Meta did not confirm item deletion.');
      }catch(error){
        if(error.metaCode===100){
          const found=await this.lookup(retailerId);
          if(!found)return;
          if(found!==itemId){
            const replacement=await graph(found,'DELETE');
            if(replacement?.success===true)return;
          }
        }
        throw error;
      }
    }
  };
}

const INTERVAL=60000,BATCH=20,LEASE=8*60000;
let running=false;
const stateKey=settings=>({catalog:settings.catalog,business:settings.business});
async function ensureState(settings){
  try{await MetaCatalogState.updateOne(stateKey(settings),{$setOnInsert:{leaseUntil:new Date(0)}},{upsert:true});}
  catch(error){if(error.code!==11000)throw error;}
}
function shouldAttempt(old,now,forcedAt){return !old?.retryAt||+old.retryAt<=+now||Boolean(forcedAt&&+forcedAt>+(old.attemptAt||0));}
export async function syncMetaCatalog(){
  const settings=metaSettings();
  if(!settings.enabled||running)return;
  running=true;const lease=randomUUID(),stats={upserted:0,removed:0,failed:0,pending:0,unchanged:0,total:0};
  let claimed=false;
  try{
    await ensureState(settings);
    const started=new Date(),state=await MetaCatalogState.findOneAndUpdate({...stateKey(settings),leaseUntil:{$lte:started}},
      {$set:{lease,leaseUntil:new Date(+started+LEASE),startedAt:started}},{returnDocument:'after'}).lean();
    if(!state)return;
    claimed=true;
    const scope=stateKey(settings),client=metaClient(settings);
    const active=await Product.find(productPublic).select('_id slug title category body summary images variants').lean();
    const desired=new Map(active.flatMap(p=>metaProductRows(p,settings.appOrigin)).map(row=>[row.retailer_id,row]));
    stats.total=desired.size;
    const records=await MetaCatalogItem.find(scope).lean(),existing=new Map(records.map(row=>[row.retailerId,row]));
    const forcedAt=state.forceAt;
    const tasks=[];
    for(const old of records)if(!desired.has(old.retailerId))tasks.push({old,retailer_id:old.retailerId,remove:true});
    for(const row of desired.values()){
      const old=existing.get(row.retailer_id);
      const force=forcedAt&&+forcedAt>+(old?.syncedAt||0);
      if(!row.error&&!force&&old?.fingerprint===row.fingerprint&&old?.remoteId){stats.unchanged++;continue;}
      tasks.push({...row,old});
    }
    stats.pending=tasks.length;
    const ready=tasks.filter(t=>shouldAttempt(t.old,started,forcedAt)).sort((a,b)=>(+(a.old?.attemptAt||0))-(+(b.old?.attemptAt||0))).slice(0,BATCH);
    if(ready.length)await client.verify();
    for(const task of ready){
      const filter={...scope,retailerId:task.retailer_id};
      const attemptAt=new Date();
      // Persist the identity before transmitting an upsert so a timeout cannot
      // leave an untracked item if the website product is subsequently deleted.
      await MetaCatalogItem.updateOne(filter,{$set:{attemptAt}},{upsert:true});
      try{
        if(task.remove){
          await client.remove(task.retailer_id,task.old?.remoteId);
          await MetaCatalogItem.deleteOne(filter);stats.removed++;
        }else{
          if(task.error)throw Error(task.error);
          const remoteId=await client.upsert(task.data);
          await MetaCatalogItem.updateOne(filter,{$set:{fingerprint:task.fingerprint,remoteId,syncedAt:new Date(),attempts:0},$unset:{error:1,retryAt:1}});
          stats.upserted++;
        }
        stats.pending--;
      }catch(error){
        stats.failed++;
        const attempts=(task.old?.attempts||0)+1;
        await MetaCatalogItem.updateOne(filter,{$set:{error:String(error.message||'Sync failed.').slice(0,220),attempts,retryAt:new Date(Date.now()+Math.min(30,2**Math.min(attempts,5))*60000)}});
        // An invalid/expired token or permission error should not hammer Meta.
        if([190,200,10,4,17,32,613,80009].includes(error.metaCode))throw error;
      }
    }
    await MetaCatalogState.updateOne({...scope,lease},{$set:{finishedAt:new Date(),stats,lastError:''}});
  }catch(error){
    if(claimed)await MetaCatalogState.updateOne({...stateKey(settings),lease},{$set:{finishedAt:new Date(),stats,lastError:String(error.message||'Meta sync failed.').slice(0,220)}}).catch(()=>{});
    console.error('Meta catalog sync failed',error.metaCode||error.name);
  }finally{
    if(claimed)await MetaCatalogState.updateOne({...stateKey(settings),lease},{$set:{leaseUntil:new Date(0)},$unset:{lease:1}}).catch(()=>{});
    running=false;
  }
}
export function startMetaSync(){
  const settings=metaSettings();
  if(!settings.enabled)return ()=>{};
  const tick=()=>void syncMetaCatalog();
  const first=setTimeout(tick,5000),timer=setInterval(tick,INTERVAL);
  first.unref();timer.unref();
  return ()=>{clearTimeout(first);clearInterval(timer);};
}
export function metaRoutes(app){
  const admin=permit('admin');
  app.get('/api/admin/meta-catalog',signed,admin,async(req,res)=>{
    const settings=metaSettings();
    const state=settings.configured?await MetaCatalogState.findOne(stateKey(settings)).lean():null;
    const issues=settings.configured?await MetaCatalogItem.find({...stateKey(settings),error:{$exists:true}}).select('retailerId error -_id').limit(20).lean():[];
    res.json({configured:settings.configured,enabled:settings.enabled,reason:settings.reason,catalogId:settings.catalog,businessId:settings.business,version:settings.version,
      running:Boolean(state?.leaseUntil&&+state.leaseUntil>Date.now()),lastRun:state?.finishedAt||null,stats:state?.stats||null,error:state?.lastError||'',issues});
  });
  app.post('/api/admin/meta-catalog/sync',signed,admin,async(req,res)=>{
    const settings=metaSettings();if(!settings.enabled)fail(400,settings.reason);
    await rate('meta-manual:'+req.user._id,4,5);
    await ensureState(settings);
    await MetaCatalogState.updateOne(stateKey(settings),{$set:{forceAt:new Date()}});
    res.status(202).json({queued:true});
    void syncMetaCatalog();
  });
}
