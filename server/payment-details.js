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
