import {readFile,writeFile,mkdir,rename,rm} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {dirname,join} from 'node:path';
import {homedir} from 'node:os';
import {setTimeout as delay} from 'node:timers/promises';
import {createPriceHistory} from './price-history.mjs';

const defaultCatalog=fileURLToPath(new URL('./public/catalog.json',import.meta.url));
const defaultCache=process.env.HOLOCRON_PRICE_CACHE||join(homedir(),'.holocron','card-prices.json');
const failure=(message,status=502)=>Object.assign(Error(message),{status});
const normalizedNumber=value=>String(value??'').split('/')[0].trim().toUpperCase().replace(/^0+(?=\d)/,'');
const normalizedName=value=>String(value??'').normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]/g,'');
const amount=value=>typeof value==='number'&&Number.isFinite(value)&&value>=0?value:null;
const validId=id=>typeof id==='string'&&/^[A-Z0-9]+_[A-Z0-9-]+$/.test(id)&&id.length<=80;
const validDate=value=>typeof value==='string'&&Number.isFinite(Date.parse(value));
const hasPrice=value=>value.normal!==null||value.foil!==null;
const emptySnapshot=()=>({source:'TCGCSV',sourceUpdatedAt:null,fetchedAt:null,matched:0,priced:0,catalogCount:0,values:{}});

// Match exact set + collector number + title. Never fall back to a different
// printing, or choose arbitrarily between multiple products.
export function matchGroups(sets,groups){
 const result=[];
 for(const set of sets){
  const candidates=groups.filter(group=>Number.isSafeInteger(group.groupId)&&group.groupId>0&&
   (normalizedName(group.name)===normalizedName(set.name)||normalizedName(group.abbreviation)===normalizedName(set.code)));
  if(candidates.length===1)result.push({code:set.code,groupId:candidates[0].groupId});
 }
 // A group shared by multiple catalog set codes is ambiguous.
 return result.filter(entry=>result.filter(other=>other.groupId===entry.groupId).length===1);
}
function titleMatches(card,product){
 const name=normalizedName(product.name);
 const title=normalizedName(card.name+' '+(card.subtitle||''));
 if(!title)return false;
 if(name===title)return true;
 const variant=normalizedName(card.variant);
 return variant&&variant!=='normal'&&name===title+variant;
}
export function matchGroup(cards,products,prices,sourceUpdatedAt,fetchedAt){
 const productByNumber=new Map(),priceById=new Map(),values={};
 for(const product of products){
  if(!Number.isSafeInteger(product.productId)||product.productId<=0||!Array.isArray(product.extendedData))continue;
  const number=normalizedNumber(product.extendedData.find(field=>field.name==='Number'||field.displayName==='Card Number')?.value);
  if(!number)continue;
  if(!productByNumber.has(number))productByNumber.set(number,[]);
  productByNumber.get(number).push(product);
 }
 for(const price of prices){
  if(!Number.isSafeInteger(price.productId)||typeof price.subTypeName!=='string')continue;
  if(!priceById.has(price.productId))priceById.set(price.productId,[]);
  priceById.get(price.productId).push(price);
 }
 for(const card of cards){
  if(!validId(card.id))continue;
  const candidates=(productByNumber.get(normalizedNumber(card.number))||[]).filter(product=>titleMatches(card,product));
  if(candidates.length!==1)continue;
  const product=candidates[0];
  const reported=(priceById.get(product.productId)||[]).map(price=>({
   finish:price.subTypeName,amount:amount(price.marketPrice),asOf:sourceUpdatedAt.slice(0,10),
   low:amount(price.lowPrice),mid:amount(price.midPrice),high:amount(price.highPrice),
  }));
  const exact=finish=>{
   const matches=reported.filter(row=>row.finish.trim().toLowerCase()===finish);
   return matches.length===1?matches[0].amount:null;
  };
  values[card.id]={id:card.id,fetchedAt,normal:card.foilOnly?null:exact('normal'),foil:exact('foil'),reported,
   productUrl:'https://www.tcgplayer.com/product/'+product.productId};
 }
 // Two different catalog printings must not silently share one provider product.
 const used=new Map();
 for(const value of Object.values(values))used.set(value.productUrl,(used.get(value.productUrl)||0)+1);
 for(const [id,value] of Object.entries(values))if(used.get(value.productUrl)>1)delete values[id];
 return values;
}

export function createCardValueService({catalogPath=defaultCatalog,cachePath=defaultCache,fetchImpl=globalThis.fetch,requestDelay=100,checkInterval=60000,historyStore=createPriceHistory(cachePath?cachePath+'.history':null)}={}){
 let snapshot=emptySnapshot(),loading,job,lastAttempt=0,error=null,progress='';
 async function load(){
  if(!loading)loading=(async()=>{
   if(!cachePath)return;
   try{
    const saved=JSON.parse(await readFile(cachePath,'utf8'));
    if(saved.source==='TCGCSV'&&validDate(saved.sourceUpdatedAt)&&validDate(saved.fetchedAt)&&saved.values&&typeof saved.values==='object'&&!Array.isArray(saved.values))snapshot=saved;
   }catch(err){if(err.code!=='ENOENT')console.warn('Card price cache could not be loaded; a refresh can rebuild it.')}
   if(snapshot.sourceUpdatedAt)await historyStore.archive(snapshot).catch(()=>console.warn('Could not archive current price snapshot.'));
  })();
  await loading;
 }
 async function get(path,asText=false){
  if(requestDelay>0)await delay(requestDelay);
  let response;
  try{response=await fetchImpl('https://tcgcsv.com'+path,{headers:{'User-Agent':'Holocron/0.1.16'},signal:AbortSignal.timeout(30000)})}
  catch{throw failure('Could not reach TCGCSV. Previous prices are preserved.')}
  if(!response.ok)throw failure('TCGCSV returned HTTP '+response.status+'. Previous prices are preserved.');
  if(asText)return (await response.text()).trim();
  let data;
  try{data=await response.json()}catch{throw failure('TCGCSV returned invalid JSON.')}
  if(data?.success!==true||!Array.isArray(data.results)||(typeof data.totalItems==='number'&&data.totalItems!==data.results.length))throw failure('TCGCSV returned an incomplete response.');
  return data.results;
 }
 async function rebuild(){
  progress='Checking for a new daily price snapshot…';
  const timestamp=await get('/last-updated.txt',true);
  if(!validDate(timestamp))throw failure('TCGCSV returned an invalid snapshot timestamp.');
  const sourceUpdatedAt=new Date(timestamp).toISOString();
  if(snapshot.sourceUpdatedAt&&Date.parse(sourceUpdatedAt)<=Date.parse(snapshot.sourceUpdatedAt)){
   progress='Price database is already current.';return;
  }
  const catalog=JSON.parse(await readFile(catalogPath,'utf8'));
  if(!Array.isArray(catalog.cards)||!Array.isArray(catalog.sets))throw failure('Card catalog is unavailable.');
  const groups=await get('/tcgplayer/79/groups');
  const mappings=matchGroups(catalog.sets,groups);
  if(!mappings.length)throw failure('No SWU sets could be matched to TCGCSV.');
  const fetchedAt=new Date().toISOString(),values={};
  for(const [index,mapping] of mappings.entries()){
   progress='Downloading SWU set '+(index+1)+' of '+mappings.length+'…';
   const base='/tcgplayer/79/'+mapping.groupId;
   const products=await get(base+'/products'),prices=await get(base+'/prices');
   Object.assign(values,matchGroup(catalog.cards.filter(card=>card.set===mapping.code),products,prices,sourceUpdatedAt,fetchedAt));
  }
  const matched=Object.keys(values).length,priced=Object.values(values).filter(hasPrice).length;
  if(!priced||snapshot.priced&&priced<snapshot.priced*.7)throw failure('New snapshot has unexpectedly low price coverage. Previous prices are preserved.');
  const next={source:'TCGCSV',sourceUpdatedAt,fetchedAt,matched,priced,catalogCount:catalog.cards.length,values};
  if(cachePath){
   const temporary=cachePath+'.tmp';
   await mkdir(dirname(cachePath),{recursive:true});
   try{await writeFile(temporary,JSON.stringify(next),{mode:0o600});await rename(temporary,cachePath)}
   catch(err){await rm(temporary,{force:true}).catch(()=>{});throw err}
  }
  snapshot=next;
  await historyStore.archive(next).catch(()=>console.warn('Price snapshot saved, but history archive failed.'));
  progress='Price database refreshed.';
 }
 const state=(includeValues=true)=>{
  const {values,...meta}=snapshot;
  return {...meta,refreshing:!!job,error,progress,...(includeValues?{values}:{})};
 };
 async function start(){
  await load();
  if(!job&&(!lastAttempt||Date.now()-lastAttempt>=checkInterval)){
   lastAttempt=Date.now();error=null;
   job=rebuild().catch(err=>{error=err.status?err.message:'Unable to save or build the price database. Previous prices are preserved.';progress='Refresh failed.'}).finally(()=>{job=undefined});
  }
  return state(false);
 }
 const lookup=async id=>{
  if(!validId(id))throw failure('Invalid card ID.',400);
  await load();
  return snapshot.values[id]||{id,fetchedAt:snapshot.fetchedAt||new Date().toISOString(),normal:null,foil:null,reported:[]};
 };
 lookup.status=async(includeValues=true)=>{await load();return state(includeValues)};
 lookup.refresh=start;
 lookup.history=async input=>{await load();return historyStore.report(input)};
 lookup.waitForIdle=async()=>{await job;return state()};
 return lookup;
}
