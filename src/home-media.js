// Local campaign assets are shipped with the app; live admin/product media takes priority.
export const homeMedia={
  hero:'/images/home/hero.webp',
  duo:'/images/home/duo.webp',
  facewash:'/images/home/facewash.webp',
  sunscreen:'/images/home/suncare.webp',
  editorial:'/images/home/skin-editorial.webp',
  placeholder:'/images/solveraderma-logo.webp'
};
export const isLegacyMedia=src=>!src||/\/images\/(journal|collection)\.jpg(?:\?|$)/i.test(src);
export function productHomeFallback(item){
  const title=(item?.title||'').toLowerCase();
  if(/combo|duo|bundle/.test(title)&&/solvera|skin/.test(title))return homeMedia.duo;
  if(/solvera/.test(title)&&/sunscreen|aquagel|spf/.test(title))return homeMedia.sunscreen;
  if(/solvera/.test(title)&&/face\s*wash|cleanser/.test(title))return homeMedia.facewash;
  return homeMedia.placeholder;
}
export function categoryHomeFallback(name){
  if(/face\s*wash|cleanser|cleansing/i.test(name))return homeMedia.facewash;
  if(/sun|spf/i.test(name))return homeMedia.sunscreen;
  if(/skin|combo|collection|routine/i.test(name))return homeMedia.duo;
  return homeMedia.placeholder;
}
