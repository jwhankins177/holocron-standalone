import type {Card,Deck} from './model.ts';
import {parseDeck,deckWarnings} from './model.ts';
import {printingIdentity} from './printing-groups.ts';
export type Event={id:string;provider:string;name:string;date:string;tier:string|null;format:string|null;playerCount:number|null;url:string|null};
export type MetaRecord={id:string;eventId:string;eventName:string;date:string;format:string|null;source:string;url:string|null;archetype:string;placement:number|null;deck:Deck|null;sectionKnown:boolean;invalidRows:number};
export function safeSourceURL(raw:string|null){try{const u=new URL(raw||'');return u.protocol==='https:'&&!u.username&&!u.password?u.href:null}catch{return null}}
export function manualRecord(text:string,eventName:string,date:string,url:string,placement:string,format:string){
 if(!eventName.trim()||!(/^\d{4}-\d{2}-\d{2}$/.test(date))||!Number.isFinite(Date.parse(date)))throw Error('Enter the tournament name and event date.');
 const source=safeSourceURL(url);if(!source)throw Error('Enter a valid HTTPS source link.');
 const rank=placement.trim()?Number(placement):null;if(rank!==null&&(!Number.isSafeInteger(rank)||rank<1))throw Error('Placement must be a positive whole number.');
 const deck=parseDeck(text);
 const content=[deck.leader,deck.base,...deck.deck.map(r=>r.id+':'+r.count).sort(),'side',...deck.sideboard.map(r=>r.id+':'+r.count).sort()].join('|');
 const id='manual:'+source+'|'+date+'|'+content;
 return {id,eventId:'manual:'+source+'|'+date,eventName:eventName.trim().slice(0,200),date,format:format||null,source:'User-imported source',url:source,archetype:deck.name,placement:rank,deck,sectionKnown:true,invalidRows:0} as MetaRecord;
}
export function metaCoverage(records:readonly MetaRecord[],byId:ReadonlyMap<string,Card>,owned:ReadonlyMap<string,number>,legal:ReadonlySet<string>){
 const valid=[...new Map(records.map(r=>[r.id,r])).values()];
 const leaders=new Map<string,{name:string;count:number;top8:number;placements:number}>();
 const cards=new Map<string,{card:Card;decks:number;copies:number}>();
 let completeLists=0;
 const ranked=valid.map(r=>{
  const deck=r.deck;let missing:number|null=null,unknown=0,issues:string[]=[];
  if(deck){
   const demand=new Map<string,number>(),used=new Set<string>();
   for(const x of [{id:deck.leader,count:1},{id:deck.base,count:1},...deck.deck,...deck.sideboard]){
    const c=byId.get(x.id);if(!c){unknown+=x.count;continue}
    const k=printingIdentity(c);demand.set(k,(demand.get(k)||0)+x.count);
   }
   issues=[...deckWarnings(deck,new Map(byId)),...[deck.leader,deck.base,...deck.deck.map(x=>x.id),...deck.sideboard.map(x=>x.id)].filter(id=>!legal.has(id)).map(id=>'Not in current Premier snapshot: '+id)];
   const mainCount=deck.deck.reduce((n,x)=>n+x.count,0);
   if(!unknown&&mainCount>=50&&(r.sectionKnown||mainCount===50)){
    completeLists++;
    missing=[...demand].reduce((n,[k,q])=>n+Math.max(0,q-(owned.get(k)||0)),0);
    for(const x of deck.deck){const c=byId.get(x.id);if(!c)continue;const k=printingIdentity(c),old=cards.get(k)??{card:c,decks:0,copies:0};old.copies+=x.count;if(!used.has(k)){old.decks++;used.add(k)}cards.set(k,old)}
   }
  }
  const l=deck?byId.get(deck.leader):undefined,key=l?printingIdentity(l):r.archetype;
  const current=leaders.get(key)??{name:l?[l.name,l.subtitle].filter(Boolean).join(' · '):r.archetype,count:0,top8:0,placements:0};
  current.count++;if(r.placement!==null){current.placements++;if(r.placement<=8)current.top8++}leaders.set(key,current);
  return {record:r,missing,unknown,issues};
 });
 return {records:ranked,events:new Set(valid.map(r=>r.eventId)).size,completeLists,leaders:[...leaders.values()].sort((a,b)=>b.count-a.count||a.name.localeCompare(b.name)),cards:[...cards.values()].sort((a,b)=>b.decks-a.decks||b.copies-a.copies).slice(0,30)};
}
