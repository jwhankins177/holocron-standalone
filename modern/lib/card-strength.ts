import type {Card} from './model';

export const CARD_SCORE_VERSION = '1.1';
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
const bucket=(n:number)=>Math.min(5,Math.max(1,n));
const number=(s:string)=>/^(a|an|one)$/i.test(s)?1:Number(s);
const amount=(n:number,thresholds:number[])=>n<=0?0:1+thresholds.filter(t=>n>=t).length;
const unit='(?:enemy )?(?:non-leader )?(?:(?:ground|space) )?unit';
const target='(?:a|an|another|target|one)';
function clean(text:string){
 let s=(text||'').replace(/<br\s*\/?\s*>/gi,'\n').replace(/<[^>]*>/g,'').replace(/&nbsp;/gi,' ').replace(/&amp;/gi,'&').replace(/[’‘]/g,"'").replace(/[‑–—]/g,'-');
 // Strip keyword reminder text, NOT meaningful conditions or timing in abilities.
 s=s.replace(/\((?:When (?:you play|this unit attacks|this unit is defeated|this unit is captured)|After you play|Enemy units in this arena|Units in this arena|When attacking|This unit gets|This unit can't be attacked|While playing this card|You may play this as an upgrade|When you deploy a leader|If this card is a resource|Gain this ability while|Put the other cards)[^()]*\)/gi,'');
 return s;
}
type Effect={value:number;context?:string};
const points=(value:number,context?:string):Effect=>({value,context});

// Exact whole effects only. Do not score a sentence detached from a cost,
// drawback, quoted text, or a Bounty whose beneficiary is the opponent.
function effect(raw:string,referenceCost:number):Effect|null{
 const optional=/^you may\s+/i.test(raw);
 const text=raw.replace(/^you may\s+/i,'').trim();
 let m:RegExpMatchArray|null;
 if((m=text.match(new RegExp('^deal (\\d+) damage to '+target+' '+unit+'$','i'))))return points(amount(number(m[1]),[2,4,6]));
 if((m=text.match(new RegExp('^deal (\\d+) damage to '+target+' (?:'+unit+' or base|base)$','i'))))return points(amount(number(m[1]),[2,4,6]));
 if((m=text.match(/^deal (\d+) damage to (?:the defending player's|an opponent's|the enemy) base$/i)))return points(amount(number(m[1]),[2,4,6]));
 if((m=text.match(/^deal (\d+) indirect damage to (?:an|each) opponent$/i)))return points(amount(number(m[1]),[2,4,6]));
 if(/^deal damage to (?:a|an) (?:enemy )?unit equal to the number of resources you control$/i.test(text))return points(amount(referenceCost,[2,4,6]),'Damage estimated at printed resource cost; varies with resources.');
 if((m=text.match(/^heal (?:up to )?(\d+) damage from (?:your base|(?:a|an|another|target) (?:(?:friendly )?unit|base)|this unit)$/i)))return points(amount(number(m[1]),[3,5]));
 if((m=text.match(/^draw (a|one|\d+) cards?$/i)))return points(number(m[1])>0?Math.min(4,number(m[1])+1):0);
 if((m=text.match(/^give (a|an|one|\d+) (shield|experience|advantage) tokens? to (?:this unit|(?:a|an|another|target) (?:friendly )?unit)$/i))||
    (m=text.match(/^give (?:a|an|another|target) friendly unit (a|an|one|\d+) (shield|experience|advantage) tokens?$/i)))return points(Math.min(5,({shield:3,experience:2,advantage:1})[m[2].toLowerCase()]!*number(m[1])));
 if(/^give (?:an|a|target) enemy unit (?:a|one) weakness token$/i.test(text))return points(2);
 if(/^give (?:a|an|one) weakness token to (?:a|an|target) enemy unit$/i.test(text))return points(2);
 if(/^defeat (?:an|a|target) (?:enemy )?non-leader unit$/i.test(text))return points(4);
 if(/^an opponent chooses a non-leader unit they control\. defeat that unit$/i.test(text))return points(4);
 if((m=text.match(new RegExp('^defeat '+target+' '+unit+' with (\\d+) or less remaining hp$','i'))))return points(amount(number(m[1]),[2,3,5]),'Removal requires an eligible target.');
 if(/^defeat (?:an|a|target) enemy upgrade$/i.test(text))return points(2);
 if(new RegExp('^exhaust '+target+' '+unit+'$','i').test(text))return points(2);
 if(/^ready (?:this unit|(?:a|an|another|target) friendly unit)$/i.test(text))return points(3);
 if(/^ready (?:all|each) friendly units?$/i.test(text))return points(4);
 if(new RegExp("^return "+target+" "+unit+" to its owner's hand$",'i').test(text))return points(3);
 if(/^capture (?:an|a|target) enemy (?:non-leader )?unit$/i.test(text))return points(3);
 if(/^take control of (?:an|a|target) enemy (?:non-leader )?unit$/i.test(text))return points(4);
 if(/^create (?:a|your) force token$/i.test(text))return points(1);
 if((m=text.match(/^create (a|an|one|\d+) credit tokens?$/i)))return points(Math.min(4,number(m[1])));
 if((m=text.match(/^create (a|an|one|\d+) (battle droid|clone trooper|tie fighter|x-wing|beast|mandalorian) tokens?$/i)))return points(Math.min(5,2*number(m[1])));
 if((m=text.match(/^an opponent creates (a|an|one|\d+) (battle droid|clone trooper|tie fighter|x-wing|beast|mandalorian) tokens?$/i)))return points(-Math.min(5,2*number(m[1])));
 if(/^your opponent discards (?:a|one) card$/i.test(text))return points(2);
 if(/^each opponent (?:may )?draws? (?:a|one) card$/i.test(text))return points(-2);
 if(/^discard (?:a|one|1) card from your hand$/i.test(text))return points(optional?0:-2,optional?'Optional discard needs context.':undefined);
 if(/^put this (?:unit|card) into play as a resource and ready it$/i.test(text))return points(5);
 if(/^put this (?:unit|card) into play as a resource$/i.test(text)||/^resource this unit from its owner's discard pile$/i.test(text))return points(4);
 if(/^(?:resource the top card of your deck|put the top card of your deck into play as a resource)$/i.test(text))return points(4);
 if((m=text.match(/^ready (?:up to )?(a|one|\d+) resources?$/i)))return points(Math.min(5,number(m[1])));
 if(/^each opponent may ready a resource$/i.test(text))return points(-1);
 if(/^exhaust a ready friendly resource$/i.test(text))return points(-1);
 // Search/play effects must unambiguously be for the controller and free of
 // additional payments or drawbacks. The cap is potential, not guaranteed hits.
 if((m=text.match(/^search the top \d+ cards of your deck for (?:any number of [a-z -]+units with combined cost (\d+) or less and play each of them for free|(?:a|an) [a-z -]*unit that costs (\d+) or less and play it for free)$/i)))return points(Math.min(5,1+Number(m[1]||m[2])),'Free deployment is estimated; depends on eligible deck hits.');
 if((m=text.match(/^search the top \d+ cards of your deck for (?:up to (\d+) [a-z -]+(?:units|cards|events|upgrades), reveal them, and draw them|(?:a|an) [a-z -]*(?:unit|card|event|upgrade), reveal it, and draw it)$/i)))return points(Math.min(4,1+Number(m[1]||1)),'Search depends on eligible deck hits.');
 if((m=text.match(/^give (?:this unit|(?:a|an|another|target) friendly unit) \+(\d+)\/\+(\d+) for this phase$/i)))return points(Math.min(4,Math.ceil((Number(m[1])+Number(m[2]))/2)));
 if(/^this unit (?:can't|cannot) attack$/i.test(text))return points(-3);
 if(/^this unit (?:can't|cannot) attack (?:enemy )?(?:bases?|units?)$/i.test(text))return points(-2);
 if(/^defeat this unit$/i.test(text))return points(optional?0:-4,optional?'Optional self-defeat needs context.':undefined);
 if((m=text.match(/^deal (\d+) damage to (?:this unit|a friendly unit|your base)$/i)))return points(optional?0:-Math.min(4,number(m[1])),optional?'Optional self-damage needs context.':undefined);
 if((m=text.match(/^this unit gets \+(\d+)\/\+(\d+)( until the end of the phase)?$/i))&&m[1]===m[2])return points(bucket(number(m[1])+(m[3]?0:1)));
 return null;
}
const keywordPattern=Object.keys(keywordPoints).join('|');
// A separate keyword or explicit new trigger can follow a period on the same
// line. Otherwise keep related sentences together (including conditional costs).
const triggerPattern='When Played|On Attack|When Defeated|Coordinate';
function clauses(text:string){
 return text.split(/\n+/).flatMap(line=>{
  if(/["“]/.test(line))return [line]; // quoted abilities are not this card's triggers
  return line.split(new RegExp('[.;]\\s+(?=(?:'+keywordPattern+'|(?:Raid|Restore|Exploit)\\s+\\d+)(?:\\s*(?:$|[.;]))|(?:'+triggerPattern+')\\s*:)','i'));
 }).map(s=>s.trim().replace(/[.;]+$/,'').trim()).filter(Boolean);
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
 // A copy/variable-HP unit has no comparable printed body. Resource-scaling
 // bodies have a transparent reference at printed cost; other zero-HP bodies
 // are unknown, not a fabricated 0/0 unit with a severe negative score.
 const text=clean(card.text);
 const scaling=text.match(/(?:^|\n)\s*This unit gets \+(\d+)\/\+(\d+) for each resource you control\.?\s*(?:$|\n)/i);
 if(card.hp===0&&!scaling)return null;
 const printed=card.power!+card.hp!, dynamic=scaling?(Number(scaling[1])+Number(scaling[2]))*card.cost!:0;
 const stats=printed+dynamic, cost=-2*card.cost!, aspects=-Math.max(0,(card.aspects||[]).length-1);
 const lines:ScoreLine[]=[{label:'Printed attack + health',value:printed},{label:'Resource cost',value:cost},{label:'Aspect flexibility heuristic',value:aspects}];
 if(scaling)lines.push({label:'Resource-scaled stats at '+card.cost+' resources',value:dynamic});
 let keywords=0,special=0;
 const unrated:string[]=[],seen=new Set<string>();
 if(scaling)unrated.push('Actual attack and health vary with resources; estimated at printed cost.');
 const add=(label:string,value:number,isKeyword=false)=>{lines.push({label,value});if(isKeyword)keywords+=value;else special+=value};
 for(const clause of clauses(text)){
  if(scaling&&/^this unit gets \+\d+\/\+\d+ for each resource you control$/i.test(clause))continue;
  const fixed=Object.keys(keywordPoints).find(k=>new RegExp('^'+k+'$','i').test(clause));
  if(fixed){if(!seen.has(fixed)){add(fixed,keywordPoints[fixed],true);seen.add(fixed)}continue}
  const alternate=clause.match(/^(Smuggle|Piloting|Plot|Fortify)\s*(?:\[[^\]]+\]|[-:]\s*.+|\d+.*)$/i);
  if(alternate){const k=Object.keys(keywordPoints).find(k=>k.toLowerCase()===alternate[1].toLowerCase())!;if(!seen.has(k)){add(k,keywordPoints[k],true);seen.add(k)}if(/[,;]|(?:^|\s)(?:pay|defeat|discard|deal)\b/i.test(clause)||/^(?:Plot|Fortify)/i.test(clause))unrated.push('Alternate cost or condition: '+clause);continue}
  const variable=clause.match(/^(Raid|Restore|Exploit)\s+(\d+)$/i);
  if(variable){const k=variable[1].toLowerCase();if(!seen.has(k)){add(clause,Number(variable[2]),true);seen.add(k)}if(k==='exploit')unrated.push('Exploit requires sacrificing friendly units; actual discount depends on board.');continue}
  const bounty=clause.match(/^Bounty\s*[:-]\s*(.+)$/i);
  if(bounty){const v=effect(bounty[1],card.cost!);if(v!==null&&v.value>0){add('Bounty: '+bounty[1],-v.value,true);if(v.context)unrated.push(v.context)}else unrated.push(clause);continue}
  const trigger=clause.match(/^(?:(Coordinate)\s*[-:]\s*)?((?:When Played|On Attack|When Defeated)(?:\s*\/\s*(?:When Played|On Attack|When Defeated))*)\s*:\s*(.+)$/i);
  if(trigger){
   const v=effect(trigger[3],card.cost!);
   if(v!==null){
    const timings=[...new Set(trigger[2].toLowerCase().split(/\s*\/\s*/))];
    const mod=(timings.includes('on attack')?1:timings.length===1&&timings[0]==='when defeated'?-1:0)+(timings.length>1?1:0)-(trigger[1]?1:0);
    add(clause,v.value>0?Math.min(6,Math.max(1,v.value+mod)):v.value);
    if(v.context)unrated.push(v.context);
    if(trigger[1])unrated.push('Coordinate requires sufficient friendly units.');
    continue;
   }
  }
  // Bounded engine/synergy estimates are explicitly provisional. The
  // bonus values are for access to the effect, not assumed trigger counts.
  const aura=clause.match(/^each (?:other )?friendly (?:non-leader )?(?:[a-z -]+ )?units?(?: that costs \d+ or more)? gains? (ambush|shielded|sentinel|saboteur|overwhelm|grit|hidden|support)$/i);
  if(aura){add(clause,2);unrated.push('Team-wide keyword requires eligible friendly units.');continue}
  const engine=clause.match(/^when you play another unit:\s*you may exhaust this unit\. if you do, create (a|an|one|\d+) (battle droid|clone trooper|tie fighter|x-wing|beast|mandalorian) tokens?$/i);
  if(engine){add(clause,Math.min(4,2*number(engine[1])));unrated.push('Token engine requires another unit and an available exhaust.');continue}
  const discount=clause.match(/^if (?:you control (?:another |a |an )?[a-z -]+ unit|you control \d+ or more units|an enemy unit has a bounty), this unit costs (\d+) less to play$/i);
  if(discount){add(clause,Math.min(4,Number(discount[1])));unrated.push('Discount is conditional; printed cost still used.');continue}
  // Standalone printed restrictions may be priced, but a bare draw/damage
  // fragment never inherits a positive value after an unknown cost/condition.
  if(/^this unit (?:can't|cannot) attack(?: (?:enemy )?(?:bases?|units?))?$/i.test(clause)){
   const v=effect(clause,card.cost!)!;add(clause,v.value);continue;
  }
  // Mandatory end-of-phase self-defeat is a material drawback.
  if(/^When the (?:regroup phase|action phase) starts:\s*Defeat this unit$/i.test(clause)){add(clause,-4);continue}
  unrated.push(clause);
 }
 if(card.backText)unrated.push('Reverse-face ability: '+card.backText);
 if(card.epic)unrated.push('Epic action: '+card.epic);
 if(!text.trim()&&card.keywords?.length)unrated.push('Keyword metadata without printed rules: '+card.keywords.join(', '));
 const score=stats+cost+aspects+keywords+special;
 return {score,stats,cost,aspects,keywords,special,lines,unrated,review:unrated.length>0};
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
