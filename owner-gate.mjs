import {createHash,createHmac,randomBytes,timingSafeEqual} from 'node:crypto';

const COOKIE='__Host-holocron-owner';
const FORM_COOKIE='__Host-holocron-unlock';
const FORM_LIFETIME=15*60*1000;
const DAY=86400000;
const hash=value=>createHash('sha256').update(value).digest();
const equal=(a,b)=>a.length===b.length&&timingSafeEqual(a,b);
const page=(message='',nonce='')=>`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Holocron · Private access</title></head><body><main><h1>Holocron</h1><p>Private site. Enter the owner passphrase.</p><p role="alert">${message}</p><form action="/unlock" method="post"><input type="hidden" name="nonce" value="${nonce}"><label for="passphrase">Owner passphrase</label><input id="passphrase" name="passphrase" type="password" autocomplete="current-password" required maxlength="256"><button type="submit">Unlock</button></form></main></body></html>`;
const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'same-origin','X-Robots-Tag':'noindex, nofollow','Content-Security-Policy':"default-src 'none'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'"};
const send=(response,status,body,extra={})=>{response.writeHead(status,{...headers,'Content-Type':'text/html; charset=utf-8',...extra});response.end(body)};
const redirect=(response,extra={})=>send(response,303,'',{Location:'/',...extra});
async function bodyOf(request){
 let size=0;const chunks=[];
 for await(const chunk of request){size+=chunk.length;if(size>4096)throw Error('Too large');chunks.push(chunk);}
 return new URLSearchParams(Buffer.concat(chunks).toString('utf8'));
}

export function createOwnerGate(password,{now=Date.now}={}){
 const configured=typeof password==='string'&&password.length>=24&&password.length<=256;
 const secret=hash(configured?password:randomBytes(32));
 const sign=value=>createHmac('sha256',secret).update('holocron-site-v1:'+value).digest('base64url');
 const cookieValue=(request,name)=>String(request.headers.cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith(name+'='))?.slice(name.length+1);
 const formSign=value=>createHmac('sha256',secret).update('holocron-unlock-form-v1:'+value).digest('base64url');
 const issueForm=()=>{const value=(now()+FORM_LIFETIME)+'.'+randomBytes(24).toString('base64url');return value+'.'+formSign(value)};
 const formValid=(request,nonce)=>{
  const cookie=cookieValue(request,FORM_COOKIE);
  if(!cookie||typeof nonce!=='string'||nonce.length>160||!equal(Buffer.from(cookie),Buffer.from(nonce)))return false;
  const parts=nonce.split('.');
  if(parts.length!==3||!/^\d{13}$/.test(parts[0])||!(/^[A-Za-z0-9_-]{32}$/).test(parts[1])||!(/^[A-Za-z0-9_-]{43}$/).test(parts[2]))return false;
  const expires=Number(parts[0]);
  return expires>now()&&expires<=now()+FORM_LIFETIME&&equal(Buffer.from(parts[2]),Buffer.from(formSign(parts[0]+'.'+parts[1])));
 };
 const formPage=(response,status=200,message='')=>{
  const nonce=issueForm();
  send(response,status,page(message,nonce),{'Set-Cookie':FORM_COOKIE+'='+nonce+'; Path=/; Max-Age=900; Secure; HttpOnly; SameSite=Strict'});
 };
 const issue=()=>{const value=(now()+30*DAY)+'.'+randomBytes(24).toString('base64url');return value+'.'+sign(value)};
 const valid=request=>{
  const token=String(request.headers.cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith(COOKIE+'='))?.slice(COOKIE.length+1);
  if(!token||token.length>160)return false;
  const parts=token.split('.');if(parts.length!==3||!/^\d{13}$/.test(parts[0])||!(/^[A-Za-z0-9_-]{32}$/).test(parts[1])||!(/^[A-Za-z0-9_-]{43}$/).test(parts[2]))return false;
  const expires=Number(parts[0]);
  return expires>now()&&expires<=now()+30*DAY&&equal(Buffer.from(parts[2]),Buffer.from(sign(parts[0]+'.'+parts[1])));
 };
 const failures=new Map();let total=0,windowStart=now();
 function failure(request){
  const at=now();if(at-windowStart>=600000){failures.clear();total=0;windowStart=at}
  const addr=request.socket.remoteAddress||'unknown';
  const count=(failures.get(addr)||0)+1;
  if(failures.size<2000||failures.has(addr))failures.set(addr,count);
  total++;return count>20||total>200;
 }
 return async function gate(request,response,pathname){
  if(!configured){send(response,503,'Private access is not configured. Contact the site owner.');return false}
  if(pathname==='/api/site-access'&&request.method==='GET'){
   response.writeHead(200,{...headers,'Content-Type':'application/json; charset=utf-8'});
   response.end(JSON.stringify({locked:!valid(request)}));return false;
  }
  if(pathname==='/unlock'){
   if(request.method==='GET'){if(valid(request))redirect(response);else formPage(response);return false}
   if(request.method!=='POST'){send(response,405,'Method not allowed');return false}
   const host=request.headers.host;
   const origin=request.headers.origin;
   const loopback=/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host||'');
   if(request.headers['sec-fetch-site']==='cross-site'||(origin&&origin!=='null'&&origin!==('https://'+host)&&!(loopback&&origin==='http://'+host))){send(response,403,'Forbidden');return false}
   if(!String(request.headers['content-type']||'').startsWith('application/x-www-form-urlencoded')){send(response,415,'Unsupported request');return false}
   try{
    const form=await bodyOf(request),value=form.get('passphrase')||'';
    // Some mobile browsers omit Origin or send null for form submissions. A signed,
    // same-site form cookie binds the POST to a freshly loaded unlock page.
    if(!formValid(request,form.get('nonce'))){formPage(response,403,'Your unlock page expired. Enter your passphrase again.');return false;}
    if(value.length<=256&&equal(hash(value),secret)){
     redirect(response,{'Set-Cookie':COOKIE+'='+issue()+'; Path=/; Max-Age=2592000; Secure; HttpOnly; SameSite=Strict'});
    }else{
     const limited=failure(request);formPage(response,limited?429:401,limited?'Too many unsuccessful attempts. Try again later.':'Incorrect passphrase.');
    }
   }catch{if(!response.headersSent)send(response,400,'Invalid request')}
   return false;
  }
  if(valid(request))return true;
  if(pathname.startsWith('/api/')){
   // 423 distinguishes the outer site lock from expired collection credentials, including older installed clients.
   response.writeHead(423,{...headers,'Content-Type':'application/json; charset=utf-8'});
   response.end(JSON.stringify({error:'site_locked',message:'Private site locked. Open /unlock in your browser to continue.'}));
  }else if(request.method==='GET'&&(pathname==='/'||pathname.endsWith('.html')||String(request.headers.accept||'').includes('text/html'))){
   send(response,303,'',{Location:'/unlock'});
  }else send(response,401,'Private site locked.');
  return false;
 };
}
