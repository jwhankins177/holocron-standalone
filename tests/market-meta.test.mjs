import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createPriceHistory,compactPriceSnapshot,priceHistoryReport} from '../price-history.mjs';
import {createMetaService,normalizeProviderDeck,normalizeEvent} from '../meta-service.mjs';
const snap=(day,normal,foil)=>({source:'TCGCSV',sourceUpdatedAt:day+'T12:00:00Z',fetchedAt:day+'T14:00:00Z',catalogCount:2,values:{SOR_001:{normal,foil},SOR_002:{normal:null,foil:null}}});
test('archives real source days, deduplicates, tracks exact finish and missing coverage',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'holocron-prices-'));
 try{
  const store=createPriceHistory(dir);
  await store.archive(snap('2026-12-13',2,4));await store.archive(snap('2026-12-13',2,4));await store.archive(snap('2026-12-14',3,5));
  assert.equal((await readdir(dir)).length,2);
  const body={rows:[{id:'SOR_001',foil:false,count:2},{id:'SOR_002',foil:false,count:1}],selected:{id:'SOR_001',foil:true}};
  const report=await store.report(body);
  assert.equal(report.points.length,2);assert.equal(report.points[0].value,4);assert.equal(report.points[1].value,6);assert.equal(report.points[1].priced,2);assert.equal(report.points[1].total,3);assert.equal(report.points[1].selected,5);assert.equal(report.movers[0].totalChange,2);assert.equal(report.duplicates[0].extraValue,3);
  assert.equal((await createPriceHistory(dir).report(body)).points.length,2);
  await assert.rejects(store.report({rows:[{id:'../../file',foil:false,count:1}]}),/Invalid collection/);
 }finally{await rm(dir,{recursive:true,force:true})}
});
test('unknown prices are never zero-valued observations and no days are synthesized',()=>{
 assert.equal(compactPriceSnapshot(snap('2026-12-14',null,null)),null);
 assert.equal(priceHistoryReport([],{rows:[]}).points.length,0);
});
test('public tournament feed exposes dates and standings, without inventing decklists',async()=>{
 const calls=[];
 const event={id:1,name:'PQ Example',date:'2026-12-13',melee_url:'https://melee.gg/tournament/123'};
 const svc=createMetaService({apiKey:'',fetchImpl:async(url,opts)=>{calls.push({url,opts});return {ok:true,json:async()=>url.includes('Tournaments.php')?{success:true,tournaments:[event,event]}:{success:true,tournament:event,decks:[{id:1,rank:1,standings:{match_record:'7-0-0'}}]}}}});
 const r=await svc.recent();assert.equal(r.events.length,1);assert.equal(r.decklistAccess,false);
 const d=await svc.detail('1');assert.equal(d.records.length,0);assert.equal(d.standings[0].rank,1);
 assert.equal(calls[0].opts.headers.Authorization,undefined);
 await svc.recent();assert.equal(calls.length,2);
 await assert.rejects(svc.detail('../secret'),/Invalid tournament/);
});
test('authorized source normalizes only supplied placements and section information',async()=>{
 const event=normalizeEvent({uuid:'event-1',name:'Premier event',date:'2026-12-13',format:'Premier'},'SWU API');
 const raw={uuid:'deck-1',leader_collector_number:'SOR_001',canonical_base_collector_number:'SOR_002',archetype_name:'Example',decklist:[{id:'SOR_003',count:3},{id:'SOR_004',count:1,section:'sideboard'}]};
 const r=normalizeProviderDeck(raw,event);assert.equal(r.placement,null);assert.equal(r.deck.sideboard[0].id,'SOR_004');assert.equal(r.sectionKnown,true);
 const svc=createMetaService({apiKey:'example-test-key',fetchImpl:async(url,opts)=>{assert.equal(opts.headers.Authorization,'Bearer example-test-key');return {ok:true,json:async()=>({tournament:{uuid:'event-1',name:'Premier event',date:'2026-12-13',format:'Premier'},decklists:[raw,raw]})}}});
 const d=await svc.detail('event-1');assert.equal(d.records.length,1);assert(!JSON.stringify(d).includes('example-test-key'));
});
