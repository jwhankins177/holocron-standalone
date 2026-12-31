import test from 'node:test';
import assert from 'node:assert/strict';
import {cardStrength,matchesScoreRange,unitStatConflicts,unitScoreConflicts,scoreDeckFit} from '../modern/lib/card-strength.ts';
import {validateBackup} from '../modern/lib/model.ts';
const card=(extra={})=>({id:'TST_001',type:'Unit',cost:4,power:3,hp:6,aspects:['Vigilance','Heroism'],text:'Sentinel\nShielded',keywords:[],backText:'',epic:'',...extra});
test('approved defensive numeric score',()=>{const r=cardStrength(card());assert.equal(r.score,5);assert.equal('grade' in r,false);assert.equal(r.review,false);assert.equal(r.keywords,5)});
test('scales printed keywords and repeated aspect icons',()=>{const r=cardStrength(card({cost:1,power:1,hp:2,aspects:['Command','Command'],text:'Raid 2\nRestore 1\nExploit 1'}));assert.equal(r.score,3);assert.equal(r.aspects,-1)});
test('granted keywords and complex text not silently scored',()=>{const r=cardStrength(card({text:'When Played: Give another unit Sentinel.',keywords:['Sentinel']}));assert.equal(r.keywords,0);assert.equal(r.review,true);assert.equal(r.unrated.length,1)});
test('simple special buckets and Bounty',()=>{const r=cardStrength(card({text:'When Played: Draw 2 cards.\nBounty: Draw a card.'}));assert.equal(r.special,4);assert.equal(r.keywords,-1.5);assert.equal(r.review,false)});
test('nonunits and missing stats excluded; score range boundaries',()=>{assert.equal(cardStrength(card({type:'Event'})),null);assert.equal(cardStrength(card({hp:null})),null);assert.deepEqual([6,4,2,0,-2,-3].filter(n=>matchesScoreRange(n,'-2','4')),[4,2,0,-2]);assert.equal(matchesScoreRange(-3,'',''),true);assert.equal(matchesScoreRange(99,'5',''),true);assert.equal(matchesScoreRange(0,'','0'),true);assert.equal(matchesScoreRange(1,'','0'),false)});
test('score toggle survives backup validation',()=>{assert.equal(validateBackup({collection:[],decks:[],settings:{showCardScores:true}}).settings.showCardScores,true);assert.throws(()=>validateBackup({collection:[],decks:[],settings:{showCardScores:'yes'}}),/card score setting/)});

test('optional standalone benefits and both Bounty delimiters get the correct sign',()=>{
 for(const separator of [':','-','—']){
  const r=cardStrength(card({text:'When Played: You may draw 2 cards.\nBounty '+separator+' Draw a card.'}));
  assert.equal(r.special,4);assert.equal(r.keywords,-1.5);assert.equal(r.review,false);
 }
});
test('multiple trigger removal and repeatable token engines are valued',()=>{
 const r=cardStrength(card({text:'When Played/On Attack: An opponent chooses a non-leader unit they control. Defeat that unit.'}));
 assert.equal(r.special,7.75);assert.equal(r.review,true);
 assert.equal(cardStrength(card({text:'When Played/When Defeated: Create a Battle Droid token.'})).special,3.5);
 const engine=cardStrength(card({text:'When you play another unit: You may exhaust this unit. If you do, create a Battle Droid token.'}));
 assert.equal(engine.special,0);assert.equal(engine.review,true);
});
test('resource acceleration and equivalent reprint language',()=>{
 assert.equal(cardStrength(card({text:'When Defeated: You may put this unit into play as a resource and ready it.'})).special,4.25);
 for(const text of ['When Played: You may put the top card of your deck into play as a resource.','When Played: You may resource the top card of your deck.']){
  const r=cardStrength(card({text}));assert.equal(r.special,4);assert.equal(r.review,false);
 }
});
test('free play and cost-dependent effects are positive but remain provisional',()=>{
 const r=cardStrength(card({text:'Ambush\nWhen Played: Search the top 10 cards of your deck for any number of Villainy units with combined cost 3 or less and play each of them for free.'}));
 assert.equal(r.special,3.5);assert.equal(r.review,true);
 const aura=cardStrength(card({text:'Each friendly non-leader unit that costs 6 or more gains AMBUSH.'}));
 assert.equal(aura.keywords,0);assert.equal(aura.special,3);assert.equal(aura.review,true);
 const scaling=cardStrength(card({cost:10,text:'When Played: You may deal damage to a unit equal to the number of resources you control.'}));
 assert.equal(scaling.special,5.25);assert.equal(scaling.review,true);
});
test('drawbacks and friendly damage are not scored as upside',()=>{
 assert.equal(cardStrength(card({text:'When Played: Deal 3 damage to this unit.'})).special,-2.25);
 assert.equal(cardStrength(card({text:'When Played: Deal 2 damage to a friendly unit.'})).special,-1.5);
 assert.equal(cardStrength(card({text:'When Defeated: Discard a card from your hand.'})).special,-1.5);
 assert.equal(cardStrength(card({text:'This unit can\'t attack.'})).special,-3);
 assert.equal(cardStrength(card({text:'Ambush\nWhen the regroup phase starts: Defeat this unit.'})).special,-3);
 assert.equal(cardStrength(card({text:'When Played: An opponent creates 2 Battle Droid tokens.'})).special,-4);
});
test('related clauses, paid abilities and quoted granted effects are not detached',()=>{
 const paid=cardStrength(card({text:'When Played: You may pay 1 resource. If you do, draw 2 cards.'}));
 assert.equal(paid.special,2); assert.equal(paid.review,true);
 const bounty=cardStrength(card({text:'Bounty - Draw a card. Draw 2 cards.'}));assert.equal(bounty.keywords,-4.5);
 for(const text of ['When Played: You may defeat a friendly unit. Draw 2 cards.',
  'Attached unit gains: "On Attack: Draw a card."',
  'When Played (if you control another unit): Draw a card.']){
  const r=cardStrength(card({text}));assert.equal(r.special,0);assert.equal(r.keywords,0);assert.equal(r.review,true);
 }
});
test('printed keyword reminders and dynamic bodies',()=>{
 const hidden=cardStrength(card({text:"Hidden (This unit can't be attacked if it was played this phase.)\nRestore 1 (When this unit attacks, heal 1 damage from your base.)"}));
 assert.equal(hidden.keywords,2.5);assert.equal(hidden.review,false);
 const exploit=cardStrength(card({text:'Exploit 2 (While playing this card, defeat up to 2 units you control. This card costs 2 less for each unit defeated this way.)'}));
 assert.equal(exploit.keywords,1);assert.equal(exploit.review,true);
 const scaling=cardStrength(card({cost:7,power:0,hp:0,aspects:['Command'],text:'This unit gets +1/+1 for each resource you control.'}));
 assert.equal(scaling.stats,14);assert.equal(scaling.score,0);assert.equal(scaling.review,true);
 assert.equal(cardStrength(card({power:0,hp:0,text:'You may have this unit enter play as a copy of a unit.'})),null);
});
test('conflicting reprint stats or aspect counts are not considered comparable',()=>{
 const a=card({core:'Same',id:'AAA_001'}),b=card({core:'Same',id:'BBB_001',aspects:['Heroism','Vigilance']});
 assert.equal(unitStatConflicts([a,b]).size,0);
 assert.deepEqual([...unitStatConflicts([a,{...b,hp:3}])],['Same']);
 assert.deepEqual([...unitStatConflicts([a,{...b,aspects:['Vigilance','Vigilance']}])],['Same']);
 assert.equal(unitStatConflicts([a,{...b,core:'Different',hp:3}]).size,0);
});
test('different wording is accepted when score and coverage agree; actual scoring disagreements are flagged',()=>{
 const a=card({core:'Same',id:'AAA_001',text:'When Played: You may resource the top card of your deck.'});
 const b=card({core:'Same',id:'BBB_001',text:'When Played: You may put the top card of your deck into play as a resource.'});
 assert.equal(unitScoreConflicts([a,b]).size,0);
 assert.deepEqual([...unitScoreConflicts([a,{...b,text:'When Played: Draw a card.'}])],['Same']);
});
import {readFileSync} from 'node:fs';
import {buildLabCatalog} from '../modern/lib/card-intelligence-lab.ts';
test('every comparable catalog unit has finite, additive, printing-consistent scores',()=>{
 const {cards}=JSON.parse(readFileSync(new URL('../public/catalog.json',import.meta.url),'utf8'));
 const conflicts=unitScoreConflicts(cards);
 let count=0;
 for(const entry of buildLabCatalog(cards)){
  const card=entry.card;
  if(card.type!=='Unit'||conflicts.has(card.core||card.id))continue;
  const rating=cardStrength(card);
  if(!rating)continue;
  count++;
  assert.ok(Number.isFinite(rating.score),card.id);
  assert.equal(Object.values(rating.bucketScores).reduce((a,b)=>a+b,0),rating.abilityPoints,card.id);
  assert.equal(Object.values(rating.coverage).reduce((a,b)=>a+b,0),rating.abilities.length,card.id);
  for(const a of rating.abilities){
   assert.ok(a.buckets.length>0,card.id);
   assert.equal(a.points===null,a.status==='classified'||a.status==='unclassified',card.id);
   if(a.points!==null)assert.ok(Number.isFinite(a.points),card.id);
  }
  assert.equal(rating.lines.reduce((sum,line)=>sum+line.value,0),rating.score,card.id);
  assert.equal(rating.stats+rating.cost+rating.aspects+rating.keywords+rating.special,rating.score,card.id);
  for(const printing of entry.printings){
   const other=cardStrength(printing);
   assert.equal(other?.score,rating.score,printing.id);
   assert.equal(other?.review,rating.review,printing.id);
  }
 }
 assert.ok(count>0);
});

test('ability values preserve magnitude, polarity, timing, and scope',()=>{
 const strength=text=>cardStrength(card({text}));
 assert.equal(strength('When Played: Draw a card.').bucketScores.cards,2);
 assert.equal(strength('On Attack: Draw a card.').bucketScores.cards,2.5);
 assert.equal(strength('When Defeated: Draw a card.').bucketScores.cards,1.5);
 assert.equal(strength('When Played: Create a Beast token.').bucketScores.board,6);
 assert.equal(strength('When Played: Create a Battle Droid token.').bucketScores.board,2);
 assert.equal(strength('When Played: If you control a friendly Creature unit, draw 2 cards.').special,2.5);
 assert.equal(strength('When Played: You may pay 3. If you do, draw a card.').special,0);
 assert.equal(strength('When Played: You may pay 1. If you do, draw 2 cards.').bucketScores.drawbacks,-2);
 const unknown=strength('When Played: Gain a mysterious advantage.');
 assert.equal(unknown.abilities[0].points,null);
});
test('deck-support adjustment uses actual eligible copies and never changes standalone score',()=>{
 const unit=card({id:'TST_001',core:'TST_001',text:'Each friendly non-leader unit that costs 6 or more gains AMBUSH.',traits:[],arena:'Ground'});
 const eligible=card({id:'TST_002',core:'TST_002',cost:6,traits:[],arena:'Space'});
 const filler=card({id:'TST_003',core:'TST_003',cost:2,traits:[],arena:'Ground'});
 const byId=new Map([unit,eligible,filler].map(c=>[c.id,c]));
 const weak={deck:[{id:unit.id,count:1},{id:filler.id,count:49}]};
 const strong={deck:[{id:unit.id,count:1},{id:eligible.id,count:12},{id:filler.id,count:37}]};
 const rating=cardStrength(unit),before=rating.score;
 const a=scoreDeckFit(unit,rating.abilities,weak,byId),b=scoreDeckFit(unit,rating.abilities,strong,byId);
 assert.ok(a.points<0);assert.ok(b.points>a.points);assert.equal(rating.score,before);
 assert.match(b.lines[0].label,/12 eligible/);
});
test('real catalog benchmark cards retain their defining advantages and drawbacks',()=>{
 const {cards}=JSON.parse(readFileSync(new URL('../public/catalog.json',import.meta.url),'utf8'));
 const get=id=>{const c=cards.find(c=>c.id===id);assert.ok(c,id);return cardStrength(c)};
 assert.ok(get('SOR_040').bucketScores.removal>0); // Avenger
 assert.ok(get('JTL_216').bucketScores.drawbacks<0); // Contracted Hunter
 assert.ok(get('JTL_090').bucketScores.board>10); // Executor
 assert.ok(get('SOR_090').bucketScores.removal>0); // Devastator
 assert.ok(get('HMW_223').bucketScores.drawbacks<0); // Therm Scissorpunch
});
