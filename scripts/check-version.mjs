import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';

const base=process.env.PR_BASE_SHA;
if(!/^[a-f0-9]{40}$/.test(base||''))throw Error('PR_BASE_SHA must be the pull request base commit SHA.');

const previous=JSON.parse(execFileSync('git',['show',`${base}:package.json`],{encoding:'utf8'})).version;
const packageVersion=JSON.parse(readFileSync('package.json','utf8')).version;
const lock=JSON.parse(readFileSync('package-lock.json','utf8'));
const appSource=readFileSync('modern/lib/version.ts','utf8');
const appVersion=appSource.match(/export const APP_VERSION = '([^']+)';/)?.[1];

function parts(version){
 if(!/^\d+\.\d+\.\d+$/.test(version||''))throw Error(`Expected a major.minor.patch version, got ${version}.`);
 return version.split('.').map(Number);
}
const oldParts=parts(previous),newParts=parts(packageVersion);
if(!newParts.some((part,index)=>part>oldParts[index]&&newParts.slice(0,index).every((n,i)=>n===oldParts[i]))) {
 throw Error(`Every PR must raise the version above ${previous}; package.json is ${packageVersion}.`);
}
if(lock.version!==packageVersion||lock.packages?.['']?.version!==packageVersion||appVersion!==packageVersion){
 throw Error(`Version mismatch: package=${packageVersion}, lock=${lock.version}, lock root=${lock.packages?.['']?.version}, app=${appVersion}.`);
}
console.log(`Version updated: ${previous} → ${packageVersion}.`);
