// Shared, pure display and normalization helpers (safe to use on client/server).
export function uniqueFaqs(items){
  const seen=new Set();
  return (Array.isArray(items)?items:[]).filter(row=>{
    const key=String(row?.question||'').normalize('NFKC').toLowerCase().replace(/[\p{P}\s]+/gu,' ').trim();
    if(!key||seen.has(key))return false;
    seen.add(key);return true;
  });
}
export function paymentChoices(amounts={},providers={}){
  const positive=amounts.total>0;
  const stripe=Boolean(providers.stripe),razorpay=Boolean(providers.razorpay);
  const onlineReason=!positive?'Not needed for a zero-value order':'Payment gateway not configured';
  const row=(id,label,gateway,active,description,reason=onlineReason)=>({id,label,gateway,enabled:Boolean(active),description,reason:active?'':reason});
  return [
    row('card','Credit / debit card',stripe?'stripe':'razorpay',positive&&(stripe||razorpay),stripe?'Secure card payment via Stripe':'Secure card payment via Razorpay'),
    row('upi','UPI', 'razorpay',positive&&razorpay,'Pay using a supported UPI app or QR code'),
    row('gpay','Google Pay','razorpay',positive&&razorpay,'Continue to UPI checkout and choose Google Pay'),
    row('paytm','Paytm','razorpay',positive&&razorpay,'Continue to UPI checkout and choose Paytm'),
    row('cod','Cash on delivery','cod',amounts.cod===true,providers.codVerification==='sms'?'Pay on delivery · SMS verification':providers.codVerification==='email'?'Pay on delivery · email verification':'Pay on delivery · verified customer account','Not available for this delivery address')
  ];
}
const methodLabels={card:'Card',upi:'UPI',netbanking:'Net banking',wallet:'Wallet',emi:'EMI',paylater:'Pay later',bank_transfer:'Bank transfer',cash:'Cash on delivery',google_pay:'Google Pay',apple_pay:'Apple Pay'};
const choiceLabels={card:'Card',upi:'UPI',gpay:'Google Pay',paytm:'Paytm',cod:'Cash on delivery'};
const gatewayLabels={stripe:'Stripe',razorpay:'Razorpay',cod:'COD'};
export function paymentLabel(order){
  const captured=order.paymentDetails;
  if(captured?.type){
    const app=methodLabels[captured.app]|| (captured.app==='paytm'?'Paytm':null);
    const type=methodLabels[captured.type]||'Online payment';
    return (app&&app!==type?app+' · ':'')+type+(captured.network?' · '+captured.network.toUpperCase():'');
  }
  if(order.method==='cod')return 'Cash on delivery';
  if(['paid','refunded'].includes(order.payment))return order.method==='stripe'?'Card':'Online payment (method not recorded)';
  return (choiceLabels[order.paymentChoice]|| (order.method==='stripe'?'Card':order.method==='razorpay'?'Online payment':'Payment'))+' (selected)';
}
export const gatewayLabel=order=>gatewayLabels[order.method]||'—';
export const paymentReference=order=>order.razorpayPayment||order.stripeIntent||null;
