import type {Card,Deck,Owned,Entry} from './model.ts';
import {aspectPenalty} from './model.ts';
import {printingIdentity} from './printing-groups.ts';

export const DECK_LAB_VERSION='1.0';
const qty=(n:number)=>Number.isSafeInteger(n)&&n>0?n:0;
const core=(id:string,byId:ReadonlyMap<string,Card>)=>{const card=byId.get(id);return card?printingIdentity(card):id};
export function cloneDraft(deck:Deck):Deck{return {...deck,deck:deck.deck.map(x=>({...x})),sideboard:deck.sideboard.map(x=>({...x}))}}
export function editDraft(deck:Deck,section:'deck'|'sideboard',id:string,delta:1|-1,byId:ReadonlyMap<string,Card>,legal:ReadonlySet<string>){
 const rows=deck[section],existing=rows.find(r=>r.id===id),card=byId.get(id);
 if(delta===1){
  if(!card||!['Unit','Event','Upgrade'].includes(card.type)||!legal.has(id))return {deck,error:'Choose a Premier-eligible main-deck card.'};
  const used=[...deck.deck,...deck.sideboard].filter(r=>core(r.id,byId)===core(id,byId)).reduce((n,r)=>n+qty(r.count),0);
  if(used>=3)return {deck,error:'Three copies of this gameplay card are already in the main deck and sideboard.'};
  if(section==='sideboard'&&rows.reduce((n,r)=>n+qty(r.count),0)>=10)return {deck,error:'Sideboard is full (10 cards).'};
 }else if(!existing)return {deck,error:'This printing is not in the selected section.'};
 const next=existing?rows.map(r=>r.id===id?{...r,count:r.count+delta}:r).filter(r=>r.count>0):[...rows,{id,count:1}];
 return {deck:{...deck,[section]:next},error:''};
}

export type SimulationOptions={rounds:number;trials:number;seed:number;goal:number;mulligan:boolean};
export function atLeastProbability(total:number,hits:number,draws:number,goal=1){
 if(!Number.isSafeInteger(total)||total<0||!Number.isSafeInteger(hits)||hits<0||hits>total||!Number.isSafeInteger(draws)||draws<0||!Number.isSafeInteger(goal)||goal<1)throw Error('Invalid probability inputs');
 const n=Math.min(total,draws);let dist=[1];
 for(let i=0;i<n;i++){
  const next=Array(i+2).fill(0);
  for(let k=0;k<dist.length;k++){
   const remaining=total-i,hit=Math.max(0,Math.min(1,(hits-k)/remaining));
   next[k]+=dist[k]*(1-hit);next[k+1]+=dist[k]*hit;
  }
  dist=next;
 }
 return dist.slice(goal).reduce((s,p)=>s+p,0);
}
function rng(seed:number){let a=seed>>>0;return ()=>{a=(a+0x6D2B79F5)>>>0;let t=Math.imul(a^(a>>>15),1|a);t^=t+Math.imul(t^(t>>>7),61|t);return ((t^(t>>>14))>>>0)/4294967296}}
function drawSample(source:boolean[],n:number,random:()=>number){
 const sample=source.slice();for(let i=0;i<Math.min(n,sample.length);i++){const j=i+Math.floor(random()*(sample.length-i));[sample[i],sample[j]]=[sample[j],sample[i]]}
 return sample;
}
/** Cumulative sightings, not an AI match or probability of retaining/playing a card. */
export function simulateDraws(deck:Deck,byId:ReadonlyMap<string,Card>,predicate:(c:Card)=>boolean,o:SimulationOptions){
 const rounds=Math.max(1,Math.min(10,Math.floor(o.rounds)||1)),trials=Math.max(1,Math.min(10000,Math.floor(o.trials)||1)),goal=Math.max(1,Math.min(6,Math.floor(o.goal)||1));
 const population:boolean[]=[];let unresolved=0;
 for(const r of deck.deck){
  const card=byId.get(r.id),n=qty(r.count);
  if(!card)unresolved+=n;
  if(population.length+n>500)throw Error('Simulation supports main decks up to 500 cards.');
  for(let i=0;i<n;i++)population.push(!!card&&predicate(card));
 }
 const total=population.length,hits=population.filter(Boolean).length,seen=Math.min(total,6+2*(rounds-1)),random=rng(o.seed);
 const counts=Array(rounds).fill(0);let mulligans=0;
 for(let t=0;t<trials;t++){
  let sample=drawSample(population,seen,random);
  if(o.mulligan&&sample.slice(0,6).filter(Boolean).length<goal){mulligans++;sample=drawSample(population,seen,random)}
  for(let r=0;r<rounds;r++)if(sample.slice(0,Math.min(total,6+2*r)).filter(Boolean).length>=goal)counts[r]++;
 }
 const baseline=Array.from({length:rounds},(_,r)=>atLeastProbability(total,hits,6+2*r,goal));
 return {total,hits,unresolved,goal,trials,mulligans,rounds:counts.map((count,i)=>({round:i+1,draws:Math.min(total,6+2*i),probability:count/trials,baseline:baseline[i]})),openingExact:o.mulligan?1-(1-baseline[0])**2:baseline[0]};
}
export function cheapUnit(card:Card,deck:Deck,byId:ReadonlyMap<string,Card>){return card.type==='Unit'&&card.cost!==null&&card.cost+aspectPenalty(card,byId.get(deck.leader),byId.get(deck.base))<=2}

export type Allocation={deckId:string;deckName:string;section:'leader'|'base'|'deck'|'sideboard';requestedId:string;printingId:string|null;foil:boolean;count:number};
export function tournamentAllocation(decks:readonly Deck[],collection:readonly Owned[],byId:ReadonlyMap<string,Card>){
 // Deterministic exact printing allocation: preserve requested printing first,
 // then prefer nonfoil equivalents. The input collection is never modified.
 const pools=new Map<string,{id:string;foil:boolean;remaining:number}[]>();
 for(const row of collection){
  if(!byId.has(row.id)||!qty(row.count))continue;
  const k=core(row.id,byId),pool=pools.get(k)??[];
  const found=pool.find(p=>p.id===row.id&&p.foil===row.foil);
  if(found)found.remaining+=qty(row.count);else pool.push({id:row.id,foil:row.foil,remaining:qty(row.count)});
  pools.set(k,pool);
 }
 const allocations:Allocation[]=[];
 const demand:{deckId:string;deckName:string;section:Allocation['section'];requestedId:string;remaining:number}[]=[];
 for(const d of decks){
  const groups:[Allocation['section'],Entry[]][]=[['leader',[{id:d.leader,count:1}]],['base',[{id:d.base,count:1}]],['deck',d.deck],['sideboard',d.sideboard]];
  for(const [section,rows] of groups)for(const row of rows)if(row.id&&qty(row.count))demand.push({deckId:d.uid,deckName:d.name,section,requestedId:row.id,remaining:qty(row.count)});
 }
 // First reserve exact printings for every selected deck before sharing alternates.
 const take=(d:typeof demand[number],pool:{id:string;foil:boolean;remaining:number}[],exact:boolean)=>{
  const candidates=pool.filter(p=>p.remaining>0&&(!exact||p.id===d.requestedId)).sort((a,b)=>Number(a.foil)-Number(b.foil)||a.id.localeCompare(b.id));
  for(const p of candidates){const count=Math.min(d.remaining,p.remaining);if(!count)continue;allocations.push({deckId:d.deckId,deckName:d.deckName,section:d.section,requestedId:d.requestedId,printingId:p.id,foil:p.foil,count});p.remaining-=count;d.remaining-=count;if(!d.remaining)break}
 };
 for(const d of demand)take(d,pools.get(core(d.requestedId,byId))??[],true);
 for(const d of demand)if(d.remaining){take(d,pools.get(core(d.requestedId,byId))??[],false);if(d.remaining)allocations.push({deckId:d.deckId,deckName:d.deckName,section:d.section,requestedId:d.requestedId,printingId:null,foil:false,count:d.remaining})}
 const order={leader:0,base:1,deck:2,sideboard:3};
 allocations.sort((a,b)=>decks.findIndex(d=>d.uid===a.deckId)-decks.findIndex(d=>d.uid===b.deckId)||order[a.section]-order[b.section]||a.requestedId.localeCompare(b.requestedId)||String(a.printingId).localeCompare(String(b.printingId)));
 return {allocations,total:allocations.reduce((n,a)=>n+a.count,0),missing:allocations.filter(a=>!a.printingId).reduce((n,a)=>n+a.count,0)};
}
export function tournamentChecklist(allocations:readonly Allocation[],byId:ReadonlyMap<string,Card>){
 return ['HOLOCRON — Tournament assembly checklist','Exact owned printings allocated across all selected decks. Missing cards are not allocated.','',...allocations.map(a=>{const c=byId.get(a.requestedId);return '[ ] '+a.deckName+' | '+a.section+' | '+a.count+' × '+(c?[c.name,c.subtitle].filter(Boolean).join(' — '):a.requestedId)+' | '+(a.printingId?a.printingId+(a.foil?' (foil)':' (nonfoil)'):'MISSING')})].join('\n');
}
