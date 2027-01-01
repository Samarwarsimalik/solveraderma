import {earnedCoins,redemptionLimit} from '../shared/rewards.js';
import {BrandLogo} from './brand';
import React,{useEffect,useRef,useState} from 'react';
import {paymentChoices,paymentLabel,gatewayLabel,paymentReference} from '../shared/commerce.js';
import {Link,NavLink,Navigate,useLocation,useNavigate,useParams} from 'react-router-dom';
import {CreditCard,Smartphone,Mail,MapPin,Truck,UserRound,Heart,Bell,Headphones,LogOut,Camera,LockKeyhole,ArrowRight,ChevronLeft} from 'lucide-react';
import {request,money,nice} from './api';
import {useStore} from './state';
import {AddressForm,emptyAddress,PhoneField} from './location';
import {newAddress,initialAddress,checkoutAddressReady,phoneInput,stateName} from '../shared/address.js';
import {AccountRequired,Empty,Field,Heading,Image,Load,Message,useLoad} from './ui';
import {Cards} from './shop';

// Keep one real, named OTP input for native iOS/email autofill, with six visual cells.
function OtpBoxes({label='Verification code',name='code',value,onChange}){
  const [local,setLocal]=useState(''),[active,setActive]=useState(0);
  const code=value??local,update=onChange||setLocal;
  const write=raw=>{const digits=raw.replace(/\D/g,'').slice(0,6);update(digits);setActive(Math.min(digits.length,5));};
  return <div className="otp-field"><span>{label}</span><div className="otp-boxes">
    <input className="otp-native-input" aria-label={label} name={name} type="text" inputMode="numeric" autoComplete="one-time-code" autoCapitalize="off" spellCheck={false} value={code} required pattern="[0-9]{6}" maxLength={6} autoFocus onChange={e=>write(e.target.value)} onFocus={e=>{e.target.setSelectionRange(code.length,code.length);setActive(Math.min(code.length,5));}} onSelect={e=>setActive(Math.min(e.target.selectionStart??code.length,5))} onClick={e=>{const cells=e.currentTarget.parentElement.querySelectorAll(".otp-digit");const index=Array.from(cells).findIndex(cell=>e.clientX<=cell.getBoundingClientRect().right);const position=Math.min(index<0?5:index,code.length);e.currentTarget.setSelectionRange(position,Math.min(position+1,code.length));setActive(Math.min(position,5));}} onPaste={e=>{e.preventDefault();const digits=e.clipboardData.getData('text').replace(/\D/g,'');if(digits.length>=6)write(digits);else{const start=e.target.selectionStart??code.length,end=e.target.selectionEnd??start;write(code.slice(0,start)+digits+code.slice(end));}}}/>
    {Array.from({length:6},(_,i)=><span key={i} aria-hidden="true" className={'otp-digit'+(i===active?' otp-digit-active':'')}>{code[i]||''}</span>)}
    </div></div>;
}
// Android Chromium WebOTP needs to listen before the SMS is requested.
function useSmsOtp(onCode){
  const pending=useRef(null);
  function stop(){pending.current?.abort();pending.current=null;}
  function start(){
    stop();
    if(!window.isSecureContext||!('OTPCredential' in window)||!navigator.credentials?.get)return;
    const controller=new AbortController();pending.current=controller;
    const timer=setTimeout(()=>controller.abort(),600000);
    let receipt;try{receipt=navigator.credentials.get({otp:{transport:['sms']},signal:controller.signal});}catch{clearTimeout(timer);stop();return;}
    Promise.resolve(receipt).then(result=>{
      if(pending.current===controller&&!controller.signal.aborted&&/^[0-9]{6}$/.test(result?.code||''))onCode(result.code);
    }).catch(()=>{}).finally(()=>{clearTimeout(timer);if(pending.current===controller)pending.current=null;});
  }
  useEffect(()=>()=>stop(),[]);
  return {start,stop};
}
export function SignOut(){
  const {user,ready,logout}=useStore(),navigate=useNavigate(),[busy,setBusy]=useState(false),[error,setError]=useState('');
  if(!ready)return <p>Loading account…</p>;
  if(!user)return <Navigate to="/" replace/>;
  return <div className="auth-shell auth-experience signout-experience"><div className="auth-art"><div><h2>See you again soon.</h2><p>Your skincare favourites will be waiting.</p></div></div><section className="auth panel signout-panel"><div className="auth-content"><div className="auth-wordmark"><BrandLogo/></div><div className="auth-symbol"><LogOut size={28}/></div><header className="auth-intro"><h1>Sign out of your account?</h1><p>Your saved products and order history will be here when you return.</p></header><Message error={error}/><button className="auth-submit" disabled={busy} onClick={async()=>{setBusy(true);try{await logout();navigate('/',{replace:true});}catch(e){setError(e.message);setBusy(false);}}}>{busy?'Signing out…':'Yes, sign out'}</button><Link className="button outline" to="/account">Stay signed in</Link><Link className="auth-continue" to="/">Continue shopping <ArrowRight size={15}/></Link></div></section></div>;
}
function SkinStudioAfterLogin(){useEffect(()=>{window.location.replace('/skin-studio/');},[]);return <p>Opening Skin Studio…</p>;}
export function Auth({register=false}){
  const {hydrate,user,config,ready}=useStore(),location=useLocation(),navigate=useNavigate();
  const [mode,setMode]=useState(register?'register':'login'),[emailMode,setEmailMode]=useState(register?'register':'login'),[codeStep,setCodeStep]=useState(false),[email,setEmail]=useState(''),[phone,setPhone]=useState('+91'),[message,setMessage]=useState({}),[busy,setBusy]=useState(false);
  const [authCode,setAuthCode]=useState(''),smsOtp=useSmsOtp(setAuthCode);
  const params=new URLSearchParams(location.search);
  const from=params.get('next')==='skin-studio'?'/skin-studio/':params.get('next')==='checkout'?'/checkout':location.state?.from;
  const destination=typeof from==='string'&&/^\/(?!\/)[^\\]*$/.test(from)?from:'/account';
  const googleResult=params.get('google');
  const googleError=googleResult==='connect'?'This email already has an account. Sign in normally, then connect Google in My details.':googleResult==='cancelled'?'Google sign-in was cancelled.':googleResult==='failed'?'Google sign-in could not be completed. Please try again.':'';
  async function startGoogle(){
    setBusy(true);setMessage({});
    try{const result=await request('/auth/google/start','POST',{returnTo:destination});window.location.assign(result.url);}
    catch(error){setMessage({error:error.message});setBusy(false);}
  }
  function choose(next){smsOtp.stop();setAuthCode('');if(next==='login'||next==='register')setEmailMode(next);setMode(next);setCodeStep(false);setMessage({});}
  function switchAccount(next){choose(next);}
  async function submit(event){
    event.preventDefault();const input=Object.fromEntries(new FormData(event.currentTarget));
    setMessage({});setBusy(true);
    try{
      if(mode==='phone'){
        if(!codeStep){setAuthCode('');smsOtp.start();const result=await request('/auth/phone/start','POST',{...input,phone});setCodeStep(true);setMessage({note:result.demoCode?'Development code: '+result.demoCode:'Enter the SMS code sent to your phone.'});}
        else{smsOtp.stop();const profile=await request('/auth/phone/verify','POST',{...input,phone});await hydrate(profile,true);if(destination==='/skin-studio/')window.location.replace(destination);else navigate(destination,{replace:true});}
      }else if(mode==='login'||(mode==='register'&&codeStep)){
        const profile=await request(mode==='login'?'/auth/login':'/auth/verify','POST',{...input,email});
        await hydrate(profile,true);
        if(destination==='/skin-studio/')window.location.replace(destination);else navigate(destination,{replace:true});
      }else if(mode==='reset'&&codeStep){
        await request('/auth/reset/confirm','POST',{...input,email});
        choose('login');setMessage({note:'Password updated. Sign in with your new password.'});
      }else{
        const result=await request(mode==='register'?'/auth/register':'/auth/reset','POST',{...input,email});
        setCodeStep(true);setMessage({note:result.demoCode?'Development code: '+result.demoCode:'If the account is eligible, a code will arrive by email.'});
      }
    }catch(error){smsOtp.stop();setMessage({error:error.message});}
    finally{setBusy(false);}
  }
  if(!ready)return <p>Loading account…</p>;
  if(user&&!busy)return destination==='/skin-studio/'?<SkinStudioAfterLogin/>:<Navigate to={destination} replace/>;
  const title=mode==='reset'?'Reset password':codeStep?'Verify your account':emailMode==='register'?'Create your account':'Welcome back';
  return <div className="auth-shell auth-experience">
    <div className="auth-art"><div><h2>Your skincare ritual starts here.</h2><p>Discover, shop and manage your favourites.</p></div></div>
    <section className="auth panel">
      <div className="auth-content">
        <div className="auth-wordmark"><BrandLogo/></div>
        {(mode==='reset'||mode==='phone')&&<button type="button" className="text auth-back" onClick={()=>choose(emailMode)} disabled={busy}><ChevronLeft size={17}/> Back</button>}
        <header className="auth-intro"><h1>{title}</h1><p>{destination==='/checkout'?'Sign in to complete your purchase.':codeStep?'Enter the six-digit code sent to you.':mode==='phone'?'We will send a verification code to your mobile.':mode==='reset'?'Enter your email to reset your password.':'Continue securely with your email address.'}</p></header>
        {mode==='register'&&config.rewards?.enabled&&config.rewards.welcomeEnabled&&config.rewards.welcomeCoins>0&&<p className="welcome-coins">Get {config.rewards.welcomeCoins} welcome coins after verification.</p>}
        <Message error={message.error||googleError} note={message.note}/>
    <form onSubmit={submit} key={mode+(codeStep?'-code':'')}>
      <fieldset disabled={busy}>{mode==='phone'?<><PhoneField name="phone" required value={phone} readOnly={codeStep} onChange={setPhone}/>{!codeStep&&<Field label="Name (for new accounts)" name="name" autoComplete="name" maxLength={80}/>}</>:<Field label="Email" name="email" type="email" autoComplete="email" required value={email} readOnly={codeStep} onChange={e=>setEmail(e.target.value)}/>}
        {mode==='register'&&!codeStep&&<Field label="Name" name="name" autoComplete="name" required/>}
        {codeStep&&<OtpBoxes label={mode==='phone'?'SMS code':'Email code'} value={authCode} onChange={next=>{if(next.length===6)smsOtp.stop();setAuthCode(next);}}/>}
        {(mode==='login'||mode==='register'&&!codeStep||mode==='reset'&&codeStep)&&<Field label={mode==='login'?'Password':'New password'} name="password" type="password"
          autoComplete={mode==='login'?'current-password':'new-password'} minLength={12} maxLength={128} required/>}
        {mode==='register'&&!codeStep&&<label className="check auth-consent"><input name="marketing" type="checkbox"/><span>Email me about new products and collections</span></label>}
        <button className="auth-submit">{busy?'Please wait…':mode==='login'?'Sign in':codeStep?'Verify code':mode==='phone'?'Send SMS code':'Email me a code'}</button>
      </fieldset>
    </form>
          <div className="auth-form-links">
            {mode==='login'&&<button type="button" className="text" disabled={busy} onClick={()=>choose('reset')}>Forgot password?</button>}
            {codeStep&&<button type="button" className="text" disabled={busy} onClick={()=>{smsOtp.stop();setAuthCode('');setCodeStep(false);}}>Change details or resend</button>}
          </div>
        {!codeStep&&(mode==='login'||mode==='register')&&<div className="auth-options"><div className="auth-divider"><span>or</span></div><button type="button" className="auth-option google-option" disabled={busy||!config.google} onClick={startGoogle}><span className="auth-option-icon google-mark" aria-hidden="true">G</span><span><strong>Continue with Google</strong><small>{config.google?'Use your Google account':'Google sign-in unavailable'}</small></span><ArrowRight size={19}/></button></div>}
        <div className="auth-bottom">{emailMode==='register'?<>Already have an account? <button type="button" className="text" disabled={busy} onClick={()=>switchAccount('login')}>Sign in</button></>:<>New to SolveraDerma? <button type="button" className="text" disabled={busy} onClick={()=>switchAccount('register')}>Create an account</button></>}</div>
        <Link className="auth-continue" to="/">Continue shopping <ArrowRight size={15}/></Link>
      </div>
    </section>
  </div>;
}
export function Wishlist(){
  const {user,ready,savedIds}=useStore(),record=useLoad(savedIds.length?'/products?ids='+encodeURIComponent(savedIds.join(',')):null);
  return <><Heading title="Wishlist"/>{!ready?<p>Loading…</p>:<>{!user&&<p className="muted">Saved on this device. <Link to="/login" state={{from:'/wishlist'}}>Sign in</Link> to sync your wishlist.</p>}{savedIds.length?<Load record={record}>{items=><Cards items={items}/>}</Load>:<Empty>Your wishlist is empty. <Link to="/shop">Discover products</Link></Empty>}</>}</>;
}
function CartContents({items}){
  const {cart,updateCart,user,ready}=useStore();
  const product=new Map(items.map(item=>[item._id,item]));
  const lines=cart.map(line=>({...line,item:product.get(line.product),option:product.get(line.product)?.variants.find(row=>row.id===line.variant)}));
  const total=lines.reduce((sum,row)=>sum+(row.option?.price||0)*row.quantity,0);
  function update(line,quantity){
    updateCart(old=>old.flatMap(item=>item.product!==line.product||item.variant!==line.variant?[item]:quantity?[{...item,quantity}]:[]));
  }
  if(!lines.length)return <Empty>Your bag is empty. <Link to="/shop">Browse the shop</Link></Empty>;
  return <div className="columns"><section className="panel">
    {lines.map(line=><div className="bag-line" key={line.product+':'+line.variant}>
      <Image image={line.item?.images?.[0]}/><div><strong>{line.item?.title||'Product unavailable'}</strong>
        <p>{line.option?line.option.label+' · '+money(line.option.price):'Remove this item before checkout.'}</p>
        <div className="actions"><button className="outline" onClick={()=>update(line,line.quantity-1)} aria-label="Decrease quantity">−</button>
          <span>{line.quantity}</span><button className="outline" aria-label="Increase quantity" disabled={!line.option||line.quantity>=Math.min(line.option.stock,25)}
            onClick={()=>update(line,line.quantity+1)}>+</button><button className="text" onClick={()=>update(line,0)}>Remove</button></div>
      </div>
    </div>)}
  </section><section className="panel"><h2>Estimated subtotal</h2><p className="price">{money(total)}</p>
    <p className="muted">Delivery and tax are calculated for your confirmed address.</p>
    {lines.every(row=>row.option&&row.quantity<=row.option.stock)?<Link to={ready&&!user?'/login?next=checkout':'/checkout'} className="button cart-add">{ready&&!user?'Sign in to checkout':'Continue to checkout'}</Link>:<p className="notice error">Please remove unavailable items or update the quantity.</p>}
  </section></div>;
}
export function Cart(){const {cart}=useStore();const ids=[...new Set(cart.map(row=>row.product))].sort().join(',');const record=useLoad(ids?'/products?ids='+encodeURIComponent(ids):null);return <><Heading title="Shopping bag"/>{ids?<Load record={record}>{items=><CartContents items={items}/>}</Load>:<CartContents items={[]}/>}</>;}
export function Breakdown({amounts}){
  return <dl className="breakdown">
    {[
      ['subtotal','Subtotal',amounts.subtotal],
      ['discount','Discount',(amounts.discount||0)-(amounts.rewardDiscount||0)],
      ...(amounts.rewardDiscount?[['rewardDiscount','Reward coins discount',amounts.rewardDiscount]]:[]),
      ['shipping','Delivery',amounts.shipping],['tax','Tax',amounts.tax],['total','Total',amounts.total]
    ].map(([key,name,value])=>
      <div key={key}><dt>{name}</dt><dd>{['discount','rewardDiscount'].includes(key)&&value?'−':''}{money(value)}</dd></div>)}
  </dl>;
}
export function Checkout(){
  const {user,ready,cart}=useStore();
  if(!ready)return <p>Loading checkout…</p>;
  if(!user)return <Navigate to="/login?next=checkout" replace/>;
  if(!cart.length)return <Empty>Your bag is empty. <Link to="/shop">Browse the shop</Link></Empty>;
  return <SignedCheckout key={user.id}/>;
}
function SignedCheckout(){
  const {user,setUser,cart,config,updateCart,flush}=useStore(),navigate=useNavigate();
  const saved=user.addresses||[],initial=initialAddress(user);
  const [savedId,setSavedId]=useState(initial.id);
  const [address,setAddress]=useState(initial.value),[coupon,setCoupon]=useState(''),[couponInput,setCouponInput]=useState(''),[couponPreview,setCouponPreview]=useState(null),[couponFeedback,setCouponFeedback]=useState({}),[addressLabel,setAddressLabel]=useState('Home'),[quoteRecord,setQuoteRecord]=useState(null),
    [choice,setChoice]=useState(''),[otp,setOtp]=useState(false),[demo,setDemo]=useState(''),[code,setCode]=useState(''),
    [saveAddress,setSaveAddress]=useState(initial.save),[busy,setBusy]=useState(false),[message,setMessage]=useState({});
  const smsOtp=useSmsOtp(setCode);
  const mobileUpi=/(Android.*Mobile|iPhone|iPod)/i.test(navigator.userAgent);
  const [fastUpi,setFastUpi]=useState(mobileUpi);
  const addressForm=useRef(null);
  const [quoteLoading,setQuoteLoading]=useState(false),[quoteError,setQuoteError]=useState(''),[quoteRetry,setQuoteRetry]=useState(0);
  const wallet=useLoad('/account/rewards');
  const [rewardCoins,setRewardCoins]=useState(0);
  const quoteKey=JSON.stringify({address,items:cart,coupon,rewardCoins});
  const quote=quoteRecord?.key===quoteKey?quoteRecord.data:null;
  const addressReady=checkoutAddressReady(address);
  const [locationBusy,setLocationBusy]=useState(false);
  const catalogIds=[...new Set(cart.map(row=>row.product))].sort().join(',');
  const catalog=useLoad(catalogIds?'/products?ids='+encodeURIComponent(catalogIds):null);
  const previewLines=cart.map(line=>{const product=catalog.data?.find(p=>p._id===line.product),variant=product?.variants.find(v=>v.id===line.variant);return {...line,image:product?.images?.[0],title:product?.title,option:variant?.label,price:variant?.price};});
  const summaryLines=quote?.lines||[...previewLines,...(couponPreview?.gift?[couponPreview.gift]:[])];
  const estimated=previewLines.reduce((sum,line)=>sum+(line.price||0)*line.quantity,0);
  const rewardNet=quote?(quote.amounts.subtotal-quote.amounts.discount+(quote.amounts.rewardDiscount||0)):Math.max(0,estimated-(couponPreview?.discount||0));
  const maxCoins=wallet.data?redemptionLimit(wallet.data.balance,rewardNet,wallet.data.rules):0;
  useEffect(()=>{if(wallet.data&&rewardCoins>maxCoins)applyRewardCoins(maxCoins);},[maxCoins,wallet.data,rewardCoins]);
  const choices=quote?(quote.paymentOptions||paymentChoices(quote.amounts,{razorpay:config.razorpay})):paymentChoices({total:1,cod:config.cod===true},{razorpay:config.razorpay});
  const activeChoice=choice||choices.find(row=>row.enabled)?.id||'';
  const chosen=choices.find(row=>row.id===activeChoice);
  const selected=chosen?.enabled?chosen:null;
  const method=chosen?.gateway;
  const verification=quote?.codVerification||'account',needsCode=verification!=='account';
  const cartIdentity=JSON.stringify(cart);
  const [availableCoupons,setAvailableCoupons]=useState([]),[couponLoading,setCouponLoading]=useState(true),[couponError,setCouponError]=useState('');
  useEffect(()=>{let live=true;setCouponLoading(true);setCouponError('');request('/checkout/coupons','POST',{items:JSON.parse(cartIdentity)}).then(r=>{if(live)setAvailableCoupons(r);}).catch(e=>{if(live){setAvailableCoupons([]);setCouponError(e.message);}}).finally(()=>{if(live)setCouponLoading(false);});return ()=>{live=false;};},[cartIdentity]);
  function clear(){smsOtp.stop();setQuoteRecord(null);setQuoteError('');setOtp(false);setDemo('');setCode('');setMessage({});}
  useEffect(()=>{clear();setCoupon('');setCouponPreview(null);setCouponFeedback({});setRewardCoins(0);},[cartIdentity]);
  function setLocation(value){setAddress(value);clear();}
  function chooseAddress(id){
    const entry=saved.find(a=>a.id===id);
    const next=entry?{...emptyAddress,...entry,phone:phoneInput(entry.phone)||'+91',region:stateName(entry.region)}:newAddress(user);
    const usable=Boolean(entry&&checkoutAddressReady(next));
    setSavedId(usable?id:'');setSaveAddress(!usable);setAddressLabel('Home');setLocation(next);
  }
  const payload=()=>({items:cart,address,coupon,addressLabel,rewardCoins});
  function applyRewardCoins(value){setRewardCoins(value);clear();}
  async function applyCoupon(raw){
    const next=String(raw||'').trim().toUpperCase();
    if(!next){setCouponFeedback({error:'Enter a coupon code.'});return;}
    setBusy(true);setCouponFeedback({});setCouponInput(next);
    try{
      await flush();
      const validated=await request('/checkout/coupon','POST',{items:cart,coupon:next});
      setCoupon(validated.code);setCouponPreview(validated);applyRewardCoins(0);
      setCouponFeedback({note:validated.gift?'Free gift applied to your order.':'Coupon applied.'});
    }catch(error){setCouponFeedback({error:error.message});}finally{setBusy(false);}
  }
  async function removeCoupon(){
    setCoupon('');setCouponInput('');setCouponPreview(null);setCouponFeedback({});applyRewardCoins(0);
  }
  // Fetch the exact, server-priced quote automatically; ignore stale requests after any address/cart/coupon edit.
  useEffect(()=>{
    if(!addressReady||locationBusy||busy||quote){setQuoteLoading(false);return;}
    let current=true;
    setQuoteLoading(true);setQuoteError('');
    const timer=setTimeout(async()=>{
      try{
        await flush();
        const priced=await request('/checkout/quote','POST',payload());
        if(!current)return;
        setQuoteRecord({key:quoteKey,data:priced});
        setChoice(old=>priced.paymentOptions?.some(option=>option.id===old&&option.enabled)?old:priced.paymentOptions?.find(option=>option.enabled)?.id||'');
      }catch(error){if(current)setQuoteError(error.message);}
      finally{if(current)setQuoteLoading(false);}
    },400);
    return()=>{current=false;clearTimeout(timer);};
  },[quoteKey,addressReady,locationBusy,busy,quoteRetry,quote]);
  async function sendCode(){
    setBusy(true);setMessage({});setCode('');if(verification==='sms')smsOtp.start();else smsOtp.stop();
    try{const result=await request('/checkout/cod','POST',payload());setOtp(true);setDemo(result.demoCode||'');setMessage({note:result.channel==='email'?'Code sent to your verified email.':'Code sent to your delivery number.'});}
    catch(error){smsOtp.stop();setMessage({error:error.message});}finally{setBusy(false);}
  }
  async function place(event){
    event.preventDefault();
    if(locationBusy||busy||quoteLoading||!addressReady||!quote||!selected)return;smsOtp.stop();
    if(method==='cod'&&needsCode&&!otp){await sendCode();return;}
    setBusy(true);setMessage({});
    try{
      await flush();
      const tokenKey='hh-checkout:'+user.id+':'+activeChoice+':'+quote.fingerprint;
      const requestId=sessionStorage.getItem(tokenKey)||crypto.randomUUID();sessionStorage.setItem(tokenKey,requestId);
      const result=await request('/orders','POST',{...payload(),requestId,fingerprint:quote.fingerprint,method,paymentChoice:activeChoice,fastUpi:method==='razorpay'&&mobileUpi&&fastUpi,code,saveAddress});
      if(Array.isArray(result.addresses))setUser(old=>old?.id===user.id?{...old,addresses:result.addresses}:old);
      updateCart([],false);sessionStorage.removeItem(tokenKey);
      if(result.url&&result.directUpi)navigate('/account/orders/'+result.order._id,{replace:true,state:{launchUpi:result.url}});
      else if(result.url)location.assign(result.url);
      else navigate('/account/orders/'+result.order._id,{replace:true});
    }catch(error){
      if(error.status===409){clear();wallet.reload();setQuoteRetry(n=>n+1);}
      setMessage({error:error.message});}finally{setBusy(false);}
  }
  return <><Heading title="Checkout"/><div className="columns checkout-columns">
    <section className="panel sticky checkout-payment"><div className="checkout-block-title"><h2>Order summary</h2><span>{cart.reduce((sum,line)=>sum+line.quantity,0)} items</span></div>
      <div className="checkout-summary-lines">{summaryLines.map(line=><div className="checkout-summary-line" key={line.product+':'+line.variant+':'+(line.gift?'gift':'paid')}><Image image={line.image}/><div><strong>{line.title||'Loading product…'}</strong><small>{line.option||''} · Qty {line.quantity}</small></div>{Number.isFinite(line.price)&&<strong>{line.gift?'FREE':money(line.price*line.quantity)}</strong>}</div>)}</div>
      {!quote?<div className="checkout-estimate"><div><strong>Subtotal</strong><strong>{catalog.data?money(estimated):'—'}</strong></div>{couponPreview?.discount>0&&<div><span>Coupon savings</span><strong>−{money(couponPreview.discount)}</strong></div>}<small>{quoteLoading?'Calculating delivery and final total…':'Delivery and tax calculated automatically after your address.'}</small></div>:<>
        <Breakdown amounts={quote.amounts}/>{Number.isInteger(quote.amounts.deliveryMinDays)&&<p className="delivery-estimate"><Truck size={18}/> Estimated delivery: {quote.amounts.deliveryMinDays}–{quote.amounts.deliveryMaxDays} calendar days after confirmation</p>}
      </>}
        <section className="checkout-coupon-list"><h3>Available offers</h3>{couponLoading?<p className="muted">Checking offers…</p>:couponError?<p className="muted">{couponError}</p>:!availableCoupons.length?<p className="muted">No available offers right now.</p>:availableCoupons.map(c=><div className="checkout-coupon-card" key={c.code}><div><strong>{c.code}</strong><p>{c.type==='gift'?(c.giftTitle||'Free product'):c.type==='percent'?c.amount+'% off':c.type==='fixed'?money(c.amount)+' off':'Advertised offer'}</p><small>{[c.minQuantity?'Buy '+c.minQuantity+' items':'',c.minimum?'Spend '+money(c.minimum):''].filter(Boolean).join(' · ')}</small>{c.reason&&<small>{c.reason}</small>}</div><button type="button" className="outline" disabled={busy||(!c.eligible&&coupon!==c.code)} onClick={()=>coupon===c.code?removeCoupon():applyCoupon(c.code)}>{coupon===c.code?'Remove':c.eligible?'Apply':'Unavailable'}</button></div>)}
          <form className="checkout-coupon-entry" onSubmit={e=>{e.preventDefault();applyCoupon(couponInput);}}><Field label="Coupon code" value={couponInput} disabled={busy} maxLength={40} onChange={e=>setCouponInput(e.target.value.toUpperCase())}/><button type="submit" disabled={busy||!couponInput.trim()}>Apply coupon</button></form>
          {coupon&&<div className="checkout-applied"><strong>{coupon} applied</strong><button type="button" className="text" disabled={busy} onClick={removeCoupon}>Remove coupon</button></div>}
          <Message {...couponFeedback}/>
        </section>
        {(wallet.data?.rules.enabled||rewardCoins>0)&&<section className="checkout-coupon-list reward-checkout"><h3>Reward coins</h3>
          {wallet.data&&<><p>{Math.max(0,wallet.data.balance)} coins available</p>
          <label className="check"><input type="checkbox" checked={rewardCoins>0} disabled={busy||(!maxCoins&&!rewardCoins)} onChange={e=>applyRewardCoins(e.target.checked?maxCoins:0)}/> Apply {maxCoins} coins {maxCoins>0&&('· Save '+money(maxCoins*wallet.data.rules.coinValue*100))}</label>
          {!maxCoins&&<small className="muted">Not eligible for redemption on this order.</small>}</>}

        </section>}
        {wallet.error&&<p className="muted">Reward balance unavailable. <button type="button" className="text" onClick={wallet.reload}>Retry</button></p>}
        <form onSubmit={place}><fieldset disabled={busy}>
          <div className="checkout-block-title payment-heading"><h3 className="payment-title">Payment method</h3><span><LockKeyhole size={14}/> Secure checkout</span></div>
          <div className="payment-options">{choices.map(option=><label key={option.id} className={'payment-option '+(activeChoice===option.id?'selected ':'')+(!option.enabled?'unavailable':'')}>
            <input type="radio" name="method" value={option.id} checked={activeChoice===option.id} disabled={!option.enabled} onChange={()=>{smsOtp.stop();setChoice(option.id);setMessage({});}}/>
            <span className="payment-icon" aria-hidden="true">{option.id==='cod'?<Truck size={22}/>:<CreditCard size={22}/>}</span>
            <span className="payment-copy"><strong>{option.label}</strong><small>{option.enabled?(!quote&&option.id==='cod'?'Availability confirmed after delivery address':option.description):option.reason}</small></span>
            {!option.enabled&&<small className="payment-unavailable">Unavailable</small>}
          </label>)}</div>
          {!choices.some(row=>row.enabled)&&<p className="notice error">No payment method is currently available. Contact support or change your delivery address.</p>}
          {method==='cod'&&quote?.amounts.cod&&needsCode&&<>
            {otp&&<button type="button" className="text" onClick={sendCode}>Resend verification code</button>}
            {demo&&<p className="muted">Development code: {demo}</p>}
            {otp&&<OtpBoxes label={verification==='email'?'Email verification code':'Phone verification code'} value={code} onChange={next=>{if(next.length===6)smsOtp.stop();setCode(next);}}/>}
          </>}
          {method==='razorpay'&&<>{mobileUpi&&<label className="check"><input type="checkbox" checked={fastUpi} onChange={e=>setFastUpi(e.target.checked)}/><span><strong>Quick UPI payment</strong><br/><small>Pay with Google Pay, PhonePe, Paytm or another supported UPI app. Turn off for cards, all payment methods and eligible gateway offers.</small></span></label>}<p className="muted">{mobileUpi&&fastUpi?'Choose a supported UPI app when prompted. Return to your order after payment; confirmation follows payment verification.':'Payment options and available offers open after you select Pay Now. On a supported phone, select your UPI app; on desktop, scan the QR code.'}</p></>}
          <Message {...message}/>
          {quote&&chosen&&!chosen.enabled&&<p role="alert" className="notice error">This payment method is unavailable for your address. Please select another option.</p>}
          {quoteError&&<div className="notice error" role="alert">{quoteError} <button type="button" className="text" onClick={()=>setQuoteRetry(n=>n+1)}>Retry</button></div>}
          <button className="checkout-pay-button" disabled={busy||locationBusy||quoteLoading||!quote||!selected||(method==='cod'&&needsCode&&otp&&code.length!==6)}>{busy?'Please wait…':quoteLoading?'Calculating total…':!quote?'Complete delivery address':method==='cod'?(needsCode&&!otp?'Verify to confirm COD':'Confirm COD order'):'Pay Now · '+money(quote.amounts.total)}</button>
        </fieldset></form>
    </section>
    <section className="panel checkout-address"><div className="checkout-block-title"><h2>Delivery address</h2><span><MapPin size={15}/> India</span></div>
      {Boolean(saved.length)&&<div className="checkout-address-picker"><Field label="Saved address"><select value={savedId} disabled={busy||locationBusy} onChange={e=>chooseAddress(e.target.value)}>
        <option value="">Add new address</option>{saved.map(a=><option key={a.id} value={a.id}>{a.label} · {a.city} · {a.postal}</option>)}
      </select></Field></div>}
      <form ref={addressForm} onSubmit={event=>{event.preventDefault();if(!addressReady)addressForm.current?.reportValidity();else if(quoteError)setQuoteRetry(n=>n+1);}}><fieldset disabled={busy}>
        {savedId?<div className="checkout-saved-address"><strong>{address.label||'Delivery address'} · {address.name}</strong><p>{[address.house,address.street,address.landmark,address.city,address.region,address.postal].filter(Boolean).join(', ')}</p><p>{address.phone}</p>{address.instructions&&<small>{address.instructions}</small>}</div>:<>
          <h3>{saved.length?'Add new address':'Enter your delivery address'}</h3>
          <Field label="Address label" value={addressLabel} maxLength={35} onChange={e=>setAddressLabel(e.target.value)}/>
          <AddressForm key={savedId} value={address} onChange={setLocation} onLookupBusy={setLocationBusy} location mapConfig={config.map||{}}/>
          <label className="check"><input type="checkbox" checked={saveAddress} onChange={e=>setSaveAddress(e.target.checked)}/> Save this address to my account when ordering</label>
        </>}
        <p className="checkout-address-status" role="status">{quote?'Delivery total is ready.':quoteLoading?'Calculating delivery automatically…':'Complete your address to see the total and pay.'}</p>
      </fieldset></form>
    </section>
  </div></>;
}
function RewardExamples({rules}){
  return <div><p className="muted">Earn {rules.coinsPer100} coins for every ₹100 paid on products.</p><div className="reward-example-grid">{[250,500,750,1000].map(n=><div key={n}><strong>₹{n}</strong> → {earnedCoins(n*100,rules.coinsPer100)} coins</div>)}</div></div>;
}
export function RewardsWallet(){
  const record=useLoad('/account/rewards');
  return <><Heading title="My reward coins"/><Load record={record}>{({rules,balance,orders})=><div className="stack">
    <section className="panel stack"><h2>{Math.max(0,balance)} coins available</h2><p>Worth {money(Math.max(0,balance)*rules.coinValue*100)} in shopping discounts · 1 coin = ₹{rules.coinValue}</p>
    {!rules.enabled?<p className="notice">The reward programme is currently paused. Your earned coins remain in your wallet.</p>:<><RewardExamples rules={rules}/>{balance<rules.minBalance?<><progress value={Math.max(0,balance)} max={Math.max(1,rules.minBalance)}/><p>{rules.minBalance-balance} more coins to unlock redemption.</p></>:<p>Redemption unlocked! Use your coins during checkout.</p>}{rules.minOrder>0&&<p>Minimum purchase to redeem: ₹{rules.minOrder}.</p>}<Link className="button" to="/shop">Shop & earn coins</Link></>}
    {balance<0&&<p className="muted">A previous return adjusted your balance by {Math.abs(balance)} coins. Future earnings will first clear that adjustment.</p>}
    </section><section className="panel stack"><h2>Recent reward activity</h2>{orders.length?orders.map(order=><div key={order._id} className="reward-activity-row"><div><Link to={'/account/orders/'+order._id}>Order #{String(order._id).slice(-8).toUpperCase()}</Link><small>{new Date(order.createdAt).toLocaleDateString('en-IN')}</small></div><div>{order.rewardEarned>0&&<strong>+{order.rewardEarned} earned</strong>}{order.rewardRedeemed>0&&<small>−{order.rewardRedeemed} redeemed / reserved</small>}{order.fulfillment==='cancelled'||order.returns==='received'||['refunded','expired','cancelled'].includes(order.payment)?<small>Reversed / cancelled</small>:order.payment!=='paid'?<small>Pending payment · {order.rewards.estimatedEarn} estimated coins</small>:!order.rewardEarned&&!order.rewardRedeemed?<small>No coins earned</small>:null}</div></div>):<p className="muted">No reward activity yet.</p>}</section>
  </div>}</Load></>;
}
export function AccountLayout({children}){
  const {user,ready,logout}=useStore(),navigate=useNavigate();
  const [error,setError]=useState('');
  if(!ready)return <p>Loading account…</p>;
  if(!user)return <Navigate to="/" replace/>;
  const complete=Math.round([user.name,user.email,user.avatar,user.phone,user.dob,user.gender].filter(Boolean).length/6*100);
  return <div className="account-shell"><p className="breadcrumb"><Link to="/">Home</Link> / My account</p><div className="dashboard account-dashboard"><aside className="sidebar account-sidebar"><div className="account-identity"><div className="avatar">{user.avatar?<img src={user.avatar} alt="Your profile"/>:<UserRound size={30}/>}</div><div><strong>{user.name}</strong><small>{user.email||user.phone}</small><progress value={complete} max="100"/><small>{complete}% profile complete</small></div></div>
    <NavLink to="/account" end><UserRound size={19}/> My details</NavLink><NavLink to="/account/orders"><Truck size={19}/> My orders</NavLink><NavLink to="/account/rewards"><CreditCard size={19}/> My reward coins</NavLink><NavLink to="/consultation"><UserRound size={19}/> My consultations</NavLink><NavLink to="/account/addresses"><MapPin size={19}/> My addresses</NavLink><NavLink to="/wishlist"><Heart size={19}/> Wishlist</NavLink><NavLink to="/account/notifications"><Bell size={19}/> Notifications</NavLink><Link to="/help"><Headphones size={19}/> Contact</Link>
    <Link className="signout" to="/signout"><LogOut size={19}/> Sign out</Link>
    <Message error={error}/>
  </aside><section className="account-main">{children}</section></div></div>;
}
export function Notifications(){
  const {user,setUser}=useStore(),[message,setMessage]=useState({}),[busy,setBusy]=useState(false);
  async function change(e){setBusy(true);try{setUser(await request('/account','PATCH',{marketing:e.target.checked}));setMessage({note:'Preferences saved.'});}catch(e){setMessage({error:e.message});}finally{setBusy(false);}}
  return <><Heading title="Notifications"/><section className="panel"><h3>Product announcements</h3><label className="check"><input type="checkbox" checked={user.marketing} disabled={busy} onChange={change}/> New products and collection updates by email</label><p className="muted">Account security and order messages remain enabled so you can manage your purchases.</p><Message {...message}/></section></>;
}

function VerifyAccountEmail(){
  const {setUser}=useStore(),[step,setStep]=useState(false),[message,setMessage]=useState({}),[busy,setBusy]=useState(false);
  async function submit(e){e.preventDefault();setBusy(true);setMessage({});const input=Object.fromEntries(new FormData(e.currentTarget));try{const data=await request('/account/email/'+(step?'verify':'start'),'POST',input);if(step)setUser(data);else{setStep(true);setMessage({note:data.demoCode?'Development code: '+data.demoCode:'Check your email for the verification code.'});}}catch(err){setMessage({error:err.message});}finally{setBusy(false);}}
  return <section className="panel"><h2>Add verified email</h2><p>Receive order updates, invoices and password recovery by email.</p><form onSubmit={submit}><fieldset disabled={busy}>{step?<OtpBoxes label="Email verification code"/>:<Field label="Email address" name="email" type="email" required/>}<button>{step?'Verify email':'Send verification code'}</button>{step&&<button type="button" className="text" onClick={()=>setStep(false)}>Change email</button>}</fieldset></form><Message {...message}/></section>;
}
export function Profile(){
  const {user,setUser,config}=useStore(),[message,setMessage]=useState({}),[busy,setBusy]=useState(false),location=useLocation();
  const params=new URLSearchParams(location.search);
  const from=params.get('next')==='checkout'?'/checkout':location.state?.from;
  const destination=typeof from==='string'&&/^\/(?!\/)[^\\]*$/.test(from)?from:'/account';
  const googleResult=params.get('google');
  async function connectGoogle(){
    setBusy(true);setMessage({});
    try{const result=await request('/auth/google/start','POST',{link:true});window.location.assign(result.url);}
    catch(error){setMessage({error:error.message});setBusy(false);}
  }
  async function save(event,path,method){
    event.preventDefault();setBusy(true);setMessage({});
    const form=event.currentTarget,body=Object.fromEntries(new FormData(form));
    try{setUser(await request(path,method,body));setMessage({note:'Changes saved.'});if(path.endsWith('/password'))form.reset();}
    catch(error){setMessage({error:error.message});}finally{setBusy(false);}
  }
  async function avatar(e){const file=e.target.files[0];e.target.value='';if(!file)return;setBusy(true);try{const r=await fetch('/api/account/avatar',{method:'POST',headers:{'Content-Type':file.type},body:file});const data=await r.json();if(!r.ok)throw Error(data.error);setUser(data);setMessage({note:'Profile photo updated.'});}catch(e){setMessage({error:e.message});}finally{setBusy(false);}}
  return <><Heading title="My details"/><Message error={message.error||(googleResult==='match'?'Choose the Google account with the same verified email.':googleResult==='failed'?'Google connection failed. Try again.':googleResult==='cancelled'?'Google connection cancelled.':null)} note={message.note||(googleResult==='linked'?'Google account connected.':null)}/><div className="stack">
    <section className="panel profile-panel"><div className="profile-photo"><div className="avatar large">{user.avatar?<img src={user.avatar} alt="Your profile"/>:<UserRound size={38}/>}</div><Field label="Change profile photo (JPG, PNG, WebP)"><input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={avatar}/></Field></div><form onSubmit={e=>save(e,'/account','PATCH')}><fieldset disabled={busy}>
      <div className="field-grid"><Field label="Full name" name="name" defaultValue={user.name} required maxLength={80}/><Field label="Verified email" value={user.email||"Not added"} readOnly/><Field label="Mobile number" name="phone" placeholder="+919876543210" defaultValue={user.phone} readOnly={user.phoneVerified}/><Field label="Birthday" type="date" name="dob" defaultValue={user.dob} max={new Date().toISOString().slice(0,10)}/><Field label="Gender"><select name="gender" defaultValue={user.gender||''}>{['','Female','Male','Other','Prefer not to say'].map(x=><option value={x} key={x}>{x||'Select gender'}</option>)}</select></Field></div><button>Update details</button>
    </fieldset></form></section>
    {!user.email&&<VerifyAccountEmail/>}
    {config.google&&user.email&&user.role==='customer'&&<section className="panel"><h2>Connected accounts</h2>{user.googleLinked?<p>Google is connected to your account.</p>:<><p>Connect Google using the same verified email to sign in faster.</p><button className="outline google-button" disabled={busy} onClick={connectGoogle}><span className="google-mark" aria-hidden="true">G</span> Connect Google</button></>}</section>}
    {user.hasPassword===false?<section className="panel"><h2>Password</h2><p>You sign in with an external account or mobile OTP. After verifying an email, you can add a password using email password recovery.</p></section>:<section className="panel"><h2>Change password</h2><form onSubmit={e=>save(e,'/account/password','PUT')}><fieldset disabled={busy}>
      <Field label="Current password" name="current" type="password" autoComplete="current-password" minLength={12} required/>
      <Field label="New password" name="password" type="password" autoComplete="new-password" minLength={12} required/><button>Update password</button>
    </fieldset></form></section>}
  </div></>;
}
export function Addresses(){
  const {user,setUser,config}=useStore(),[value,setValue]=useState(()=>newAddress(user)),[label,setLabel]=useState('Home'),[message,setMessage]=useState({}),[busy,setBusy]=useState(false),[locationBusy,setLocationBusy]=useState(false),[formVersion,setFormVersion]=useState(0);
  async function save(event){
    event.preventDefault();if(locationBusy)return;setBusy(true);setMessage({});
    try{const item=await request('/account/addresses','POST',{...value,label});setUser(old=>({...old,addresses:[...old.addresses,item]}));setValue(newAddress(user));setFormVersion(n=>n+1);setMessage({note:'Address saved.'});}
    catch(error){setMessage({error:error.message});}finally{setBusy(false);}
  }
  async function remove(id){
    try{await request('/account/addresses/'+id,'DELETE');setUser(old=>({...old,addresses:old.addresses.filter(a=>a.id!==id)}));}
    catch(error){setMessage({error:error.message});}
  }
  return <><Heading title="Saved addresses"/><Message {...message}/><div className="stack">
    {user.addresses.map(a=><article className="panel" key={a.id}><strong>{a.label}</strong><p>{a.name} · {a.house}, {a.street}, {a.city} {a.postal}</p><button className="text" onClick={()=>remove(a.id)}>Remove</button></article>)}
    <form onSubmit={save} className="panel"><h2>Add an address</h2><fieldset disabled={busy}>
      <Field label="Address label" value={label} required onChange={e=>setLabel(e.target.value)}/><AddressForm key={formVersion} value={value} onChange={setValue} onLookupBusy={setLocationBusy} location mapConfig={config.map||{}}/><button disabled={locationBusy}>Save address</button>
    </fieldset></form>
  </div></>;
}
export function OrderSearch({value,onSearch}){
  const [input,setInput]=useState(value||'');
  return <form className="order-search" onSubmit={e=>{e.preventDefault();onSearch(input.trim());}}><input aria-label="Order ID" placeholder="Enter full order ID or 8-character reference" value={input} onChange={e=>setInput(e.target.value)}/><button>Search order</button>{value&&<button type="button" className="outline" onClick={()=>{setInput('');onSearch('');}}>Clear</button>}</form>;
}
export const dateTime=value=>value?new Date(value).toLocaleString('en-IN',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Kolkata'}):'—';
const calendarDate=value=>value?new Date(value+'T00:00:00Z').toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'}):'';
export function expectedDelivery(order){
  if(order.fulfillment==='cancelled')return 'Cancelled';
  if(order.deliveredAt)return 'Delivered '+dateTime(order.deliveredAt);
  const estimate=order.deliveryEstimate;
  return estimate?calendarDate(estimate.from)+(estimate.from===estimate.to?'':' – '+calendarDate(estimate.to)):'Not yet estimated';
}
export function OrderCard({order,admin=false}){
  return <Link className="order-card" to={(admin?'/admin/orders/':'/account/orders/')+order._id}>
    <div className="order-card-header"><div><strong>#{order._id.slice(-8).toUpperCase()}</strong><small>Placed {dateTime(order.createdAt)} IST</small><small>Updated {dateTime(order.timeline?.at(-1)?.at||order.updatedAt)} IST</small></div><span className="order-pill">{nice(order.fulfillment)}</span></div>
    <div className="order-card-products">{(order.lines||[]).map((line,i)=><div className="order-product" key={i}><Image image={line.image}/><div><strong>{line.title}</strong><small>{line.option||'Standard'} · Qty {line.quantity}</small><small>{money(line.price)} each</small></div><strong>{money(line.price*line.quantity)}</strong></div>)}</div>
    <div className="order-card-footer"><div><small>{paymentLabel(order)} · {nice(order.payment)}</small><small>{expectedDelivery(order)}</small>{admin&&order.address&&<small>{order.address.name} · {order.address.city}</small>}</div><div className="order-card-total"><small>Order total</small><strong>{money(order.amounts.total)}</strong></div></div>
  </Link>;
}
export function OrderHistory(){
  const [query,setQuery]=useState(''),record=useLoad('/orders'+(query?'?q='+encodeURIComponent(query):''));
  return <><Heading title="Orders"/><OrderSearch value={query} onSearch={setQuery}/><Load record={record}>{items=>items.length?<div className="stack">{items.map(item=><OrderCard key={item._id} order={item}/>)}</div>:<Empty>{query?'No matching orders.':<>No orders yet. <Link to="/shop">Browse the shop</Link></>}</Empty>}</Load></>;
}
export function OrderSummary({order,admin=false}){
  const address=order.address;
  return <div className="stack">
    <section className="panel order-dates"><div><small>Full order ID</small><strong className="order-id">{order._id}</strong></div><div><small>Order placed (IST)</small><strong>{dateTime(order.createdAt)}</strong></div><div><small>Last status update (IST)</small><strong>{dateTime(order.timeline?.at(-1)?.at||order.updatedAt)}</strong></div><div><small>{order.payment==='awaiting'?'Tentative delivery':'Expected delivery'}</small><strong>{expectedDelivery(order)}</strong>{order.deliveryEstimate?.zone&&<small>{order.deliveryEstimate.zone}</small>}</div></section>
    <div className="status-grid">{[['Payment',order.payment],['Fulfillment',order.fulfillment],['Return',order.returns],['Refund',order.refund]].map(([label,value])=>
      <div key={label}><span>{label}</span><strong>{nice(value)}</strong></div>)}</div>
    <section className="panel payment-record"><h2>Payment details</h2><dl className="breakdown"><div><dt>Payment method</dt><dd>{paymentLabel(order)}</dd></div><div><dt>Payment provider</dt><dd>{gatewayLabel(order)}</dd></div><div><dt>Payment status</dt><dd>{nice(order.payment)}</dd></div>{order.paidAt&&<div><dt>Paid on (IST)</dt><dd>{dateTime(order.paidAt)}</dd></div>}{paymentReference(order)&&<div><dt>Transaction reference</dt><dd className="order-id">{paymentReference(order)}</dd></div>}{order.codRefundDestination&&<div><dt>Refund destination</dt><dd>{order.codRefundDestination.masked}</dd></div>}{order.codManualLockedAt&&order.refund==='none'&&<div><dt>Refund processing</dt><dd>Manual transfer being arranged</dd></div>}{order.codPayoutUtr&&<div><dt>Refund bank reference (UTR)</dt><dd>{order.codPayoutUtr}</dd></div>}{(order.refundId||order.returnCase?.refundReference)&&<div><dt>Refund reference</dt><dd className="order-id">{order.refundId||order.returnCase.refundReference}</dd></div>}</dl></section>
    {(order.fulfillment==='cancelled'||order.returns!=='none'||order.refund!=='none')&&<section className="panel"><h2>Return & refund</h2><p>Return: {nice(order.returns)}</p><p>Refund: {nice(order.refund)}</p>{order.returnCase?.note&&<p>{order.returnCase.note}</p>}{order.refund==='succeeded'?<p>Refund confirmed. The provider has confirmed processing. Check your original payment source or saved COD refund account.</p>:order.refund==='failed'?<p>Refund could not be confirmed. Contact the store for review; do not submit another payout until reconciled.</p>:order.refund==='requesting'||order.refund==='pending'?<p>Refund is being processed. You can refresh the status here.</p>:order.returns==='received'?<p>Item received. The store will process your eligible refund.</p>:order.returns==='requested'?<p>We are reviewing your return request.</p>:order.returns==='approved'?<p>Return approved. Follow the store instructions to send the item back.</p>:order.fulfillment==='cancelled'&&order.payment==='paid'?<p>Cancellation confirmed. Refund initiation is pending; contact support if it does not update.</p>:order.fulfillment==='cancelled'&&order.payment==='cancelled'?<p>Order cancelled. No refund is due because no payment was collected.</p>:null}</section>}
    <section className="panel"><h2>Items & total</h2>{order.lines.map((line,i)=><div className="order-product invoice-product" key={i}><Image image={line.image}/><div><strong>{line.title}</strong><small>Size / variant: {line.option||'Standard'}</small><small>SKU: {line.sku||'—'} · Quantity: {line.quantity}</small><small>Unit price: {money(line.price)}</small></div><strong>{money(line.quantity*line.price)}</strong></div>)}
      <Breakdown amounts={order.amounts}/>
      {order.rewards&&<p className="muted">Reward coins: {order.rewardEarned||0} earned · {order.rewardRedeemed||0} redeemed/reserved{order.payment!=='paid'&&order.fulfillment!=='cancelled'?' · earnings pending payment':''}</p>}
      {(order.paidAt||['confirmed','processing','shipped','delivered'].includes(order.fulfillment))&&
        <div className="actions"><Link className="button" to={(admin?'/admin/orders/':'/account/orders/')+order._id+'/invoice'}>View / print invoice</Link><a className="button outline" href={'/api/'+(admin?'admin/':'')+'orders/'+order._id+'/receipt'}>Download PDF invoice</a></div>}
    </section>
    <section className="panel"><h2>Delivery</h2><p>{address.name} · {address.phone}</p><p>{[address.house,address.street,address.landmark,address.city,address.region,address.postal].filter(Boolean).join(', ')}</p>
      {address.instructions&&<p>{address.instructions}</p>}
      {address.point&&<a href={`https://www.openstreetmap.org/?mlat=${address.point.lat}&mlon=${address.point.lng}#map=17/${address.point.lat}/${address.point.lng}`} target="_blank" rel="noreferrer">View confirmed delivery pin</a>}
      {order.tracking&&<p>{order.tracking.carrier} · {order.tracking.number} {order.tracking.url&&<a href={order.tracking.url} target="_blank" rel="noreferrer">Track parcel</a>}</p>}
    </section>
    <section className="panel"><h2>Order timeline</h2><ol className="timeline">{order.timeline.map((item,index)=><li key={index}><strong>{nice(item.status)}</strong>
      <span>{dateTime(item.at)} IST</span>{item.note&&<p>{item.note}</p>}</li>)}</ol>
      {order.cancellation&&<p>Cancellation: {order.cancellation.state} {order.cancellation.note}</p>}
      {order.returnCase?.note&&<p>Return decision: {order.returnCase.note}</p>}
    </section>
  </div>;
}
export function PrintInvoice({admin=false}){
  const {id}=useParams(),record=useLoad((admin?'/admin':'')+'/orders/'+id),{user,ready}=useStore();
  if(!ready)return <p>Loading…</p>;if(!user)return <Navigate to="/" replace/>;
  return <Load record={record}>{order=>{
    if(!order.paidAt&&!['confirmed','processing','shipped','delivered'].includes(order.fulfillment))return <Empty>Invoice available after order confirmation.</Empty>;
    const a=order.address||{};
    return <div className="invoice-view"><div className="actions invoice-controls"><Link className="button outline" to={(admin?'/admin/orders/':'/account/orders/')+id}>Back to order</Link><button onClick={()=>window.print()}>Print / save PDF</button></div>
      <article className="invoice-paper"><header className="invoice-brand"><div><BrandLogo/><p>Advance Skincare Solution</p></div><strong>ORDER INVOICE</strong></header>
      <div className="invoice-info"><div><h3>Order details</h3><p className="order-id">#{order._id}</p><p>{dateTime(order.createdAt)} IST</p><p>{paymentLabel(order)} · {nice(order.payment)}</p>{order.paidAt&&<p>Paid: {dateTime(order.paidAt)} IST</p>}{paymentReference(order)&&<p className="order-id">Ref: {paymentReference(order)}</p>}</div><div><h3>Delivery address</h3><strong>{a.name}</strong><p>{[a.house,a.street,a.landmark,a.city,a.region,a.postal].filter(Boolean).join(', ')}</p><p>{a.phone}</p><p>{order.email}</p><p>Expected: {expectedDelivery(order)}</p></div></div>
      <div className="invoice-table-head"><span>Product / size / quantity</span><span>Amount</span></div>
      {order.lines.map((line,i)=><div className="order-product invoice-product" key={i}><img src={line.image?.src||'/images/collection.jpg'} alt={line.image?.alt||line.title}/><div><strong>{line.title}</strong><small>Size / variant: {line.option||'Standard'}</small><small>SKU: {line.sku||'—'} · Qty: {line.quantity}</small><small>{money(line.price)} each</small></div><strong>{money(line.price*line.quantity)}</strong></div>)}
      <div className="invoice-total"><Breakdown amounts={order.amounts}/></div><p className="invoice-thanks">Thank you for shopping with SolveraDerma.</p></article></div>;
  }}</Load>;
}
function CodRefundDestination({order,onSaved}){
  const {config}=useStore();
  const eligible=order.fulfillment==='cancelled'||order.returns==='received';
  const [type,setType]=useState('upi'),[busy,setBusy]=useState(false),[message,setMessage]=useState({});
  async function save(event){
    event.preventDefault();const form=event.currentTarget;setBusy(true);setMessage({});
    try{const values=Object.fromEntries(new FormData(form));const result=await request('/orders/'+order._id+'/refund-destination','PUT',{...values,type,confirmedOwner:values.confirmedOwner==='on'});form.reset();setMessage({note:result.refund==='succeeded'?'Refund confirmed by the provider.':result.refund==='requesting'||result.refund==='pending'?'Refund submitted. Track the status on this order.':'Refund destination saved securely.'});onSaved();}
    catch(e){setMessage({error:e.message});}finally{setBusy(false);}
  }
  return <section className="panel"><h2>COD refund destination</h2><p>Use your own bank or UPI account. {eligible?(config.codPayoutAvailable?'Submitting eligible refund details initiates the payout automatically.':'The store will arrange an approved refund after your details are saved.'):'The refund will start once your cancellation is approved or returned item is received.'} Double-check your details before submitting.</p>
    {order.codRefundDestination&&<p>Saved destination: <strong>{order.codRefundDestination.masked}</strong></p>}
    <form onSubmit={save}><fieldset disabled={busy}><Field label="Refund method"><select value={type} onChange={e=>setType(e.target.value)}><option value="upi">UPI account</option><option value="bank">Bank account</option></select></Field>
      <Field label="Account holder name" name="name" required maxLength={80} autoComplete="off"/>
      {type==='upi'?<><Field label="UPI ID" name="vpa" required autoComplete="off"/><Field label="Confirm UPI ID" name="confirmVpa" required autoComplete="off"/></>:<><Field label="Bank account number" name="account" inputMode="numeric" required autoComplete="off"/><Field label="Confirm bank account number" name="confirmAccount" inputMode="numeric" required autoComplete="off"/><Field label="IFSC code" name="ifsc" required maxLength={11} autoComplete="off"/></>}
      <label className="check"><input type="checkbox" name="confirmedOwner" required/> I confirm that these details belong to me and are correct.</label><button>{busy?'Submitting…':eligible&&config.codPayoutAvailable?'Submit refund details':'Save refund destination'}</button>
    </fieldset></form><Message {...message}/></section>;
}
export function OrderDetail(){
  const {id}=useParams(),record=useLoad('/orders/'+id),{config}=useStore(),[message,setMessage]=useState({}),[busy,setBusy]=useState(false),[action,setAction]=useState('');
  const currentLocation=useLocation(),navigate=useNavigate(),launchHandled=useRef(false);
  useEffect(()=>{
    const launch=currentLocation.state?.launchUpi;
    if(!launch||launchHandled.current)return;
    launchHandled.current=true;
    // Remove one-time launch state before navigating away; returning must not open another payment.
    navigate(currentLocation.pathname,{replace:true,state:null});
    try{const url=new URL(launch);if(url.protocol==='https:'&&['rzp.io','rzp.in','razorpay.com'].some(domain=>url.hostname===domain||url.hostname.endsWith('.'+domain)))window.location.assign(url.href);}catch{}
  },[currentLocation.state,currentLocation.pathname,navigate]);
  useEffect(()=>{
    if(record.data?.payment!=='awaiting'&&!['requesting','pending','requires_action'].includes(record.data?.refund))return;
    let active=true;
    let running=false;
    const check=async()=>{if(running)return;running=true;try{const order=await request('/orders/'+id+'/refresh','POST',{});if(active&&(order.payment!==record.data.payment||order.refund!==record.data.refund)){clearInterval(timer);record.reload();}}catch{}finally{running=false;}};
    const timer=setInterval(check,15000);check();
    const returned=()=>{if(document.visibilityState==='visible')check();};
    document.addEventListener('visibilitychange',returned);window.addEventListener('pageshow',returned);
    return()=>{active=false;clearInterval(timer);document.removeEventListener('visibilitychange',returned);window.removeEventListener('pageshow',returned);};
  },[id,record.data?.payment,record.data?.refund]);
  async function send(path,body={}){
    setBusy(true);setMessage({});
    try{const result=await request('/orders/'+id+'/'+path,'POST',body);if(result.url)location.assign(result.url);else{setAction('');record.reload();}}
    catch(error){setMessage({error:error.message});}finally{setBusy(false);}
  }
  return <Load record={record}>{order=>{
    const canCancel=['awaiting_payment','confirmed','processing'].includes(order.fulfillment)&&order.cancellation?.state!=='pending';
    const collectCancelUpi=action==='cancel'&&order.method==='cod'&&order.payment==='paid'&&config.codRefundAvailable;
    const canReturn=order.fulfillment==='delivered'&&order.payment==='paid'&&order.returns==='none'&&
      order.lines.every(line=>line.returnsEligible)&&+new Date(order.deliveredAt)>=Date.now()-(config.returnDays||14)*86400000;
    return <><Heading title={'Order #'+order._id.slice(-8).toUpperCase()}/>
      <Message {...message}/><div className="actions order-actions">
        {order.payment==='awaiting'&&<><button disabled={busy} onClick={()=>send('pay')}>Resume payment</button><button className="outline" disabled={busy} onClick={()=>send('refresh')}>Refresh payment</button></>}
        {order.method==='razorpay'&&['paid','refunded'].includes(order.payment)&&!order.paymentDetails&&<button className="outline" disabled={busy} onClick={()=>send('refresh')}>Verify payment method</button>}
        {['requesting','pending','requires_action'].includes(order.refund)&&<button className="outline" disabled={busy} onClick={()=>send('refresh')}>Refresh refund</button>}
        {canCancel&&<button className="outline" onClick={()=>setAction('cancel')}>Request cancellation</button>}
        {canReturn&&<button className="outline" onClick={()=>setAction('return')}>Request return</button>}
      </div>
      {action&&<form className="panel order-actions cancellation-form" onSubmit={e=>{
        e.preventDefault();const values=Object.fromEntries(new FormData(e.currentTarget));
        send('request',{kind:action,reason:values.reason,...(collectCancelUpi?{refundDestination:{type:'upi',name:values.name,vpa:values.vpa,confirmVpa:values.confirmVpa,confirmedOwner:values.confirmedOwner==='on'}}:{})});
      }}>
        <fieldset disabled={busy}><h2>{action==='cancel'?'Cancel order':'Request return'}</h2>
        {action==='cancel'&&order.payment==='paid'&&<div className="refund-preview"><div><small>Refund amount</small><strong>{money(order.amounts.total)}</strong></div><span>{order.method==='cod'?'Your UPI account':'Original payment method'}</span></div>}
        {action==='cancel'&&order.payment==='paid'&&order.method!=='cod'&&<p className="muted">{order.fulfillment==='confirmed'?'Submitting cancels your order and initiates the refund to the original payment method.':'A refund to the original payment method will start after the cancellation is approved.'} No UPI ID is needed for online payments.</p>}
        {action==='cancel'&&order.payment!=='paid'&&<p className="muted">No payment was collected. There is no refund due.</p>}
        <Field label="Reason"><textarea name="reason" required minLength={3} maxLength={400}/></Field>
        {collectCancelUpi&&<div className="refund-upi-fields"><h3>Refund destination</h3><p className="muted">Enter your own UPI ID. {config.codPayoutAvailable?'The eligible payout will be initiated after cancellation.':'The store will process the refund using these details.'}</p>
          <Field label="Account holder name" name="name" maxLength={80} required autoComplete="off"/>
          <Field label="UPI ID" name="vpa" required maxLength={120} placeholder="name@bank" autoComplete="off"/>
          <Field label="Confirm UPI ID" name="confirmVpa" required maxLength={120} placeholder="Re-enter UPI ID" autoComplete="off"/>
          <label className="check"><input type="checkbox" name="confirmedOwner" required/> I confirm this UPI ID belongs to me.</label>
        </div>}
        {action==='cancel'&&order.method==='cod'&&order.payment==='paid'&&!config.codRefundAvailable&&<p className="notice">Secure UPI collection is not configured. Contact support for the approved refund.</p>}
        <div className="actions"><button disabled={busy}>{busy?'Submitting…':action==='cancel'&&order.payment==='paid'?'Submit cancellation & refund':'Submit request'}</button><button type="button" className="outline" onClick={()=>setAction('')}>Back</button></div>
        </fieldset>
      </form>}
      {!collectCancelUpi&&order.method==='cod'&&order.payment==='paid'&&(order.fulfillment==='cancelled'||order.cancellation?.state==='pending'||['requested','approved','received'].includes(order.returns))&&order.refund==='none'&&!order.codPayoutKey&&!order.codManualLockedAt&&(config.codRefundAvailable?<CodRefundDestination order={order} onSaved={record.reload}/>:<section className='panel'><h2>COD refund</h2><p>Contact the store for a secure manual refund arrangement.</p><Link className='button outline' to='/help'>Contact store</Link></section>)}
      <OrderSummary order={order}/>
    </>;
  }}</Load>;
}
