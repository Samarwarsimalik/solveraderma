import test from 'node:test';
import assert from 'node:assert/strict';
import {mediaMetadata,mediaReferenceChecks,MEDIA_PAGE_SIZE} from '../server/catalog.js';

const key='0123456789abcdef01234567';
test('media list projection returns only safe metadata, never binary files or owners',()=>{
  const result=mediaMetadata({_id:key,name:'skin.png',mime:'image/png',bytes:42,alt:'Skin',data:Buffer.alloc(100),owner:'secret'});
  assert.equal(result.src,'/media/'+key);
  assert.equal(result.id,key);
  assert.equal(result.name,'skin.png');
  assert(!Object.hasOwn(result,'data'));
  assert(!Object.hasOwn(result,'owner'));
  assert.equal(MEDIA_PAGE_SIZE,60);
});
test('media reference checks cover product and journal images, settings, drafts and historical orders',()=>{
  const checks=mediaReferenceChecks(key);
  const find=(model,field)=>checks.find(c=>c.model.modelName===model).query.$or.find(q=>Object.hasOwn(q,field))[field];
  const ref=find('Product','images.src');
  assert(ref.test('/media/'+key));
  assert(ref.test('<img src="https://example.test/media/'+key+'">'));
  assert(!ref.test('/media/'+key+'a'));
  assert(find('Post','body').test('/media/'+key));
  assert(find('Settings','journalBanner.image.src').test('/media/'+key));
  assert(find('Order','lines.image.src').test('/media/'+key));
  assert(find('Draft','value.featured.src').test('/media/'+key));
  assert.throws(()=>mediaReferenceChecks('invalid'));
});
