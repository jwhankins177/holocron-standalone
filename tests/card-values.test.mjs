import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createCardValueService,matchGroup,matchGroups} from '../card-values.mjs';
import {createStaticHandler} from '../server.mjs';

const catalog={sets:[{code:'JTL',name:'Jump to Lightspeed'}],cards:[
 {id:'JTL_001',set:'JTL',number:'001',name:'Test Leader',subtitle:'The Pilot',variant:'Normal',foilOnly:false},
 {id:'JTL_002',set:'JTL',number:'002',name:'Test Leader',subtitle:'The Pilot',variant:'Showcase',foilOnly:false},
 {id:'JTL_661',set:'JTL',number:'661',name:'AT-DP Occupier',subtitle:'',variant:'Foil',foilOnly:true},
 {id:'JTL_003',set:'JTL',number:'003',name:'Unmatched',subtitle:'',variant:'Normal',foilOnly:false}
]};
const groups=[{groupId:10,name:'Jump to Lightspeed',abbreviation:'JTL'}];
const product=(productId,number,name)=>({productId,name,extendedData:[{name:'Number',value:number}]});
const products=[product(101,'1/256','Test Leader - The Pilot'),product(102,'002','Test Leader - The Pilot (Showcase)'),product(103,'661','AT-DP Occupier (Foil)')];
const price=(productId,subTypeName,marketPrice)=>({productId,subTypeName,marketPrice,lowPrice:0.1,midPrice:1,highPrice:5});
const prices=[price(101,'Normal',0.12),price(101,'Foil',0.25),price(102,'Normal',500),price(103,'Normal',0.3)];
const stamp='2026-12-10T20:00:00Z';
function provider(){
 const calls=[];let date=stamp,fail=false;
 return {calls,next(){date='2026-12-11T20:00:00Z'},fail(){fail=true},fetchImpl:async(url,options)=>{
  calls.push(url);
  assert.match(options.headers['User-Agent'],/^Holocron\//);
  if(url.endsWith('/last-updated.txt'))return new Response(date);
  if(url.endsWith('/groups'))return Response.json({success:true,results:groups,totalItems:groups.length});
  if(url.endsWith('/products'))return Response.json({success:true,results:products,totalItems:products.length});
  if(fail)return new Response('',{status:503});
  return Response.json({success:true,results:prices});
 }};
}
async function fixture(t){
 const dir=await mkdtemp(join(tmpdir(),'holocron-prices-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 const catalogPath=join(dir,'catalog.json'),cachePath=join(dir,'prices.json');
 await writeFile(catalogPath,JSON.stringify(catalog));
 return {catalogPath,cachePath,requestDelay:0,checkInterval:0};
}

test('strict set, title and collector number matching; separates showcase and foil',()=>{
 assert.deepEqual(matchGroups(catalog.sets,groups),[{code:'JTL',groupId:10}]);
 const values=matchGroup(catalog.cards,products,prices,stamp,stamp);
 assert.equal(values.JTL_001.normal,0.12);
 assert.equal(values.JTL_001.foil,0.25);
 assert.equal(values.JTL_002.normal,500);
 assert.equal(values.JTL_661.normal,null);
 assert.equal(values.JTL_661.foil,null);
 assert.equal(values.JTL_661.reported[0].amount,0.3);
 assert.equal(values.JTL_003,undefined);
 const foil=matchGroup(catalog.cards,products,[price(103,'Foil',0.3)],stamp,stamp);
 assert.equal(foil.JTL_661.foil,0.3);
 assert.equal(foil.JTL_661.normal,null);
});
test('ambiguous products and groups stay unpriced; zero is a valid market price',()=>{
 assert.deepEqual(matchGroups(catalog.sets,[...groups,{groupId:11,name:'Jump to Lightspeed'}]),[]);
 const values=matchGroup(catalog.cards,[...products,product(999,'001','Test Leader - The Pilot')],prices,stamp,stamp);
 assert.equal(values.JTL_001,undefined);
 const zero=matchGroup(catalog.cards,products,[price(101,'Normal',0)],stamp,stamp);
 assert.equal(zero.JTL_001.normal,0);
 assert.equal(zero.JTL_001.foil,null);
});
test('bulk snapshot is shared, cached on disk, deduplicated and checks timestamp before downloading',async t=>{
 const options=await fixture(t),mock=provider(),service=createCardValueService({...options,fetchImpl:mock.fetchImpl});
 assert.equal((await service.status()).sourceUpdatedAt,null);
 await Promise.all([service.refresh(),service.refresh()]);
 const state=await service.waitForIdle();
 assert.equal(state.error,null);
 assert.equal(state.priced,2);
 assert.equal(state.matched,3);
 assert.equal(state.catalogCount,4);
 assert.equal(mock.calls.length,4);
 assert.equal((await service('JTL_001')).normal,0.12);
 assert.equal((await service('JTL_003')).normal,null);
 assert.equal(mock.calls.length,4);
 await service.refresh();await service.waitForIdle();
 assert.equal(mock.calls.length,5);
 const restarted=createCardValueService({...options,fetchImpl:mock.fetchImpl});
 assert.deepEqual((await restarted.status()).values,state.values);
 assert.equal(mock.calls.length,5);
});
test('failed refresh preserves previous complete snapshot across restart',async t=>{
 const options=await fixture(t),mock=provider(),service=createCardValueService({...options,fetchImpl:mock.fetchImpl});
 await service.refresh();const old=await service.waitForIdle();
 mock.next();mock.fail();await service.refresh();const failed=await service.waitForIdle();
 assert.match(failed.error,/503/);
 assert.equal(failed.sourceUpdatedAt,old.sourceUpdatedAt);
 assert.deepEqual(failed.values,old.values);
 const restarted=createCardValueService({...options,fetchImpl:mock.fetchImpl});
 assert.deepEqual((await restarted.status()).values,old.values);
});
test('local bulk price routes require request header and reject foreign origin',async t=>{
 const hosts=new Set(),options=await fixture(t),mock=provider(),cardValue=createCardValueService({...options,fetchImpl:mock.fetchImpl});
 const server=createServer(createStaticHandler({allowedHosts:hosts,cardValue}));
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 t.after(()=>new Promise(resolve=>server.close(resolve)));
 const base='http://127.0.0.1:'+server.address().port,url=base+'/api/card-values';
 hosts.add(new URL(base).host);
 assert.equal((await fetch(url)).status,403);
 assert.equal((await fetch(url+'/refresh',{method:'POST',headers:{'X-Holocron-Request':'1',Origin:'https://example.test'}})).status,403);
 const headers={'X-Holocron-Request':'1',Origin:base};
 assert.equal((await fetch(url+'/refresh',{method:'POST',headers})).status,200);
 await cardValue.waitForIdle();
 const data=await (await fetch(url,{headers})).json();
 assert.equal(data.priced,2);
 const status=await (await fetch(url+'?status=1',{headers})).json();
 assert.equal(status.values,undefined);
});
