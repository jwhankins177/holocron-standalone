import test from 'node:test';
import assert from 'node:assert/strict';
import {analyzeCard,strategyCatalog,parseConcept,conceptSearch,pairSynergy,findPartners,deckHealth} from '../modern/lib/strategy-engine.ts';
const card=(id,extra={})=>({id,core:id,canonical:id,name:id,subtitle:'',type:'Unit',cost:2,power:2,hp:3,aspects:[],traits:[],keywords:[],arena:'Ground',text:'',backText:'',epic:'',variant:'Normal',foilOnly:false,unique:false,...extra});
test('roles are based on printed evidence, excluding bounty and opponent-only effects',()=>{
 const f=analyzeCard(card('a',{text:'Shielded\nWhen Played: Draw a card.\nBounty: Defeat an enemy unit.\nYour opponent draws a card.'}));
 assert(f.roles.has('shield'));assert(f.roles.has('protection'));assert(f.roles.has('draw'));assert(!f.roles.has('removal'));assert.equal(f.evidence.filter(e=>e.role==='draw').length,1);
});
test('concept search combines cost, arena, roles and text; reprints deduplicate',()=>{
 const a=card('a',{arena:'Space',text:'When Played: Deal 2 damage to an enemy unit.'}),reprint=card('b',{...a,id:'b',core:'a',variant:'Hyperspace'}),c=card('c',{arena:'Space',cost:5,text:a.text}),d=card('d',{text:a.text});
 const pool=strategyCatalog([a,reprint,c,d]);
 assert.equal(pool.length,3);
 assert.deepEqual(conceptSearch(pool,'cheap space removal','').map(f=>f.card.id),['a']);
 assert.equal(parseConcept('protect my leader').required[0],'protection');assert.deepEqual(parseConcept('protect my leader').types,[]);
 assert.equal(parseConcept('cost up to 4').maxCost,4);
});
test('shield and unit token interactions are conditional and cannot pair duplicates',()=>{
 const a=analyzeCard(card('a',{text:'When Played: Give a friendly unit a shield token.'})),b=analyzeCard(card('b',{text:'While this unit has a shield token, it gets +1/+1.'}));
 assert(pairSynergy(a,b)?.points>0);assert.equal(pairSynergy(a,a),null);assert.deepEqual(conceptSearch([a,b],'cards that benefit from having shields','').map(f=>f.card.id),['b']);
 const c=analyzeCard(card('c',{text:'When Played: Create a Battle Droid token.'})),d=analyzeCard(card('d',{text:'Exploit 2'}));
 assert(pairSynergy(c,d)?.points>0);assert(findPartners(a,[a,b])[0].conditional);
});
test('health respects effective aspect costs, copy counts and legality, excludes sideboard from curve',()=>{
 const l=card('l',{type:'Leader',cost:null,aspects:['Command']}),b=card('b',{type:'Base',cost:null,aspects:['Vigilance']}),a=card('a',{aspects:['Aggression','Aggression'],text:'Sentinel'}),c=card('c',{cost:1,text:'When Played: Deal 2 damage to an enemy unit.'});
 const byId=new Map([l,b,a,c].map(c=>[c.id,c]));
 const deck={uid:'d',name:'D',author:'',leader:'l',base:'b',deck:[{id:'a',count:3},{id:'c',count:2}],sideboard:[{id:'c',count:1}],notes:''};
 const h=deckHealth(deck,byId,new Set(['l','b','a','c']));
 assert.equal(h.total,5);assert.equal(h.curve[6],3);assert.equal(h.curve[1],2);assert.equal(h.offAspect,3);assert.equal(h.complete,false);assert.equal(h.illegal.length,0);assert(h.overall>=0&&h.overall<=100);
 assert(deckHealth(deck,byId,new Set(['l','b','c'])).illegal.includes('a'));
 assert.equal(deckHealth({...deck,leader:''},byId,new Set(['b','a','c'])).overall,null);
});
