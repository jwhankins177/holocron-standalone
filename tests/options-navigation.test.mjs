import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {optionSections,optionSectionTitle} from '../modern/lib/options-navigation.ts';
test('four distinct Options submenus, stable names and a root',()=>{
 assert.deepEqual(optionSections.map(s=>s.id),['page','workspace','display','tools']);
 assert.equal(optionSectionTitle('root'),'Options');
 for(const s of optionSections)assert.equal(optionSectionTitle(s.id),s.title);
});
test('Options renders a single drilldown and retains essential actions',async()=>{
 const app=await readFile(new URL('../modern/App.tsx',import.meta.url),'utf8');
 const menu=app.slice(app.indexOf('<details className="options-menu"'),app.indexOf('</div></details>',app.indexOf('<details className="options-menu"')));
 assert.match(menu,/optionSection==='root'\?/);
 assert.match(menu,/aria-label="Back to Options"/);
 assert.match(menu,/aria-label="Sync workspace"/);
 for(const id of ['page','workspace','display','tools'])assert(menu.includes("optionSection==='"+id+"'"));
 for(const label of ['Backup workspace','Import collection','Export collection CSV','Import decks','Copy deck JSON','Export list CSV','TCGplayer Mass Entry','Refresh price database','Show card scores','Card Intelligence Lab','Strategy workbench','Market & competitive meta','Release updates'])assert(menu.includes(label),label);
 assert.match(app,/addEventListener\('pointerdown',outside,true\)/);
 assert.match(app,/if\(optionSection!=='root'\)showOptionSection\('root'\)/);
});
