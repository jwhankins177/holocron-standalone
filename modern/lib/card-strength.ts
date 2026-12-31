import type {Card} from './model';
import {ABILITY_BUCKETS,abilityBlocks,assessAbility,cleanAbilityText,keywordPoints,pendingAbility,type AbilityAssessment,type AbilityBucket,type Coverage} from './card-ability-buckets';
export {ABILITY_BUCKETS,ABILITY_POINTS,TOKEN_POINTS,TIMING_FACTORS,keywordPoints,scoreDeckFit} from './card-ability-buckets';
export type {AbilityAssessment,AbilityBucket,Coverage,DeckFit} from './card-ability-buckets';
export const CARD_SCORE_VERSION='2.0';
export type ScoreLine={label:string;value:number};
export type CardStrength={score:number;stats:number;cost:number;aspects:number;keywords:number;special:number;lines:ScoreLine[];unrated:string[];review:boolean;abilities:AbilityAssessment[];coverage:Record<Coverage,number>;bucketScores:Partial<Record<AbilityBucket,number>>;abilityPoints:number};
export function matchesScoreRange(score:number,min:string,max:string){
 const lower=min.trim()===''?null:Number(min),upper=max.trim()===''?null:Number(max);
 return (lower===null||!Number.isFinite(lower)||score>=lower)&&(upper===null||!Number.isFinite(upper)||score<=upper);
}
/** Reprints of one mechanical identity must agree on the scoring inputs. */
export function unitStatConflicts(cards:readonly Card[]):Set<string>{
 const inputs=new Map<string,string>(),conflicts=new Set<string>();
 for(const card of cards){
  if(card.type!=='Unit')continue;
  const core=card.core||card.id;
  const signature=JSON.stringify([card.cost,card.power,card.hp,[...(card.aspects||[])].sort()]);
  if(inputs.has(core)&&inputs.get(core)!==signature)conflicts.add(core);
  else inputs.set(core,signature);
 }
 return conflicts;
}

export function cardStrength(card:Card):CardStrength|null{
 if(card.type!=='Unit'||![card.power,card.hp,card.cost].every(v=>typeof v==='number'&&Number.isFinite(v)&&v>=0))return null;
 const text=cleanAbilityText(card.text);
 const scaling=text.match(/(?:^|\n)\s*This unit gets \+(\d+)\/\+(\d+) for each resource you control\.?\s*(?:$|\n)/i);
 if(card.hp===0&&!scaling)return null;
 const printed=card.power!+card.hp!,dynamic=scaling?(Number(scaling[1])+Number(scaling[2]))*card.cost!:0;
 const stats=printed+dynamic,cost=-2*card.cost!,aspects=-Math.max(0,(card.aspects||[]).length-1);
 const lines:ScoreLine[]=[{label:'Printed attack + health',value:printed},{label:'Resource cost',value:cost},{label:'Aspect flexibility heuristic',value:aspects}];
 if(scaling)lines.push({label:'Resource-scaled stats at '+card.cost+' resources',value:dynamic});
 const abilities:AbilityAssessment[]=[],unrated:string[]=[];
 const coverage:Record<Coverage,number>={modeled:0,estimated:0,classified:0,unclassified:0};
 const bucketScores:Partial<Record<AbilityBucket,number>>={};
 let keywords=0,special=0;
 const add=(assessment:AbilityAssessment)=>{
  abilities.push(assessment);coverage[assessment.status]++;
  if(assessment.status!=='modeled')unrated.push(assessment.text+' — '+assessment.notes.join(' '));
  if(assessment.points===null)return;
  const points=assessment.points;
  lines.push({label:assessment.text,value:points});
  if(assessment.keyword)keywords+=points;else special+=points;
  // Budget rounding is assigned to the last component so that bucket sums
  // reconcile exactly to the scored ability, including optional gates.
  const atoms=assessment.atoms;const factor=assessment.factor*(assessment.gateFactor??1);
  const raw=atoms.reduce((s,x)=>s+x.points*x.factor*factor,0);
  const optionalZero=assessment.gateOptional&&points===0&&Math.abs(raw)>.125;
  let subtotal=0;
  for(let i=0;i<atoms.length;i++){
   const atom=atoms[i];const v=optionalZero?0:i===atoms.length-1?points-subtotal:Math.round(atom.points*atom.factor*factor*4)/4;
   bucketScores[atom.bucket]=(bucketScores[atom.bucket]||0)+v;subtotal+=v;
  }
 };
 if(scaling){
  const scale=abilityBlocks(text).find(s=>/^this unit gets \+\d+\/\+\d+ for each resource you control$/i.test(s));
  if(scale){const e=pendingAbility(scale,'Body already valued at printed resource cost; actual stats vary with resources.');add({...e,status:'estimated',buckets:['combat'],points:0,potential:0});}
 }
 const seen=new Set<string>();
 for(const rule of abilityBlocks(text)){
  if(scaling&&/^this unit gets \+\d+\/\+\d+ for each resource you control$/i.test(rule))continue;
  // Only distinct printed keyword lines are deduplicated; repeated triggers
  // are separate printed abilities and are retained.
  const a=assessAbility(rule,card.cost!);
  if(a.keyword&&!/^bounty\b/i.test(rule)){
   const key=rule.toLowerCase();if(seen.has(key))continue;seen.add(key);
  }
  add(a);
 }
 if(card.backText)add(pendingAbility('Reverse-face ability: '+card.backText,'Reverse/alternate face is a separate mode.'));
 if(card.epic)add(pendingAbility('Epic action: '+card.epic,'Epic action requires separate mode analysis.'));
 if(!text.trim()&&card.keywords?.length)add(pendingAbility('Keyword metadata: '+card.keywords.join(', '),'No printed rule text to verify the keywords.'));
 const score=stats+cost+aspects+keywords+special;
 return {score,stats,cost,aspects,keywords,special,lines,unrated,review:coverage.estimated+coverage.classified+coverage.unclassified>0,abilities,coverage,bucketScores,abilityPoints:keywords+special};
}
/** Flag genuine scoring disagreements across reworded/errata printings too.
 * Identical rules bypass the parser, so the large gallery stays inexpensive. */
export function unitScoreConflicts(cards:readonly Card[]):Set<string>{
 const conflicts=unitStatConflicts(cards),first=new Map<string,Card>();
 const rules=(c:Card)=>JSON.stringify([c.text,c.backText,c.epic,...(c.text?.trim()?[]:[...(c.keywords||[])].sort())]);
 for(const card of cards){
  if(card.type!=='Unit')continue;
  const core=card.core||card.id;
  if(conflicts.has(core))continue;
  const prior=first.get(core);
  if(!prior){first.set(core,card);continue}
  if(rules(prior)===rules(card))continue;
  const a=cardStrength(prior),b=cardStrength(card);
  if(a?.score!==b?.score||a?.review!==b?.review)conflicts.add(core);
 }
 return conflicts;
}
