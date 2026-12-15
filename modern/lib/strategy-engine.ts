import type {Card,Deck} from './model.ts';
import {aspectPenalty,deckWarnings} from './model.ts';
import {cardStrength} from './card-strength.ts';
import {synergy} from './card-intelligence.ts';
import {groupCardPrintings,printingIdentity} from './printing-groups.ts';

export const STRATEGY_VERSION='1.0';
export const roles=['removal','protection','healing','draw','ramp','token','ready','buff','finisher','shield','pilot','capture'] as const;
export type Role=typeof roles[number];
export const roleNames:Record<Role,string>={removal:'Removal',protection:'Protection',healing:'Healing',draw:'Card draw',ramp:'Resource ramp',token:'Token generation',ready:'Ready effects',buff:'Unit buffs',finisher:'Finishing pressure',shield:'Shield support',pilot:'Pilot / vehicle',capture:'Capture'};
export type Evidence={role:Role;face:'Front'|'Reverse';text:string};
export type Facts={card:Card;roles:Set<Role>;evidence:Evidence[];shieldPayoff:boolean;tokenPayoff:boolean;upgradePayoff:boolean;shieldGrant:boolean;unitToken:boolean;upgradeGrant:boolean;review:boolean;score:number|null};
const clean=(s:string)=>(s||'').replace(/<br\s*\/?>/gi,'\n').replace(/<[^>]*>/g,'').replace(/&nbsp;/gi,' ').replace(/&amp;/gi,'&').replace(/[‘’]/g,"'").replace(/[–—]/g,'-').replace(/\([^()]*\)/g,'');
const words=(s:string)=>s.toLowerCase().trim();
const label=(c:Card)=>[c.name,c.subtitle].filter(Boolean).join(' · ');
const clamp=(n:number)=>Math.max(0,Math.min(100,Math.round(n)));
const has=(f:Facts,role:Role)=>f.roles.has(role);
const clauseEligible=(s:string)=>!/^(?:bounty\s*:|your opponent\b|each opponent\b|when (?:an? |another )?enemy .*?[:,])/i.test(s);
export function analyzeCard(card:Card):Facts{
 const evidence:Evidence[]=[],seen=new Set<string>();
 let shieldPayoff=false,tokenPayoff=false,upgradePayoff=false,shieldGrant=false,unitToken=false,upgradeGrant=false;
 const add=(role:Role,face:Evidence['face'],text:string)=>{const key=role+'|'+face+'|'+text;if(!seen.has(key)){seen.add(key);evidence.push({role,face,text})}};
 for(const [face,text] of [['Front',card.text],['Reverse',card.backText]] as const){
  for(const raw of clean(text).split(/[\n.]+/)){
   const s=raw.trim();if(!s||!clauseEligible(s))continue;
   const effect=s.replace(/^(?:when played|on attack|when defeated|coordinate|action|epic action)\s*:\s*/i,'');
   if(/^(?:sentinel|shielded|hidden)$/i.test(effect)||/\b(?:give|gains?)\b[^.;]*(?:sentinel|shield token|shielded)\b/i.test(effect)&&!/\benemy\b/i.test(effect)||/\b(?:prevent|reduce)\b[^.;]*damage\b/i.test(effect))add('protection',face,s);
   if(/^shielded$/i.test(effect)||/\b(?:give|create|gain)\b[^.;]*\bshield tokens?\b/i.test(effect)&&!/\benemy\b/i.test(effect)){add('shield',face,s);shieldGrant=true}
   if(/\b(?:if|while|when|for each)\b[^.;]*\b(?:shield token|shielded|has a shield)\b/i.test(effect)||/\b(?:remove|defeat)\b[^.;]*\b(?:a|its|your) shield token\b/i.test(effect))shieldPayoff=true;
   if(/\b(?:deal \d+ damage to|defeat|exhaust|return|capture)\b[^.;]*\b(?:enemy|non-leader)\b[^.;]*\bunit\b/i.test(effect)||/^ambush$/i.test(effect)||/\bdeal \d+ damage to (?:a|an|target) (?:non-leader )?unit\b/i.test(effect))add('removal',face,s);
   if(/\b(?:capture)\b[^.;]*\b(?:enemy|non-leader)\b[^.;]*\bunit\b/i.test(effect))add('capture',face,s);
   if(/^restore\s+\d+$/i.test(effect)||/\bheal (?:up to )?\d+ damage from (?:your base|(?:a|an|another|target) (?:friendly )?unit)\b/i.test(effect))add('healing',face,s);
   if(/\bdraw (?:a|an|one|\d+) cards?\b/i.test(effect)&&!/\b(?:opponent|enemy)\s+(?:may\s+)?draw/i.test(effect))add('draw',face,s);
   if(/\b(?:put|place|play)\b[^.;]*\b(?:as|into)\b[^.;]*\b(?:a |your )?resources?\b/i.test(effect)||/\b(?:gain|create)\b[^.;]*\bcredit tokens?\b/i.test(effect))add('ramp',face,s);
   if(/\bcreate\b[^.;]*\b(?:battle droid|clone trooper|unit|credit|force|experience|shield|advantage|weakness) tokens?\b/i.test(effect)&&!/\bopponent\b/i.test(effect)){add('token',face,s);if(/\b(?:battle droid|clone trooper|unit) tokens?\b/i.test(effect))unitToken=true}
   if(/^(?:coordinate|exploit)\s*(?:\d+|:|$)/i.test(effect)||/^(?:coordinate|exploit)\s*:/i.test(s)||/\b(?:if|while|when|for each)\b[^.;]*\b(?:token units?|friendly units?)\b/i.test(effect))tokenPayoff=true;
   if(/\bready\b[^.;]*\b(?:friendly|another|a|an|target)\b[^.;]*\bunit\b/i.test(effect)&&!/\benemy\b/i.test(effect))add('ready',face,s);
   if(/\b(?:gets?|give|gains?)\b[^.;]*\+\d+\/\+\d+/i.test(effect)&&!/\benemy\b/i.test(effect)||/\bgive\b[^.;]*\bexperience tokens?\b/i.test(effect)&&!/\benemy\b/i.test(effect))add('buff',face,s);
   if(/^(?:raid\s+\d+|overwhelm)$/i.test(effect)||/\bdeal \d+ damage to (?:the |an? |your opponent's )?enemy base\b/i.test(effect)||/\bdeal \d+ damage to (?:a|the|your opponent's) base\b/i.test(effect)&&!/\byour base\b/i.test(effect))add('finisher',face,s);
   if(/^piloting\b/i.test(effect)){add('pilot',face,s);upgradeGrant=true}
   if(/\b(?:attach|play)\b[^.;]*\bupgrade\b/i.test(effect)&&!/\benemy\b/i.test(effect))upgradeGrant=true;
   if(/\b(?:if|while|when|for each)\b[^.;]*\b(?:upgraded|upgrades?|attached upgrades?)\b/i.test(effect))upgradePayoff=true;
  }
 }
 if(card.type==='Upgrade')upgradeGrant=true;
 if(card.type==='Unit'&&card.traits.some(t=>words(t)==='vehicle'))add('pilot','Front','Vehicle trait (potential pilot target)');
 if(card.type==='Unit'&&(card.power??0)>=5)add('finisher','Front','Printed power '+card.power+' (potential pressure)');
 const strength=cardStrength(card);
 return {card,roles:new Set(evidence.map(e=>e.role)),evidence,shieldPayoff,tokenPayoff,upgradePayoff,shieldGrant,unitToken,upgradeGrant,review:strength?.review??!!(card.text||card.backText||card.epic),score:strength?.score??null};
}
export function strategyCatalog(cards:Card[],legalIds?:ReadonlySet<string>){
 return groupCardPrintings(cards.filter(c=>['Unit','Event','Upgrade','Leader','Base'].includes(c.type)&&(!legalIds||legalIds.has(c.id))),false).map(g=>analyzeCard(g.card));
}
export type Partner={fact:Facts;points:number;reasons:string[];conditional:true};
export function pairSynergy(a:Facts,b:Facts):Partner|null{
 if(printingIdentity(a.card)===printingIdentity(b.card))return null;
 const reasons=new Map<string,number>();
 for(const line of synergy(a.card,b.card))reasons.set(line.label,line.value);
 const check=(x:Facts,y:Facts)=>{
  if(x.shieldGrant&&y.shieldPayoff)reasons.set(label(x.card)+' → shield-dependent ability on '+label(y.card),2);
  if(x.unitToken&&y.tokenPayoff)reasons.set(label(x.card)+' → unit-token payoff on '+label(y.card),2);
  if(x.upgradeGrant&&y.upgradePayoff)reasons.set(label(x.card)+' → upgrade-dependent ability on '+label(y.card),2);
 };
 check(a,b);check(b,a);
 if(!reasons.size)return null;
 const points=Math.round([...reasons.values()].reduce((sum,n)=>sum+n,0)*10)/10;
 return {fact:b,points,reasons:[...reasons].map(([reason,n])=>reason+' ('+(n>0?'+':'')+n+')'),conditional:true};
}
export function findPartners(target:Facts,pool:readonly Facts[],limit=50){
 return pool.flatMap(f=>{const p=pairSynergy(target,f);return p?[p]:[]}).sort((a,b)=>b.points-a.points||label(a.fact.card).localeCompare(label(b.fact.card))).slice(0,limit);
}
const aliases:[RegExp,Role][]=[
 [/\b(?:removal|kill|destroy|board control|unit damage)\b/gi,'removal'],
 [/\b(?:protect my leader|protect(?:ion)?|defensive|defense|defence|bodyguard)\b/gi,'protection'],
 [/\b(?:healing|heal|restore|base healing)\b/gi,'healing'],
 [/\b(?:card draw|draw cards?|draw|card advantage)\b/gi,'draw'],
 [/\b(?:ramp|resource acceleration|extra resources?)\b/gi,'ramp'],
 [/\b(?:token generation|create tokens?|tokens?)\b/gi,'token'],
 [/\b(?:ready|extra attacks?)\b/gi,'ready'],
 [/\b(?:buffs?|boost|unit support)\b/gi,'buff'],
 [/\b(?:finisher|finishing power|base pressure)\b/gi,'finisher'],
 [/\b(?:shield support|shields?|shielded)\b/gi,'shield'],
 [/\b(?:pilots?|piloting|vehicles?)\b/gi,'pilot'],
 [/\b(?:capture|capturing)\b/gi,'capture']
];
export function parseConcept(query:string){
 let remainder=query.toLowerCase();const required=new Set<Role>();
 const shieldPayoff=/\b(?:benefits? from (?:having )?shields?|shield payoffs?|shield-dependent)\b/i.test(remainder);
 if(shieldPayoff)remainder=remainder.replace(/\b(?:benefits? from (?:having )?shields?|shield payoffs?|shield-dependent)\b/gi,' ');
 for(const [pattern,role] of aliases)remainder=remainder.replace(pattern,()=>{required.add(role);return ' '});
 let maxCost:number|null=null,minCost:number|null=null,arena='';
 remainder=remainder.replace(/\b(?:cost(?:s|ing)?\s*)?(?:at most|<=|up to)\s*(\d+)\b/g,(_,n)=>{maxCost=Number(n);return ' '});
 remainder=remainder.replace(/\b(?:at least|>=)\s*(\d+)\b/g,(_,n)=>{minCost=Number(n);return ' '});
 remainder=remainder.replace(/\b(?:cheap|low cost|early game)\b/g,()=>{maxCost=Math.min(maxCost??3,3);return ' '});
 remainder=remainder.replace(/\b(?:space|ground)\b/g,a=>{arena=a;return ' '});
 const typeWords=[...remainder.matchAll(/\b(units?|events?|upgrades?|leaders?|bases?)\b/g)].map(m=>m[1].replace(/s$/,''));
 remainder=remainder.replace(/\b(?:units?|events?|upgrades?|leaders?|bases?)\b/g,' ');
 const terms=remainder.split(/[^a-z0-9'-]+/).filter(t=>t&&!['a','an','the','my','with','that','can','for','cards','card','and','of','to','me','find','show','have','having','from','benefit','benefits','on','in'].includes(t));
 return {required:[...required],maxCost,minCost,arena,types:[...new Set(typeWords)],terms,shieldPayoff};
}
export function conceptSearch(pool:readonly Facts[],query:string,roleFilter:Role|''){
 const p=parseConcept(query);
 return pool.filter(f=>{
  const c=f.card,hay=[c.name,c.subtitle,c.id,c.text,c.backText,...c.traits,...c.keywords,...c.aspects].join(' ').toLowerCase();
  return (!p.shieldPayoff||f.shieldPayoff)&&(!roleFilter||has(f,roleFilter))&&p.required.every(r=>has(f,r))&&(!p.arena||words(c.arena)===p.arena)&&(!p.types.length||p.types.includes(words(c.type)))&&(p.maxCost===null||c.cost!==null&&c.cost<=p.maxCost)&&(p.minCost===null||c.cost!==null&&c.cost>=p.minCost)&&p.terms.every(t=>hay.includes(t));
 }).sort((a,b)=>(b.score??-Infinity)-(a.score??-Infinity)||label(a.card).localeCompare(label(b.card)));
}
export type Profile='balanced'|'aggro'|'control';
const targets:Record<Profile,{early:number;mid:number;late:number;removal:number;defense:number;finisher:number;synergy:number}>={balanced:{early:.28,mid:.40,late:.16,removal:.18,defense:.14,finisher:.15,synergy:.50},aggro:{early:.40,mid:.35,late:.08,removal:.12,defense:.06,finisher:.22,synergy:.45},control:{early:.22,mid:.36,late:.22,removal:.28,defense:.22,finisher:.12,synergy:.45}};
export function deckHealth(deck:Deck,byId:ReadonlyMap<string,Card>,legalIds:ReadonlySet<string>,profile:Profile='balanced'){
 const leader=byId.get(deck.leader),base=byId.get(deck.base),context=leader&&base;
 const target=targets[profile];
 const facts=new Map<string,Facts>(),counts=new Map<string,number>(),curve=Array<number>(8).fill(0);
 let total=0,known=0,units=0,early=0,mid=0,late=0,removal=0,defense=0,finisher=0,offAspect=0,rated=0,scoreSum=0,review=0;
 for(const row of deck.deck){
  const count=Number.isSafeInteger(row.count)&&row.count>0?row.count:0;total+=count;
  const card=byId.get(row.id);if(!card||card.cost===null||!Number.isFinite(card.cost)||card.cost<0)continue;
  const core=printingIdentity(card),f=facts.get(core)??analyzeCard(card);facts.set(core,f);counts.set(core,(counts.get(core)||0)+count);
  const penalty=context?aspectPenalty(card,leader,base):0,cost=card.cost+penalty;
  known+=count;curve[Math.min(7,Math.floor(cost))]+=count;
  if(penalty)offAspect+=count;
  if(card.type==='Unit'){units+=count;if(cost<=2)early+=count}
  if(cost>=3&&cost<=5)mid+=count;if(cost>=6)late+=count;
  if(has(f,'removal')||has(f,'capture'))removal+=count;
  if(has(f,'protection')||has(f,'healing'))defense+=count;
  if(has(f,'finisher'))finisher+=count;
  if(f.review)review+=count;
  if(f.score!==null){rated+=count;scoreSum+=f.score*count}
 }
 const synergetic=new Set<string>(),list=[...facts.values()];
 const commanders=[leader,base].filter((c):c is Card=>!!c).map(analyzeCard);
 for(let i=0;i<list.length;i++){
  const a=list[i],key=printingIdentity(a.card);
  if(commanders.some(b=>(pairSynergy(a,b)?.points??0)>0))synergetic.add(key);
  for(let j=i+1;j<list.length;j++)if((pairSynergy(a,list[j])?.points??0)>0){synergetic.add(key);synergetic.add(printingIdentity(list[j].card))}
 }
 const linked=[...synergetic].reduce((sum,key)=>sum+(counts.get(key)||0),0);
 const n=Math.max(1,total),ratio=(count:number,t:number)=>clamp(count/(n*t)*100);
 const curveFit=(value:number,t:number)=>Math.max(0,1-Math.abs(value/n-t)/Math.max(t,.1));
 const metrics=[
  {label:'Early game',score:ratio(early,target.early),detail:early+' units at effective cost 0–2',target:Math.ceil(n*target.early)},
  {label:'Resource curve',score:clamp(100*(.45*curveFit(mid,target.mid)+.25*curveFit(late,target.late)+.30*(1-offAspect/n))),detail:mid+' cost 3–5, '+late+' cost 6+, '+offAspect+' off-aspect copies',target:null},
  {label:'Removal',score:ratio(removal,target.removal),detail:removal+' recognized removal/capture copies',target:Math.ceil(n*target.removal)},
  {label:'Survivability',score:ratio(defense,target.defense),detail:defense+' protection or healing copies',target:Math.ceil(n*target.defense)},
  {label:'Synergy coverage',score:ratio(linked,target.synergy),detail:linked+' copies with a recognized positive interaction',target:Math.ceil(n*target.synergy)},
  {label:'Finishing pressure',score:ratio(finisher,target.finisher),detail:finisher+' pressure/finisher copies',target:Math.ceil(n*target.finisher)}
 ];
 const ids=[deck.leader,deck.base,...deck.deck.map(r=>r.id),...deck.sideboard.map(r=>r.id)].filter(Boolean);
 const illegal=[...new Set(ids.filter(id=>!legalIds.has(id)))];
 const structural=deckWarnings(deck,new Map(byId));
 const complete=!!context&&total>=50&&known===total&&structural.length===0&&illegal.length===0;
 return {metrics,overall:known&&context?clamp(metrics.reduce((s,m)=>s+m.score,0)/metrics.length):null,total,known,units,curve,offAspect,rated,averageCardScore:rated?scoreSum/rated:null,review,linked,illegal,structural,complete};
}
