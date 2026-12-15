const SWU_API='https://api.swuapi.com',SWU_STATS='https://swustats.net/TCGEngine/APIs';
const fail=(message,status=502)=>Object.assign(Error(message),{status});
const safeText=(x,max=200)=>typeof x==='string'?x.trim().slice(0,max):'';
const validId=id=>typeof id==='string'&&/^[a-zA-Z0-9-]{1,80}$/.test(id);
const safeCardId=id=>typeof id==='string'&&/^[A-Z0-9]+_[A-Z0-9-]{1,60}$/.test(id);
const date=x=>typeof x==='string'&&Number.isFinite(Date.parse(x))?new Date(x).toISOString().slice(0,10):null;
const count=x=>Number.isSafeInteger(x)&&x>0?x:null;
const meleeUrl=x=>{try{const u=new URL(x);return u.protocol==='https:'&&['melee.gg','www.melee.gg'].includes(u.hostname)?u.href:null}catch{return null}};
export function normalizeEvent(raw,provider){
 const id=String(provider==='SWU API'?raw?.uuid??raw?.melee_id??'':raw?.id??'');
 const name=safeText(raw?.display_name||raw?.name),when=date(raw?.date);
 if(!validId(id)||!name||!when)return null;
 return {id,provider,name,date:when,tier:safeText(raw.tier,40)||null,format:safeText(raw.format,40)||null,playerCount:count(raw.player_count),url:meleeUrl(raw.melee_url)};
}
export function normalizeProviderDeck(raw,event){
 const id=String(raw?.uuid??raw?.melee_id??raw?.id??'');
 if(!validId(id))return null;
 const leader=raw?.leader_collector_number,base=raw?.canonical_base_collector_number;
 const entries=Array.isArray(raw?.decklist)?raw.decklist:[];
 if(entries.length>500)return null;
 const main=[],sideboard=[];let invalid=0,explicitSections=false;
 for(const r of entries){
  if(!safeCardId(r?.id)||!Number.isSafeInteger(r.count)||r.count<1||r.count>100){invalid++;continue}
  if(r.id===leader||r.id===base)continue;
  const section=safeText(r.section||r.zone,30).toLowerCase();
  if(section)explicitSections=true;
  if(section==='sideboard'||section==='side')sideboard.push({id:r.id,count:r.count});
  else if(!section||['deck','main','main deck','maindeck'].includes(section))main.push({id:r.id,count:r.count});
  else invalid++;
 }
 const deck=safeCardId(leader)&&safeCardId(base)&&main.length&&!invalid?{uid:'meta-'+id,name:safeText(raw.archetype_name)||event.name,author:'SWU API',leader,base,deck:main,sideboard,notes:'Tournament list from '+event.name+'. Provider may not separate sideboard; review before importing.'}:null;
 const placement=count(raw.placement)||count(raw.rank);
 return {id,eventId:event.id,eventName:event.name,date:event.date,format:event.format,source:'SWU API',url:event.url,archetype:safeText(raw.archetype_name)||[safeText(raw.leader_name),safeText(raw.base_name)].filter(Boolean).join(' / ')||'Unknown archetype',placement,deck,sectionKnown:explicitSections,invalidRows:invalid};
}
export function createMetaService({fetchImpl=globalThis.fetch,apiKey=process.env.HOLOCRON_SWUAPI_KEY||'',ttl=30*60*1000}={}){
 const cache=new Map(),pending=new Map(),provider=apiKey?'SWU API':'SWU Stats';
 const load=async(key,work)=>{
  const old=cache.get(key);if(old&&Date.now()-old.at<ttl)return {...old.value,stale:false};
  if(pending.has(key))return pending.get(key);
  const job=(async()=>{try{const value=await work();cache.set(key,{value,at:Date.now()});while(cache.size>25)cache.delete(cache.keys().next().value);return {...value,stale:false}}catch(e){if(old)return {...old.value,stale:true,warning:'Provider unavailable; showing last successful result.'};throw e}})().finally(()=>pending.delete(key));
  pending.set(key,job);return job;
 };
 async function request(path){
  const url=(apiKey?SWU_API:SWU_STATS)+path;
  let res;try{res=await fetchImpl(url,{headers:{Accept:'application/json','User-Agent':'Holocron/0.3.0',...(apiKey?{Authorization:'Bearer '+apiKey}:{})},redirect:'error',signal:AbortSignal.timeout(20000)})}catch{throw fail('Tournament provider is unavailable.')}
  if(!res.ok)throw fail('Tournament provider returned HTTP '+res.status+(res.status===401||res.status===403?'; verify the authorized API key.':'.'));
  let data;try{data=await res.json()}catch{throw fail('Tournament provider returned invalid JSON.')}
  if(!data||typeof data!=='object'||data.success===false)throw fail('Tournament provider returned an invalid response.');
  return data;
 }
 async function recent(){
  return load('recent',async()=>{
   const data=await request(apiKey?'/tournaments?format=Premier&status=completed&official=true&limit=25':'/GetMeleeTournaments.php?limit=25&format=json');
   if(!Array.isArray(data.tournaments))throw fail('Tournament list is incomplete.');
   const events=[...new Map(data.tournaments.map(r=>normalizeEvent(r,provider)).filter(Boolean).map(e=>[e.id,e])).values()].sort((a,b)=>b.date.localeCompare(a.date)).slice(0,25);
   return {provider,decklistAccess:!!apiKey,fetchedAt:new Date().toISOString(),events};
  });
 }
 async function detail(id){
  if(!validId(id))throw fail('Invalid tournament ID.',400);
  return load('event:'+id,async()=>{
   const data=await request(apiKey?'/tournaments/'+encodeURIComponent(id)+'/decklists':'/GetMeleeTournament.php?id='+encodeURIComponent(id));
   const event=normalizeEvent(data.tournament,provider);
   if(!event)throw fail('Tournament details were incomplete.');
   const rows=apiKey?data.decklists:data.decks;
   if(!Array.isArray(rows))throw fail('Tournament records were incomplete.');
   const records=apiKey?[...new Map(rows.map(r=>normalizeProviderDeck(r,event)).filter(Boolean).map(r=>[r.id,r])).values()]:[];
   const standings=apiKey?[]:rows.filter(r=>count(r.rank)).slice(0,100).map(r=>({rank:r.rank,matchRecord:safeText(r.standings?.match_record,40)||null}));
   return {provider,decklistAccess:!!apiKey,fetchedAt:new Date().toISOString(),event,records,standings,reportedCount:rows.length};
  });
 }
 return {recent,detail};
}
