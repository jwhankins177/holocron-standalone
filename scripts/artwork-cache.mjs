import {copyFile, mkdir, readFile, readdir, rename, rm, writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';

function isWebp(bytes) {
  return bytes.length >= 12 && bytes.toString('ascii',0,4)==='RIFF' && bytes.toString('ascii',8,12)==='WEBP' && bytes.readUInt32LE(4)+8===bytes.length;
}

/** Reuse complete converted images; never publish partial writes. */
export async function materializeArtwork({hash,outputDir,cacheDir,convert}){
  if(!/^[a-f0-9]{64}$/.test(hash))throw Error('Invalid artwork hash');
  await mkdir(cacheDir,{recursive:true});
  await mkdir(outputDir,{recursive:true});
  const filename=hash+'.webp', cached=join(cacheDir,filename), destination=join(outputDir,filename);
  let bytes;
  try { bytes=await readFile(cached); } catch(error){if(error.code!=='ENOENT')throw error;}
  const hit=!!bytes&&isWebp(bytes);
  if(!hit){
    bytes=await convert();
    if(!Buffer.isBuffer(bytes)||!isWebp(bytes))throw Error('Invalid converted WebP: '+filename);
    const temp=cached+'.'+randomUUID()+'.part';
    try {await writeFile(temp,bytes);await rename(temp,cached);}
    finally {await rm(temp,{force:true});}
  }
  await copyFile(cached,destination);
  return hit;
}

/** Check the shared layer against every catalog/battle reference. */
export function validateArtworkIndex(names,hashes=[]){
  if(!Array.isArray(names)||names.some(name=>typeof name!=='string'||!/^[a-f0-9]{64}\.webp$/.test(name))||new Set(names).size!==names.length)throw Error('Invalid artwork index');
  const present=new Set(names);
  const missing=[...hashes].filter(hash=>!present.has(hash+'.webp'));
  if(missing.length)throw Error('Missing '+missing.length+' artwork files: '+missing.slice(0,5).join(', '));
  return [...names].sort();
}
export async function assertArtworkComplete(dir,hashes){
  const names=(await readdir(dir,{withFileTypes:true})).filter(e=>e.isFile()&&/^[a-f0-9]{64}\.webp$/.test(e.name)).map(e=>e.name);
  return validateArtworkIndex(names,hashes);
}
