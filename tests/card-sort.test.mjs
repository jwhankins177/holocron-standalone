import test from 'node:test';
import assert from 'node:assert/strict';
import {compareAspects,compareCards,defaultSort,assemblySort,orderedAspects} from '../modern/lib/card-display.ts';

const card = (id,cost,aspects) => ({id,name:id,subtitle:'',cost,aspects});
test('default card order is numeric cost, then color, with unpriced cards last',()=>{
 const cards = [
  card('neutral',2,[]), card('red',2,['Aggression']), card('unpriced',null,['Vigilance']),
  card('cheap',1,['Cunning']), card('green',2,['Heroism','Command']), card('blue',2,['Vigilance','Villainy']),
  card('expensive',10,['Vigilance']),
 ];
 const quantities = new Map();
 cards.sort((a,b)=>compareCards(a,b,defaultSort,quantities,quantities));
 assert.deepEqual(cards.map(({id})=>id),['cheap','blue','green','red','neutral','expensive','unpriced']);
});
test('aspect comparison groups equivalent icon sequences and distinguishes double aspects',()=>{
 assert.deepEqual(orderedAspects(['Heroism','Command','Command']),['Command','Command','Heroism']);
 assert.equal(compareAspects(['Villainy','Cunning'],['Cunning','Villainy']),0);
 assert.notEqual(compareAspects(['Command','Command'],['Command']),0);
});

test('assembly groups color first, then ascending numeric cost, with deterministic ties',()=>{
 const cards = [card('yellow',1,['Cunning']),card('green-expensive',10,['Command','Villainy']),card('green-b',2,['Villainy','Command']),card('neutral',1,[]),card('green-a',2,['Command','Villainy']),card('blue',5,['Vigilance']),card('green-unknown',null,['Command','Villainy'])];
 const quantities = new Map();
 cards.sort((a,b)=>compareCards(a,b,assemblySort,quantities,quantities));
 assert.deepEqual(cards.map(({id})=>id),['blue','green-a','green-b','green-expensive','green-unknown','yellow','neutral']);
});
