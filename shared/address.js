// Shared pure address helpers used by checkout and the location lookup.
export const emptyAddress={name:'',house:'',street:'',landmark:'',postal:'',city:'',region:'',phone:'',instructions:'',point:null};
export const indiaStates=['Andaman and Nicobar Islands','Andhra Pradesh','Arunachal Pradesh','Assam','Bihar','Chandigarh','Chhattisgarh','Dadra and Nagar Haveli and Daman and Diu','Delhi','Goa','Gujarat','Haryana','Himachal Pradesh','Jammu and Kashmir','Jharkhand','Karnataka','Kerala','Ladakh','Lakshadweep','Madhya Pradesh','Maharashtra','Manipur','Meghalaya','Mizoram','Nagaland','Odisha','Puducherry','Punjab','Rajasthan','Sikkim','Tamil Nadu','Telangana','Tripura','Uttar Pradesh','Uttarakhand','West Bengal'];
export function phoneInput(value=''){
  const number=String(value||'').replace(/[ ()-]/g,'');
  if(/^[6-9]\d{9}$/.test(number))return '+91'+number;
  if(/^91[6-9]\d{9}$/.test(number))return '+'+number;
  return number;
}
export const phonePattern='(?:\\+91[6-9]\\d{9}|\\+(?!91)[1-9]\\d{7,14}|[6-9]\\d{9}|91[6-9]\\d{9})';
export const newAddress=user=>({...emptyAddress,name:user?.name||'',phone:phoneInput(user?.phone)||'+91'});
export function checkoutAddressReady(value){
  const limits={name:80,house:80,street:180,city:80,region:80};
  return Boolean(value&&Object.entries(limits).every(([key,max])=>typeof value[key]==='string'&&value[key].trim().length>0&&value[key].trim().length<=max)&&/^[1-9]\d{5}$/.test(String(value.postal||'').trim())&&/^\+[1-9]\d{7,14}$/.test(phoneInput(value.phone))&&(!phoneInput(value.phone).startsWith('+91')||/^\+91[6-9]\d{9}$/.test(phoneInput(value.phone))));
}
export function stateName(value){
  const original=String(value||'').trim(),key=original.toLowerCase().replace(/[^a-z]/g,'');
  const aliases={newdelhi:'Delhi',nationalcapitalterritoryofdelhi:'Delhi',nctofdelhi:'Delhi',orissa:'Odisha',pondicherry:'Puducherry',uttaranchal:'Uttarakhand',damananddiu:'Dadra and Nagar Haveli and Daman and Diu',dadraandnagarhaveli:'Dadra and Nagar Haveli and Daman and Diu'};
  return aliases[key]||indiaStates.find(state=>state.toLowerCase().replace(/[^a-z]/g,'')===key)||original;
}
export function initialAddress(user){
  const entry=(user?.addresses||[]).at(-1);
  const value=entry?{...emptyAddress,...entry,phone:phoneInput(entry.phone)||'+91',region:stateName(entry.region)}:newAddress(user);
  const usable=Boolean(entry&&checkoutAddressReady(value));
  return {id:usable?entry.id:'',value,save:!usable};
}
export function mergeLookup(value,found,point){
  const updates=Object.fromEntries(['house','street','city','region','postal'].filter(key=>typeof found?.[key]==='string'&&found[key].trim()).map(key=>[key,found[key].trim()]));
  return {...value,city:'',region:'',postal:'',...updates,region:stateName(updates.region),point};
}
export function sameAddress(entry,address){
  return Object.keys(address).every(key=>{
    if(key==='point')return (entry.point?.lat??null)===(address.point?.lat??null)&&(entry.point?.lng??null)===(address.point?.lng??null);
    return (entry[key]||'')===(address[key]||'');
  });
}
