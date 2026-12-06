import {randomBytes} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {mkdirSync} from 'node:fs';
import path from 'node:path';
import {bottlePool} from './bottle-pool.mjs';
let oauthConfig={};
try{oauthConfig=(await import('./oauth.config.mjs')).default}
catch(error){if(error.code!=='ERR_MODULE_NOT_FOUND')throw error}

export function accounts(env=process.env,remote=fetch){
 const id=env.ZHIHU_OAUTH_APP_ID||oauthConfig.appId;
 const secret=env.ZHIHU_OAUTH_APP_KEY||oauthConfig.appKey;
 const uri=env.ZHIHU_OAUTH_REDIRECT_URI||oauthConfig.redirectUri;
 let callback;try{callback=new URL(uri)}catch{}
 const ready=!!(id&&secret&&callback?.protocol==='https:'&&callback.pathname==='/auth/callback'&&!callback.hash&&!callback.search);
 const pending=new Map(),sessions=new Map(),random=()=>randomBytes(32).toString('hex');
 const cookie=(key,v,ttl)=>'__Host-'+key+'='+v+'; Max-Age='+ttl+'; Path=/; HttpOnly; Secure; SameSite=Lax';
 let db;
 function database(){
  if(!db){
   const dir=env.MEMORY_DIR||'data';
   mkdirSync(dir,{recursive:true,mode:0o700});
   db=new DatabaseSync(path.join(dir,'memory.sqlite'));
   db.exec('CREATE TABLE IF NOT EXISTS memory(uid TEXT PRIMARY KEY, rev INTEGER NOT NULL, data TEXT NOT NULL)');
  }
  return db;
 }
 const pool=bottlePool(database);
 return async function(req,res,url){
  const route=url.pathname;
  const poolAction=/^\/api\/pool\/(status|history|notices|insights|resonance|received|bookmarks|export|post|catch|detail|save|reply|report|delete|clear|publish|withdraw|wall-like|wall-mark|wall-reply)$/.exec(route)?.[1];
  if(!poolAction&&!['/api/account','/api/memory','/api/wall','/api/user/followees','/api/user/contents','/auth/prepare','/auth/start','/auth/callback','/auth/logout'].includes(route))return false;
  res.setHeader('Cache-Control','no-store');res.setHeader('Referrer-Policy','no-referrer');
  const json=(code,v)=>{res.writeHead(code,{'Content-Type':'application/json'});res.end(JSON.stringify(v));return true};
  const redirect=location=>{res.writeHead(303,{location});res.end();return true};
  const cookies=Object.fromEntries((req.headers.cookie||'').split(/;\s*/).map(s=>s.split('=')));
  const sid=cookies['__Host-session'],now=Date.now();
  for(const map of [pending,sessions])for(const [k,v] of map)if(v.until<=now)map.delete(k);
  const user=sessions.get(sid);
  if(route==='/api/account'&&req.method==='GET')return json(200,{ready,origin:ready?callback.origin:null,user:user?{name:user.name,avatar:user.avatar,binding:user.binding,until:user.until}:null});
  if(route==='/api/wall'&&req.method==='GET'){
   try{
    const [status,result]=pool('wall',user,{sort:url.searchParams.get('sort'),id:url.searchParams.get('id')});
    return json(status,result);
   }catch{return json(500,{error:'公开回声暂时无法读取。'});}
  }
  if(!ready)return json(503,{error:'知乎授权尚未配置'});
  if(route==='/auth/prepare'&&req.method==='GET'){
   if(req.headers.host!==callback.host)return json(409,{error:'请先在部署后的公开网站打开个人主页。',origin:callback.origin});
   const state=random(),nonce=random();
   pending.set(state,{nonce,until:now+600000});
   res.setHeader('Set-Cookie',cookie('login',nonce,600));
   return json(200,{appId:id,redirectUri:uri,state});
  }
  if(route==='/auth/start'&&req.method==='GET'){
   const state=random(),nonce=random();pending.set(state,{nonce,until:now+600000});
   res.setHeader('Set-Cookie',cookie('login',nonce,600));
   return redirect('https://openapi.zhihu.com/authorize?'+new URLSearchParams({app_id:id,redirect_uri:uri,response_type:'code',state}));
  }
  if(route==='/auth/callback'&&req.method==='GET'){
   const state=url.searchParams.get('state'),code=url.searchParams.get('authorization_code')||url.searchParams.get('code'),flow=pending.get(state);
   if(!flow||flow.nonce!==cookies['__Host-login']||!code||url.searchParams.has('error'))return redirect('/#/account/unverified');
   pending.delete(state);
   try{
    const options={redirect:'error',signal:AbortSignal.timeout(15000)};
    const token=await remote('https://openapi.zhihu.com/access_token',{...options,method:'POST',body:new URLSearchParams({app_id:id,app_key:secret,redirect_uri:uri,code,grant_type:'authorization_code'})});
    const {access_token,expires_in}=await token.json(),ttl=Math.min(86400,Math.floor(Number(expires_in)));
    if(!token.ok||!access_token||!(ttl>0))throw Error();
    const profile=await remote('https://openapi.zhihu.com/user',{...options,headers:{Authorization:'Bearer '+access_token}});
    const {uid,fullname,avatar_path,avatar_url}=JSON.parse(await profile.text(),(k,v,ctx)=>k==='uid'&&typeof v==='number'?ctx.source:v);
    if(!profile.ok||typeof uid!=='string'||!/^[1-9]\d{0,19}$/.test(uid))throw Error();
    database().prepare('INSERT OR IGNORE INTO memory VALUES (?,0,?)').run(uid,JSON.stringify({bottles:[],collections:[],events:[],deliveries:[]}));
    const session=random();sessions.delete(sid);sessions.set(session,{uid,name:String(fullname||'知乎用户').slice(0,40),avatar:safeAvatar(avatar_url||avatar_path),token:access_token,until:now+ttl*1000,binding:random()});
    res.setHeader('Set-Cookie',[cookie('session',session,ttl),cookie('login','',0)]);
    return redirect('/#/account/welcome');
   }catch{return redirect('/#/account/failed')}
  }
  if(!user||user.binding!==req.headers['x-account'])return json(401,{error:'登录状态已变化，请重新打开页面。'});
  if(req.method==='POST'&&req.headers.origin!==callback.origin)return json(403,{error:'请求来源不匹配'});
  if(poolAction){
   const get=['status','history','notices','insights','resonance','received','bookmarks','export'].includes(poolAction);
   if(req.method!==(get?'GET':'POST'))return json(405,{error:'请求方法不支持'});
   let payload={};
   if(!get){
    if(!req.headers['content-type']?.startsWith('application/json'))return json(415,{error:'请求格式有误'});
    let raw='';req.setEncoding('utf8');
    for await(const chunk of req){raw+=chunk;if(raw.length>10000)return json(413,{error:'请求内容太长'});}
    try{payload=JSON.parse(raw);if(!payload||typeof payload!=='object'||Array.isArray(payload))throw Error();}
    catch{return json(400,{error:'请求格式有误'});}
   }
   try{const [status,result]=pool(poolAction,user,payload);return json(status,result);}
   catch{return json(500,{error:'漂流池暂时无法读取，请稍后重试。'});}
  }
  if(route==='/auth/logout'&&req.method==='POST'){
   sessions.delete(sid);res.setHeader('Set-Cookie',cookie('session','',0));return json(200,{ok:true});
  }
  if(route.startsWith('/api/user/')&&req.method==='GET'){
   const offset=url.searchParams.get('offset')||'0';
   if(!/^\d{1,19}$/.test(offset)||BigInt(offset)>9223372036854775807n)return json(400,{error:'分页位置无效'});
   if(!env.ZHIHU_ACCESS_SECRET)return json(503,{error:'请先配置知乎开放平台 Access Secret。'});
   const kind=route.endsWith('/followees')?'followees':'contents';
   const params=new URLSearchParams({Offset:offset,Limit:'12'});
   if(kind==='contents')params.set('ContentType','all');
   try{
    const response=await remote('https://developer.zhihu.com/api/v1/user/'+kind+'?'+params,{redirect:'error',signal:AbortSignal.timeout(15000),headers:{Authorization:'Bearer '+env.ZHIHU_ACCESS_SECRET,'X-OAuth-Token':user.token,'X-Request-Timestamp':String(Math.floor(Date.now()/1000)),'Content-Type':'application/json'}});
    const result=await response.json();
    if(!response.ok||result.Code!==0||!Array.isArray(result.Data?.Items))throw Error();
    const next=result.Data.Paging?.IsEnd===true?null:String(result.Data.Paging?.NextOffset??'');
    if(next!==null&&(!/^\d{1,19}$/.test(next)||BigInt(next)<=BigInt(offset)))throw Error();
    const items=result.Data.Items.map(item=>kind==='followees'?{name:String(item.Fullname||'知友'),avatar:safeAvatar(item.AvatarUrl),headline:String(item.Headline||''),url:safeZhihuUrl(item.Url),followers:item.FollowerCount}:{title:String(item.Title||'查看创作'),summary:String(item.Summary||''),url:safeZhihuUrl(item.Url),kind:item.ContentType,likes:item.LikeCount,createdAt:item.CreatedAt});
    return json(200,{items,next});
   }catch{return json(502,{error:'知乎用户资料暂时无法读取，请稍后重试。'})}
  }
  if(route==='/api/memory'){
   try{
    if(req.method==='GET'){
     const row=database().prepare('SELECT rev,data FROM memory WHERE uid=?').get(user.uid);
     return json(200,{rev:row.rev,data:JSON.parse(row.data)});
    }
    if(req.method==='POST'){
     req.setEncoding('utf8');let raw='';for await(const part of req){raw+=part;if(raw.length>4000000)return json(413,{error:'记录超过存储上限'})}
     const {rev,data}=JSON.parse(raw);
     if(!Number.isSafeInteger(rev)||!['bottles','collections','events','deliveries'].every(k=>Array.isArray(data?.[k]))||!data.collections.every(validEcho)||!data.bottles.every(b=>b.echoes.every(validEcho)&&(b.archive||[]).every(validEcho))||!data.deliveries.every(d=>!d.echo||validEcho(d.echo))||!Object.values(data.demoWalls||{}).every(list=>list.every(validEcho)))return json(400,{error:'记录格式不正确'});
     if(sessions.get(sid)!==user||user.until<=Date.now())return json(401,{error:'请重新登录'});
     const result=database().prepare('UPDATE memory SET rev=rev+1,data=? WHERE uid=? AND rev=?').run(JSON.stringify(data),user.uid,rev);
     return result.changes?json(200,{rev:rev+1}):json(409,{error:'另一页面更新了记录，请刷新后重试。'});
    }
   }catch{return json(500,{error:'账号记录读写失败，请稍后重试。'})}
  }
  return json(405,{error:'请求方法不支持'});
 }
}
function validEcho(e){return /^https:\/\/www\.zhihu\.com\/question\/\d+\/answer\/\d+\/?$/.test(e?.url)}
function safeAvatar(value){try{const url=new URL(value);return url.protocol==='https:'&&/(^|\.)zhimg\.com$/.test(url.hostname)?url.href:''}catch{return ''}}
function safeZhihuUrl(value){try{const url=new URL(value);return url.protocol==='https:'&&/(^|\.)zhihu\.com$/.test(url.hostname)?url.href:''}catch{return ''}}
