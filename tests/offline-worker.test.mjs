import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';

test('offline worker activates a waiting site update on request',async()=>{
  const source=await readFile(new URL('../scripts/offline-worker.js',import.meta.url),'utf8');
  const handlers=new Map();
  let skipWaitingCalled=false,activation;
  const self={
    registration:{scope:'https://app.example.test/'},
    addEventListener:(type,handler)=>handlers.set(type,handler),
    skipWaiting:()=>{skipWaitingCalled=true;return Promise.resolve()},
  };
  runInNewContext('const cacheKey="test";\n'+source,{self,URL});
  handlers.get('message')({
    data:'skip-waiting',
    waitUntil:promise=>{activation=promise},
  });
  await activation;
  assert.equal(skipWaitingCalled,true);
});

test('a locked existing installation can install the recovery worker without private assets',async()=>{
 const source=await readFile(new URL('../scripts/offline-worker.js',import.meta.url),'utf8');
 const handlers=new Map();let installation,downloads=0;
 const self={registration:{scope:'https://app.example.test/'},addEventListener:(type,handler)=>handlers.set(type,handler)};
 const cache={match:async()=>undefined,addAll:async()=>{downloads++}};
 runInNewContext('const cacheKey="test";\n'+source,{self,URL,caches:{open:async()=>cache},fetch:async()=>({status:401,ok:false})});
 handlers.get('install')({waitUntil:promise=>{installation=promise}});
 assert.equal(await installation,false);assert.equal(downloads,0);
});
test('online navigation returns the live lock redirect rather than cached app',async()=>{
 const source=await readFile(new URL('../scripts/offline-worker.js',import.meta.url),'utf8');
 const handlers=new Map();let response;
 const self={registration:{scope:'https://app.example.test/'},addEventListener:(type,handler)=>handlers.set(type,handler)};
 const redirect={status:0,type:'opaqueredirect',ok:false};
 runInNewContext('const cacheKey="test";\n'+source,{self,URL,fetch:async()=>redirect,caches:{open:async()=>{throw Error('must not read cache')}}});
 handlers.get('fetch')({request:{method:'GET',mode:'navigate',url:'https://app.example.test/'},respondWith:promise=>{response=promise}});
 assert.equal(await response,redirect);
});
