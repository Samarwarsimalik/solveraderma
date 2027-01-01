const categories=['Cleanser','Moisturizer','Sun protection','Serum'];
const tags=['all','oily','dry','combination','normal','unsure','shine','hydration','basic','spots','texture','lines','pores','breakouts'];
export function validateCatalog(list){
 if(!Array.isArray(list)||list.length>250)throw Error('Catalog must contain at most 250 items.');
 const ids=new Set();
 return list.map(p=>{
  if(!p||typeof p!=='object'||! /^[a-z0-9-]{1,80}$/.test(p.id)||ids.has(p.id))throw Error('Every product needs a unique lowercase ID.');
  ids.add(p.id);
  if(typeof p.name!=='string'||!p.name.trim()||p.name.length>180||!categories.includes(p.category)||!Array.isArray(p.tags)||!p.tags.length||p.tags.some(t=>!tags.includes(t))||typeof p.description!=='string'||p.description.length>800)throw Error('Invalid product fields: '+p.id);
  if(typeof p.active!=='boolean'||typeof p.reviewed!=='boolean'||typeof p.exfoliating!=='boolean'||typeof p.sensitiveSuitable!=='boolean'||typeof p.inStock!=='boolean')throw Error('Product safety and availability flags required: '+p.id);
  if(p.url!==null&&p.url!==''&&(typeof p.url!=='string'||!/^https:\/\//i.test(p.url)||!URL.canParse(p.url)))throw Error('Product URL must use HTTPS.');
  if(p.price!=null&&(!Number.isFinite(p.price)||p.price<0||p.price>1000000))throw Error('Invalid price.');
  if(!Array.isArray(p.ingredients)||p.ingredients.length>100||p.ingredients.some(x=>typeof x!=='string'||!x.trim()||x.length>120))throw Error('Ingredients must be an array of names.');
  if(p.image!=null&&p.image!==''&&(typeof p.image!=='string'||!URL.canParse(p.image)||!p.image.startsWith('https://')))throw Error('Image URL must use HTTPS.');
  if(p.storeListed&&(!p.url||new URL(p.url).origin!=='https://solveraderma.com'||!new URL(p.url).pathname.startsWith('/shop/')))throw Error('Store-listed items need a SolveraDerma product link.');
  if(p.reviewed&&(!p.url||!p.ingredients.length))throw Error('Reviewed products require a store URL and ingredient list.');
  return {storeListed:p.storeListed===true,image:p.image||null,id:p.id,name:p.name.trim(),category:p.category,tags:[...new Set(p.tags)],description:p.description,active:p.active,reviewed:p.reviewed,exfoliating:p.exfoliating,sensitiveSuitable:p.sensitiveSuitable,inStock:p.inStock,url:p.url||null,price:p.price??null,ingredients:p.ingredients,placeholder:!!p.placeholder,step:{Cleanser:'Cleanse',Moisturizer:'Moisturize','Sun protection':'Morning · sun protection',Serum:'Optional care'}[p.category]};
 });
}
