import mongoose, { Schema } from 'mongoose';
import {rewardRules,rewardState} from '../shared/rewards.js';

const obj = Schema.Types.ObjectId;
const any = Schema.Types.Mixed;
const model = (name, definition, options = {}) => mongoose.model(name, new Schema(definition, { timestamps:true, ...options }));
export const User = model('User', {
  email:{ type:String, unique:true, required:true }, name:String, password:String, googleSub:{type:String,unique:true,sparse:true},
  verified:{ type:Boolean, default:false }, role:{ type:String, enum:['customer','admin','staff','editor'], default:'customer' },
  avatar:String, phone:String, phoneLogin:{type:String,unique:true,sparse:true}, dob:String, gender:String, marketing:{type:Boolean,default:false}, revision:{ type:Number, default:0 }, addresses:[any], wishlist:[obj], cart:[any], redeemedCoupons:{type:[String],default:[]}, rewardBalance:{type:Number,default:0}, welcomeCoinsPending:{type:Number,default:0}
});
export const OAuthAttempt=model('OAuthAttempt',{stateHash:{type:String,unique:true},verifier:String,nonce:String,user:obj,revision:Number,sessionHash:String,returnTo:String,expires:{type:Date,expires:0}});
export const Session = model('Session', { hash:{type:String,unique:true}, user:obj, revision:Number, expires:{type:Date,expires:0} });
export const Code = model('Code', { key:{type:String,unique:true}, digest:String, expires:{type:Date,expires:0}, cooldown:Date, attempts:Number, user:obj, payload:any });
export const Limit = model('Limit', { key:{type:String,unique:true}, uses:Number, expires:{type:Date,expires:0} });
export const Product = model('Product', {
  slug:{type:String,unique:true}, title:String, status:{type:String,index:true}, category:String, collection:String, tags:[String],
  publishAt:{type:Date,index:true}, announcedAt:Date, announcePending:Boolean, summary:String, body:String, images:[any], videos:[any], variants:[any], features:[String], specs:[any], faqs:[any], related:[obj],
  seo:any, returnsEligible:{type:Boolean,default:true}, version:{type:Number,default:0}
},{suppressReservedKeysWarning:true});
export const Post = model('Post', {
  slug:{type:String,unique:true}, title:String, status:{type:String,index:true}, category:String, tags:[String],
  body:String, excerpt:String, author:String, featured:any, publishAt:{type:Date,index:true}, related:[obj], seo:any
});
export const Media = model('Media', { mime:String, data:{type:Buffer,select:false}, cloud:{type:any}, bytes:Number, owner:obj, name:String, alt:String, caption:String });
export const Settings = model('Settings', {
  key:{type:String,unique:true}, categories:[String], collections:[String], taxBps:Number,
  categoryMedia:[any], collectionMedia:[any], skinConcerns:[any], banners:[any], promotion:any, journalBanner:any, social:any, policies:any, zones:[any], cod:Boolean, coupons:[any], couponClaimVersion:Number, returnDays:Number, rewards:any
});
const orderSchema = new Schema({
  user:{type:obj,index:true}, email:String, requestId:String, fingerprint:String, address:any, lines:[any], amounts:any, rewards:any, rewardApplied:Number, rewardEarned:Number, rewardRedeemed:Number,
  deliveryEstimate:any, razorpayLink:String, razorpayPayment:String, razorpayMode:String, method:String, paymentChoice:String,paymentDetails:any, payment:String, fulfillment:String, returns:String, refund:String, refundId:String, refundAttemptedAt:Date, refundAttempt:Number,
  refundUpdated:Date, codRefundSecret:{type:String,select:false},codRefundDestination:any,codManualLockedAt:Date,codPayoutKey:String,codPayoutSource:{type:String,select:false},codPayoutId:String,codPayoutStatus:String,codPayoutUtr:String,codPayoutCheckedAt:Date,codPayoutFinalAt:Date,stripeSession:String, stripeIntent:String, stripeAttemptedAt:Date,nextPaymentCheckAt:Date, expiresAt:Date, tracking:any, timeline:[any],
  cancellation:any, returnCase:any, deliveredAt:Date, paidAt:Date, stockReleased:Boolean, demo:Boolean
},{timestamps:true});
orderSchema.index({ user:1, requestId:1 },{unique:true});
orderSchema.index({stripeSession:1});
orderSchema.index({'amounts.coupon':1,user:1});
orderSchema.index({payment:1,expiresAt:1});
orderSchema.index({method:1,payment:1,nextPaymentCheckAt:1});
// Every reward transition is part of the same order/stock/payment transaction.
// The stored applied delta makes duplicate callbacks and retries idempotent.
orderSchema.pre('save',async function(){
  if(!this.rewards)return;
  const next=rewardState(this), previous=this.rewardApplied||0;
  const delta=next.delta-previous;
  if(delta){
    const session=this.$session();
    if(!session?.inTransaction())throw Error('Reward balance changes require an order transaction.');
    const filter={_id:this.user};
    if(this.isNew&&next.redeemed)filter.rewardBalance={$gte:next.redeemed};
    const updated=await User.updateOne(filter,{$inc:{rewardBalance:delta}},{session});
    if(!updated.matchedCount)throw Object.assign(Error('Your reward balance changed. Review the checkout total.'),{status:409});
  }
  this.rewardApplied=next.delta;this.rewardEarned=next.earned;this.rewardRedeemed=next.redeemed;
});
export const Order=mongoose.model('Order',orderSchema);
export const Outbox=model('Outbox',{ key:{type:String,unique:true}, to:String, subject:String, text:String, template:String, data:any, replyTo:String, inquiry:{type:obj,index:true}, marketing:Boolean, attempts:Number, nextAt:Date, leaseUntil:Date, sentAt:Date, simulated:Boolean, failed:Boolean });
export const Draft=model('Draft',{ user:obj, key:String, value:any, expires:{type:Date,expires:0} });
Draft.schema.index({user:1,key:1},{unique:true});
export const Audit=model('Audit',{actor:obj,type:String,entity:obj,detail:any});
export const Inquiry=model('Inquiry',{name:String,email:String,phone:String,message:String,status:{type:String,default:'new'}});
export const ConsultationSettings=model('ConsultationSettings',{key:{type:String,unique:true},fee:{type:Number,required:true},doctors:[any]});
export const Consultation=model('Consultation',{user:{type:obj,required:true,index:true},requestId:String,name:String,email:String,phone:String,date:String,slot:String,fee:Number,payment:{type:String,index:true},status:String,razorpayLink:String,razorpayPayment:String,paidAt:Date,expiresAt:Date,nextCheck:Date});
Consultation.schema.index({user:1,requestId:1},{unique:true});
Consultation.schema.index({payment:1,nextCheck:1});
export const About=model('About',{key:{type:String,unique:true},heading:String,story:String,mission:String,vision:String,values:String,photo:any});
export const Testimonial=model('Testimonial',{name:String,title:String,description:String,rating:Number,photo:any,published:Boolean,position:Number});
export const Review=model('Review',{product:{type:obj,index:true},user:obj,name:String,title:String,description:String,rating:Number,photos:[String],showAvatar:Boolean,avatarPath:String,status:{type:String,index:true},reply:String});
Review.schema.index({product:1,user:1},{unique:true});
// Integration state is isolated from products and orders; it tracks only this store's synced variants.
export const MetaCatalogItem=model('MetaCatalogItem',{catalog:String,business:String,retailerId:String,remoteId:String,fingerprint:String,syncedAt:Date,attemptAt:Date,retryAt:Date,attempts:Number,error:String});
MetaCatalogItem.schema.index({catalog:1,business:1,retailerId:1},{unique:true});
export const MetaCatalogState=model('MetaCatalogState',{catalog:String,business:String,lease:String,leaseUntil:Date,startedAt:Date,finishedAt:Date,forceAt:Date,stats:any,lastError:String});
MetaCatalogState.schema.index({catalog:1,business:1},{unique:true});
export const models=[Consultation,ConsultationSettings,MetaCatalogItem,MetaCatalogState,About,Testimonial,Review,Inquiry,User,OAuthAttempt,Session,Code,Limit,Product,Post,Media,Settings,Order,Outbox,Draft,Audit];

export const defaults = {
  key:'store', categories:['Lighting','Textiles','Tableware'], collections:['The everyday edit','Quiet essentials'],
  taxBps:0, zones:[], cod:false, coupons:[], returnDays:14
};
export async function getSettings(session) {
  const cfg=(await Settings.findOne({key:'store'}).session(session||null).lean()) || defaults;
  return {...cfg,rewards:rewardRules(cfg.rewards),social:{...(cfg.social||{}),whatsapp:cfg.social?.whatsapp||''}};
}
export const productPublic={status:'active'};
export const postPublic=()=>({
  $or:[{status:'published',publishAt:{$lte:new Date()}},{status:'scheduled',publishAt:{$lte:new Date()}}]
});
