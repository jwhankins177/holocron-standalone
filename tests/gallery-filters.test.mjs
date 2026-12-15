import test from 'node:test';
import assert from 'node:assert/strict';
import {groupCardPrintings} from '../modern/lib/printing-groups.ts';
import {installFilterDismissal} from '../modern/lib/filter-dismissal.ts';

const card=(id,core,variant='Normal',extra={})=>({id,core,canonical:'SOR_001',variant,foilOnly:false,...extra});
test('off groups cross-set normal reprints and variants by gameplay identity; on preserves all printings',()=>{
 const normal=card('SOR_001','card-a'),reprint=card('IBH_001','card-a'),foil=card('SOR_301','card-a','Hyperspace',{foilOnly:true}),different=card('SOR_002','card-b');
 const all=[foil,reprint,normal,different];
 const groups=groupCardPrintings(all,false);
 assert.equal(groups.length,2);
 assert.equal(groups[0].card.id,normal.id);
 assert.deepEqual(groups[0].printings.map(c=>c.id),[normal.id,reprint.id,foil.id]);
 assert.equal(groupCardPrintings(all,true).length,4);
 assert.deepEqual(all,[foil,reprint,normal,different]);
});
test('grouping respects filtered matches and collections with no standard printing',()=>{
 const alt=card('SOR_301','card-a','Showcase',{foilOnly:true});
 const reprint=card('IBH_001','card-a');
 assert.equal(groupCardPrintings([alt],false)[0].card,alt);
 assert.equal(groupCardPrintings([alt,reprint],false)[0].card,reprint);
 assert.equal(groupCardPrintings([card('X','',{},{canonical:'X'}),card('Y','',{},{canonical:'Y'})],false).length,2);
});
test('filter popovers close on outside pointer, focus and Escape but stay open for multi-select',()=>{
 const aTarget={},bTarget={},outside={};let restored=0;
 const picker=(target)=>({open:true,contains:t=>t===target,querySelector:()=>({focus:()=>restored++})});
 const a=picker(aTarget),b=picker(bTarget);const listeners=new Map();
 const doc={activeElement:aTarget,querySelectorAll:()=>[a,b].filter(p=>p.open),addEventListener:(n,fn)=>listeners.set(n,fn),removeEventListener:n=>listeners.delete(n)};
 const cleanup=installFilterDismissal(doc);
 listeners.get('pointerdown')({target:aTarget});
 assert.equal(a.open,true);assert.equal(b.open,false);
 listeners.get('click')({target:aTarget});assert.equal(a.open,true);
 listeners.get('focusin')({target:outside});assert.equal(a.open,false);
 a.open=true;listeners.get('keydown')({key:'Escape'});assert.equal(a.open,false);assert.equal(restored,1);
 cleanup();assert.equal(listeners.size,0);
});
