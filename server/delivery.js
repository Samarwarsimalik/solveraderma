// Calendar days in the store's India timezone; saved as date-only ISO strings.
const day=86400000;
export function deliveryEstimate(amounts,at=new Date()){
  const min=amounts?.deliveryMinDays,max=amounts?.deliveryMaxDays;
  if(!Number.isInteger(min)||!Number.isInteger(max)||min<0||max<min)return null;
  const india=new Date(+new Date(at)+330*60000);
  const start=Date.UTC(india.getUTCFullYear(),india.getUTCMonth(),india.getUTCDate());
  return {from:new Date(start+day*min).toISOString().slice(0,10),to:new Date(start+day*max).toISOString().slice(0,10),minDays:min,maxDays:max,zone:amounts.zone};
}
export function orderSearch(query){
  const value=String(query??'').trim().replace(/^#/,'').toLowerCase();
  if(!value)return {};
  if(/^[a-f0-9]{24}$/.test(value))return {_id:value};
  if(/^[a-f0-9]{8}$/.test(value))return {$expr:{$regexMatch:{input:{$toString:'$_id'},regex:value+'$'}}};
  return null;
}
