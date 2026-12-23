import test from 'node:test';
import assert from 'node:assert/strict';
import {journalBannerEntry} from '../server/catalog.js';
import {settingsSections} from '../server/admin-metrics.js';

test('journal banner owns only its settings field and accepts the default state',()=>{
  assert.deepEqual(settingsSections['journal-banner'],['journalBanner']);
  assert.deepEqual(journalBannerEntry(null),{title:'',description:'',image:null});
  assert.deepEqual(journalBannerEntry({}),{title:'',description:'',image:null});
});
test('journal banner accepts uploaded media and keeps its accessible text',()=>{
  const image={src:'/media/0123456789abcdef01234567',alt:'Solvera skincare',caption:''};
  assert.deepEqual(journalBannerEntry({title:'Skincare guides',description:'Learn about daily routines.',image}),{title:'Skincare guides',description:'Learn about daily routines.',image});
});
test('journal banner rejects invalid dimensions-independent data, unsafe URLs, and oversized text',()=>{
  assert.throws(()=>journalBannerEntry({image:{src:'javascript:alert(1)'}}));
  assert.throws(()=>journalBannerEntry({title:'x'.repeat(101)}));
  assert.throws(()=>journalBannerEntry({description:'x'.repeat(501)}));
  assert.throws(()=>journalBannerEntry([]));
});
