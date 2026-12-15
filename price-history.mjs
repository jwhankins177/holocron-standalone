import {mkdir,readdir,readFile,writeFile,rename,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {gzipSync,gunzipSync} from 'node:zlib';
import {randomUUID} from 'node:crypto';

const dayFile=/^\d{4}-\d{2}-\d{2}\.json\.gz$/;
const cardId=/^[A-Z0-9]+_[A-Z0-9-]+$/;
const validId=id=>typeof id==='string'&&id.length<=80&&cardId.test(id);
const validPrice=p=>typeof p==='number'&&Number.isFinite(p)&&p>=0&&p<=1000000;
const fail=message=>Object.assign(Error(message),{status:400});
const cents=p=>validPrice(p)?Math.round(p*100):null;
const date=s=>typeof s==='string'&&Number.isFinite(Date.parse(s));
export function compactPriceSnapshot(snapshot){
 if(snapshot?.source!=='TCGCSV'||!date(snapshot.sourceUpdatedAt)||!date(snapshot.fetchedAt)||!snapshot.values||typeof snapshot.values!=='object')return null;
 const values=Object.create(null);
 for(const [id,p] of Object.entries(snapshot.values)){
  if(!validId(id)||!p||typeof p!=='object')continue;
  const n=cents(p.normal),f=cents(p.foil);
  if(n!==null||f!==null)values[id]=[n,f];
 }
 if(!Object.keys(values).length)return null;
 return {source:'TCGCSV',sourceUpdatedAt:new Date(snapshot.sourceUpdatedAt).toISOString(),fetchedAt:new Date(snapshot.fetchedAt).toISOString(),catalogCount:Number.isSafeInteger(snapshot.catalogCount)?snapshot.catalogCount:0,values};
}
export function validateHistoryRequest(input){
 if(!input||!Array.isArray(input.rows)||input.rows.length>30000)throw fail('Invalid collection history request.');
 const grouped=new Map();
 for(const r of input.rows){
  if(!r||!validId(r.id)||typeof r.foil!=='boolean'||!Number.isSafeInteger(r.count)||r.count<1||r.count>100000)throw fail('Invalid collection row.');
  const key=r.id+':'+Number(r.foil),old=grouped.get(key);
  const count=(old?.count||0)+r.count;
  if(count>100000)throw fail('Excessive count for one printing.');
  grouped.set(key,{id:r.id,foil:r.foil,count});
 }
 const selected=input.selected??null;
 if(selected!==null&&(!selected||!validId(selected.id)||typeof selected.foil!=='boolean'))throw fail('Invalid selected printing.');
 return {rows:[...grouped.values()],selected};
}
function quote(snapshot,row){
 const v=snapshot.values?.[row.id]?.[row.foil?1:0];
 return Number.isSafeInteger(v)&&v>=0&&v<=100000000?v:null;
}
export function priceHistoryReport(snapshots,input,skipped=0){
 const {rows,selected}=validateHistoryRequest(input),ordered=[...snapshots].filter(s=>s?.source==='TCGCSV'&&date(s.sourceUpdatedAt)&&s.values&&typeof s.values==='object').sort((a,b)=>Date.parse(a.sourceUpdatedAt)-Date.parse(b.sourceUpdatedAt));
 const total=rows.reduce((n,r)=>n+r.count,0);
 const points=ordered.map(s=>{
  let value=0,priced=0;
  for(const r of rows){const p=quote(s,r);if(p!==null){value+=p*r.count;priced+=r.count}}
  return {date:s.sourceUpdatedAt,fetchedAt:s.fetchedAt,value:value/100,priced,total,selected:selected===null?null:(quote(s,selected)===null?null:quote(s,selected)/100)};
 });
 const first=ordered[0],last=ordered.at(-1);
 const movers=first&&last&&first!==last?rows.flatMap(r=>{
  const a=quote(first,r),b=quote(last,r);if(a===null||b===null)return [];
  return [{id:r.id,foil:r.foil,count:r.count,first:a/100,last:b/100,change:(b-a)/100,totalChange:(b-a)*r.count/100}];
 }).sort((a,b)=>Math.abs(b.totalChange)-Math.abs(a.totalChange)||a.id.localeCompare(b.id)).slice(0,30):[];
 const duplicates=last?rows.filter(r=>r.count>1).flatMap(r=>{const p=quote(last,r);return p===null?[]:[{id:r.id,foil:r.foil,count:r.count,unitPrice:p/100,extraValue:p*(r.count-1)/100}]}).sort((a,b)=>b.extraValue-a.extraValue||a.id.localeCompare(b.id)).slice(0,30):[];
 return {source:'TCGCSV',basis:'current-basket',generatedAt:new Date().toISOString(),points,movers,duplicates,skipped,retentionDays:180};
}
/** One compact actual source-day snapshot; bounded storage, independent of workspace quantities. */
export function createPriceHistory(directory,{retentionDays=180}={}){
 let queue=Promise.resolve();
 async function files(){
  if(!directory)return [];
  try{return (await readdir(directory)).filter(n=>dayFile.test(n)).sort()}catch(e){if(e.code==='ENOENT')return [];throw e}
 }
 async function read(name){return JSON.parse(gunzipSync(await readFile(join(directory,name)),{maxOutputLength:16*1024*1024}).toString('utf8'))}
 async function archive(snapshot){
  if(!directory)return;
  const compact=compactPriceSnapshot(snapshot);if(!compact)return;
  await mkdir(directory,{recursive:true,mode:0o700});
  const name=compact.sourceUpdatedAt.slice(0,10)+'.json.gz',path=join(directory,name);
  try{const old=await read(name);if(date(old.sourceUpdatedAt)&&Date.parse(old.sourceUpdatedAt)>=Date.parse(compact.sourceUpdatedAt))return}catch(e){if(e.code!=='ENOENT')console.warn('Replacing unreadable daily price history snapshot.')}
  const temporary=path+'.'+randomUUID()+'.tmp';
  try{await writeFile(temporary,gzipSync(JSON.stringify(compact)),{mode:0o600});await rename(temporary,path)}
  finally{await rm(temporary,{force:true}).catch(()=>{})}
  const names=await files();
  for(const stale of names.slice(0,Math.max(0,names.length-retentionDays)))await rm(join(directory,stale),{force:true});
 }
 return {
  archive(snapshot){const task=queue.then(()=>archive(snapshot));queue=task.catch(()=>{});return task},
  async report(input){
   validateHistoryRequest(input);await queue;
   const snapshots=[];let skipped=0;
   for(const name of (await files()).slice(-retentionDays)){
    try{const s=await read(name);if(s.source!=='TCGCSV'||!date(s.sourceUpdatedAt)||!s.values)throw Error('Invalid snapshot');snapshots.push(s)}catch{skipped++}
   }
   return priceHistoryReport(snapshots,input,skipped);
  }
 };
}
