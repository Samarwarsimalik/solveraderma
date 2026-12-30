import {createHash} from 'node:crypto';
import mongoose from 'mongoose';
import {Media} from './models.js';
import {createCloudMedia,mediaBytes,digest} from './media-storage.js';

export const reviewPhotoPattern=/^\/review-photo\/([a-f0-9]{24})$/i;
export function decodeReviewPhoto(value){
  if(typeof value!=='string'||value.length>180000||!/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(value))throw Object.assign(new Error('Choose up to two small JPEG photos.'),{status:400});
  const data=Buffer.from(value.split(',')[1],'base64');
  if(!data.subarray(0,3).equals(Buffer.from([255,216,255])))throw Object.assign(new Error('Choose up to two small JPEG photos.'),{status:400});
  return data;
}
export async function saveReviewPhoto(data,owner,product,{verify=false}={}){
  // The same review and photo can be retried without creating another asset.
  const key=createHash('sha256').update(String(owner)+':'+String(product)+':'+digest(data)).digest('hex').slice(0,24);
  const id=new mongoose.Types.ObjectId(key);
  let item=await Media.findById(id);
  if(!item){
    try{item=await createCloudMedia({data,mime:'image/jpeg',owner,name:'Review photo'},{id,kind:'reviews'});}
    catch(e){if(e.code!==11000)throw e;item=await Media.findById(id);}
  }
  if(!item?.cloud?.publicId||String(item.owner)!==String(owner)||item.name!=='Review photo')throw new Error('Review photo could not be saved.');
  if(verify&&digest(await mediaBytes(item))!==digest(data))throw new Error('Review photo verification failed.');
  return '/review-photo/'+key;
}
