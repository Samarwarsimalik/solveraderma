// Keep the same UTC calendar buckets on the server and in the dashboard.
export const calendarWindow=(now=new Date(),days=30)=>{
  const end=new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),now.getUTCDate()));
  const start=new Date(+end-(days-1)*86400000);
  return {start,days:Array.from({length:days},(_,i)=>new Date(+start+i*86400000).toISOString().slice(0,10))};
};
export function seriesForDays(days,paid,orders){
  const p=new Map(paid.map(r=>[r._id,r.gross]));
  const o=new Map(orders.map(r=>[r._id,r.count]));
  return days.map(date=>({date,gross:p.get(date)||0,orders:o.get(date)||0}));
}
export const settingsSections={
  categories:['categories','categoryMedia'],
  collections:['collections','collectionMedia'],
  'skin-concerns':['skinConcerns'],
  coupons:['coupons'],
  rewards:['rewards'],
  tax:['taxBps'],
  delivery:['zones','cod','returnDays'],
  banners:['banners'],
  promotion:['promotion'],
  'journal-banner':['journalBanner'],
  social:['social'],
  policies:['policies']
};
