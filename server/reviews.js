import {mediaBytes} from './media-storage.js';
import {reviewPhotoPattern,decodeReviewPhoto,saveReviewPhoto} from './review-media.js';
import {About,Testimonial,Review,Product,Order,Media,productPublic} from './models.js';
import {signed,permit,current} from './accounts.js';
import {fail,id,text,optional,integer,image,rate,list} from './core.js';
const admin=permit('admin');
export const aboutDefault={heading:'About SolveraDerma',story:'SolveraDerma — Advance Skincare Solution. Explore skincare products and build a routine that works for you.',mission:'Make skincare information and products accessible.',vision:'Help customers make informed choices about their skincare.',values:'Customer care, transparency and thoughtful skincare.',photo:null};
export const deliveredQuery=(user,product)=>({user,fulfillment:'delivered',payment:'paid',lines:{$elemMatch:{product:String(product)}}});
const status=v=>{if(!['pending','published','hidden'].includes(v))fail(400,'Invalid review status.');return v;};
const publicReview=r=>({_id:r._id,name:r.name,title:r.title,description:r.description,rating:r.rating,createdAt:r.createdAt,reply:r.reply,photos:r.photos||[],avatar:r.showAvatar?'/review-avatar/'+r._id:null});
async function photo(value){
  const img=image(value);
  if(img&&(!/^\/media\/[a-f0-9]{24}$/i.test(img.src)||!await Media.exists({_id:id(img.src.slice(7)),owner:null,mime:/^image\//})))fail(400,'Choose an image from the media library.');
  return img;
}
async function reviewPhotos(values,user,product){
  const previous=await Review.findOne({product,user},'photos').lean();
  const entries=list(values||[],'review photos',2).map(v=>{
    if(typeof v==='string'&&reviewPhotoPattern.test(v)&&previous?.photos?.includes(v))return v;
    return decodeReviewPhoto(v);
  });
  const photos=[];
  for(const entry of entries)photos.push(typeof entry==='string'?entry:await saveReviewPhoto(entry,user,product));
  return photos;
}
export function reviewRoutes(app){
  app.get('/api/about',async(req,res)=>{
    const [page,testimonials]=await Promise.all([About.findOne({key:'about'}).lean(),Testimonial.find({published:true}).sort({position:1,createdAt:-1}).lean()]);
    res.json({page:page||aboutDefault,testimonials});
  });
  app.get('/api/admin/about',signed,admin,async(req,res)=>res.json(await About.findOne({key:'about'}).lean()||aboutDefault));
  app.put('/api/admin/about',signed,admin,async(req,res)=>{
    const b=req.body||{},data={heading:text(b.heading,'Heading',120),story:text(b.story,'Story',10000),mission:optional(b.mission,'Mission',3000),vision:optional(b.vision,'Vision',3000),values:optional(b.values,'Values',3000),photo:await photo(b.photo)};
    res.json(await About.findOneAndUpdate({key:'about'},{$set:data},{upsert:true,returnDocument:'after'}));
  });
  app.get('/api/admin/testimonials',signed,admin,async(req,res)=>res.json(await Testimonial.find().sort({position:1,createdAt:-1}).lean()));
  app.put('/api/admin/testimonials/:id',signed,admin,async(req,res)=>{
    const b=req.body||{},data={name:text(b.name,'Customer name',100),title:optional(b.title,'Title',120),description:text(b.description,'Feedback',2500),rating:integer(b.rating,'Rating',1,5),photo:await photo(b.photo),published:b.published===true,position:integer(b.position??0,'Display order',0,10000)};
    const result=req.params.id==='new'?await Testimonial.create(data):await Testimonial.findByIdAndUpdate(id(req.params.id),{$set:data},{returnDocument:'after'});
    if(!result)fail(404,'Testimonial not found.');res.json(result);
  });
  app.delete('/api/admin/testimonials/:id',signed,admin,async(req,res)=>{await Testimonial.deleteOne({_id:id(req.params.id)});res.json({ok:true});});
  app.get('/api/products/:id/reviews',async(req,res)=>{
    const product=id(req.params.id);
    if(!await Product.exists({_id:product,...productPublic}))fail(404,'Product not found.');
    const user=await current(req),filter={product,status:'published'};
    const [rows,counts,mine,eligible]=await Promise.all([
      Review.find(filter).sort({createdAt:-1}).limit(100).lean(),Review.aggregate([{$match:filter},{$group:{_id:'$rating',count:{$sum:1}}}]),
      user?Review.findOne({product,user:user._id}).lean():null,user?Order.exists(deliveredQuery(user._id,product)):null
    ]);
    res.json({reviews:rows.map(publicReview),counts,mine:mine?{...publicReview(mine),status:mine.status,showAvatar:mine.showAvatar}:null,eligible:Boolean(eligible)});
  });
  app.put('/api/products/:id/reviews',signed,async(req,res)=>{
    const product=id(req.params.id),b=req.body||{};
    await rate('product-review:'+req.user._id,20,60);
    if(!await Product.exists({_id:product,...productPublic}))fail(404,'Product not found.');
    if(!await Order.exists(deliveredQuery(req.user._id,product)))fail(403,'Only customers with a paid, delivered purchase of this product can review it.');
    const data={name:text(req.user.name||'Customer','Name',100),title:optional(b.title,'Title',120),description:text(b.description,'Review',2500),rating:integer(b.rating,'Rating',1,5),photos:await reviewPhotos(b.photos,req.user._id,product),showAvatar:b.showAvatar===true,avatarPath:b.showAvatar===true?req.user.avatar||'':'',status:'pending'};
    await Review.findOneAndUpdate({product,user:req.user._id},{$set:data,$unset:{reply:1}},{upsert:true,returnDocument:'after'});
    res.json({ok:true});
  });
  app.delete('/api/products/:id/reviews',signed,async(req,res)=>{await Review.deleteOne({product:id(req.params.id),user:req.user._id});res.json({ok:true});});
  app.get('/review-avatar/:id',async(req,res)=>{
    const r=await Review.findById(id(req.params.id)).lean();
    if(!r?.showAvatar||!/^\/media\/[a-f0-9]{24}$/i.test(r.avatarPath||''))return res.sendStatus(404);
    if(r.status!=='published'){const u=await current(req);if(!u||String(u._id)!==String(r.user)&&u.role!=='admin')return res.sendStatus(404);}
    const m=await Media.findOne({_id:id(r.avatarPath.slice(7)),owner:r.user,mime:/^image\//}).select('+data');
    if(!m)return res.sendStatus(404);res.set('Cache-Control','no-store').type(m.mime).send(await mediaBytes(m));
  });
  app.get('/review-photo/:id',async(req,res)=>{
    const mediaId=id(req.params.id),path='/review-photo/'+mediaId;
    const m=await Media.findOne({_id:mediaId,name:'Review photo',owner:{$ne:null},mime:'image/jpeg'}).lean();
    if(!m)return res.sendStatus(404);
    const filter={photos:path,user:m.owner};
    if(!await Review.exists({...filter,status:'published'})){
      const u=await current(req);
      if(!u||(String(u._id)!==String(m.owner)&&u.role!=='admin')||!await Review.exists(filter))return res.sendStatus(404);
    }
    res.set('Cache-Control','private, no-store').type(m.mime).send(await mediaBytes(m));
  });
  app.get('/api/admin/reviews',signed,admin,async(req,res)=>{
    const rows=await Review.find().sort({updatedAt:-1}).limit(300).lean();
    const products=await Product.find({_id:{$in:rows.map(r=>r.product)}},'title').lean(),names=new Map(products.map(p=>[String(p._id),p.title]));
    res.json(rows.map(r=>({...publicReview(r),status:r.status,productTitle:names.get(String(r.product))||'Removed product'})));
  });
  app.patch('/api/admin/reviews/:id',signed,admin,async(req,res)=>{
    const r=await Review.findByIdAndUpdate(id(req.params.id),{$set:{status:status(req.body?.status),reply:optional(req.body?.reply,'Reply',2000)}},{returnDocument:'after'});
    if(!r)fail(404,'Review not found.');res.json({ok:true});
  });
  app.delete('/api/admin/reviews/:id',signed,admin,async(req,res)=>{await Review.deleteOne({_id:id(req.params.id)});res.json({ok:true});});
}
