import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {materializeArtwork,assertArtworkComplete} from '../scripts/artwork-cache.mjs';

const hash='a'.repeat(64),other='b'.repeat(64);
const webp=Buffer.from('524946460400000057454250','hex');
test('converted artwork is reused on a new build; changed URL hash converts only new art',async()=>{
 const root=await mkdtemp(join(tmpdir(),'holocron-artwork-'));
 try{
  const cacheDir=join(root,'cache'),first=join(root,'first'),second=join(root,'second');
  let conversions=0;
  const convert=async()=>{conversions++;return webp;};
  assert.equal(await materializeArtwork({hash,cacheDir,outputDir:first,convert}),false);
  assert.equal(await materializeArtwork({hash,cacheDir,outputDir:second,convert}),true);
  assert.equal(await materializeArtwork({hash:other,cacheDir,outputDir:second,convert}),false);
  assert.equal(conversions,2);
  assert.deepEqual(await readFile(join(second,hash+'.webp')),webp);
  await assertArtworkComplete(second,[hash,other]);
  await assert.rejects(assertArtworkComplete(first,[hash,other]),/Missing 1 artwork/);
  await writeFile(join(cacheDir,hash+'.webp'),Buffer.from('truncated'));
  assert.equal(await materializeArtwork({hash,cacheDir,outputDir:second,convert}),false);
  assert.equal(conversions,3);
 }finally{await rm(root,{recursive:true,force:true});}
});
test('invalid converter output is rejected before publication',async()=>{
 const root=await mkdtemp(join(tmpdir(),'holocron-artwork-'));
 try{
  await assert.rejects(materializeArtwork({hash,cacheDir:join(root,'cache'),outputDir:join(root,'out'),convert:async()=>Buffer.from('invalid')}),/Invalid converted WebP/);
  await assert.rejects(assertArtworkComplete(join(root,'out'),[hash]),/Missing 1 artwork/);
 }finally{await rm(root,{recursive:true,force:true});}
});
