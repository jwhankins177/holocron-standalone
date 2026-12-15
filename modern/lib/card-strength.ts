import type {Card} from './model';

export const CARD_SCORE_VERSION = '1.0';
export const keywordPoints: Readonly<Record<string,number>> = {
 Ambush:3, Shielded:3, Support:3, Sentinel:2, Saboteur:2, Hidden:2,
 Overwhelm:1, Grit:1, Smuggle:2, Piloting:1, Plot:2, Fortify:1,
};
export type ScoreLine={label:string;value:number};
export type CardStrength={score:number;stats:number;cost:number;aspects:number;keywords:number;special:number;lines:ScoreLine[];unrated:string[];review:boolean};
export function matchesScoreRange(score:number,min:string,max:string){
 const lower=min.trim()===''?null:Number(min), upper=max.trim()===''?null:Number(max);
 return (lower===null||!Number.isFinite(lower)||score>=lower)&&(upper===null||!Number.isFinite(upper)||score<=upper);
}
const bucket=(n:number)=>Math.min(4,Math.max(1,n));
const number=(s:string)=>/^(a|an|one)$/i.test(s)?1:Number(s);
const amount=(n:number,thresholds:number[])=>1+thresholds.filter(t=>n>=t).length;
function clean(text:string){
 let s=(text||'').replace(/<br\s*\/?\s*>/gi,'\n').replace(/<[^>]*>/g,'').replace(/&nbsp;/gi,' ').replace(/&amp;/gi,'&').replace(/[’‘]/g,"'").replace(/[–—]/g,'-');
 while(/\([^()]*\)/.test(s))s=s.replace(/\([^()]*\)/g,'');
 return s;
}
// Only deterministic, explicit clauses. Unknown text is visible for review,
// never treated as a confirmed zero-value effect.
function effect(text:string):number|null{
 let m:RegExpMatchArray|null;
 if((m=text.match(/^deal (\d+) damage to (?:a|an|target|one) (?:enemy )?(?:non-leader )?unit$/i)))return amount(number(m[1]),[2,4,6]);
 if((m=text.match(/^heal (?:up to )?(\d+) damage from (?:your base|(?:a|an|another|target) friendly unit|(?:a|an|target) unit|a base)$/i)))return amount(number(m[1]),[3,5]);
 if((m=text.match(/^draw (a|one|\d+) cards?$/i)))return Math.min(4,number(m[1])+1);
 if((m=text.match(/^give (?:a|an|another|target) friendly unit (?:a|an|one|\d+) (shield|experience|advantage) tokens?$/i)))return ({shield:3,experience:2,advantage:1})[m[1].toLowerCase()]!;
 if(/^give (?:an|a|target) enemy unit (?:a|one) weakness token$/i.test(text))return 2;
 if(/^defeat (?:an|a|target) enemy non-leader unit$/i.test(text))return 4;
 if(/^defeat (?:an|a|target) enemy upgrade$/i.test(text))return 2;
 if(/^exhaust (?:an|a|target) enemy unit$/i.test(text))return 2;
 if(/^ready (?:a|an|another|target) friendly unit$/i.test(text))return 3;
 if(/^ready (?:all|each) friendly units?$/i.test(text))return 4;
 if(/^return (?:an|a|target) enemy (?:non-leader )?unit to its owner's hand$/i.test(text))return 3;
 if(/^capture (?:an|a|target) enemy (?:non-leader )?unit$/i.test(text))return 3;
 if(/^take control of (?:an|a|target) enemy (?:non-leader )?unit$/i.test(text))return 4;
 if(/^create (?:a|your) force token$/i.test(text))return 1;
 if((m=text.match(/^create (a|one|\d+) credit tokens?$/i)))return bucket(number(m[1]));
 if(/^your opponent discards (?:a|one) card$/i.test(text))return 2;
 if(/^each opponent draws (?:a|one) card$/i.test(text))return -2;
 if(/^this unit can't attack (?:enemy )?(?:bases|units)$/i.test(text))return -2;
 if((m=text.match(/^deal (\d+) damage to this unit$/i)))return -Math.min(3,number(m[1]));
 if((m=text.match(/^this unit gets \+(\d+)\/\+(\d+)( until the end of the phase)?$/i))&&m[1]===m[2])return bucket(number(m[1])+(m[3]?0:1));
 return null;
}
export function cardStrength(card:Card):CardStrength|null{
 if(card.type!=='Unit'||![card.power,card.hp,card.cost].every(v=>typeof v==='number'&&Number.isFinite(v)&&v>=0))return null;
 const stats=card.power!+card.hp!, cost=-2*card.cost!, aspects=-Math.max(0,(card.aspects||[]).length-1);
 const lines:ScoreLine[]=[{label:'Attack + health',value:stats},{label:'Resource cost',value:cost},{label:'Aspect restriction',value:aspects}];
 let keywords=0,special=0;
 const unrated:string[]=[],seen=new Set<string>();
 const add=(label:string,value:number,isKeyword=false)=>{lines.push({label,value});if(isKeyword)keywords+=value;else special+=value};
 const text=clean(card.text);
 for(const raw of text.split(/[\n.;]+/)){
  let clause=raw.trim();if(!clause)continue;
  const fixed=Object.keys(keywordPoints).find(k=>new RegExp('^'+k+'$','i').test(clause));
  if(fixed){if(!seen.has(fixed)){add(fixed,keywordPoints[fixed],true);seen.add(fixed)}continue}
  const alternate=clause.match(/^(Smuggle|Piloting|Plot|Fortify)\s*(?:\[[^\]]+\]|[-:]\s*.+|\d+.*)$/i);
  if(alternate){const k=Object.keys(keywordPoints).find(k=>k.toLowerCase()===alternate[1].toLowerCase())!;if(!seen.has(k)){add(k,keywordPoints[k],true);seen.add(k)}if(/:/.test(clause))unrated.push(clause);continue}
  const variable=clause.match(/^(Raid|Restore|Exploit)\s+(\d+)$/i);
  if(variable){const k=variable[1].toLowerCase();if(!seen.has(k)){add(clause,Number(variable[2]),true);seen.add(k)}continue}
  const bounty=clause.match(/^Bounty\s*:\s*(.+)$/i);
  if(bounty){const v=effect(bounty[1]);if(v!==null&&v>0)add('Bounty: '+bounty[1],-v,true);else unrated.push(clause);continue}
  const trigger=clause.match(/^(When Played|On Attack|When Defeated|Coordinate)\s*:\s*(.+)$/i);
  const v=effect(trigger?trigger[2]:clause);
  if(v!==null){
   const t=trigger?.[1].toLowerCase();
   const mod=t==='when defeated'?-1:t==='on attack'?1:t==='coordinate'?-1:0;
   add(clause,v>0?bucket(v+mod):v);
  }else unrated.push(clause);
 }
 if(card.backText)unrated.push('Reverse-face ability: '+card.backText);
 if(card.epic)unrated.push('Epic action: '+card.epic);
 // A catalog keyword can also be granted to another card, so a metadata-only
 // keyword is not assumed to be printed on this card.
 if(!text.trim()&&card.keywords?.length)unrated.push('Keyword metadata without printed rules: '+card.keywords.join(', '));
 const score=stats+cost+aspects+keywords+special;
 return {score,stats,cost,aspects,keywords,special,lines,unrated,review:unrated.length>0};
}
