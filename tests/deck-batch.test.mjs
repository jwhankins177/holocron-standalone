import test from 'node:test';
import assert from 'node:assert/strict';
import {parseDeckBatch,appendImportedDecks,deckExport,emptyWorkspace} from '../modern/lib/model.ts';

const fixture=name=>({metadata:{name,author:'Test'},leader:{id:'SOR_005',count:1},base:{id:'SOR_025',count:1},deck:[{id:'SOR_095',count:3}],sideboard:[]});
const first=fixture('A {name} with "quotes" and \\ slash');
const second=fixture('Second');
const json=JSON.stringify;
test('single deck and array of decks use native SWUDB format',()=>{
 assert.deepEqual(parseDeckBatch(json(first)).map(deckExport),[first]);
 assert.deepEqual(parseDeckBatch(json([first,second])).map(deckExport),[first,second]);
});
test('consecutive JSON, fenced blocks, and multiple uploaded arrays',()=>{
 const fence=String.fromCharCode(96).repeat(3);
 for(const input of [json(first)+'\n\n'+json(second),json(first)+json(second),fence+'json\n'+json(first)+'\n'+fence+'\n'+fence+'\n'+json(second)+'\n'+fence,json([first])+'\n'+json([second])]){
  const decks=parseDeckBatch(input);
  assert.deepEqual(decks.map(deckExport),[first,second]);
  assert.notEqual(decks[0].uid,decks[1].uid);
 }
});
test('invalid or incomplete batch fails with no partial result',()=>{
 for(const input of ['', '[]', json(first)+'\n{"leader":',json([first,{}]),json(first)+' prose',json(first)+'[}',json(Array(501).fill(first))]){
  assert.throws(()=>parseDeckBatch(input));
 }
 assert.throws(()=>parseDeckBatch(json([first,{}])),/Deck 2/);
});

test('batch append keeps existing decks and collection untouched',()=>{
 const original={...emptyWorkspace};
 original.decks=parseDeckBatch(json(first));
 original.collection=[{id:'SOR_095',foil:false,count:3}];
 const incoming=parseDeckBatch(json([first,second]));
 const updated=appendImportedDecks(original,incoming);
 assert.equal(original.decks.length,1);
 assert.equal(updated.decks.length,3);
 assert.equal(updated.decks[0],original.decks[0]);
 assert.equal(updated.decks[1],incoming[0]);
 assert.equal(updated.collection,original.collection);
});
