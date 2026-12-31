// All monetary input to calculations is in integer paise; coins are integers.
export const rewardDefaults=Object.freeze({enabled:true,coinsPer100:10,coinValue:1,minBalance:500,minOrder:0,welcomeEnabled:true,welcomeCoins:50});
export const rewardRules=raw=>({...rewardDefaults,...(raw||{})});
export const earnedCoins=(netPaise,rate)=>Math.floor(Math.max(0,netPaise)*rate/10000);
export function redemptionLimit(balance,netPaise,rules){
  if(!rules.enabled||balance<rules.minBalance||netPaise<rules.minOrder*100)return 0;
  // Preserve a positive merchandise payable amount for the existing payment gateways.
  return Math.max(0,Math.min(balance,Math.floor((netPaise-100)/(rules.coinValue*100))));
}
export function rewardState(order){
  const plan=order.rewards;
  if(!plan)return {earned:0,redeemed:0,delta:0};
  const inactive=order.fulfillment==='cancelled'||order.returns==='received'||['cancelled','expired','refunded'].includes(order.payment);
  const redeemed=inactive?0:plan.redeemed;
  const earned=!inactive&&order.payment==='paid'?earnedCoins(order.amounts.subtotal-order.amounts.discount,plan.coinsPer100):0;
  return {earned,redeemed,delta:earned-redeemed};
}
