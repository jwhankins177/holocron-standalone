import {createHash,createHmac,randomBytes,timingSafeEqual} from 'node:crypto';

const cookieName='__Host-holocron-owner';
const lifetime=30*24*60*60;
const loginPath='/owner-login';
const digest=value=>createHash('sha256').update(value).digest();
const equal=(a,b)=>a.length===b.length&&timingSafeEqual(a,b);
const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'"};
function send(response,status,body,type='text/plain; charset=utf-8',extra={}){
  response.writeHead(status,{...headers,'Content-Type':type,...extra});
  response.end(body);
}
function page(message=''){
  return '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Holocron · Private access</title><style>html{color-scheme:dark}body{margin:0;background:#10151f;color:#e9eef8;font:16px system-ui;min-height:100vh;display:grid;place-items:center}main{box-sizing:border-box;width:min(92vw,420px);padding:28px;border:1px solid #344257;border-radius:14px;background:#19212e}h1{margin:0 0 12px}p{line-height:1.5;color:#b4c1d2}input,button{box-sizing:border-box;width:100%;padding:12px;margin:8px 0;font:inherit;border-radius:8px;border:1px solid #516078}button{background:#416caa;color:white;font-weight:600}</style><main><h1>Holocron</h1><p>Private access. Enter your owner passphrase to continue.</p>'+ (message?'<p role="alert">'+message+'</p>':'') +'<form method="post" action="/owner-login"><label for="password">Owner passphrase</label><input id="password" name="password" type="password" autocomplete="current-password" required maxlength="256"><button type="submit">Unlock Holocron</button></form></main></html>';
}
async function readForm(request){
  const chunks=[];let size=0;
  for await(const chunk of request){
    size+=chunk.length;
    if(size>4096)throw Error('Too large');
    chunks.push(chunk);
  }
  return new URLSearchParams(Buffer.concat(chunks).toString('utf8')).get('password')||'';
}
export function createOwnerAccess({password='',origins=[],now=Date.now}={}){
  const key=typeof password==='string'&&password.length>=32&&password.length<=256?digest(password):null;
  const signature=value=>createHmac('sha256',key).update(value).digest('base64url');
  let attempts=[];
  function validCookie(request){
    if(!key)return false;
    const cookies=String(request.headers.cookie||'').split(';').map(value=>value.trim());
    const matches=cookies.filter(value=>value.startsWith(cookieName+'='));
    if(matches.length!==1)return false;
    const token=matches[0].slice(cookieName.length+1);
    const match=/^(\d{10,12})\.([A-Za-z0-9_-]{43})\.([A-Za-z0-9_-]{43})$/.exec(token);
    if(!match)return false;
    const [,expiry,nonce,mac]=match,seconds=Math.floor(now()/1000);
    if(Number(expiry)<=seconds||Number(expiry)>seconds+lifetime)return false;
    return equal(Buffer.from(mac),Buffer.from(signature(expiry+'.'+nonce)));
  }
  return async function ownerAccess(request,response,pathname){
    if(!key){send(response,503,'Private access is not configured. Contact the owner.');return false;}
    if(pathname===loginPath){
      if(request.method==='GET'){
        if(validCookie(request)){send(response,303,'Redirecting.','text/plain; charset=utf-8',{Location:'/'});return false;}
        send(response,200,page(),'text/html; charset=utf-8');return false;
      }
      if(request.method!=='POST'){send(response,405,'Method unavailable.');return false;}
      const origin=request.headers.origin;
      if((origin&&!origins.includes(origin))||request.headers['sec-fetch-site']==='cross-site'){send(response,403,'Forbidden.');return false;}
      if(!String(request.headers['content-type']||'').startsWith('application/x-www-form-urlencoded')){send(response,415,'Unsupported form.');return false;}
      const time=now();
      attempts=attempts.filter(at=>time-at<10*60*1000);
      if(attempts.length>=10){send(response,429,page('Too many attempts. Try again later.'),'text/html; charset=utf-8',{'Retry-After':'600'});return false;}
      attempts.push(time);
      let supplied;
      try{supplied=await readForm(request);}catch{if(!response.destroyed)send(response,400,'Invalid form.');return false;}
      if(supplied.length>256||!equal(digest(supplied),key)){send(response,401,page('Incorrect passphrase.'),'text/html; charset=utf-8');return false;}
      attempts=[];
      const value=(Math.floor(now()/1000)+lifetime)+'.'+randomBytes(32).toString('base64url');
      send(response,303,'Redirecting.','text/plain; charset=utf-8',{Location:'/', 'Set-Cookie':cookieName+'='+value+'.'+signature(value)+'; Path=/; Max-Age='+lifetime+'; Secure; HttpOnly; SameSite=Strict'});
      return false;
    }
    if(validCookie(request))return true;
    if(request.method==='GET'&&(pathname==='/'||String(request.headers.accept||'').includes('text/html'))){
      send(response,303,'Private access required.','text/plain; charset=utf-8',{Location:loginPath});return false;
    }
    if(pathname.startsWith('/api/'))send(response,401,JSON.stringify({error:'owner_access_required',message:'Unlock private access at /owner-login, then retry.'}),'application/json; charset=utf-8');
    else send(response,401,'Private access required.');
    return false;
  };
}
