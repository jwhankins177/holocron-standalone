import type {Card,Deck} from './model.ts';
import {aspectPenalty,deckWarnings} from './model.ts';
import {groupCardPrintings,printingIdentity} from './printing-groups.ts';
import {analyzeCard,pairSynergy,deckHealth,type Facts,type Profile} from './strategy-engine.ts';
import type {ValuePrices} from './collection-value.ts';

export const OPTIMIZER_VERSION='1.0';
export type BuildOptions={leaderId:string;baseId:string;profile:Profile;ownedOnly:boolean;allowOffAspect:boolean;name:string};
type Candidate={fact:Facts;cap:number;cost:number;penalty:number;intrinsic:number;commanderBonus:number;commanderReasons:string[]};
type Pick={card:Card;count:number;reasons:string[];value:number};
const safe=(v:number|undefined)=>Number.isFinite(v)?Math.max(0,Math.floor(v!)):0;
const title=(c:Card)=>[c.name,c.subtitle].filter(Boolean).join(' - ');
const core=(id:string,byId:ReadonlyMap<string,Card>)=>{const c=byId.get(id);return c?printingIdentity(c):id};
const limits:Record<Profile,{early:number;mid:number;late:number;units:number;removal:number;defense:number;finish:number;ground:number;space:number}>={
 balanced:{early:14,mid:20,late:8,units:34,removal:9,defense:7,finish:8,ground:17,space:9},
 aggro:{early:20,mid:17,late:4,units:38,removal:6,defense:3,finish:11,ground:18,space:10},
 control:{early:11,mid:18,late:11,units:27,removal:14,defense:11,finish:6,ground:14,space:8}
};
const categories=['early','mid','late','units','removal','defense','finish','ground','space'] as const;
type Category=typeof categories[number];
function roles(c:Candidate):Set<Category>{
 const f=c.fact,card=f.card,r=new Set<Category>();
 if(card.type==='Unit'){
  r.add('units');if(c.cost<=2)r.add('early');
  if(card.arena==='Ground')r.add('ground');if(card.arena==='Space')r.add('space');
 }
 if(c.cost>=3&&c.cost<=5)r.add('mid');if(c.cost>=6)r.add('late');
 if(f.roles.has('removal')||f.roles.has('capture'))r.add('removal');
 if(f.roles.has('protection')||f.roles.has('healing'))r.add('defense');
 if(f.roles.has('finisher'))r.add('finish');
 return r;
}
function intrinsic(f:Facts){
 // Unit scores are the existing transparent baseline, capped for the ranking.
 // Non-units have no fabricated base card score; use recognized role evidence.
 const base=f.score===null?Math.min(4,f.roles.size*1.3):Math.max(-6,Math.min(8,f.score));
 return base+Math.min(3,f.roles.size*.65);
}
export function generateDeck(cards:Card[],legal:ReadonlySet<string>,owned:ReadonlyMap<string,number>,options:BuildOptions){
 const byId=new Map(cards.map(c=>[c.id,c])),leader=byId.get(options.leaderId),base=byId.get(options.baseId);
 const warnings:string[]=[];
 if(!leader||leader.type!=='Leader'||!legal.has(leader.id))warnings.push('Choose a Premier-eligible leader.');
 if(!base||base.type!=='Base'||!legal.has(base.id))warnings.push('Choose a Premier-eligible base.');
 if(leader&&options.ownedOnly&&!safe(owned.get(printingIdentity(leader))))warnings.push('The selected leader is not owned.');
 if(base&&options.ownedOnly&&!safe(owned.get(printingIdentity(base))))warnings.push('The selected base is not owned.');
 if(warnings.length||!leader||!base)return {deck:null,picks:[] as Pick[],warnings,capacity:0,health:null};
 const commanders=[analyzeCard(leader),analyzeCard(base)];
 const candidates:Candidate[]=groupCardPrintings(cards.filter(c=>legal.has(c.id)&&['Unit','Event','Upgrade'].includes(c.type)&&c.cost!==null&&Number.isFinite(c.cost)&&c.cost>=0),false).flatMap(g=>{
  const c=g.card,cap=options.ownedOnly?Math.min(3,safe(owned.get(printingIdentity(c)))):3,penalty=aspectPenalty(c,leader,base);
  if(!cap||(!options.allowOffAspect&&penalty>0))return [];
  const fact=analyzeCard(c);
  const links=commanders.flatMap(x=>{const link=pairSynergy(x,fact);return link?[link]:[]});
  const commanderBonus=Math.max(-3,Math.min(5,links.reduce((n,x)=>n+x.points,0)));
  return [{fact,cap,cost:c.cost!+penalty,penalty,intrinsic:intrinsic(fact),commanderBonus,commanderReasons:links.flatMap(l=>l.reasons)}];
 });
 const capacity=candidates.reduce((sum,c)=>sum+c.cap,0);
 if(capacity<50)return {deck:null,picks:[] as Pick[],warnings:['Only '+capacity+' legal matching copies are available. Change leader/base, ownership or aspect constraints; no illegal/invented cards were added.'],capacity,health:null};
 const targets=limits[options.profile];
 const coverage=Object.fromEntries(categories.map(k=>[k,0])) as Record<Category,number>;
 const categorySets=new Map(candidates.map(c=>[c.fact.card.id,roles(c)]));
 const selected=new Map<string,{candidate:Candidate;count:number;reasons:string[];value:number}>();
 // Each candidate is scored incrementally. Compute pair bonuses once per
 // selected gameplay identity; do not perform a catalog-wide O(n²) comparison.
 const bestPair=new Map<string,{points:number;reason:string}>();
 for(let i=0;i<50;i++){
  let best:Candidate|undefined,bestValue=-Infinity,bestReasons:string[]=[];
  for(const c of candidates){
   const id=c.fact.card.id,already=selected.get(id)?.count??0;if(already>=c.cap)continue;
   const tags=categorySets.get(id)!;
   let value=c.intrinsic+c.commanderBonus-c.penalty*2;
   const reasons:string[]=[c.fact.score===null?'Recognized roles (no unit baseline score)':'Base card score '+c.fact.score];
   for(const tag of tags){
    const deficit=targets[tag]-coverage[tag],weight=tag==='early'?3.7:tag==='units'?1.8:tag==='ground'||tag==='space'?.9:tag==='mid'||tag==='late'?1.4:2.0;
    if(deficit>0){value+=weight*Math.min(1,deficit/Math.max(1,targets[tag]/3));reasons.push('Fills '+tag+' target')}
    else if(tag==='early'||tag==='mid'||tag==='late')value-=Math.min(2,(coverage[tag]-targets[tag]+1)*.16);
   }
   if(c.cost>=7&&options.profile==='aggro')value-=3;
   if(c.cost>=8)value-=1;
   const link=bestPair.get(id);if(link){value+=Math.max(-2,Math.min(4,link.points));if(link.points>0)reasons.push(link.reason)}
   if(c.commanderBonus>0)reasons.push(...c.commanderReasons.slice(0,2));
   // Prefer enough copies for consistency, while allowing a balanced curve.
   if(already>0)value+=.5;
   if(c.penalty)reasons.push('Effective cost '+c.cost+' (+'+c.penalty+' aspect penalty)');
   if(value>bestValue||(value===bestValue&&id.localeCompare(best?.fact.card.id??'')<0)){best=c;bestValue=value;bestReasons=reasons}
  }
  if(!best)break;
  const id=best.fact.card.id,existing=selected.get(id);
  if(existing)existing.count++;
  else{
   selected.set(id,{candidate:best,count:1,reasons:[...new Set(bestReasons)],value:Math.round(bestValue*10)/10});
   for(const c of candidates){
    if(c.fact.card.id===id)continue;
    const p=pairSynergy(best.fact,c.fact);if(!p||p.points<=0)continue;
    const prev=bestPair.get(c.fact.card.id);
    if(!prev||p.points>prev.points)bestPair.set(c.fact.card.id,{points:p.points,reason:p.reasons[0]});
   }
  }
  for(const tag of categorySets.get(id)!)coverage[tag]++;
 }
 const picks=[...selected.values()].map(s=>({card:s.candidate.fact.card,count:s.count,reasons:s.reasons,value:s.value})).sort((a,b)=>(a.card.cost??99)-(b.card.cost??99)||title(a.card).localeCompare(title(b.card)));
 const deck:Deck={uid:'generated-draft',name:(options.name.trim()||leader.name+' · '+options.profile).slice(0,200),author:'Holocron',leader:leader.id,base:base.id,deck:picks.map(p=>({id:p.card.id,count:p.count})),sideboard:[],notes:'Generated by Holocron; review conditional abilities, playtest and tune before tournament use.'};
 const health=deckHealth(deck,byId,legal,options.profile);
 const hard=[...deckWarnings(deck,byId),...health.illegal.map(id=>'Not Premier-eligible: '+id)];
 if(deck.deck.reduce((n,r)=>n+r.count,0)!==50)hard.push('Generator could not fill exactly 50 cards.');
 if(options.ownedOnly&&picks.some(p=>p.count>safe(owned.get(printingIdentity(p.card)))))hard.push('Ownership limit exceeded.');
 if(!options.allowOffAspect&&picks.some(p=>aspectPenalty(p.card,leader,base)>0))hard.push('Off-aspect card selected.');
 if(hard.length)return {deck:null,picks:[] as Pick[],warnings:hard,capacity,health:null};
 for(const k of categories)if(coverage[k]<targets[k])warnings.push(k+': '+coverage[k]+' of '+targets[k]+' target copies');
 if(health.review)warnings.push(health.review+' copies have unmodeled or conditional rules. Review before play.');
 return {deck,picks,warnings,capacity,health};
}

export type Purchase={core:string;card:Card;quantity:number;decks:string[];shortages:{deck:string;missing:number}[];unitPrice:number|null;estimate:number|null;printingId:string|null;foil:boolean;score:number;reasons:string[]};
export function purchasePlan(decks:readonly Deck[],cards:Card[],owned:ReadonlyMap<string,number>,prices:Readonly<Record<string,ValuePrices>>,simultaneous=false){
 const byId=new Map(cards.map(c=>[c.id,c])),groups=groupCardPrintings(cards,false),printings=new Map(groups.map(g=>[printingIdentity(g.card),g]));
 const demands=new Map<string,{id:string;perDeck:Map<string,{name:string;count:number}>}>();
 const unresolved=new Map<string,number>();
 for(const d of decks){
  const per=new Map<string,{id:string;count:number}>();
  for(const r of [{id:d.leader,count:1},{id:d.base,count:1},...d.deck,...d.sideboard]){
   if(!r.id||!safe(r.count))continue;
   if(!byId.has(r.id)){unresolved.set(r.id,(unresolved.get(r.id)||0)+safe(r.count));continue}
   const k=core(r.id,byId),old=per.get(k);per.set(k,{id:r.id,count:(old?.count||0)+safe(r.count)});
  }
  for(const [k,r] of per){const old=demands.get(k)??{id:r.id,perDeck:new Map()};old.perDeck.set(d.uid,{name:d.name,count:r.count});demands.set(k,old)}
 }
 const rows:Purchase[]=[];
 for(const [k,d] of demands){
  const stock=safe(owned.get(k)),req=[...d.perDeck.values()],required=simultaneous?req.reduce((n,r)=>n+r.count,0):Math.max(...req.map(r=>r.count)),quantity=Math.max(0,required-stock);
  if(!quantity)continue;
  const group=printings.get(k),card=group?.card??byId.get(d.id)!;
  const shortages=req.map(r=>({deck:r.name,missing:Math.max(0,r.count-stock)})).filter(r=>r.missing>0);
  const covered=simultaneous?req.map(r=>r.name):shortages.map(r=>r.deck);
  // Prefer the least expensive known finish among equivalent printings.
  const quotes=(group?.printings??[card]).flatMap(p=>[false,true].flatMap(foil=>{
   if(!foil&&p.foilOnly)return [];
   const price=prices[p.id]?.[foil?'foil':'normal'];
   return typeof price==='number'&&Number.isFinite(price)&&price>=0?[{id:p.id,foil,price}]:[];
  })).sort((a,b)=>a.price-b.price||Number(a.foil)-Number(b.foil)||a.id.localeCompare(b.id));
  const quote=quotes[0],fact=analyzeCard(card);
  const score=Math.round((covered.length*10+quantity*2+Math.max(0,Math.min(6,fact.score??0))+Math.min(4,fact.roles.size))*10)/10;
  const estimate=quote?Math.round(quote.price*100)*quantity/100:null;
  rows.push({core:k,card,quantity,decks:covered,shortages,unitPrice:quote?.price??null,estimate,printingId:quote?.id??null,foil:quote?.foil??false,score,reasons:[covered.length+' selected deck(s) affected',quantity+' additional physical copies',...fact.roles.size?[...fact.roles].slice(0,3):[],...(fact.score===null?[]:['Unit score '+fact.score])]});
 }
 rows.sort((a,b)=>b.score-a.score||(a.estimate??Infinity)-(b.estimate??Infinity)||title(a.card).localeCompare(title(b.card)));
 return {rows,knownEstimate:rows.reduce((n,r)=>n+(r.estimate===null?0:Math.round(r.estimate*100)),0)/100,unpriced:rows.filter(r=>r.estimate===null).reduce((n,r)=>n+r.quantity,0),unresolved:[...unresolved].map(([id,count])=>({id,count}))};
}
export function purchaseMassEntry(rows:readonly Purchase[]){
 const grouped=new Map<string,number>();
 for(const row of rows){const name=title(row.card);if(name&&row.quantity>0)grouped.set(name,(grouped.get(name)||0)+row.quantity)}
 return [...grouped].map(([name,quantity])=>quantity+' '+name).join('\n');
}
