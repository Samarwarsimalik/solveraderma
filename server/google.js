import {createHash,createPublicKey,randomBytes,verify} from 'node:crypto';
import {env,origin,fail,email} from './core.js';

export const googleEnabled=Boolean(env.GOOGLE_CLIENT_ID&&env.GOOGLE_CLIENT_SECRET);
export const redirectUri=origin+'/api/auth/google/callback';
export const randomToken=()=>randomBytes(32).toString('base64url');
export function safeReturn(value){
  // Accept only same-origin app paths; never external or authentication endpoints.
  if(typeof value!=='string'||value.length>500||!/^\/(?![\/\\])/.test(value)||/[\\\x00-\x20]/.test(value))return '/account';
  try{const url=new URL(value,origin);return url.origin===origin&&!/^\/(api|login|register)(\/|$)/i.test(url.pathname)?url.pathname+url.search+url.hash:'/account';}catch{return '/account';}
}
export function googleAuthorization({state,verifier,nonce}){
  const url=new URL('https://accounts.google.com/o/oauth2/v2/auth');
  url.search=new URLSearchParams({client_id:env.GOOGLE_CLIENT_ID,redirect_uri:redirectUri,response_type:'code',scope:'openid email profile',state,nonce,prompt:'select_account',code_challenge:createHash('sha256').update(verifier).digest('base64url'),code_challenge_method:'S256'}).toString();
  return url.href;
}
export function validateGoogleClaims(claims,nonce,clientId=env.GOOGLE_CLIENT_ID,now=Math.floor(Date.now()/1000)){
  if(!claims||!['https://accounts.google.com','accounts.google.com'].includes(claims.iss)||claims.aud!==clientId||(claims.azp&&claims.azp!==clientId)||
    !Number.isFinite(claims.exp)||claims.exp<=now||!Number.isFinite(claims.iat)||claims.iat>now+60||claims.iat<now-3600||claims.nonce!==nonce||claims.email_verified!==true||
    typeof claims.sub!=='string'||!claims.sub||claims.sub.length>255)fail(401,'Google identity could not be verified.');
  return {sub:claims.sub,email:email(claims.email),name:String(claims.name||claims.email.split('@')[0]).trim().slice(0,80)||'Customer'};
}
async function json(url,options={}){
  const res=await fetch(url,{...options,redirect:'error',signal:AbortSignal.timeout(10000)});
  if(!res.ok)fail(502,'Google sign-in is temporarily unavailable.');
  return res.json();
}
export function verifyGoogleToken(token,keys,nonce,clientId=env.GOOGLE_CLIENT_ID){
  if(typeof token!=='string'||token.length>16000)fail(401,'Google identity could not be verified.');
  const parts=token.split('.');
  if(parts.length!==3)fail(401,'Google identity could not be verified.');
  let header,claims;
  try{header=JSON.parse(Buffer.from(parts[0],'base64url'));claims=JSON.parse(Buffer.from(parts[1],'base64url'));}catch{fail(401,'Invalid Google token.');}
  const jwk=keys?.find(k=>k.kid===header.kid&&k.kty==='RSA'&&(!k.use||k.use==='sig')&&(!k.alg||k.alg==='RS256'));
  if(header.alg!=='RS256'||!jwk||!verify('RSA-SHA256',Buffer.from(parts[0]+'.'+parts[1]),createPublicKey({key:jwk,format:'jwk'}),Buffer.from(parts[2],'base64url')))fail(401,'Invalid Google signature.');
  return validateGoogleClaims(claims,nonce,clientId);
}
export async function googleIdentity(code,attempt){
  const token=await json('https://oauth2.googleapis.com/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({code,client_id:env.GOOGLE_CLIENT_ID,client_secret:env.GOOGLE_CLIENT_SECRET,redirect_uri:redirectUri,grant_type:'authorization_code',code_verifier:attempt.verifier})});
  const keys=await json('https://www.googleapis.com/oauth2/v3/certs');
  return verifyGoogleToken(token.id_token,keys.keys,attempt.nonce);
}
