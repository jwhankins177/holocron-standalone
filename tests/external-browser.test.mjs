import test from 'node:test';
import assert from 'node:assert/strict';
import {externalBrowserTarget,openExternalBrowser} from '../modern/lib/browser-actions.ts';
const url='https://www.forcetable.net/swu/quickstart?deck=A%2FB%3D#game';
test('external browser preserves complete encoded deck URL',()=>{
 assert.equal(externalBrowserTarget(url,false),url);
 assert.equal(externalBrowserTarget(url,true),'x-safari-'+url);
 assert.throws(()=>externalBrowserTarget('javascript:alert(1)',true));
});
test('iOS standalone hands off to the full Safari app; other contexts use an external anchor',()=>{
 const original=Object.fromEntries(['navigator','window','document'].map(k=>[k,Object.getOwnPropertyDescriptor(globalThis,k)]));
 try{
  let destination='',clicked=false,removed=false;
  const link={click(){clicked=true},remove(){removed=true}};
  const set=(key,value)=>Object.defineProperty(globalThis,key,{configurable:true,writable:true,value});
  set('navigator',{userAgent:'iPhone',platform:'iPhone',maxTouchPoints:5,standalone:true});
  set('window',{matchMedia:()=>({matches:false}),location:{assign(value){destination=value}}});
  set('document',{createElement:()=>link,body:{appendChild(){}}});
  openExternalBrowser(url);
  assert.equal(destination,'x-safari-'+url);
  assert.equal(clicked,false);
  destination='';
  set('navigator',{userAgent:'iPhone',platform:'iPhone',maxTouchPoints:5,standalone:false});
  openExternalBrowser(url);
  assert.equal(destination,'');
  assert.equal(link.href,url);
  assert.equal(link.target,'_blank');
  assert.equal(link.rel,'noopener noreferrer');
  assert.equal(clicked,true);
  assert.equal(removed,true);
 }finally{for(const [key,descriptor] of Object.entries(original)){if(descriptor)Object.defineProperty(globalThis,key,descriptor);else delete globalThis[key]}}
});
