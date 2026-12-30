import mongoose from 'mongoose';
import {createHash} from 'node:crypto';
import {Media} from './models.js';
import {uploadCloud,cloudBytes,deliveryUrl,destroyCloud} from './cloudinary.js';

export const digest=data=>createHash('sha256').update(data).digest('hex');
export const cloudMediaId=(id,data,kind='media')=>`solveraderma/${kind}/${id}-${digest(data).slice(0,16)}`;
export async function createCloudMedia({data,mime,owner,...fields},{id=new mongoose.Types.ObjectId(),kind='media'}={}){
  const cloud=await uploadCloud(data,mime,cloudMediaId(id,data,kind),{privateAsset:Boolean(owner)});
  return Media.create({_id:id,mime,bytes:data.length,owner,...fields,cloud});
}
export async function mediaBytes(item){
  if(item.cloud?.publicId)return cloudBytes(item.cloud);
  if(Buffer.isBuffer(item.data))return item.data;
  if(item.data?.buffer)return Buffer.from(item.data.buffer);
  throw Object.assign(new Error('Media not found.'),{status:404});
}
export async function serveMedia(item,res){
  if(item.cloud?.publicId&&!item.owner){
    // Keep existing /media/ IDs and deliver public images using Cloudinary CDN.
    return res.set('Cache-Control','public, max-age=300').redirect(302,deliveryUrl(item.cloud));
  }
  return res.type(item.mime).send(await mediaBytes(item));
}
export async function cleanupCloud(item){
  if(item.cloud?.publicId)try{await destroyCloud(item.cloud);}catch{console.warn('Cloudinary cleanup pending for media '+item._id);}
}
