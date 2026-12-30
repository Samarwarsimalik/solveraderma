import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {cloudConfig,uploadCloud,privateDownloadUrl,deliveryUrl,cloudBytes,destroyCloud} from '../server/cloudinary.js';

const config={cloud:'mycloud',key:'test-key',secret:'test-secret'};
const data=Buffer.from('image bytes');
const id='solveraderma/media/0123456789abcdef01234567-0123456789abcdef';
const response=(type='upload')=>({public_id:id,resource_type:'image',type,format:'jpg',version:123,asset_id:'asset123'});
test('missing credentials fail closed',()=>assert.throws(()=>cloudConfig({}),{status:503}));
test('upload uses a server-authenticated multipart request and returns metadata only',async()=>{
  const meta=await uploadCloud(data,'image/jpeg',id,{config,fetcher:async(url,opts)=>{
    assert.equal(url,'https://api.cloudinary.com/v1_1/mycloud/image/upload');
    assert.equal(opts.headers.Authorization,'Basic '+Buffer.from('test-key:test-secret').toString('base64'));
    assert.equal(opts.body.get('overwrite'),'false');
    assert.equal(opts.body.get('type'),'upload');
    assert.deepEqual(Buffer.from(await opts.body.get('file').arrayBuffer()),data);
    return Response.json(response());
  }});
  assert.equal(meta.url,'https://res.cloudinary.com/mycloud/image/upload/v123/'+id+'.jpg');
  assert.ok(!('data' in meta));
});
test('private assets use authenticated delivery and short-lived signed server download',async()=>{
  const meta=await uploadCloud(data,'image/jpeg',id,{privateAsset:true,config,fetcher:async(url,opts)=>{
    assert.equal(opts.body.get('type'),'authenticated');
    return Response.json(response('authenticated'));
  }});
  const url=new URL(privateDownloadUrl(meta,config,1000));
  assert.equal(url.searchParams.get('expires_at'),'1120');
  const expected=createHash('sha256').update('expires_at=1120&format=jpg&public_id='+id+'&timestamp=1000&type=authenticated'+config.secret).digest('hex');
  assert.equal(url.searchParams.get('signature'),expected);
  assert.equal(url.searchParams.get('api_key'),config.key);
  assert.deepEqual(await cloudBytes(meta,{config,fetcher:async(url)=>{assert.match(url,/api\.cloudinary\.com/);return new Response(data);}}),data);
});
test('upload failure and unexpected metadata are rejected',async()=>{
  await assert.rejects(uploadCloud(data,'image/jpeg',id,{config,fetcher:async()=>new Response('',{status:500})}),{status:502});
  await assert.rejects(uploadCloud(data,'image/jpeg',id,{privateAsset:true,config,fetcher:async()=>Response.json(response())}),{status:502});
  assert.throws(()=>deliveryUrl({cloud:'other'},config),{status:502});
});
test('destroy uses only the stored asset identifier',async()=>{
  const meta=await uploadCloud(data,'image/jpeg',id,{config,fetcher:async()=>Response.json(response())});
  await destroyCloud(meta,{config,fetcher:async(url,opts)=>{
    assert.match(url,/image\/destroy$/);
    assert.equal(opts.body.get('public_id'),id);
    assert.equal(opts.body.get('invalidate'),'true');
    return Response.json({result:'ok'});
  }});
});
