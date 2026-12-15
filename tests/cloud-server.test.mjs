import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {fileURLToPath} from 'node:url';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createCloudServer} from '../cloud-server.mjs';

test('cloud server serves the app and authenticated API on one origin',async t=>{
  const database=new DatabaseSync(':memory:');
  const hosts=new Set();
  const origins=[];
  const {server}=createCloudServer({
    database,
    databasePath:':memory:',
    sitePassword:'test-only-long-owner-passphrase',
    registrationCode:'test-invite',
    catalogPath:fileURLToPath(new URL('../public/catalog.json',import.meta.url)),
    root:fileURLToPath(new URL('../public/',import.meta.url)),
    hosts,
    origins,
  });
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)});
  const base='http://127.0.0.1:'+server.address().port;
  const host='127.0.0.1:'+server.address().port;
  const origin='http://'+host;
  hosts.add(host);
  origins.push(origin);
  let cookie='';
  const request=(path,options={})=>fetch(base+path,{...options,redirect:'manual',headers:{...(cookie?{Cookie:cookie}:{}),...options.headers}});
  t.after(()=>new Promise(resolve=>server.close(()=>{database.close();resolve()})));

  hosts.clear();
  assert.equal((await request('/healthz')).status,200);
  hosts.add(host);
  const health=await request('/healthz');
  assert.equal(health.status,200);
  assert.equal(await health.text(),'ok');
  assert.equal((await request('/')).status,303);
  assert.equal((await request('/manifest.webmanifest')).status,401);
  assert.equal((await request('/api/catalog')).status,423);
  assert.equal((await request('/api/catalog/refresh',{method:'POST'})).status,423);
  assert.equal((await request('/api/competitive-meta')).status,423);
  assert.equal((await request('/api/card-values/history',{method:'POST'})).status,423);
  assert.equal((await request('/api/auth/login',{method:'POST'})).status,423);
  assert.deepEqual(await (await request('/api/site-access')).json(),{locked:true});
  let nonce='';
  async function readForm(response){
   const html=await response.text();
   nonce=html.match(/name="nonce" value="([^"]+)"/)?.[1];
   assert.ok(nonce);
   cookie=response.headers.get('set-cookie').split(';')[0];
  }
  const form=await request('/unlock');assert.equal(form.status,200);await readForm(form);
  const login=(passphrase,requestOrigin=origin,extra={})=>request('/unlock',{method:'POST',headers:{Origin:requestOrigin,'Content-Type':'application/x-www-form-urlencoded',...extra},body:new URLSearchParams({passphrase,nonce})});
  assert.equal((await login('test-only-long-owner-passphrase','https://attacker.example.test')).status,403);
  assert.equal((await login('test-only-long-owner-passphrase','null',{'Sec-Fetch-Site':'cross-site'})).status,403);
  const expired=await login('test-only-long-owner-passphrase','null',{Cookie:''});assert.equal(expired.status,403);await readForm(expired);
  const wrong=await login('wrong','null');assert.equal(wrong.status,401);await readForm(wrong);
  const unlock=await login('test-only-long-owner-passphrase','null',{'Sec-Fetch-Site':'same-origin'});
  assert.equal(unlock.status,303);
  const setCookie=unlock.headers.get('set-cookie');
  assert.match(setCookie,/Secure; HttpOnly; SameSite=Strict/);
  cookie=setCookie.split(';')[0];
  assert.deepEqual(await (await request('/api/site-access')).json(),{locked:false});
  assert.equal((await request('/manifest.webmanifest',{headers:{Cookie:cookie+'tampered'}})).status,401);
  const manifest=await request('/manifest.webmanifest');
  assert.equal(manifest.status,200);
  assert.match(manifest.headers.get('cache-control'),/private/);
  assert.equal((await request('/api/catalog',{headers:{Origin:origin}})).status,200);
  assert.equal((await request('/api/catalog',{headers:{Origin:'https://attacker.example.test'}})).status,403);
  const account=await request('/api/auth/register',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({username:'cloud.user',password:'a-long-enough-password',inviteCode:'test-invite'})});
  assert.equal(account.status,201);
  const {token,user,...accountData}=await account.json();
  assert.equal(user.id,1);
  assert.equal(Object.hasOwn(accountData,'code'),false);
  assert.equal((await request('/api/competitive-meta')).status,401);
  assert.equal((await request('/api/card-values/history',{method:'POST'})).status,401);
  assert.equal((await request('/api/competitive-meta',{headers:{Authorization:'Bearer '+token}})).status,403);
  const history=await request('/api/card-values/history',{method:'POST',headers:{Origin:origin,Authorization:'Bearer '+token,'X-Holocron-Request':'1','Content-Type':'application/json'},body:JSON.stringify({rows:[]})});
  assert.equal(history.status,200);assert.deepEqual((await history.json()).points,[]);
  const pairing=await request('/api/auth/pairing-code',{method:'POST',headers:{Origin:origin,Authorization:'Bearer '+token}});
  assert.equal(pairing.status,200);
  const {code,expiresAt}=await pairing.json();
  assert.match(code,/^\d{8}$/);
  assert.ok(Date.parse(expiresAt)>Date.now());
});

test('anonymous client can download only the recovery worker, not app scripts or manifest',async t=>{
 const root=await mkdtemp(join(tmpdir(),'holocron-owner-'));
 await Promise.all([writeFile(join(root,'sw.js'),'// recovery only'),writeFile(join(root,'index.html'),'private'),writeFile(join(root,'offline-manifest.json'),'{}'),writeFile(join(root,'secret.js'),'private app')]);
 const database=new DatabaseSync(':memory:'),hosts=new Set();
 const {server}=createCloudServer({root,database,hosts,sitePassword:'test-only-long-owner-passphrase'});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 t.after(async()=>{await new Promise(resolve=>server.close(resolve));database.close();await rm(root,{recursive:true,force:true})});
 const host='127.0.0.1:'+server.address().port;hosts.add(host);
 const get=path=>fetch('http://'+host+path,{redirect:'manual'});
 const worker=await get('/sw.js');assert.equal(worker.status,200);assert.equal(await worker.text(),'// recovery only');
 assert.equal((await get('/offline-manifest.json')).status,401);
 assert.equal((await get('/secret.js')).status,401);
 assert.equal((await get('/index.html')).status,303);
 assert.equal((await get('/api/workspace')).status,423);
});
