// Installed at server/skin-studio/routes.mjs. Reuses the store's real session middleware.
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {recommend} from './src/recommend.mjs';
import {validateCatalog} from './src/catalog.mjs';
import {createStoreSync} from './src/store-sync.mjs';

// Only the Skin Studio response permits the pinned scanner CDN and WASM compilation.
const csp="default-src 'self'; script-src 'self' https://cdn.jsdelivr.net 'wasm-unsafe-eval'; connect-src 'self' https://cdn.jsdelivr.net https://storage.googleapis.com; img-src 'self' data: blob: https:; media-src 'self' blob:; style-src 'self' 'unsafe-inline'; worker-src 'self' blob:; base-uri 'none'; object-src 'none'; frame-ancestors 'none'; form-action 'self'";
const root=fileURLToPath(new URL('./public/',import.meta.url));
const noCache=res=>res.set({'Cache-Control':'no-store','X-Robots-Tag':'noindex, nofollow'});
export function skinStudioRoutes(app,{current,signed,loadCatalog}){
 if(typeof current!=='function'||typeof signed!=='function')throw Error('Skin Studio requires SolveraDerma session middleware');
 const sync=createStoreSync();
 const catalog=loadCatalog||asyncCatalog;
 async function asyncCatalog(){
  const local=validateCatalog(JSON.parse(await readFile(new URL('./data/products.json',import.meta.url),'utf8')));
  const snapshot=JSON.parse(await readFile(new URL('./data/store-products.json',import.meta.url),'utf8'));
  return sync.get(local,snapshot);
 }
 async function page(req,res){
  noCache(res);
  if(!await current(req))return res.redirect(303,'/login?next=skin-studio');
  res.set({'Content-Security-Policy':csp,'Permissions-Policy':'camera=(self), microphone=()'});
  return res.sendFile('index.html',{root});
 }
 app.get('/skin-studio',page);
 app.get('/skin-studio/',page);
 // Static JS/CSS assets do not render the app or expose private user data.
 for(const file of ['app.js','scan.js','report.js','style.css']){
  app.get('/skin-studio/'+file,(req,res)=>{noCache(res);res.sendFile(file,{root});});
 }
 app.get('/skin-studio/model/:file',(req,res,next)=>{
  if(!/^(manifest\.json|model\.json|[A-Za-z0-9_-]+\.bin)$/.test(req.params.file))return res.sendStatus(404);
  noCache(res);res.sendFile('model/'+req.params.file,{root},err=>{if(err)res.status(404).json({error:'Optional model unavailable'});});
 });
 // The main store already enforces same-origin writes; this endpoint also requires a valid store session.
 const limits=new Map();
 app.post('/api/skin-studio/recommend',signed,async(req,res)=>{
  noCache(res);
  const now=Date.now(), key=String(req.user._id);
  for(const [k,v] of limits)if(v.until<=now)limits.delete(k);
  const bucket=limits.get(key)||{count:0,until:now+60000};
  if(++bucket.count>30)return res.status(429).json({error:'Please try again shortly.'});
  limits.set(key,bucket);
  if(!req.is('application/json'))return res.status(415).json({error:'Use application/json.'});
  if(Buffer.byteLength(JSON.stringify(req.body??null))>16384)return res.status(413).json({error:'Request too large.'});
  let data;try{data=await catalog();}catch{return res.status(503).json({error:'Product catalog is temporarily unavailable.'});}
  try{return res.json({...recommend(req.body,data.products),catalogSource:data.source,syncedAt:data.syncedAt,profile:{name:String(req.user.name||"Customer"),email:typeof req.user.email==="string"&&!req.user.email.endsWith("@account.invalid")?req.user.email:""},issuedAt:new Date().toISOString()});}
  catch(error){return res.status(400).json({error:error.message});}
 });
}
