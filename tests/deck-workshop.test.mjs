import test from 'node:test';
import assert from 'node:assert/strict';
import {cloneDraft,editDraft,atLeastProbability,simulateDraws,tournamentAllocation,tournamentChecklist,cheapUnit} from '../modern/lib/deck-workshop.ts';
const card=(id,core=id,extra={})=>({id,core,canonical:id,name:id,subtitle:'',type:'Unit',cost:2,power:2,hp:3,aspects:[],traits:[],keywords:[],arena:'Ground',text:'',backText:'',epic:'',variant:'Normal',...extra});
const deck=(uid,rows)=>({uid,name:uid,author:'',leader:'',base:'',deck:rows,sideboard:[],notes:''});
test('immutable draft and core copy limits across main and sideboard',()=>{
 const a=card('A','x'),b=card('B','x'),by=new Map([a,b].map(c=>[c.id,c])),legal=new Set(['A','B']);
 const orig=deck('d',[{id:'A',count:2}]),draft=cloneDraft(orig);
 const r=editDraft(draft,'sideboard','B',1,by,legal);
 assert.equal(orig.sideboard.length,0);assert.equal(r.deck.sideboard[0].count,1);
 assert.match(editDraft(r.deck,'deck','A',1,by,legal).error,/Three copies/);
 assert.match(editDraft(draft,'deck','B',1,by,new Set()).error,/Premier/);
 assert.equal(editDraft(r.deck,'sideboard','B',-1,by,legal).deck.sideboard.length,0);
});
test('seeded simulation agrees with exact opening and no-mulligan round probability',()=>{
 const a=card('A'),b=card('B'),by=new Map([a,b].map(c=>[c.id,c])),d=deck('d',[{id:'A',count:3},{id:'B',count:47}]);
 const options={rounds:5,trials:10000,seed:177,goal:1,mulligan:true};
 const s=simulateDraws(d,by,c=>c.id==='A',options);
 assert.deepEqual(s,simulateDraws(d,by,c=>c.id==='A',options));
 const exact=atLeastProbability(50,3,6,1);
 assert(Math.abs(s.openingExact-(1-(1-exact)**2))<1e-12);
 assert(Math.abs(s.rounds[0].probability-s.openingExact)<.025);
 assert.equal(atLeastProbability(10,0,6,1),0);
 assert.equal(atLeastProbability(10,10,6,2),1);
 const no=simulateDraws(d,by,c=>c.id==='A',{...options,mulligan:false});
 assert(Math.abs(no.rounds[4].probability-no.rounds[4].baseline)<.025);
 assert.equal(cheapUnit(a,d,by),true);
});
test('tournament allocation reserves exact printings and never double-counts copies',()=>{
 const a=card('A','x'),b=card('B','x'),by=new Map([a,b].map(c=>[c.id,c]));
 const collection=[{id:'A',foil:false,count:2},{id:'B',foil:true,count:1}];
 const decks=[deck('one',[{id:'A',count:3}]),deck('two',[{id:'B',count:2}])];
 const result=tournamentAllocation(decks,collection,by);
 assert.equal(result.total,5);assert.equal(result.missing,2);
 assert.equal(result.allocations.filter(a=>a.printingId==='B'&&a.deckId==='two').reduce((n,a)=>n+a.count,0),1);
 assert.equal(result.allocations.filter(a=>a.printingId).reduce((n,a)=>n+a.count,0),3);
 assert.equal(collection[0].count,2);
 assert.match(tournamentChecklist(result.allocations,by),/MISSING/);
});
