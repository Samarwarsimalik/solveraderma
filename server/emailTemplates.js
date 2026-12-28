import {developerName,whatsappUrl} from '../shared/branding.js';

export const escapeHtml=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const e=escapeHtml;
const para=value=>'<p style="margin:0 0 18px;line-height:1.7;white-space:normal;">'+e(value).replace(/\r?\n/g,'<br>')+'</p>';
const money=value=>Number.isFinite(value)?new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR'}).format(value/100):'';
const origin=()=>new URL(process.env.APP_ORIGIN||'http://localhost:4000').origin;
function url(path){
  try{const u=new URL(path,origin());return ['http:','https:'].includes(u.protocol)&&!u.username&&!u.password?u.href:'';}catch{return '';}
}
const internal=(path)=>url(path);
const link=(label,href,color='#214940')=>'<a href="'+e(href)+'" style="color:'+color+';text-decoration:underline;">'+e(label)+'</a>';
const button=(label,path)=>'<table role="presentation" cellspacing="0" cellpadding="0" style="margin:24px 0;"><tr><td bgcolor="#214940" style="border-radius:8px;"><a href="'+e(internal(path))+'" style="display:inline-block;padding:13px 22px;color:#ffffff;font-weight:bold;text-decoration:none;">'+e(label)+'</a></td></tr></table>';
const photo=(source,title)=>{const href=source?.src?url(source.src):'';return href?'<img src="'+e(href)+'" width="64" height="64" alt="'+e(title)+'" style="display:block;border:0;border-radius:8px;object-fit:cover;">':'';};
const events={
  order_confirmed:['Order confirmed','Thank you for shopping with SolveraDerma. Your order has been confirmed.'],
  order_received_payment_pending:['Order received','We have received your order. Payment is still pending.'],
  order_processing:['Order processing','We are preparing your order.'],
  order_shipped:['Your order has shipped','Your order is on its way.'],
  order_delivered:['Order delivered','Your order has been marked delivered. Thank you for choosing SolveraDerma.'],
  order_cancelled:['Order cancelled','Your order has been cancelled.'],
  payment_received:['Payment received','We have received your payment.'],
  payment_received_contact_support:['Payment received — contact support','Your payment was received after checkout expired. Please contact support.'],
  cancellation_requested:['Cancellation requested','We have received your cancellation request.'],
  cancellation_declined:['Cancellation declined','Your cancellation request has been declined.'],
  return_requested:['Return requested','We have received your return request.'],
  approve_return:['Return approved','Your return request has been approved.'],
  reject_return:['Return rejected','Your return request has been rejected.'],
  return_received:['Return received','We have received your returned items.'],
  refund_requested:['Refund requested','Your refund request is being processed.'],
  refund_pending:['Refund pending','Your refund is pending.'],
  refund_confirmed:['Refund confirmed','Your refund has been confirmed.'],
  refund_failed:['Refund update','Your refund could not be completed. Please contact support.'],
  checkout_expired:['Checkout expired','Your checkout has expired.'],
  checkout_cancelled:['Checkout cancelled','Your checkout was cancelled.']
};
function orderBody(data){
  const [heading,message]=events[data.event]||['Order update','There is an update to your order.'];
  const lines=(data.lines||[]).map(row=>'<tr><td style="padding:10px 8px;border-bottom:1px solid #d8ddd6;">'+photo(row.image,row.title)+'</td><td style="padding:10px 8px;border-bottom:1px solid #d8ddd6;">'+e(row.title)+'<br><small>'+e(row.option||'Standard')+' · Qty '+e(row.quantity)+'</small></td><td align="right" style="padding:10px 8px;border-bottom:1px solid #d8ddd6;">'+e(money(row.price*row.quantity))+'</td></tr>').join('');
  const amounts=data.amounts||{};
  const totals=[['Subtotal',amounts.subtotal],['Discount',Number.isFinite(amounts.discount)?-amounts.discount:undefined],['Shipping',amounts.shipping],['Tax',amounts.tax],['Order total',amounts.total]].filter(([,v])=>Number.isFinite(v)).map(([label,v])=>'<tr><td colspan="2" align="right" style="padding:6px;">'+e(label)+'</td><td align="right" style="padding:6px;">'+e(money(v))+'</td></tr>').join('');
  const delivery=data.delivery?para('Expected delivery: '+data.delivery+' (estimated).'):'';
  const tracking=data.event==='order_shipped'&&data.tracking?para('Courier: '+data.tracking.carrier+'\nTracking number: '+data.tracking.number)+(data.tracking.url&&url(data.tracking.url)?link('Track shipment',url(data.tracking.url)):''):'';
  return {heading,body:para(message)+para('Order #'+data.ref)+delivery+tracking+(lines?'<table width="100%" cellspacing="0" cellpadding="0" style="font-size:14px;">'+lines+totals+'</table>':'')+button('View order','/account/orders/'+encodeURIComponent(data.id))};
}
export function renderEmail(subject,text,template='general',data={}){
  let heading=subject,body=para(text);
  if(template==='otp'&&/^\d{6}$/.test(data.code)){
    heading=data.purpose||subject;
    body=para('Use this one-time verification code to continue.')+'<table role="presentation" width="100%" cellpadding="20" cellspacing="0" bgcolor="#e5f1e9" style="border-radius:10px;"><tr><td align="center" style="font-size:34px;font-weight:bold;letter-spacing:8px;color:#214940;">'+e(data.code)+'</td></tr></table>'+para('This code expires in 10 minutes. Never share it. If you did not request this code, you can ignore this email.');
  }else if(template==='order'&&data.id){({heading,body}=orderBody(data));}
  else if(template==='welcome'||subject==='Welcome to SolveraDerma'){
    heading='Welcome to SolveraDerma';body=para('Your account is ready. Discover skincare products and build your everyday routine.')+button('My account','/account');
  }else if(template==='product'&&data.slug){
    heading='New at SolveraDerma';body=photo(data.image,data.title)+para(data.title)+(Number.isFinite(data.price)?para('From '+money(data.price)):'')+button('Shop now','/shop/'+encodeURIComponent(data.slug))+para('You are receiving this because you opted into product announcements.')+link('Manage email preferences',internal('/account/notifications'));
  }else if(template==='consultation'){
    heading=subject;body=para(text)+button('View consultation','/consultation'+(data.id?'?booking='+encodeURIComponent(data.id):''));
  }else if(template==='support_reply'){
    heading='Reply from SolveraDerma support';body=para('Hello '+data.name+',')+para(data.message)+para('Your inquiry reference: #'+data.ref)+para('Thank you for contacting us.');
  }else if(template==='support_inquiry'){
    heading='New contact inquiry';body=para(text)+button('Open support inbox','/admin/inquiries');
  }
  const nav=(label,path,color)=>link(label,internal(path),color);
  return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head><body style="margin:0;background:#f6f4ef;color:#222e2d;font-family:Arial,sans-serif;"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" bgcolor="#f6f4ef"><tr><td align="center" style="padding:16px 8px;"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:620px;background:#fffefa;border:1px solid #d8ddd6;">'+
    '<tr><td align="center" bgcolor="#214940" style="padding:10px;color:#fffefa;font-size:12px;">Advance Skincare Solution</td></tr>'+
    '<tr><td align="center" style="padding:25px 12px 18px;"><a href="'+e(origin())+'" style="text-decoration:none;font-size:30px;font-weight:800;color:#222e2d;">Solvera<span style="color:#3b8f79;">Derma</span></a><br><span style="color:#527666;font-size:12px;letter-spacing:1px;">Advance Skincare Solution</span></td></tr>'+
    '<tr><td align="center" style="padding:12px;border-top:1px solid #e8ece6;border-bottom:1px solid #d8ddd6;font-size:13px;">'+nav('Home','/')+' &nbsp; '+nav('Shop all','/shop')+' &nbsp; '+nav('Journal','/journal')+' &nbsp; '+nav('Contact','/help')+'</td></tr>'+
    '<tr><td style="padding:28px 22px;font-size:15px;line-height:1.6;"><h1 style="font-family:Georgia,serif;font-size:27px;line-height:1.2;color:#214940;margin:0 0 20px;">'+e(heading)+'</h1>'+body+'</td></tr>'+
    '<tr><td bgcolor="#18372f" style="padding:25px 22px;color:#f9f5e9;"><strong style="font-size:21px;">Solvera<span style="color:#91d6bc;">Derma</span></strong><br><small style="color:#c6e6dc;">Advance Skincare Solution</small><p style="line-height:1.6;font-size:13px;">Discover skincare products and build your everyday routine.</p><p style="font-size:13px;line-height:2;">'+nav('Shop','/shop','#f9f5e9')+' &nbsp; '+nav('Track order','/account/orders','#f9f5e9')+' &nbsp; '+nav('Contact','/help','#f9f5e9')+'<br>'+nav('Privacy','/privacy','#f9f5e9')+' &nbsp; '+nav('Terms','/terms','#f9f5e9')+' &nbsp; '+nav('Email preferences','/account/notifications','#f9f5e9')+'</p><div style="border-top:1px solid #55786a;padding-top:15px;font-size:12px;">© '+new Date().getFullYear()+' SolveraDerma<br>Developed by '+link(developerName,whatsappUrl,'#91d6bc')+'</div></td></tr></table></td></tr></table></body></html>';
}
