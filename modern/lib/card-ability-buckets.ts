import type {Card, Deck} from './model';
import {availability} from './card-intelligence';

// One dictionary for every scoring path. Values are editable heuristics in
// body-stat points (the existing baseline charges two points per resource).
export const ABILITY_BUCKETS = {
 combat:'Combat & stats', removal:'Damage & removal', board:'Tokens & board building',
 cards:'Draw, search & recursion', resources:'Resources & cost', tempo:'Ready, exhaust & attacks',
 protection:'Protection & healing', synergy:'Trait & deck synergy', drawbacks:'Restrictions & drawbacks',
 mechanics:'Alternate modes & special mechanics', unknown:'Unclassified',
} as const;
export type AbilityBucket=keyof typeof ABILITY_BUCKETS;
export const ABILITY_POINTS = {
 draw:2, discard:2, damage:.75, heal:.5, removal:4, capture:3, bounce:3, control:5,
 ready:3, exhaust:2, attack:3, resource:4, readyResource:1.5, cost:2,
 shield:3, experience:2, advantage:1, weakness:2, force:1, credit:2,
 sacrifice:3, selfDefeat:4, cannotAttack:3,
} as const;
export const TOKEN_POINTS:Readonly<Record<string,number>>={
 'battle droid':2,'tie fighter':2,'clone trooper':4,'x-wing':4,'spy':3,
 'beast':6,'mandalorian':7,credit:ABILITY_POINTS.credit,force:ABILITY_POINTS.force,
};
export const keywordPoints: Readonly<Record<string,number>>={
 Ambush:3,Shielded:3,Support:3,Sentinel:2,Saboteur:2,Hidden:2,Overwhelm:1,Grit:1,
 Smuggle:2,Piloting:1,Plot:2,Fortify:1,
};
export const TIMING_FACTORS={played:1,attack:1.25,defeated:.75,action:.85,other:.75,passive:1} as const;
export type Timing=keyof typeof TIMING_FACTORS;
export type Coverage='modeled'|'estimated'|'classified'|'unclassified';
export type DeckRequirement={attributes:string[];minCost?:number;maxCost?:number;name?:string;description:string};
export type Atom={bucket:AbilityBucket;label:string;points:number;factor:number;note?:string;requirement?:DeckRequirement};
export type AbilityAssessment={text:string;buckets:AbilityBucket[];status:Coverage;points:number|null;potential:number|null;timing:Timing[];factor:number;atoms:Atom[];notes:string[];keyword:boolean;gateOptional?:boolean;gateFactor?:number;repeat?:number};
export type DeckFit={points:number;matches:number;lines:{label:string;value:number}[]};
const Q=(n:number)=>Math.round(n*4)/4;
const N=(s:string)=>/^(a|an|one)$/i.test(s)?1:Number(s);
const qty='(?:a|an|one|\\d+)';
const traits=new Set(('armor|bounty|bounty hunter|capital ship|clone|condition|creature|disaster|droid|endor|ewok|fighter|first order|force|fortification|fringe|gambit|gungan|hutt|imperial|innate|inquisitor|item|jawa|jedi|kaminoan|kashyyyk|law|learned|lightsaber|mandalorian|modification|musician|naboo|new republic|night|nihil|officer|official|pilot|plan|rebel|republic|resistance|separatist|sith|spectre|speeder|supply|tactic|tank|tatooine|transport|trick|trooper|tusken|twi\'lek|undead|underworld|vehicle|walker|weapon|wookiee|aggression|command|cunning|heroism|villainy|vigilance|ground|space|token|nontoken').split('|'));
const kwMap=new Map(Object.entries(keywordPoints).map(([k,v])=>[k.toLowerCase(),v]));
const tokenNames=Object.keys(TOKEN_POINTS).join('|');
const tokenUpgrades:Readonly<Record<string,number>>={shield:ABILITY_POINTS.shield,experience:ABILITY_POINTS.experience,advantage:ABILITY_POINTS.advantage,weakness:-ABILITY_POINTS.weakness};
const keywordRe='(?:'+[...Object.keys(keywordPoints),'Raid \\d+','Restore \\d+','Exploit \\d+'].join('|')+')';

export function cleanAbilityText(text:string){
 let s=(text||'').replace(/<br\s*\/?\s*>/gi,'\n').replace(/<[^>]*>/g,'').replace(/&nbsp;/gi,' ').replace(/&amp;/gi,'&').replace(/[’‘]/g,"'").replace(/[‑–—]/g,'-').replace(/[“”]/g,'"');
 // Printed keyword reminders are not additional abilities. Strip only known
 // reminder forms, preserving actual conditions, timing and quoted text.
 s=s.replace(/\((?:When (?:you play|this unit attacks|this unit is defeated|this unit is captured|he attacks|she attacks)|After you play|Enemy units in this arena|Units in this arena|When attacking|While attacking an enemy unit|This unit gets|(?:it|he|she) gets|This unit can't be attacked|While playing this card|You may play this as an upgrade|When you deploy a leader|If this card is a resource|Gain this (?:keyword|ability) while|Put the other cards|reveal (?:a card|cards) from your hand with (?:this aspect icon|these aspect icons among them)|lose your Force token|create your Force token)[^()]*\)/gi,'');
 return s;
}
const independentStart=/^(?:when\b|on attack\b|on defense\b|action\b|at the (?:start|end)\b|while\b|if\b|each\b|this unit\b|friendly\b|enemy\b|attached\b|bounty\b|coordinate\b|(?:raid|restore|exploit)\s+\d+\b)/i;
const printedKeywordStart=new RegExp('^'+keywordRe+'(?:\\s*(?:$|[.(\\[]))','i');
export function abilityBlocks(text:string):string[]{
 const blocks:string[]=[];
 for(const line of cleanAbilityText(text).split(/\n+/)){
  const parts=/"/.test(line)?[line]:line.split(/\.\s*(?=(?:When\s+(?!you do\b)|On Attack\b|On Defense\b|Action\s*[\[:]|At the (?:start|end)\b|Bounty\s*[:-]|Coordinate\s*[:-]))/i);
  // Some imported reprints concatenate the same ability twice without
  // whitespace after the period. Remove only an identical adjacent fragment
  // in that specific malformed representation, not legitimate distinct rules.
  const glued=/\.(?:When|On Attack|On Defense|Action|At the)/i.test(line);
  let previous='';
  for(let part of parts){
   part=part.trim().replace(/[.;]+$/,'').trim();if(!part)continue;
   if(glued&&part.toLowerCase()===previous)continue;previous=part.toLowerCase();
   const keywordList=part.split(/,\s*/);
   if(keywordList.length>1&&keywordList.every(k=>keywordValue(k)!==null)){blocks.push(...keywordList);continue;}

   if(blocks.length&&!independentStart.test(part)&&!printedKeywordStart.test(part)){
    blocks[blocks.length-1]+='. '+part;continue;
   }
   blocks.push(part);
  }
 }
 return blocks;
}
/** Broad tags are deliberately NOT scoring rules. Ambiguous rules remain pending. */
export function classifyAbility(text:string):AbilityBucket[]{
 const b:AbilityBucket[]=[];
 if(/\b(?:gets?|give|gains?|grant|loses?)\b[^.]{0,80}(?:[+-]\d+\s*\/\s*[+-]\d+|\b(?:power|hp|ambush|sentinel|shielded|raid|restore|grit|saboteur|overwhelm|hidden|support)\b)|\b(?:attacking|defending|combat damage|printed power|printed hp|double[^.]{0,35}power|raid is doubled)\b/i.test(text))b.push('combat');
 if(/\b(?:deal|dealt|assign)(?:s|ing)?\b[^.]{0,80}\bdamage\b|\b(?:defeats?|captures?|takes? control of)\b|return [^.]{0,90}to (?:its owner's|your|their) hand/i.test(text))b.push('removal');
 if(/\b(?:create|play|put)\b[^.]{0,90}\b(?:tokens?|units?|upgrades?)\b|\b(?:shield|experience|weakness|advantage|credit|force) tokens?\b|\btoken upgrades?\b|\battach(?:es|ed)?\b[^.]{0,40}\bupgrades?\b/i.test(text))b.push('board');
 if(/\b(?:draw|discard|search|reveal|look at|return)\b[^.]{0,90}\b(?:cards?|deck|hand|discard pile|units?|upgrades?|events?)\b|\b(?:hand|discard pile)\b/i.test(text))b.push('cards');
 if(/\b(?:resources?|discount|free|pay|pays|cost|costs|costing|less to play|aspect penalty)\b/i.test(text))b.push('resources');
 if(/\b(?:ready|exhaust|attack with|attack again|initiative|can attack|may attack|additional regroup phase)\b/i.test(text))b.push('tempo');
 if(/\b(?:heal|prevent|shield|protect|sentinel|restore|cannot be|can't be|ignore)\b/i.test(text))b.push('protection');
 if(/\b(?:friendly|other|each)\b[^.]{0,90}\b(?:beast|creature|capital ship|trooper|imperial|rebel|wookiee|droid|vehicle|clone|pilot|jedi|sith|separatist|underworld|mandalorian|fighter|transport|leader|non-leader|unique|heroism|villainy|vigilance|command|aggression|cunning|force|token)\b|\b(?:coordinate|exploit|piloting|smuggle|plot|fortify)\b/i.test(text))b.push('synergy');
 if(/\b(?:can.t|cannot|may not|must|unless|bounty|defeat this|discard a card from your hand|opponent draws|opponent creates|pay)\b/i.test(text))b.push('drawbacks');
 if(/\b(?:reverse-face|epic action|alternative|piloting|smuggle|plot|fortify|coordinate|exploit|use the force|force token|cop(?:y|ies)|transform|flip|deploy|disclose|captures?|rescue|indirect damage|abilities|ability|attach(?:es|ed)?|detach(?:es|ed)?|trait|keywords?)\b/i.test(text))b.push('mechanics');
 return b.length?b:['unknown'];
}
type Target={side:'friendly'|'enemy'|'any'|'both';count:number;factor:number;note?:string;req?:DeckRequirement;kind:'unit'|'base'|'upgrade'|'resource';self?:boolean};
function attrs(s:string):string[]|null{
 s=s.trim();if(!s)return [];
 if(traits.has(s))return [s];
 // Multiple adjectives are allowed only when the entire string can be
 // explained by catalog traits/aspects/arena, not arbitrary text.
 const ordered=[...traits].sort((a,b)=>b.length-a.length),result:string[]=[];
 while(s){const a=ordered.find(t=>s===t||s.startsWith(t+' '));if(!a)return null;result.push(a);s=s.slice(a.length).trim()}
 return result;
}
function target(raw:string):Target|null{
 let t=raw.trim().toLowerCase().replace(/\s+/g,' ');
 if(/^(?:this unit|him|her|itself)$/.test(t))return {side:'friendly',count:1,factor:1,kind:'unit',self:true};
 if(/^(?:your|your own) base$/.test(t))return {side:'friendly',count:1,factor:1,kind:'base'};
 if(/^(?:the defending player's|an opponent's|the enemy|each enemy|an enemy|the opponent's) base$/.test(t))return {side:'enemy',count:1,factor:1,kind:'base'};
 if(/^(?:the defender|the attacker|the attacking unit|the defending unit)$/.test(t))return {side:'enemy',count:1,factor:.8,kind:'unit',note:'Combat target must be an enemy unit.'};
 let count=1, factor=1, note:string|undefined, mass=false, m:RegExpMatchArray|null;
 if((m=t.match(/^(?:each of )?up to (\d+)\s+/))){count=Number(m[1]);t=t.slice(m[0].length);factor=.7;note='Up-to targets: availability estimate.';}
 else if((m=t.match(/^(?:each of )?(?:any number of|all|each|every)\s+/))){count=2;mass=true;t=t.slice(m[0].length);factor=.65;note='Open-ended targets: reference of two.';}
 else if((m=t.match(/^(\d+)\s+/))){count=Number(m[1]);t=t.slice(m[0].length)}
 else t=t.replace(/^(?:a|an|another|target|one|the|one of your)\s+/,'');
 t=t.replace(/^(?:other|another)\s+/,'');
 let side:Target['side']='any';
 if(t.startsWith('enemy ')){side='enemy';t=t.slice(6)}
 else if(t.startsWith('friendly ')){side='friendly';t=t.slice(9)}
 else if(t.startsWith('your ')){side='friendly';t=t.slice(5)}
 else if((m=t.match(/^(damaged|undamaged|exhausted|ready|upgraded) (enemy|friendly) /))){side=m[2] as Target['side'];t=m[1]+' '+t.slice(m[0].length);}
 else if(mass)side='both';
 if((m=t.match(/^(.*?)(units?|bases?|upgrades?|resources?)(?:\s+(.*))?$/))){
  const kind=m[2].replace(/s$/,'') as Target['kind'];
  const desc=m[1].trim().replace(/\b(?:non-leader|non-unique|unique|non-token|damaged|undamaged|exhausted|ready|upgraded)\b/g,'').replace(/\s+/g,' ').trim();
  const attributes=attrs(desc);if(attributes===null)return null;
  const qualifier=m[3]||'';let minCost:number|undefined,maxCost:number|undefined;
  if((m[1].trim()!==desc&&/\b(?:non-unique|unique|non-token|damaged|undamaged|exhausted|ready|upgraded)\b/.test(m[1]))||qualifier){
   if(qualifier&&!/^(?:that costs \d+ or (?:less|more)|with \d+ or less (?:remaining hp|power)|with (?:a bounty|a shield token on it|one or more keywords|no upgrades|\d+ or more damage|\d+ or more power)|that (?:is damaged|is exhausted|was played this phase|you control))$/.test(qualifier))return null;
   const limit=qualifier.match(/^that costs (\d+) or (less|more)$/);if(limit){if(limit[2]==='less')maxCost=Number(limit[1]);else minCost=Number(limit[1]);}
   factor*=.75;note='Restricted target: estimated availability.';
  }
  if(attributes.length){factor*=.75;note='Specific trait/aspect/arena target.';}
  const req=kind==='unit'&&side!=='enemy'&&(attributes.length||minCost!==undefined||maxCost!==undefined)?{attributes,minCost,maxCost,description:raw}:undefined;
  if(kind==='unit'&&side==='any'&&!note)note='Requires an eligible unit target.';
  if(kind==='base'&&side==='both')count=1; // two-sided base effects are not net one-sided value
  return {side,count,factor,kind,note,req};
 }
 return null;
}
function a(bucket:AbilityBucket,label:string,points:number,factor=1,note?:string,requirement?:DeckRequirement):Atom{return {bucket,label,points,factor,note,requirement}}
function relative(t:Target,benefit:'friendly'|'enemy') {
 if(t.side==='both')return 0;
 return t.side==='any'||t.side===benefit?1:-1;
}
function targetEffect(bucket:AbilityBucket,label:string,raw:number,t:Target,benefit:'friendly'|'enemy',extra=1):Atom{
 const value=raw*t.count*relative(t,benefit);
 return a(value<0?'drawbacks':bucket,label,value,t.factor*extra,t.side==='both'?'Both sides affected; no net direction assumed.':t.note,benefit==='friendly'?t.req:undefined);
}
function keywordValue(text:string):number|null{
 const k=text.toLowerCase().trim();if(kwMap.has(k))return kwMap.get(k)!;
 const v=k.match(/^(raid|restore|exploit) (\d+)$/);return v?Number(v[2])*(v[1]==='restore'?.5:1):null;
}
type AtomResult=Atom[]|null;
function atomic(raw:string,referenceCost:number):AtomResult{
 let t=raw.trim().replace(/[.;]+$/,'').replace(/^you may\s+/i,'').trim().toLowerCase(),m:RegExpMatchArray|null,u:Target|null;
 let duration=1; const time=t.match(/\s+(?:until the end of the phase|for this phase|for this attack|while attacking|while defending|when attacking|when defending|while this unit is in play)$/);
 if(time){duration=/attack|defending/.test(time[0])?.5:/phase/.test(time[0])?.75:1;t=t.slice(0,-time[0].length);}
 // State-dependent or unrecognized qualifiers are not silently removed.
 if((m=t.match(/^deal (\d+) (?:indirect )?damage to (.+)$/))&&(u=target(m[2].replace(/ unit or base$/,' unit'))))return [targetEffect('removal','Damage',Number(m[1])*ABILITY_POINTS.damage,u,'enemy',/indirect/.test(t)?.8:1)];
 if((m=t.match(/^deal (\d+) indirect damage to (?:an|each) opponent$/)))return [a('removal','Indirect damage',Number(m[1])*ABILITY_POINTS.damage,.8,'Opponent assigns indirect damage.')];
 if((m=t.match(/^deal damage to (.+) equal to the number of resources you control$/))&&(u=target(m[1])))return [targetEffect('removal','Resource-scaled damage',referenceCost*ABILITY_POINTS.damage,u,'enemy',.7),a('resources','Resource reference',0,1,'Damage uses printed resource cost as reference.')];
 if((m=t.match(/^heal (?:up to )?(\d+) damage from (.+)$/))&&(u=target(m[2].replace(/ unit or base$/,' unit'))))return [targetEffect('protection','Healing',Number(m[1])*ABILITY_POINTS.heal,u,'friendly')];
 if((m=t.match(/^draw (a|one|\d+) cards?$/)))return [a('cards','Card draw',N(m[1])*ABILITY_POINTS.draw)];
 if((m=t.match(/^draw (\d+) more cards? during the regroup phase$/)))return [a('cards','Recurring regroup draw',Number(m[1])*ABILITY_POINTS.draw,1.25,'Reference assumes a little more than one regroup.')];
 if((m=t.match(/^(?:an|each|your) opponent (?:may )?draws? (a|one|\d+) cards?$/)))return [a('drawbacks','Opponent draws',-N(m[1])*ABILITY_POINTS.draw)];
 if((m=t.match(/^each player draws (a|one|\d+) cards?$/)))return [a('cards','Symmetric draw',0,1,'All players receive the effect.')];
 if((m=t.match(/^(?:an|each|your) opponent discards? (a|one|\d+) cards?(?: from their hand)?$/)))return [a('cards','Opponent discards',N(m[1])*ABILITY_POINTS.discard)];
 if((m=t.match(/^discard (a|one|\d+) cards? from your hand$/)))return [a('drawbacks','Discard cost',-N(m[1])*ABILITY_POINTS.discard)];
 if((m=t.match(/^discard (a|one|\d+) cards? from (?:an opponent's|the defending player's) deck$/)))return [a('cards','Deck discard',N(m[1])*.25,1,'Milling is not direct card advantage.')];
 if((m=t.match(/^give (a|an|one|\d+) (shield|experience|advantage|weakness) tokens? to (.+)$/))&&(u=target(m[3])))return [targetEffect(m[2]==='shield'?'protection':'board',m[2]+' token',Math.abs(tokenUpgrades[m[2]])*N(m[1]),u,m[2]==='weakness'?'enemy':'friendly')];
 if((m=t.match(/^give (.+) (a|an|one|\d+) (shield|experience|advantage|weakness) tokens?$/))&&(u=target(m[1])))return [targetEffect(m[3]==='shield'?'protection':'board',m[3]+' token',Math.abs(tokenUpgrades[m[3]])*N(m[2]),u,m[3]==='weakness'?'enemy':'friendly')];
 if((m=t.match(new RegExp('^(?:(an|each|your) opponent creates|create) (?:up to )?('+qty+') ('+tokenNames+') tokens?$')))){
  const amount=TOKEN_POINTS[m[3]]*N(m[2]),enemy=!!m[1];return [a(enemy?'drawbacks':m[3]==='credit'?'resources':m[3]==='force'?'mechanics':'board',m[3]+' token',amount*(enemy?-1:1),/up to/.test(t)?.8:1)];
 }
 if(/^(?:the force is with you|create (?:your|a) force token)$/.test(t))return [a('mechanics','Force token',ABILITY_POINTS.force)];
 if((m=t.match(/^defeat (.+)$/))&&(u=target(m[1]))){
  const base=u.kind==='resource'?ABILITY_POINTS.resource:u.kind==='upgrade'?2.5:u.self?ABILITY_POINTS.selfDefeat:u.side==='friendly'?ABILITY_POINTS.sacrifice:ABILITY_POINTS.removal;
  return [targetEffect(u.kind==='resource'?'resources':'removal','Defeat '+u.kind,base,u,'enemy')];
 }
 if((m=t.match(/^(?:capture|this unit captures) (.+)$/))&&(u=target(m[1])))return [targetEffect('removal','Capture',ABILITY_POINTS.capture,u,'enemy')];
 if((m=t.match(/^take control of (.+)$/))&&(u=target(m[1])))return [targetEffect('removal','Take control',ABILITY_POINTS.control,u,'enemy')];
 if(/^an opponent takes control of this unit$/.test(t))return [a('drawbacks','Opponent takes control',-Math.max(ABILITY_POINTS.selfDefeat,referenceCost*ABILITY_POINTS.cost))];
 if((m=t.match(/^an opponent heals (\d+) damage from their base$/)))return [a('drawbacks','Opponent healing',-Number(m[1])*ABILITY_POINTS.heal)];
 if((m=t.match(/^(?:an|each) opponent may ready (a|one|\d+) resources?$/)))return [a('drawbacks','Opponent resource ready',-N(m[1])*ABILITY_POINTS.readyResource)];
 if(/^this unit (?:can|may) attack (?:units in either arena|space units|units in the ground arena|ground units)$/.test(t))return [a('tempo','Cross-arena attack flexibility',1.5,.8,'Requires a legal target in the other arena.')];
 if(/^friendly units can attack bases while using ambush$/.test(t))return [a('synergy','Ambush base attack flexibility',2,.5,'Requires friendly Ambush units.')];
 if(/^a deck can have up to \d+ copies of this card$/.test(t))return [a('mechanics','Deckbuilding copy limit',0,1,'Deckbuilding flexibility, not a standalone board effect.')];
 if((m=t.match(/^this unit gets ([+-]\d+)\/([+-]\d+) for each (.+)$/))&&(u=target(m[3]))){
  const v=(Number(m[1])+Number(m[2]))*Math.min(2,u.count===1?2:u.count);return [a(v<0?'drawbacks':'combat','Scaling stats',v,u.factor*.6,'Reference assumes two eligible units/cards, not a guaranteed board.',u.req)];
 }
 if((m=t.match(/^this unit gets ([+-]\d+)\/([+-]\d+) for each upgrade on (?:him|her|it|this unit)$/)))return [a('combat','Upgrade-scaled stats',Number(m[1])+Number(m[2]),.5,'One-upgrade reference.')];
 if((m=t.match(/^this unit gains (raid \d+|restore \d+) for each (.+)$/))&&(u=target(m[2])))return [a('combat','Scaling keyword',(keywordValue(m[1])||0)*2,u.factor*.6,'Reference assumes two eligible units/resources.',u.req)];
 if((m=t.match(/^create (a|an|one|\d+) (battle droid|clone trooper|tie fighter|x-wing|spy|beast|mandalorian|credit) tokens? for each (.+)$/))&&(u=target(m[3])))return [a('board','Scaling '+m[2]+' generation',TOKEN_POINTS[m[2]]*N(m[1])*2,u.factor*.6,'Reference assumes two eligible targets.',u.req)];

 if((m=t.match(/^choose (.+?)\. (?:its owner|that unit's owner) puts it on the top or bottom of their deck$/))&&(u=target(m[1])))return [targetEffect('removal','Return to deck',3.5,u,'enemy',.85),a('cards','Owner chooses deck position',0,1,'Owner chooses top or bottom of deck.')];
 if((m=t.match(/^return (.+) to (?:its|their) owner's hand$/))&&(u=target(m[1])))return [targetEffect('removal','Return to hand',ABILITY_POINTS.bounce,u,'enemy')];
 if((m=t.match(/^return (.+) from your discard pile to your hand$/))&&(u=target(m[1])))return [targetEffect('cards','Recover card',ABILITY_POINTS.draw,u,'friendly')];
 if(/^return (?:a|one) card from your discard pile to your hand$/.test(t))return [a('cards','Recover card',ABILITY_POINTS.draw,.8,'Requires a discard pile target.')];
 if((m=t.match(/^(ready|exhaust) (.+)$/))&&(u=target(m[2])))return [targetEffect(u.kind==='resource'?'resources':'tempo',m[1]+' '+u.kind,u.kind==='resource'?ABILITY_POINTS.readyResource:m[1]==='ready'?ABILITY_POINTS.ready:ABILITY_POINTS.exhaust,u,m[1]==='ready'?'friendly':'enemy')];
 if((m=t.match(/^attack with (.+?)(?:, even if (?:it's|it is) exhausted)?$/))&&(u=target(m[1])))return [targetEffect('tempo','Additional attack',ABILITY_POINTS.attack,u,'friendly')];
 if((m=t.match(/^pay (\d+)(?: resources?)?$/)))return [a('drawbacks','Resource payment',-Number(m[1])*ABILITY_POINTS.cost)];
 if(/^use the force$/.test(t))return [a('drawbacks','Spend Force token',-ABILITY_POINTS.force)];
 if(/^exhaust this unit$/.test(t))return [a('drawbacks','Exhaust self',-ABILITY_POINTS.exhaust)];
 if(/^put this (?:unit|card) into play as a resource and ready it$/.test(t))return [a('resources','Permanent ready resource',ABILITY_POINTS.resource+ABILITY_POINTS.readyResource)];
 if(/^(?:put this (?:unit|card) into play as a resource|resource this unit from its owner's discard pile|resource the top card of your deck|put the top card of your deck into play as a resource)$/.test(t))return [a('resources','Permanent resource',ABILITY_POINTS.resource)];
 if((m=t.match(/^resource (a|one|\d+) cards? from your hand$/)))return [a('resources','Resource from hand',N(m[1])*(ABILITY_POINTS.resource-ABILITY_POINTS.draw),.85,'Spends a hand card.')];
 if((m=t.match(/^this unit costs (\d+) (less|more) to play$/)))return [a(m[2]==='less'?'resources':'drawbacks','Play cost change',Number(m[1])*ABILITY_POINTS.cost*(m[2]==='less'?1:-1))];
 if((m=t.match(/^the next (?:[a-z -]+ )?card you play this phase costs (\d+) (?:resources? )?less$/)))return [a('resources','Next card discount',Number(m[1])*ABILITY_POINTS.cost,.65,'Requires another eligible play.')];
 if((m=t.match(/^each (?:[a-z -]+ )?(?:card|unit|event|upgrade)s? you play costs? (\d+) (?:resources? )?less$/)))return [a('resources','Recurring discount',Number(m[1])*ABILITY_POINTS.cost,.65,'One eligible discounted play reference.')];
 if((m=t.match(/^search the top \d+ cards of your deck for up to (\d+) units that each cost (\d+) or less, play them for free, and deal (\d+) damage to each of them$/))){
  const count=Number(m[1]);return [a('resources','Search and free deployment',count*Number(m[2])*ABILITY_POINTS.cost,.6,'Eligible deck hits and costs vary.'),a('drawbacks','Damage to deployed units',-count*Number(m[3])*ABILITY_POINTS.damage,.6,'Damage applies when eligible units are deployed.')];
 }
 if((m=t.match(/^search (?:the top \d+ cards of )?your deck for (?:any number of [a-z -]+units with combined cost (\d+) or less and play each of them for free|(?:a|an) [a-z -]*unit that costs (\d+) or less and play it for free)$/)))return [a('resources','Search and free deployment',Number(m[1]||m[2])*ABILITY_POINTS.cost,.6,'Eligible deck hits and actual deployment cost vary.')];
 if((m=t.match(/^search (?:the top \d+ cards of )?your deck for (?:up to (\d+) [a-z -]+(?:units|cards|events|upgrades), reveal them, and draw them|(?:a|an) [a-z -]*(?:unit|card|event|upgrade), reveal it, and draw it)$/)))return [a('cards','Search and draw',Number(m[1]||1)*ABILITY_POINTS.draw,.65,'Search requires eligible hits.')];
 if((m=t.match(/^play (?:a|an) ([a-z -]+)?(?:unit|event|upgrade|card) that costs (\d+) or less from (?:your hand|your discard pile|your hand or discard pile) for free$/)))return [a('resources','Free play',Number(m[2])*ABILITY_POINTS.cost,.6,'Requires an eligible card in the source zone.')];
 if((m=t.match(/^give (.+) ([+-]\d+)\/([+-]\d+)$/))||(m=t.match(/^(.+?) gets? ([+-]\d+)\/([+-]\d+)$/))){
  u=target(m[1]);if(u){const val=Number(m[2])+Number(m[3]);return [targetEffect('combat','Stat modification',Math.abs(val),u,val>=0?'friendly':'enemy',duration)];}
 }
 if((m=t.match(/^(.+?) gains? (.+)$/))||(m=t.match(new RegExp('^give (.+?) ('+keywordRe+')$','i')))){
  u=target(m[1]);const ks=m[2].split(/,\s*| and /).map(keywordValue);
  if(u&&ks.every(v=>v!==null))return [targetEffect('combat','Granted keyword',ks.reduce<number>((s,v)=>s+(v||0),0),u,'friendly',duration)];
 }
 if(/^prevent all combat damage that would be dealt to this unit(?: for this attack)?$/.test(t))return [a('protection','Combat prevention',3,.75)];
 if(/^this unit (?:can't|cannot) be attacked$/.test(t))return [a('protection','Attack protection',3,duration)];
 if(/^this unit (?:can't|cannot) attack$/.test(t))return [a('drawbacks','Cannot attack',-ABILITY_POINTS.cannotAttack)];
 if(/^this unit (?:can't|cannot) attack (?:enemy )?(?:bases?|units?)$/.test(t))return [a('drawbacks','Attack restriction',-2)];
 if(/^this unit (?:can't|cannot) have upgrades$/.test(t))return [a('drawbacks','Upgrade restriction',-1)];
 if(/^this unit enters play ready$/.test(t))return [a('tempo','Enters ready',ABILITY_POINTS.ready)];
 if(/^this unit enters play exhausted$/.test(t))return [a('drawbacks','Enters exhausted',0)];
 if(/^an opponent chooses a non-leader unit they control\. defeat that unit$/.test(t))return [a('removal','Opponent chooses removal target',ABILITY_POINTS.removal,.85,'Opponent chooses the unit.')];
 return null;
}

type Gate={factor:number;note:string;requirement?:DeckRequirement};
function condition(raw:string):Gate{
 const s=raw.trim().toLowerCase();
 const controlled=s.match(/^you control (.+)$/);
 if(controlled){
  const named=controlled[1].match(/^(.+?)\s*\(as a (?:leader or unit|unit or leader)\)$/);
  if(named)return {factor:.5,note:'Requires a named card in play.',requirement:{name:named[1],attributes:[],description:controlled[1]}};
  const t=target(controlled[1]);
  if(t?.kind==='unit'&&t.req)return {factor:.6,note:'Requires an eligible unit in play.',requirement:t.req};
  if(t?.kind==='unit')return {factor:.6,note:'Requires a unit in play.'};
 }
 if(/\b(?:initiative|undamaged|damaged|exhausted|attacking|defending|damage on|upgraded|resource|defeated|played|in play|control|discard pile|base|bounty|force)\b/.test(s))return {factor:.5,note:'Board/game-state condition: '+raw};
 return {factor:.5,note:'Conditional effect: '+raw};
}
type Parsed={atoms:Atom[];gate?:Gate;optional:boolean;notes:string[];conditional:boolean};
function simple(raw:string,referenceCost:number):Parsed|null{
 let t=raw.trim().replace(/[.;]+$/,'').trim();
 let gate:Gate|undefined,m:RegExpMatchArray|null;
 if((m=t.match(/^(?:if|while)\s+(.+?),\s*(.+)$/i))){
  if(/^(?:you do|you don't|they do|they don't|so|not)$/i.test(m[1]))return null;
  gate=condition(m[1]);t=m[2].trim();if(/this unit/i.test(m[1]))t=t.replace(/^(?:it|he|she) (gets?|gains?)/i,'this unit $1');
 }else if((m=t.match(/^while\s+(.+?)\s+(this unit|he|she|it) (gets?|gains?)\s+(.+)$/i))){
  gate=condition(m[1]);t='This unit '+m[3]+' '+m[4];
 }
 const optional=/^you may\s+/i.test(t);
 const atoms=atomic(t,referenceCost);
 if(atoms)return {atoms,gate,optional,notes:[],conditional:!!gate};
 return null;
}
function applyGate(p:Parsed):Atom[]{
 // Payoffs and mandatory costs within a condition use the same factor. A
 // negative standalone optional action is avoidable, not a drawback.
 let atoms=p.atoms.map(x=>({...x,factor:x.factor*(p.gate?.factor??1),note:[x.note,p.gate?.note].filter(Boolean).join(' ')||undefined,requirement:p.gate?.requirement??x.requirement}));
 if(p.optional&&atoms.reduce((s,x)=>s+x.points*x.factor,0)<=0)atoms=atoms.map(x=>({...x,points:0,note:[x.note,'Optional net-negative action can be skipped.'].filter(Boolean).join(' ')}));
 return atoms;
}
function parseSequence(raw:string,referenceCost:number):Parsed|null{
 // Apply the condition to the complete dependent effect, including any
 // conjunction/payment. Multiple independent conditions are deferred.
 const leading=raw.match(/^(?:if|while)\s+(.+?),\s*(.+)$/i);
 if(leading&&!/^(?:you do|you don't|they do|they don't|so|not)$/i.test(leading[1])){
  if(/\.\s*if (?!you do,)/i.test(leading[2]))return null;
  const effect=/this unit/i.test(leading[1])?leading[2].replace(/^(?:it|he|she) (gets?|gains?)/i,'this unit $1'):leading[2];
  const result=parseSequence(effect,referenceCost);if(!result)return null;
  const gate=condition(leading[1]);
  return {atoms:applyGate({...result,gate,optional:false}),optional:result.optional,notes:result.notes,conditional:true};
 }
 const first=simple(raw,referenceCost);if(first)return first;
 // These exact compound forms refer to the same target, not an extra
 // separate printed keyword. Their target is retained for both effects.
 let m:RegExpMatchArray|null;
 if((m=raw.match(/^(.+?) (gets? [+-]\d+\/[+-]\d+) and gains? (.+)$/i))){
  const x=simple(m[1]+' '+m[2],referenceCost),y=simple(m[1]+' gains '+m[3],referenceCost);
  if(x&&y)return {atoms:[...applyGate(x),...applyGate(y)],optional:false,notes:[],conditional:x.conditional||y.conditional};
 }
 // The number and cost of reveals are known; the hit rate is not. A
 // one-of-two qualifying reference retains the mandatory downside.
 if((m=raw.match(/^reveal the top card of your deck and an opponent's deck\. for each card that costs (\d+) or more revealed this way, this unit gets ([+-]\d+)\/([+-]\d+) for this phase$/i))){
  const points=Number(m[2])+Number(m[3]);
  return {atoms:[a(points<0?'drawbacks':'combat','Reveal-dependent stats',points,.75,'Reference: one of two revealed cards meets the cost requirement; actual decks vary.')],optional:false,notes:[],conditional:true};
 }
 // Same verb, explicit second amount. Only safe for exact damage grammar.
 if((m=raw.match(/^(you may )?deal (\d+ damage to .+?) and (\d+ damage to .+)$/i))){
  const x=simple('Deal '+m[2],referenceCost),y=simple('Deal '+m[3],referenceCost);
  if(x&&y)return {atoms:[...applyGate(x),...applyGate(y)],optional:!!m[1],notes:[],conditional:false};
 }
 // A payment/other action preceding "if you do" is part of the SAME
 // ability. Never score the payoff if the prerequisite is unrecognized.
 const paid=raw.match(/^(.+?)[.;]\s*if you do,\s*(.+)$/i);
 if(paid){
  const x=simple(paid[1],referenceCost),y=parseSequence(paid[2],referenceCost);
  if(!x||!y)return null;
  // Preserve the optional payment's cost in the net result.
  const pay={...x,optional:false},result={...y,optional:false};
  return {atoms:[...applyGate(pay),...applyGate(result)],optional:x.optional,notes:['Payoff depends on performing the preceding effect.'],conditional:true};
 }
 // Split only complete effect sentences. Unknown fragments make the entire
 // printed ability pending, not an isolated positive reward.
 const parts=raw.split(/\.\s+(?:then,?\s+)?|;\s+|,?\s+and\s+(?=(?:deal|heal|draw|give|ready|exhaust|create|defeat|return|resource|pay|discard|capture)\b)/i);
 if(parts.length>1&&parts.length<=8){
  const parsed=parts.map(s=>simple(s,referenceCost));
  if(parsed.every(p=>p!==null)&&!parsed.some(p=>p!.optional&&p!.atoms.some(x=>x.points<0)))return {atoms:parsed.flatMap(p=>applyGate(p!)),optional:false,notes:[],conditional:parsed.some(p=>p!.conditional)};
 }
 return null;
}
function actionCost(raw:string,referenceCost:number):Atom[]|null{
 const s=raw.replace(/[{}]/g,'').trim().toLowerCase();
 const pieces=s.split(/,\s*/);const out:Atom[]=[];
 for(const part of pieces){
  if(part==='exhaust'){out.push(a('drawbacks','Exhaust action cost',-ABILITY_POINTS.exhaust));continue}
  const n=part.match(/^c\s*=\s*(\d+)$/);if(n){out.push(a('drawbacks','Resource action cost',-Number(n[1])*ABILITY_POINTS.cost));continue}
  const parsed=atomic(part,referenceCost);if(!parsed||parsed.some(x=>x.points>0))return null;out.push(...parsed)
 }
 return out;
}
const keywordBucket=(k:string):AbilityBucket=>/shielded|sentinel|hidden|restore/i.test(k)?'protection':/smuggle|piloting|plot|fortify|exploit/i.test(k)?'mechanics':/ambush|support/i.test(k)?'tempo':'combat';
function assess(text:string,timings:Timing[],atoms:Atom[],notes:string[],estimated:boolean,keyword=false,optional=false,gateFactor=1,invert=false):AbilityAssessment{
 const uniqueTimings=[...new Set(timings)],timing=Math.min(2.25,uniqueTimings.reduce((s,t)=>s+TIMING_FACTORS[t],0)||1);
 const signedAtoms=invert?atoms.map(x=>({...x,points:-x.points,bucket:x.points>0?'drawbacks':x.bucket} as Atom)):atoms;
 let net=atoms.reduce((s,x)=>s+x.points*x.factor,0)*timing*gateFactor;
 let potential=atoms.reduce((s,x)=>s+x.points,0)*timing;
 if(optional){net=Math.max(0,net);potential=Math.max(0,potential);}
 if(invert){net=-net;potential=-potential;}
 const buckets=[...new Set<AbilityBucket>(signedAtoms.map(x=>x.bucket))];
 if(signedAtoms.some(x=>x.requirement)&&!buckets.includes('synergy'))buckets.push('synergy');
 if(invert&&!buckets.includes('drawbacks'))buckets.push('drawbacks');
 const extraNotes=[...new Set([...notes,...signedAtoms.flatMap(x=>x.note?[x.note]:[])])];
 const status:Coverage=estimated||gateFactor!==1||extraNotes.length>0||signedAtoms.some(x=>x.requirement||x.factor!==1)?'estimated':'modeled';
 return {text,buckets,status,points:Q(net),potential:Q(potential),timing:uniqueTimings,factor:timing,atoms:signedAtoms,notes:extraNotes,keyword,gateOptional:optional,gateFactor,repeat:timing};
}
export function pendingAbility(text:string,reason='No complete safe scoring pattern.'):AbilityAssessment{
 const buckets=classifyAbility(text);
 return {text,buckets,status:buckets[0]==='unknown'?'unclassified':'classified',points:null,potential:null,timing:[],factor:0,atoms:[],notes:[reason],keyword:false};
}
export function assessAbility(text:string,referenceCost:number):AbilityAssessment{
 let raw=text.trim(),m:RegExpMatchArray|null;const notes:string[]=[];
 // Quoted abilities belong to the attached/target unit and are not free
 // text for the base unit. They are classified for later mode/deck review.
 if(/"/.test(raw))return pendingAbility(raw,'Quoted or granted text requires a separate ability scope.');
 let coordinate=false;
 if(/^coordinate\s*[:-]\s*/i.test(raw)){coordinate=true;raw=raw.replace(/^coordinate\s*[:-]\s*/i,'');notes.push('Coordinate requires three friendly units.');}
 const bounty=raw.match(/^bounty\s*[:-]\s*(.+)$/i);
 if(bounty){
  const parsed=parseSequence(bounty[1],referenceCost);
  if(!parsed)return pendingAbility(text,'Bounty benefit not fully modeled; it belongs to the opponent.');
  return assess(text,['defeated'],applyGate({...parsed,optional:false}),parsed.notes,parsed.conditional,true,true,1,true);
 }
 const fixed=keywordValue(raw);
 if(fixed!==null){
  const k=raw.split(/\s+/)[0];const special=/^(exploit|smuggle|piloting|plot|fortify)$/i.test(k);
  const value= /^exploit\b/i.test(raw)?fixed*.5:fixed;
  if(/^exploit\b/i.test(raw))notes.push('Sacrifices offset the resource discount; reference at half utilization.');
  if(special&&!/^exploit\b/i.test(k))notes.push('Alternative mode value depends on deck and game state.');
  return assess(text,['passive'],[a(keywordBucket(k),k,value)],notes,special||coordinate,true,false,coordinate?.6:1);
 }
 if((m=raw.match(/^(Smuggle|Piloting|Plot|Fortify)\s*(?:\[[^\]]+\]|[-:]\s*.+|\d+.*)$/i))){
  const k=m[1].toLowerCase(); const v=kwMap.get(k)??1;
  const req=k==='piloting'?{attributes:['vehicle'],description:'Eligible friendly Vehicle'}:undefined;
  // Mode flexibility is priced, not the printed additional cost or the
  // upgraded unit's ability. Compound alternate costs remain pending.
  if(/[,;]|\b(?:pay|defeat|discard|deal)\b/i.test(raw))return pendingAbility(text,'Alternative mode includes a complex additional cost.');
  return assess(text,['passive'],[a('mechanics','Alternate mode flexibility',v,.75,'Mode usage is conditional.',req)],notes,true,true);
 }
 if(/^attached unit\b|^when played as an upgrade\b/i.test(raw)){
  // Classify a known alternate face/mode without adding benefits to the
  // standalone unit. The potential is displayed only as contextual.
  const body=raw.replace(/^when played as an upgrade\s*:\s*/i,'').replace(/^attached unit\s+/i,'This unit ');
  const parsed=parseSequence(body,referenceCost);
  if(parsed){const e=assess(text,['played'],applyGate(parsed),['Upgrade-only effect; no standalone unit points.'],true);return {...e,points:0,buckets:[...new Set<AbilityBucket>([...e.buckets,'mechanics'])],atoms:[]};}
  return pendingAbility(text,'Upgrade-only ability excluded from standalone unit points.');
 }
 if(/^when played using smuggle\b/i.test(raw)){raw=raw.replace(/^when played using smuggle/i,'When Played');notes.push('Requires playing via Smuggle.');}
 const act=raw.match(/^action\s*\[([^\]]+)\]\s*:\s*(.+)$/i);
 let timing:Timing[]=['passive'],cost:Atom[]=[],estimated=coordinate,optional=false,gateFactor=coordinate?.6:1;
 if(notes.some(n=>n.includes('Smuggle')))gateFactor*=.5;
 if(act){
  const parsed=actionCost(act[1],referenceCost);if(!parsed)return pendingAbility(text,'Action cost not completely modeled.');
  cost=parsed;raw=act[2];timing=['action'];estimated=true;optional=true;notes.push('Action requires a legal activation; costs deducted.');
 }else if((m=raw.match(/^((?:(?:When|On|At the)\s+[^:]+?)):\s*(.+)$/i))){
  const headers=m[1].split(/\s*\/\s*/);
  if(headers.some(h=>/\b(?:if|unless|except)\b/i.test(h)))return pendingAbility(text,'Conditional trigger needs explicit condition scope.');
  timing=headers.map(h=>/^when played$/i.test(h)?'played':/^on attack$/i.test(h)?'attack':/^when defeated$/i.test(h)?'defeated':'other');
  raw=m[2];if(timing.includes('other')){estimated=true;notes.push('Additional trigger requires game state: '+headers.filter((_,i)=>timing[i]==='other').join('/'));}
 }else if(!/^(?:this unit|while|if|each|friendly|enemy|other|[a-z]+ units? |draw \d+ more)/i.test(raw)){
  return pendingAbility(text,'No independent unit trigger or static effect established.');
 }
 // Explicit repeat limit is retained rather than treated as a second ability.
 if(/\.\s*use this ability only once each round$/i.test(raw)){
  raw=raw.replace(/\.\s*use this ability only once each round$/i,'');estimated=true;notes.push('At most once each round.');
 }
 const parsed=parseSequence(raw,referenceCost);if(!parsed)return pendingAbility(text,'Rule recognized by category but complete effect, costs or targets are not modeled.');
 optional=optional||parsed.optional;
 // Cost-bearing optional actions are evaluated together; don't remove the
 // payment before evaluating the benefit.
 const atoms=[...cost,...applyGate({...parsed,optional:false})];
 return assess(text,timing,atoms,[...notes,...parsed.notes],estimated||parsed.conditional,false,optional,gateFactor);
}

/** Deck support is a separate estimate; never blended into standalone
 * points. Only explicit eligible-unit/name requirements are evaluated.
 * Seeing an eligible main-deck card is not the same as controlling it. */
export function scoreDeckFit(card:Card,abilities:readonly AbilityAssessment[],deck:Deck,cards:ReadonlyMap<string,Card>,seen=12):DeckFit{
 const core=card.core||card.id,rows=deck.deck.map(x=>({entry:x,card:cards.get(x.id)}));
 const copiesOf=(n:number)=>Number.isFinite(n)?Math.max(0,Math.floor(n)):0;
 let pool=rows.reduce((s,{entry})=>s+copiesOf(entry.count),0);
 const self=rows.some(r=>r.card&&(r.card.core||r.card.id)===core&&r.entry.count>0);
 if(self)pool=Math.max(0,pool-1);
 const lines:{label:string;value:number}[]=[];
 for(const ability of abilities){
  if(ability.points===null||(ability.gateOptional&&ability.points===0))continue;
  for(const atom of ability.atoms){
   const req=atom.requirement;if(!req||atom.points===0)continue;
   const matches=(c:Card)=>c.type==='Unit'&&(!req.name||c.name.toLowerCase()===req.name)&&req.attributes.every(x=>[...c.traits,...c.aspects,c.arena].some(y=>y.toLowerCase()===x))&&(req.minCost===undefined||(c.cost??-1)>=req.minCost)&&(req.maxCost===undefined||(c.cost??Infinity)<=req.maxCost);
   let copies=0,removed=false;
   for(const r of rows){
    if(!r.card||!matches(r.card))continue;
    let count=copiesOf(r.entry.count);
    if(!removed&&(r.card.core||r.card.id)===core&&self&&count>0){count--;removed=true;}
    copies+=count;
   }
   const access=availability(copies,seen,pool);
   // Standalone applies generic availability. Adjust that contribution
   // around a 60% reference using eligible-card access, without pretending
   // a drawn unit is on the board or removing duration/target modifiers.
   const delta=Q(atom.points*atom.factor*(access-.6)*ability.factor*(ability.gateFactor??1));
   lines.push({label:req.description+' · '+copies+' eligible main-deck copies',value:delta});
  }
 }
 return {points:lines.reduce((s,l)=>s+l.value,0),matches:lines.length,lines};
}
