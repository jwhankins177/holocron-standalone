import {createContext,useContext,useEffect,useMemo,useRef,useState} from 'react';
import type {Card,Owned} from './model';
import {collectionValue} from './collection-value';

export type CardValue={id:string;fetchedAt:string;normal:number|null;foil:number|null;reported:{finish:string;amount:number|null;asOf:string|null}[];productUrl?:string};
type ValueMap=Record<string,CardValue>;
type PriceSnapshot={source:'TCGCSV';sourceUpdatedAt:string|null;fetchedAt:string|null;matched:number;priced:number;catalogCount:number;values:ValueMap;refreshing:boolean;error:string|null;progress:string};
type PriceMeta=Omit<PriceSnapshot,'values'>;
const snapshotKey='__snapshot__';
const Context=createContext<{enabled:boolean;values:ValueMap;busy:boolean;hasSnapshot:boolean;check:(id:string)=>void}>({enabled:false,values:{},busy:false,hasSnapshot:false,check:()=>{}});
export const CardValueProvider=Context.Provider;
export const formatMoney=(value:number|null|undefined)=>value==null?'Unavailable':new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(value);

function database():Promise<IDBDatabase>{
 return new Promise((resolve,reject)=>{
  const request=indexedDB.open('holocron-card-values',1);
  request.onupgradeneeded=()=>request.result.createObjectStore('prices',{keyPath:'id'});
  request.onsuccess=()=>resolve(request.result);
  request.onerror=()=>reject(request.error||Error('Card values could not be stored on this device.'));
 });
}
async function load():Promise<{values:ValueMap;meta:PriceMeta|null}>{
 const db=await database();
 return new Promise((resolve,reject)=>{
  const tx=db.transaction('prices','readonly'),request=tx.objectStore('prices').getAll();
  tx.oncomplete=()=>{db.close();try{
   const records=request.result as (CardValue|{id:string;snapshot:PriceSnapshot})[];
   const saved=records.find(row=>row.id===snapshotKey);
   if(saved&&'snapshot' in saved){const {values,...meta}=validateSnapshot(saved.snapshot);resolve({values,meta});return}
   const values:ValueMap={};for(const row of records){try{values[row.id]=validate(row,row.id)}catch{}}
   resolve({values,meta:null});
  }catch(error){reject(error)}};
  tx.onabort=()=>{db.close();reject(tx.error||Error('Saved card values could not be read.'))};
 });
}
async function saveSnapshot(snapshot:PriceSnapshot){
 const db=await database();
 return new Promise<void>((resolve,reject)=>{
  const tx=db.transaction('prices','readwrite'),store=tx.objectStore('prices');
  store.clear();store.put({id:snapshotKey,snapshot:{...snapshot,refreshing:false,error:null,progress:''}});
  tx.oncomplete=()=>{db.close();resolve()};
  tx.onabort=()=>{db.close();reject(tx.error||Error('Card values could not be saved.'))};
 });
}
async function clearSaved(){
 const db=await database();
 return new Promise<void>((resolve,reject)=>{
  const tx=db.transaction('prices','readwrite');tx.objectStore('prices').clear();
  tx.oncomplete=()=>{db.close();resolve()};
  tx.onabort=()=>{db.close();reject(tx.error||Error('Card values could not be cleared.'))};
 });
}
function validate(value:unknown,id:string):CardValue{
 if(!value||typeof value!=='object')throw Error('The server returned an invalid card value.');
 const v=value as CardValue;
 const validPrice=(price:unknown)=>price===null||typeof price==='number'&&Number.isFinite(price)&&price>=0;
 if(v.id!==id||typeof v.fetchedAt!=='string'||!Number.isFinite(Date.parse(v.fetchedAt))||
  !validPrice(v.normal)||!validPrice(v.foil)||!Array.isArray(v.reported)||
  v.reported.some(price=>!price||typeof price.finish!=='string'||!validPrice(price.amount)||!(price.asOf===null||typeof price.asOf==='string'))||
  v.productUrl!==undefined&&!/^https:\/\/www\.tcgplayer\.com\/product\/\d+$/.test(v.productUrl))throw Error('The server returned an invalid card value.');
 return v;
}
function validateSnapshot(value:unknown):PriceSnapshot{
 if(!value||typeof value!=='object')throw Error('Invalid price database.');
 const v=value as PriceSnapshot;
 if(v.source!=='TCGCSV'||(v.sourceUpdatedAt!==null&&!Number.isFinite(Date.parse(v.sourceUpdatedAt)))||
  (v.fetchedAt!==null&&!Number.isFinite(Date.parse(v.fetchedAt)))||!v.values||typeof v.values!=='object'||Array.isArray(v.values)||
  ![v.matched,v.priced,v.catalogCount].every(n=>Number.isSafeInteger(n)&&n>=0)||
  typeof v.refreshing!=='boolean'||typeof v.progress!=='string'||!(v.error===null||typeof v.error==='string'))throw Error('Invalid price database.');
 const values=Object.fromEntries(Object.entries(v.values).map(([id,price])=>[id,validate(price,id)]));
 return {...v,values};
}
export function useCardValues(enabled:boolean,collection:Owned[],byId:ReadonlyMap<string,Card>,token:string){
 const [values,setValues]=useState<ValueMap>({}),[meta,setMeta]=useState<PriceMeta|null>(null),[message,setMessage]=useState(''),[busy,setBusy]=useState(false),[cacheReady,setCacheReady]=useState(false);
 const inFlight=useRef(false);
 useEffect(()=>{void load().then(saved=>{setValues(saved.values);setMeta(saved.meta)}).catch(error=>setMessage(error instanceof Error?error.message:'Saved card values could not be read.')).finally(()=>setCacheReady(true))},[]);
 async function request(path:string,method='GET'){
  const response=await fetch('./api/card-values'+path,{method,cache:'no-store',headers:{'X-Holocron-Request':'1',...(token?{Authorization:'Bearer '+token}:{})},signal:AbortSignal.timeout(30000)});
  if(!response.ok){let detail:{message?:string}={};try{detail=await response.json()}catch{}throw Error(detail.message||(response.status===401?'Sign in to refresh card prices.':`Card price request failed (HTTP ${response.status}).`))}
  return response.json();
 }
 async function adopt(snapshot:PriceSnapshot){
  if(!snapshot.sourceUpdatedAt)return;
  const {values:next,...nextMeta}=snapshot;
  setValues(next);setMeta(nextMeta);
  try{await saveSnapshot(snapshot)}catch{setMessage('Prices loaded, but offline storage is unavailable on this device.')}
 }
 useEffect(()=>{
  if(!enabled||!cacheReady||inFlight.current||(!token&&location.protocol==='https:'))return;
  let cancelled=false;
  inFlight.current=true;setBusy(true);
  void request('').then(raw=>{if(!cancelled)return adopt(validateSnapshot(raw))}).catch(()=>{/* Offline or signed out: retain saved prices. */}).finally(()=>{inFlight.current=false;setBusy(false)});
  return ()=>{cancelled=true};
 },[enabled,cacheReady,token]);
 async function refresh(){
  if(inFlight.current||!cacheReady)return;
  inFlight.current=true;setBusy(true);setMessage('Checking for a new price database…');
  try{
   let status=await request('/refresh','POST') as PriceMeta;
   while(status.refreshing){
    setMessage(status.progress||'Refreshing prices…');
    await new Promise(resolve=>setTimeout(resolve,2000));
    status=await request('?status=1') as PriceMeta;
   }
   const snapshot=validateSnapshot(await request(''));
   if(snapshot.sourceUpdatedAt)await adopt(snapshot);
   setMessage(status.error||snapshot.error||snapshot.progress||(snapshot.sourceUpdatedAt?'Price database is current.':'No price database is available yet.'));
  }catch(error){setMessage(error instanceof Error?error.message:'Card values could not be refreshed.')}
  finally{inFlight.current=false;setBusy(false)}
 }
 const check=(_id:string)=>{void refresh()};
 const clear=async()=>{if(inFlight.current)return;inFlight.current=true;setBusy(true);try{await clearSaved();setValues({});setMeta(null);setMessage('Offline price cache cleared. Refresh to download the shared database again.')}catch(error){setMessage(error instanceof Error?error.message:'Card values could not be cleared.')}finally{inFlight.current=false;setBusy(false)}};
 const totals=useMemo(()=>collectionValue(collection,values),[collection,values]);
 const highest=useMemo(()=>[...new Set(collection.map(row=>row.id))].filter(id=>byId.has(id)&&values[id]).map(id=>{
  const rows=collection.filter(row=>row.id===id),price=values[id];let max=0,total=0;
  for(const row of rows){const p=price[row.foil?'foil':'normal'];if(p!==null){max=Math.max(max,p);total+=p*row.count}}
  return {id,card:byId.get(id)!,price:max,total};
 }).filter(row=>row.price>0).sort((a,b)=>b.price-a.price).slice(0,5),[collection,values,byId]);
 return {values,message,busy:busy||!cacheReady,refresh,check,clear,totals,enabled,meta,hasSnapshot:!!meta?.sourceUpdatedAt,highest};
}
export function CardValueLabel({card}:{card:Card}){
 const {enabled,values,busy,check,hasSnapshot}=useContext(Context);
 if(!enabled)return null;
 const value=values[card.id];
 if(!value&&hasSnapshot)return <span className="card-value-label">Value unavailable</span>;
 if(!value)return <button type="button" className="card-value-label" disabled={busy} onClick={()=>check(card.id)}>Load price database</button>;
 return <span className="card-value-label">{value.reported.length
  ?value.reported.map(price=>`${price.finish}: ${formatMoney(price.amount)}${price.asOf?' ('+price.asOf+')':''}`).join(' · ')
  :'Value unavailable'}{value.productUrl&&<> · <a href={value.productUrl} target="_blank" rel="noreferrer">TCGplayer</a></>}</span>;
}
export function ValueSummary({amount,missing}:{amount:number;missing:number}){
 return <span>Estimated collection value: <strong>{formatMoney(amount)}</strong>{missing>0&&` · ${missing.toLocaleString()} copies without a matching price`}</span>;
}
