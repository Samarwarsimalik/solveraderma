import test from 'node:test';
import assert from 'node:assert/strict';
import {csvRecords} from '../server/csv.js';
import {csvPostEntry,skinConcernEntries,mediaReferenceChecks} from '../server/catalog.js';
import {catalogCsv} from '../server/catalog-export.js';
test('article CSV parses HTML, tags, featured images, metadata and publication',()=>{
 const row={title:'Daily skincare',category:'Skin',author:'Team',status:'published',excerpt:'A concise guide.',description:'<h2>Routine</h2><p>Enjoy your routine.</p><script>alert(1)</script>',image_url:'https://example.com/photo.jpg',image_alt:'A product',tags:'["concern: Dryness","Routine"]',seo_title:'Daily guide',meta_description:'A guide.'};
 const post=csvPostEntry(row);
 assert.equal(post.slug,'daily-skincare');assert.equal(post.status,'published');assert.equal(post.featured.src,row.image_url);assert.equal(post.tags.length,2);assert(!post.body.includes('<script'));assert.equal(post.seo.title,'Daily guide');
 const [record]=csvRecords(catalogCsv([post],true),'posts');
 assert.equal(csvPostEntry(record).title,row.title);
});
test('blog CSV defaults to draft; publication requires image; schedule must be future',()=>{
 const row={title:'Draft article',category:'Care',author:'Team',excerpt:'Excerpt',body:'<p>Body</p>'};
 assert.equal(csvPostEntry(row).status,'draft');
 assert.throws(()=>csvPostEntry({...row,status:'published'}),/featured image/);
 assert.throws(()=>csvPostEntry({...row,status:'scheduled',publish_at:'2000-01-01',image_url:'https://example.com/a.jpg'}),/future/);
 assert.throws(()=>csvRecords('title,category\nA,B','posts'),/author/);
});
test('skin concerns validate unique names and retain media references',()=>{
 assert.deepEqual(skinConcernEntries([{name:'Acne',tag:'concern: Acne',image:null}]),[{name:'Acne',tag:'concern: Acne',image:null}]);
 assert.throws(()=>skinConcernEntries([{name:'Acne',tag:'a'},{name:'acne',tag:'b'}]),/unique/);
 const ref=mediaReferenceChecks('123456789012345678901234').find(x=>x.label==='store settings or banners');
 assert(ref.query.$or.some(x=>x['skinConcerns.image.src']));
});
