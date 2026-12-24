// Shared pure address helpers used by checkout and the location lookup.
export const emptyAddress={name:'',house:'',street:'',landmark:'',postal:'',city:'',region:'',phone:'',instructions:'',point:null};
export const newAddress=user=>({...emptyAddress,name:user?.name||'',phone:user?.phone||''});
export function initialAddress(user){
  const entry=(user?.addresses||[]).at(-1);
  return {id:entry?.id||'',value:entry?{...emptyAddress,...entry}:newAddress(user),save:!entry};
}
export function mergeLookup(value,found,point){
  const updates=Object.fromEntries(['house','street','city','region','postal'].filter(key=>typeof found?.[key]==='string'&&found[key].trim()).map(key=>[key,found[key].trim()]));
  return {...value,city:'',region:'',postal:'',...updates,point};
}
export function sameAddress(entry,address){
  return Object.keys(address).every(key=>{
    if(key==='point')return (entry.point?.lat??null)===(address.point?.lat??null)&&(entry.point?.lng??null)===(address.point?.lng??null);
    return (entry[key]||'')===(address[key]||'');
  });
}
