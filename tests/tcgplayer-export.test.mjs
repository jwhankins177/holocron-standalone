import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {exportMassEntry,exportCardList} from '../modern/lib/model.ts';

const list=cards=>({uid:'shopping',name:'Shopping list',cards});
const card=(id,name,subtitle='',core=id,variant='Normal')=>{
 const [set,number]=id.split('_');
 return {id,name,subtitle,core,canonical:id,set,number,variant};
};
const byId=cards=>new Map(cards.map(c=>[c.id,c]));
const migrate=card('HMW_150','Migrate');
const tarpals=card('HMW_254','Captain Tarpals','Grand Army Captain');
const plains=card('HMW_020','Great Grass Plains','Naboo');
const expected='1 Migrate\n1 Captain Tarpals - Grand Army Captain\n1 Great Grass Plains - Naboo';

test('matches the requested Mass Entry text exactly',()=>{
 const cards=[migrate,tarpals,plains];
 assert.deepEqual(exportMassEntry(list(cards.map(c=>c.id)),byId(cards)),{text:expected,unmatched:[]});
});
test('same example resolves from the bundled catalog',()=>{
 const catalog=JSON.parse(readFileSync(new URL('../public/catalog.json',import.meta.url)));
 assert.deepEqual(exportMassEntry(list(['HMW_150','HMW_254','HMW_020']),byId(catalog.cards)),{text:expected,unmatched:[]});
});
test('mechanical identity combines variants and repeated entries while preserving quantity and first occurrence order',()=>{
 const foil={...tarpals,id:'HMW_530',number:'530',variant:'Hyperspace Foil',canonical:tarpals.id};
 const reprint={...tarpals,id:'IC27_001',set:'IC27',number:'001',variant:'Normal',canonical:'IC27_001'};
 const alternate=card('HMW_001','Captain Tarpals','Different Subtitle');
 const cards=[migrate,tarpals,foil,reprint,alternate];
 const ids=[foil.id,migrate.id,tarpals.id,reprint.id,alternate.id,tarpals.id];
 assert.equal(exportMassEntry(list(ids),byId(cards)).text,'4 Captain Tarpals - Grand Army Captain\n1 Migrate\n1 Captain Tarpals - Different Subtitle');
});
test('preserves catalog punctuation and omits the separator for empty or whitespace-only subtitles',()=>{
 const cards=[card('SOR_001','Lando’s Luck'),card('SOR_002','R2-D2','  '),card('SOR_003','Obi-Wan Kenobi','You’re Our Only Hope')];
 assert.equal(exportMassEntry(list(cards.map(c=>c.id)),byId(cards)).text,'1 Lando’s Luck\n1 R2-D2\n1 Obi-Wan Kenobi - You’re Our Only Hope');
});
test('unknown IDs are reported separately; empty list produces empty text',()=>{
 assert.deepEqual(exportMassEntry(list(['XYZ_999',migrate.id]),byId([migrate])),{text:'1 Migrate',unmatched:['XYZ_999']});
 assert.deepEqual(exportMassEntry(list([]),byId([])),{text:'',unmatched:[]});
});
test('existing JSON and CSV retain printing-specific fields',()=>{
 const cards=[migrate,tarpals];
 const input=list(cards.map(c=>c.id));
 const lookup=byId(cards);
 assert.deepEqual(JSON.parse(exportCardList(input,lookup,'json')),{name:'Shopping list',cards:cards.map(({id,name,subtitle,set,number,variant})=>({id,name,subtitle,set,number,variant}))});
 assert.equal(exportCardList(input,lookup,'csv'),'Card ID,Name,Subtitle,Set,Card Number,Variant\r\nHMW_150,Migrate,,HMW,150,Normal\r\nHMW_254,Captain Tarpals,Grand Army Captain,HMW,254,Normal\r\n');
});
