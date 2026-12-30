import test from 'node:test';
import assert from 'node:assert/strict';
import {sortDecks,isDeckSortMode,sortDeckTags} from '../modern/lib/deck-sort.ts';
import {validateBackup} from '../modern/lib/model.ts';

const deck=(uid,name,leader,count)=>({uid,name,leader,base:'SOR_022',author:'',notes:'',deck:[{id:'SOR_049',count}],sideboard:[]});
const decks=[deck('a','Zulu','SOR_005',2),deck('b','Alpha 10','SOR_009',3),deck('c','Alpha 2','SOR_009',1),deck('d','Beta','',3)];
const cards=new Map([['SOR_005',{name:'Luke Skywalker'}],['SOR_009',{name:'Darth Vader'}]]);
const ids=rows=>rows.map(d=>d.uid);
const sorted=(mode,first=false,faves=['a','c'])=>ids(sortDecks(decks,cards,faves,mode,first));
test('sort modes preserve original workspace and use numeric name ordering',()=>{
 assert.deepEqual(sorted('newest'),['d','c','b','a']);
 assert.deepEqual(sorted('oldest'),['a','b','c','d']);
 assert.deepEqual(sorted('name-asc'),['c','b','d','a']);
 assert.deepEqual(sorted('name-desc'),['a','d','b','c']);
 assert.deepEqual(sorted('leader'),['c','b','a','d']);
 assert.deepEqual(sorted('size-desc'),['b','d','a','c']);
 assert.deepEqual(sorted('size-asc'),['c','a','b','d']);
 assert.deepEqual(ids(decks),['a','b','c','d']);
});
test('favorites first defaults on and sorts within each group; works on filtered decks',()=>{
 assert.deepEqual(ids(sortDecks(decks,cards,['a','c'])),['c','a','d','b']);
 assert.deepEqual(sorted('name-asc',true),['c','a','b','d']);
 assert.deepEqual(sorted('name-asc',true,['b']),['b','c','d','a']);
 assert.deepEqual(ids(sortDecks(decks.filter(d=>d.uid!=='a'),cards,['a','c'],'name-desc',true)),['c','d','b']);
 assert.deepEqual(sortDecks([],cards,[]),[]);
});
test('preferences survive backup validation; older workspaces remain compatible',()=>{
 const workspace={collection:[],decks,settings:{deckSort:'leader',deckFavoritesFirst:false}};
 assert.deepEqual(validateBackup(workspace).settings,{deckSort:'leader',deckFavoritesFirst:false});
 assert.equal(validateBackup({collection:[],decks}).settings,undefined);
 assert.throws(()=>validateBackup({...workspace,settings:{deckSort:'bad'}}),/Invalid deck sort/);
 assert.throws(()=>validateBackup({...workspace,settings:{deckFavoritesFirst:'false'}}),/Invalid favorites-first/);
 assert.equal(isDeckSortMode('name-asc'),true);
});

test('keyword and trait totals sort by copies descending, with alphabetical ties',()=>{
 const cards=new Map([
  ['a',{keywords:['Shielded','Raid'],traits:['Vehicle','Fighter']}],
  ['b',{keywords:['Ambush','Raid','Raid'],traits:['Rebel','Official']}],
  ['c',{keywords:['Support','Ambush'],traits:['Rebel','Ewok']}],
  ['d',{keywords:['Hidden'],traits:['Droid']}],
 ]);
 const entries=[{id:'a',count:2},{id:'b',count:3},{id:'c',count:2},{id:'d',count:2},{id:'unknown',count:3}];
 assert.deepEqual(sortDeckTags(entries,cards,'keywords'),[['Ambush',5],['Raid',5],['Hidden',2],['Shielded',2],['Support',2]]);
 assert.deepEqual(sortDeckTags(entries,cards,'traits'),[['Rebel',5],['Official',3],['Droid',2],['Ewok',2],['Fighter',2],['Vehicle',2]]);
 assert.deepEqual(sortDeckTags([...entries].reverse(),cards,'keywords'),sortDeckTags(entries,cards,'keywords'));
 assert.deepEqual(sortDeckTags([],cards,'traits'),[]);
});
