import {createCloudMedia} from './media-storage.js';
import express from "express";
import { randomBytes,randomInt } from 'node:crypto';
import { getSettings, Code, Product, OAuthAttempt, Session, User, Media, Outbox } from './models.js';
import { address,demo,digest,email,hasRealEmail,phoneNumber,fail,hash,id,newPassword,origin,passwordMatches,passwordValue,rate,text,txn,optional } from './core.js';
import {googleEnabled,googleAuthorization,googleIdentity,randomToken,safeReturn} from './google.js';
import { sendEmail,sendSms,smsEnabled } from './notify.js';

const cookies={httpOnly:true,sameSite:'lax',secure:origin.startsWith('https:'),path:'/'};
const sessionToken=req=>req.headers.cookie?.match(/(?:^|;\s*)hh_session=([0-9a-f]{64})(?:;|$)/)?.[1];
const publicUser=u=>({id:String(u._id),email:hasRealEmail(u.email)?u.email:"",phoneVerified:Boolean(u.phoneLogin),name:u.name,role:u.role,addresses:u.addresses,wishlist:u.wishlist,cart:u.cart,avatar:u.avatar||"",phone:u.phone||"",dob:u.dob||"",gender:u.gender||"",marketing:u.marketing===true,googleLinked:Boolean(u.googleSub),hasPassword:Boolean(u.password)});
async function welcomeBalance(session){const {rewards:r}=await getSettings(session);const coins=r.enabled&&r.welcomeEnabled?r.welcomeCoins:0;return {rewardBalance:coins,welcomeCoinsPending:coins};}
export async function current(req) {
  const token=sessionToken(req);
  if(!token)return null;
  const session=await Session.findOne({hash:hash(token),expires:{$gt:new Date()}});
  if(!session)return null;
  return User.findOne({_id:session.user,revision:session.revision,verified:true});
}
export async function signed(req,res,next){req.user=await current(req);if(!req.user) fail(401,'Sign in to continue.');next();}
export const permit=(...roles)=>(req,res,next)=>{if(!roles.includes(req.user.role))fail(403,'You do not have access.');next();};
async function login(req,res,user,redirectTo=null) {
  const previous=sessionToken(req);
  if(previous) await Session.deleteOne({hash:hash(previous)});
  const token=randomBytes(32).toString('hex'),maxAge=7*86400000;
  await Session.create({hash:hash(token),user:user._id,revision:user.revision,expires:new Date(Date.now()+maxAge)});
  res.cookie('hh_session',token,{...cookies,maxAge});
  if(redirectTo)return res.redirect(303,redirectTo);
  res.json(publicUser(user));
}
export async function createCode(key,user,payload,send) {
  const now=new Date(), code=String(randomInt(1000000)).padStart(6,'0'), check=digest(key,code);
  try {
    await Code.updateOne({key,$or:[{cooldown:{$lte:now}},{cooldown:{$exists:false}}]},{$set:{
      digest:check,attempts:0,user,payload,cooldown:new Date(+now+60000),expires:new Date(+now+600000)
    }},{upsert:true});
  }catch(e){if(e.code===11000)fail(429,'Wait one minute before requesting another code.');throw e;}
  try{await send(code);}catch(e){await Code.deleteOne({key,digest:check});throw e;}
  return demo?{sent:true,demoCode:code}:{sent:true};
}
export async function validateCode(key,value,user) {
  const code=text(value,'Verification code',6,6);
  const selector={key,user,expires:{$gt:new Date()},attempts:{$lt:5}};
  const match={...selector,digest:digest(key,code)};
  if(!/^\d{6}$/.test(code)||!(await Code.exists(match))) {
    await Code.updateOne(selector,{$inc:{attempts:1}});
    fail(400,'Code is invalid, expired, or out of attempts.');
  }
  return match;
}
export async function consumeCode(match,session) {
  const code=await Code.findOneAndDelete(match,{session});
  if(!code)fail(400,'Code expired or was already used.');
  return code;
}
export const issueCod=(user,phone,fingerprint,channel='sms')=>createCode('cod:'+user._id,user._id,{phone,fingerprint,channel},code=>channel==='email'?sendEmail(user.email,'Confirm your cash on delivery order',`Your SolveraDerma confirmation code is ${code}. It expires in 10 minutes.`,{template:'otp',data:{code,purpose:'Confirm your cash on delivery order'}}):sendSms(phone,code));

function normalizeCart(value) {
  if(!Array.isArray(value)||value.length>40)fail(400,'Use up to 40 cart lines.');
  const unique=new Map();
  for(const row of value){
    const product=String(id(row?.product)),variant=text(row?.variant,'Variant',80);
    if(!Number.isInteger(row.quantity)||row.quantity<1||row.quantity>25)fail(400,'Quantity must be between 1 and 25.');
    const key=product+':'+variant;
    const old=unique.get(key);
    unique.set(key,{product,variant,quantity:Math.min(25,(old?.quantity||0)+row.quantity)});
  }
  return [...unique.values()];
}
export function accounts(app) {
  const oauthCookie={...cookies,path:'/api/auth/google/callback'};
  const googleCookie=req=>req.headers.cookie?.match(/(?:^|;\s*)sd_google=([A-Za-z0-9_-]{43})(?:;|$)/)?.[1];
  app.post('/api/auth/google/start',async(req,res)=>{
    if(!googleEnabled)fail(503,'Google sign-in is not configured.');
    await rate('google-start:'+req.ip,20);
    const link=req.body?.link===true,viewer=await current(req);
    if(link&&(!viewer||viewer.role!=='customer'))fail(403,'Sign in to your customer account before connecting Google.');
    if(!link&&viewer)fail(409,'Sign out before changing accounts.');
    const state=randomToken(),verifier=randomToken(),nonce=randomToken();
    await OAuthAttempt.create({stateHash:hash(state),verifier,nonce,user:link?viewer._id:null,revision:link?viewer.revision:null,sessionHash:link?hash(sessionToken(req)):null,returnTo:link?'/account':safeReturn(req.body?.returnTo),expires:new Date(Date.now()+600000)});
    res.cookie('sd_google',state,{...oauthCookie,maxAge:600000}).json({url:googleAuthorization({state,verifier,nonce})});
  });
  app.get('/api/auth/google/callback',async(req,res)=>{
    // State is random, browser-bound and single-use; no redirect is taken from the callback query.
    const state=req.query.state;
    let destination='/login';
    try{
      if(!googleEnabled||typeof state!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(state)||state!==googleCookie(req))return res.redirect(303,'/login?google=failed');
      res.clearCookie('sd_google',oauthCookie);
      const attempt=await OAuthAttempt.findOneAndDelete({stateHash:hash(state),expires:{$gt:new Date()}});
      if(!attempt)return res.redirect(303,'/login?google=failed');
      destination=attempt.user?'/account':safeReturn(attempt.returnTo)==='/skin-studio/'?'/login?next=skin-studio':safeReturn(attempt.returnTo)==='/checkout'?'/login?next=checkout':'/login';
      const resultPage=flag=>destination+(destination.includes('?')?'&':'?')+'google='+flag;
      await rate('google-callback:'+req.ip,30);
      if(typeof req.query.code!=='string'||!req.query.code||req.query.code.length>2000||req.query.error)return res.redirect(303,resultPage('cancelled'));
      const identity=await googleIdentity(req.query.code,attempt);
      const viewer=await current(req);
      if(attempt.user){
        if(!viewer||String(viewer._id)!==String(attempt.user)||viewer.revision!==attempt.revision||hash(sessionToken(req))!==attempt.sessionHash||viewer.role!=='customer'||viewer.email!==identity.email)return res.redirect(303,'/account?google=match');
        const updated=await User.findOneAndUpdate({_id:viewer._id,role:'customer',revision:attempt.revision,$or:[{googleSub:{$exists:false}},{googleSub:identity.sub}]},{$set:{googleSub:identity.sub}},{returnDocument:'after'});
        if(!updated)return res.redirect(303,'/account?google=failed');
        return res.redirect(303,'/account?google=linked');
      }
      if(viewer)return res.redirect(303,'/account');
      const user=await txn(async session=>{
        const linked=await User.findOne({googleSub:identity.sub}).session(session);
        if(linked){if(linked.role!=='customer'||!linked.verified||linked.email!==identity.email)fail(403,'Google account is not eligible.');return linked;}
        if(await User.exists({email:identity.email}).session(session))return null;
        const [created]=await User.create([{email:identity.email,name:identity.name,googleSub:identity.sub,verified:true,role:'customer',marketing:false,...await welcomeBalance(session)}],{session});
        await Outbox.updateOne({key:'welcome:'+created._id},{$setOnInsert:{to:created.email,subject:'Welcome to SolveraDerma',text:'Your account is ready. Visit '+origin+'/account to complete your profile.',attempts:0,nextAt:new Date()}},{upsert:true,session});
        return created;
      });
      if(!user)return res.redirect(303,resultPage('connect'));
      await login(req,res,user,safeReturn(attempt.returnTo));
    }catch(error){console.error('Google sign-in',error.name,error.code||'');return res.redirect(303,destination+(destination.includes('?')?'&':'?')+'google=failed');}
  });
  // Phone identity is separate from unverified profile/contact phone numbers.
  app.post('/api/auth/phone/start',async(req,res)=>{
    if(!smsEnabled())fail(503,'Phone sign-in is not configured.');
    const phone=phoneNumber(req.body?.phone),name=optional(req.body?.name,'Name',80)||'Customer';
    await rate('phone-start-ip:'+req.ip,12);await rate('phone-start:'+phone,4);
    res.json(await createCode('phone-login:'+phone,null,{name},code=>sendSms(phone,code,'sign-in')));
  });
  app.post('/api/auth/phone/verify',async(req,res)=>{
    const phone=phoneNumber(req.body?.phone);
    await rate('phone-verify-ip:'+req.ip,40);await rate('phone-verify:'+phone,12);
    const match=await validateCode('phone-login:'+phone,req.body?.code,null);
    const user=await txn(async session=>{
      const otp=await consumeCode(match,session),existing=await User.findOne({phoneLogin:phone}).session(session);
      if(existing){if(existing.role!=='customer'||!existing.verified)fail(403,'This phone account is unavailable.');return existing;}
      // Unique internal placeholder preserves the existing email index without exposing or mailing it.
      const [created]=await User.create([{email:'phone-'+randomBytes(24).toString('hex')+'@account.invalid',phone,phoneLogin:phone,name:otp.payload.name,verified:true,role:'customer',marketing:false,...await welcomeBalance(session)}],{session});return created;
    });
    await login(req,res,user);
  });
  app.post('/api/account/email/start',signed,async(req,res)=>{
    if(hasRealEmail(req.user.email))fail(409,'An email is already verified.');
    const mail=email(req.body?.email);await rate('link-email:'+req.user._id,4);await rate('link-email-target:'+mail,4);
    if(await User.exists({email:mail}))fail(409,'This email already belongs to another account.');
    res.json(await createCode('link-email:'+req.user._id,req.user._id,{mail},code=>sendEmail(mail,'Verify your SolveraDerma email','Verification code: '+code+'. It expires in 10 minutes.',{template:'otp',data:{code}})));
  });
  app.post('/api/account/email/verify',signed,async(req,res)=>{
    if(hasRealEmail(req.user.email))fail(409,'An email is already verified.');
    await rate('link-email-verify:'+req.user._id,12);
    const match=await validateCode('link-email:'+req.user._id,req.body?.code,req.user._id);
    const updated=await txn(async session=>{
      const otp=await consumeCode(match,session);
      if(await User.exists({email:otp.payload.mail}).session(session))fail(409,'This email already belongs to another account.');
      const user=await User.findOneAndUpdate({_id:req.user._id,email:req.user.email},{$set:{email:otp.payload.mail}},{session,returnDocument:'after'});
      if(!user)fail(409,'Email changed. Reload your profile.');
      await Outbox.updateOne({key:'welcome:'+user._id},{$setOnInsert:{to:user.email,subject:'Welcome to SolveraDerma',text:'Your email is verified. Visit '+origin+'/account.',attempts:0,nextAt:new Date()}},{upsert:true,session});
      return user;
    });res.json(publicUser(updated));
  });
  app.post('/api/account/welcome-coins/claim',signed,async(req,res)=>{const previous=await User.findOneAndUpdate({_id:req.user._id,welcomeCoinsPending:{$gt:0}},{$set:{welcomeCoinsPending:0}},{returnDocument:'before'});res.json({coins:previous?.welcomeCoinsPending||0});});
  app.get('/api/me',async(req,res)=>{const user=await current(req);res.json(user?publicUser(user):null);});
  app.post('/api/auth/register',async(req,res)=>{
    const input=req.body||{},mail=email(input.email);
    await rate('register-ip:'+req.ip,15);await rate('register-email:'+mail,4);
    const name=text(input.name,'Name',80),password=passwordValue(input.password);
    const existing=await User.findOne({email:mail});
    if(existing?.verified) return res.json({sent:true});
    const result=await createCode('verify:'+mail,null,{name,password:await newPassword(password),marketing:input.marketing==="on"},code=>
      sendEmail(mail,'Verify your SolveraDerma email',`Verification code: ${code}. It expires in 10 minutes.`,{template:'otp',data:{code}}));
    res.json(result);
  });
  app.post('/api/auth/verify',async(req,res)=>{
    const mail=email(req.body?.email);
    await rate('otp-ip:'+req.ip,40);await rate('otp-email:'+mail,12);
    const match=await validateCode('verify:'+mail,req.body?.code,null);
    const user=await txn(async session=>{
      const code=await consumeCode(match,session);
      const registered=await User.findOne({email:mail}).session(session);
      if(registered?.verified)fail(409,'Account already verified. Sign in.');
      const created=await User.findOneAndUpdate({email:mail},{$set:{name:code.payload.name,password:code.payload.password,marketing:code.payload.marketing===true,verified:true,role:'customer',...await welcomeBalance(session)}},
        {upsert:true,returnDocument:'after',session});
      await Outbox.updateOne({key:'welcome:'+created._id},{$setOnInsert:{to:mail,subject:'Welcome to SolveraDerma',text:'Your account is ready. Visit '+origin+'/account to complete your profile.',attempts:0,nextAt:new Date()}},{upsert:true,session});
      return created;
    });
    await login(req,res,user);
  });
  app.post('/api/auth/login',async(req,res)=>{
    const mail=email(req.body?.email),password=passwordValue(req.body?.password);
    await rate('login-ip:'+req.ip,40);await rate('login-email:'+mail,10);
    const user=await User.findOne({email:mail});
    if(!(await passwordMatches(password,user?.password))||!user.verified) fail(401,'Email or password is incorrect.');
    await login(req,res,user);
  });
  app.post('/api/auth/reset',async(req,res)=>{
    const mail=email(req.body?.email);
    await rate('reset-ip:'+req.ip,16);await rate('reset-mail:'+mail,4);
    const user=await User.findOne({email:mail,verified:true});
    if(!user)return res.json({sent:true});
    res.json(await createCode('reset:'+mail,user._id,null,code=>sendEmail(mail,'Reset your SolveraDerma password',`Reset code: ${code}. It expires in 10 minutes.`,{template:'otp',data:{code}})));
  });
  app.post('/api/auth/reset/confirm',async(req,res)=>{
    const mail=email(req.body?.email),password=passwordValue(req.body?.password);
    await rate('reset-confirm-ip:'+req.ip,40);await rate('reset-confirm-mail:'+mail,12);
    const user=await User.findOne({email:mail,verified:true});
    if(!user)fail(400,'Invalid or expired code.');
    const match=await validateCode('reset:'+mail,req.body?.code,user._id);
    const secure=await newPassword(password);
    await txn(async session=>{
      await consumeCode(match,session);
      await User.updateOne({_id:user._id},{$set:{password:secure},$inc:{revision:1}},{session});
      await Session.deleteMany({user:user._id},{session});
    });
    res.clearCookie('hh_session',cookies).json({ok:true});
  });
  app.post('/api/auth/logout',async(req,res)=>{
    const token=sessionToken(req);if(token)await Session.deleteOne({hash:hash(token)});
    res.clearCookie('hh_session',cookies).json({ok:true});
  });
  app.patch('/api/account',signed,async(req,res)=>{
    const input=req.body||{}, patch={};
    if(input.name!==undefined)patch.name=text(input.name,'Name',80);
    if(input.phone!==undefined){patch.phone=input.phone?phoneNumber(input.phone):'';if(req.user.phoneLogin&&patch.phone!==req.user.phoneLogin)fail(409,'Your verified sign-in number cannot be changed here.');}
    if(input.dob!==undefined){patch.dob=optional(input.dob,'Birthday',10);if(patch.dob&&(!/^\d{4}-\d{2}-\d{2}$/.test(patch.dob)||!Number.isFinite(Date.parse(patch.dob))||patch.dob>new Date().toISOString().slice(0,10)||new Date(patch.dob).toISOString().slice(0,10)!==patch.dob))fail(400,'Enter a valid birthday.');}
    if(input.gender!==undefined){if(!['','Female','Male','Other','Prefer not to say'].includes(input.gender))fail(400,'Choose a valid gender.');patch.gender=input.gender;}
    if(input.marketing!==undefined){if(typeof input.marketing!=='boolean')fail(400,'Invalid preference.');patch.marketing=input.marketing;}
    const user=await User.findByIdAndUpdate(req.user._id,patch,{returnDocument:'after'});
    res.json(publicUser(user));
  });
  app.post('/api/account/avatar',signed,express.raw({type:['image/jpeg','image/png','image/webp'],limit:'2mb'}),async(req,res)=>{
    await rate('avatar:'+req.user._id,10,60);
    const d=req.body,m=req.get('content-type');
    if(!Buffer.isBuffer(d)||!(m==='image/jpeg'&&d.subarray(0,3).toString('hex')==='ffd8ff'||m==='image/png'&&d.subarray(0,8).toString('hex')==='89504e470d0a1a0a'||m==='image/webp'&&d.subarray(0,4).toString()==='RIFF'&&d.subarray(8,12).toString()==='WEBP'))fail(400,'Choose a valid JPG, PNG or WebP under 2 MB.');
    const item=await createCloudMedia({mime:m,data:d,name:'Profile photo',owner:req.user._id});
    const user=await User.findByIdAndUpdate(req.user._id,{avatar:'/media/'+item._id},{returnDocument:'after'});
    res.json(publicUser(user));
  });
  app.put('/api/account/password',signed,async(req,res)=>{
    const next=passwordValue(req.body?.password),old=passwordValue(req.body?.current);
    await rate('password:'+req.user._id,5);
    if(!(await passwordMatches(old,req.user.password)))fail(403,'Current password is incorrect.');
    const secure=await newPassword(next);
    const user=await User.findOneAndUpdate({_id:req.user._id,password:req.user.password},{$set:{password:secure},$inc:{revision:1}},{returnDocument:'after'});
    if(!user)fail(409,'Your password changed. Sign in again.');
    await login(req,res,user);
  });
  app.put('/api/account/cart',signed,async(req,res)=>{
    const items=normalizeCart(req.body?.items);
    if(req.body?.merge===true){
      const result=await txn(async session=>{
        const user=await User.findById(req.user._id).session(session);
        const merged=new Map([...user.cart,...items].map(row=>[row.product+':'+row.variant,row]));
        user.cart=[...merged.values()].slice(0,40);
        await user.save({session});return user.cart;
      });
      return res.json(result);
    }
    await User.updateOne({_id:req.user._id},{$set:{cart:items}});res.json(items);
  });
  app.put('/api/account/wishlist/:id',signed,async(req,res)=>{
    const product=id(req.params.id);
    if(typeof req.body?.saved!=='boolean')fail(400,'Choose whether to save the item.');
    if(req.body.saved&&!(await Product.exists({_id:product,status:'active'})))fail(404,'Product not found.');
    const result=req.body.saved?await User.updateOne({_id:req.user._id,$or:[{wishlist:product},{'wishlist.99':{$exists:false}}]},{$addToSet:{wishlist:product}}):
      await User.updateOne({_id:req.user._id},{$pull:{wishlist:product}});
    if(!result.matchedCount)fail(409,'Wishlist is full.');
    res.json((await User.findById(req.user._id)).wishlist);
  });
  app.post('/api/account/addresses',signed,async(req,res)=>{
    const entry={...address(req.body),id:randomBytes(12).toString('hex'),label:text(req.body?.label||'Address','Label',35)};
    const result=await User.updateOne({_id:req.user._id,'addresses.9':{$exists:false}},{$push:{addresses:entry}});
    if(!result.matchedCount)fail(409,'Save up to 10 addresses.');
    res.status(201).json(entry);
  });
  app.delete('/api/account/addresses/:id',signed,async(req,res)=>{
    await User.updateOne({_id:req.user._id},{$pull:{addresses:{id:req.params.id}}});res.json({ok:true});
  });
}
