const code=value=>typeof value==='string'&&/^[a-z0-9_-]{1,30}$/i.test(value)?value.toLowerCase():undefined;
export function razorpayDetails(payment){
  const type=code(payment.method)||'online';
  // Wallet name is provider-reported. A VPA is not proof of which UPI app was used.
  const wallet=type==='wallet'?code(payment.wallet):undefined;
  return {type,...(wallet?{app:wallet}:{}),...(type==='card'&&code(payment.card?.network)?{network:code(payment.card.network)}:{})};
}
export function stripeDetails(intent,checkout){
  const charge=intent?.latest_charge,details=charge?.payment_method_details;
  if(intent?.id===checkout.payment_intent&&intent.status==='succeeded'&&intent.currency===checkout.currency&&intent.amount_received===checkout.amount_total&&charge?.paid===true&&details?.type){
    const type=code(details.type)||'online',app=type==='card'?code(details.card?.wallet?.type):undefined,network=type==='card'?code(details.card?.brand):undefined;
    return {type,...(app?{app}:{}),...(network?{network}:{})};
  }
  // The project's Stripe sessions are card-only, so card is known even if the optional detail lookup fails.
  return {type:'card'};
}
export function razorpayPrefill(choice){
  return ['card','upi','gpay','paytm'].includes(choice)?{checkout:{prefill:{method:choice==='card'?'card':'upi'}}}:undefined;
}

// Leave the hosted checkout unfiltered. General dashboard offers are shown by
// Razorpay; optional IDs restrict the offer list without forcing any offer.
export function razorpayCheckoutOptions(ids='',upiFirst=false){
  const offers=[...new Set(String(ids).split(/[\s,]+/).filter(Boolean))];
  if(offers.some(id=>!/^offer_[A-Za-z0-9]+$/.test(id)))throw Error('Invalid RAZORPAY_OFFER_IDS');
  const options=offers.length?{order:{offers}}:{};
  if(upiFirst)options.checkout={config:{display:{blocks:{upi_fast:{name:'Pay with UPI',instruments:[{method:'upi'}]}},sequence:['block.upi_fast'],preferences:{show_default_blocks:true}}}};
  return Object.keys(options).length?options:undefined;
}
export function razorpayOriginalTotal(order){
  return order.amounts.total+(order.amounts.razorpayOfferDiscount||0);
}
// A discounted capture is accepted only against an authenticated fully paid,
// non-partial payment link and its matching provider order/payment.
export function verifiedRazorpayAmounts(order,link,payment){
  const original=razorpayOriginalTotal(order);
  const amount=payment?.amount;
  if(link.status!=='paid'||link.accept_partial!==false||!Number.isSafeInteger(amount)||amount<=0||amount>original||
    payment.status!=='captured'||payment.currency!=='INR'||![original,amount].includes(link.amount_paid)||
    (link.order_id&&payment.order_id!==link.order_id)||
    (amount<original&&(!link.order_id||payment.order_id!==link.order_id)))return null;
  const rebate=original-amount;
  return {...order.amounts,total:amount,discount:(order.amounts.discount||0)-(order.amounts.razorpayOfferDiscount||0)+rebate,razorpayOfferDiscount:rebate};
}

// Direct UPI Payment Links are Android/live-only. Other mobile users get UPI-first Standard Checkout.
export function razorpayPaymentMode({requested,userAgent='',keyId='',total=0,offerIds='',enabled=true}={}){
  if(requested!==true||!enabled||!/(Android.*Mobile|iPhone|iPod)/i.test(userAgent))return 'standard';
  return /Android.*Mobile/i.test(userAgent)&&keyId.startsWith('rzp_live_')&&total>=100&&!String(offerIds).trim()?'direct_upi':'upi_first';
}
