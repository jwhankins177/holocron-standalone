import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {fileURLToPath} from 'node:url';
import {createCloudServer} from '../cloud-server.mjs';

test('cloud server serves the app and authenticated API on one origin',async t=>{
  const database=new DatabaseSync(':memory:');
  const hosts=new Set();
  const origins=[];
  const {server}=createCloudServer({
    database,
    registrationCode:'test-invite',
    ownerPassword:'test-only-owner-passphrase-32-characters',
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
  const request=(path,options={})=>fetch(base+path,{...options,headers:{...(cookie?{Cookie:cookie}:{}),...options.headers}});
  t.after(()=>new Promise(resolve=>server.close(()=>{database.close();resolve()})));

  hosts.clear();
  assert.equal((await request('/healthz')).status,200);
  hosts.add(host);
  const health=await request('/healthz');
  assert.equal(health.status,200);
  assert.equal(await health.text(),'ok');
  assert.equal((await request('/',{redirect:'manual'})).headers.get('location'),'/owner-login');
  assert.equal((await request('/manifest.webmanifest')).status,401);
  assert.equal((await request('/api/catalog')).status,401);
  assert.equal((await request('/api/catalog/refresh',{method:'POST'})).status,401);
  assert.equal((await request('/api/workspace',{headers:{Authorization:'Bearer '+'x'.repeat(43)}})).status,401);
  assert.equal((await request('/owner-login')).status,200);
  const login=(password,Origin=origin)=>request('/owner-login',{method:'POST',redirect:'manual',headers:{Origin,'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({password})});
  assert.equal((await login('wrong')).status,401);
  assert.equal((await login('test-only-owner-passphrase-32-characters','https://attacker.example.test')).status,403);
  const unlocked=await login('test-only-owner-passphrase-32-characters');
  assert.equal(unlocked.status,303);
  const issued=unlocked.headers.get('set-cookie');
  assert.match(issued,/; Secure; HttpOnly; SameSite=Strict/);
  cookie=issued.split(';')[0];
  assert.equal((await request('/manifest.webmanifest',{headers:{Cookie:cookie+'x'}})).status,401);
  assert.equal((await request('/manifest.webmanifest')).status,200);
  assert.equal((await request('/api/catalog',{headers:{Origin:origin}})).status,200);
  assert.equal((await request('/api/catalog',{headers:{Origin:'https://attacker.example.test'}})).status,403);
  const account=await request('/api/auth/register',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({username:'cloud.user',password:'a-long-enough-password',inviteCode:'test-invite'})});
  assert.equal(account.status,201);
  const {token,user,...accountData}=await account.json();
  assert.equal(user.id,1);
  assert.equal(Object.hasOwn(accountData,'code'),false);
  const pairing=await request('/api/auth/pairing-code',{method:'POST',headers:{Origin:origin,Authorization:'Bearer '+token}});
  assert.equal(pairing.status,200);
  const {code,expiresAt}=await pairing.json();
  assert.match(code,/^\d{8}$/);
  assert.ok(Date.parse(expiresAt)>Date.now());
});

test('cloud server fails closed without a configured owner passphrase',async t=>{
 const database=new DatabaseSync(':memory:');
 const hosts=new Set();
 const {server}=createCloudServer({database,hosts,ownerPassword:''});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 t.after(()=>new Promise(resolve=>server.close(()=>{database.close();resolve()})));
 const host='127.0.0.1:'+server.address().port;
 hosts.add(host);
 assert.equal((await fetch('http://'+host+'/healthz')).status,200);
 assert.equal((await fetch('http://'+host+'/')).status,503);
 assert.equal((await fetch('http://'+host+'/api/catalog')).status,503);
});
