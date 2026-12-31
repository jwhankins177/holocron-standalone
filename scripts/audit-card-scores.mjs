import {readFileSync} from 'node:fs';
import {cardStrength,unitScoreConflicts,ABILITY_BUCKETS,CARD_SCORE_VERSION} from '../modern/lib/card-strength.ts';
import {buildLabCatalog} from '../modern/lib/card-intelligence-lab.ts';
const {cards,updated}=JSON.parse(readFileSync(new URL('../public/catalog.json',import.meta.url),'utf8'));
const conflicts=unitScoreConflicts(cards);
const units=buildLabCatalog(cards).filter(e=>e.card.type==='Unit');
const report={version:CARD_SCORE_VERSION,updated,printings:cards.length,unitIdentities:units.length,fullyModeled:0,completeEstimates:0,pending:0,excluded:[],rules:{modeled:0,estimated:0,classified:0,unclassified:0},pendingByBucket:Object.fromEntries(Object.keys(ABILITY_BUCKETS).map(k=>[k,0])),pendingRules:[]};
for(const {card} of units){
 const rating=conflicts.has(card.core||card.id)?null:cardStrength(card);
 if(!rating){report.excluded.push({id:card.id,name:card.name,reason:conflicts.has(card.core||card.id)?'Conflicting printings':'Noncomparable stats'});continue;}
 if(!rating.review)report.fullyModeled++;
 else if(!rating.coverage.classified&&!rating.coverage.unclassified)report.completeEstimates++;
 else report.pending++;
 for(const a of rating.abilities){
  report.rules[a.status]++;
  if(a.points!==null)continue;
  for(const k of a.buckets)report.pendingByBucket[k]++;
  report.pendingRules.push({id:card.id,name:card.name,rule:a.text,buckets:a.buckets,reason:a.notes.join(' ')});
 }
 if(Object.values(rating.bucketScores).reduce((s,v)=>s+v,0)!==rating.abilityPoints)throw Error('Bucket mismatch: '+card.id);
}
if(process.argv.includes('--json'))console.log(JSON.stringify(report,null,2));
else {const {pendingRules,...summary}=report;console.log(JSON.stringify(summary,null,2));console.log('Pending rules are available via --json; bucket totals may overlap.');}
