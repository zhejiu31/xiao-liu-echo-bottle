import {randomBytes} from 'node:crypto';
const random=()=>randomBytes(32).toString('hex');
function url(value,image=false){
 try{const u=new URL(value);if(u.protocol==='https:'&&!u.username&&!u.password&&(image?/(^|\.)zhimg\.com$/:/(^|\.)zhihu\.com$/).test(u.hostname))return u.href}catch{}
 return '';
}
const text=v=>typeof v==='string'?v.replace(/<[^>]*>/g,''):'';
const offset=v=>typeof v==='string'&&/^\d{1,19}$/.test(v)&&BigInt(v)<=9223372036854775807n;
export function createService(env,remote=fetch){
 const {ZHIHU_ACCESS_SECRET:access,ZHIHU_OAUTH_APP_ID:id='200',ZHIHU_OAUTH_APP_KEY:key,ZHIHU_OAUTH_REDIRECT_URI:uri}=env;
 let cb;try{cb=new URL(uri)}catch{}
 const ready=Boolean(key&&!/xxxx/i.test(key)&&id&&cb?.protocol==='https:'&&cb.pathname==='/api/callback'&&!cb.hash&&!cb.search&&!cb.username&&!cb.password);
 const sessions=new Map(),flows=new Map();
 const cookie=(name,value,seconds)=>'__Host-reader-'+name+'='+value+'; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age='+seconds;
 const headers={'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer'};
 const json=(data,status=200)=>Response.json(data,{status,headers});
 const redirect=(location,cookies=[])=>{const h=new Headers({...headers,location});for(const c of cookies)h.append('Set-Cookie',c);return new Response(null,{status:303,headers:h})};
 const request=(url,options)=>remote(url,{...options,redirect:'error',cache:'no-store',signal:AbortSignal.timeout(15000)});
 async function data(path,params,token){
  if(!access)throw Error('missing');
  const h={Authorization:'Bearer '+access,'X-Request-Timestamp':String(Math.floor(Date.now()/1000)),'Content-Type':'application/json'};
  if(token)h['X-OAuth-Token']=token;
  const r=await request('https://developer.zhihu.com/api/v1/'+path+'?'+new URLSearchParams(params),{headers:h});
  if([401,403].includes(r.status))throw Error('auth');
  if(r.status===429)throw Error('limit');
  const v=await r.json();
  if(v.Code===20001)throw Error('auth');
  if([30001,30002].includes(v.Code))throw Error('limit');
  if(!r.ok||v.Code!==0||!Array.isArray(v.Data?.Items))throw Error();
  return v.Data;
 }
 let cache,inflight;
 async function hot(){
  if(cache&&Date.now()-cache.time<60000)return cache;
  return inflight??=(async()=>{
   const d=await data('content/hot_list',{Limit:'30'});
   return cache={time:Date.now(),items:d.Items.map(i=>({title:text(i.Title),summary:text(i.Summary),url:url(i.Url),image:url(i.ThumbnailUrl,true)}))};
  })().finally(()=>inflight=null);
 }
 return async function handle(req){
  const u=new URL(req.url),action=u.pathname.slice(5),q=u.searchParams;
  const cookies=Object.fromEntries((req.headers.get('cookie')||'').split(/;\s*/).map(v=>v.split('=')));
  const sid=cookies['__Host-reader-session'];
  for(const m of [sessions,flows])for(const [k,v] of m)if(v.until<=Date.now())m.delete(k);
  const user=sessions.get(sid);
  if(req.method!==(action==='logout'?'POST':'GET'))return json({},405);
  try{
   if(action==='hot')return json(await hot());
   if(action==='me')return json({profile:user?.profile||null,binding:user?.binding,ready});
   if(action==='login'){
    if(!ready)return redirect('/me?error=config');
    if(req.headers.get('host')!==cb.host)return redirect(cb.origin+'/api/login');
    if(flows.size>=5000)return json({error:'请稍后重试'},429);
    const state=random(),nonce=random();flows.set(state,{nonce,until:Date.now()+600000});
    return redirect('https://openapi.zhihu.com/authorize?'+new URLSearchParams({app_id:id,redirect_uri:uri,response_type:'code',state}),[cookie('flow',nonce,600)]);
   }
   if(action==='callback'){
    const state=q.get('state'),flow=flows.get(state),code=q.get('code');
    if(!ready||!flow||cookies['__Host-reader-flow']!==flow.nonce||!code||q.has('error'))return redirect('/me?error=state');
    flows.delete(state);
    const r=await request('https://openapi.zhihu.com/access_token',{method:'POST',body:new URLSearchParams({app_id:id,app_key:key,redirect_uri:uri,code,grant_type:'authorization_code'})});
    const {access_token:token,expires_in}=await r.json(),ttl=Math.min(86400,Math.floor(Number(expires_in)));
    if(!r.ok||typeof token!=='string'||!token||!(ttl>0))throw Error();
    const res=await request('https://openapi.zhihu.com/user',{headers:{Authorization:'Bearer '+token}});
    const v=JSON.parse(await res.text(),(k,v,c)=>k==='uid'&&typeof v==='number'?c.source:v);
    if(!res.ok||!/^[1-9]\d{0,19}$/.test(v.uid))throw Error();
    const session=random(),profile={name:text(v.fullname)||'知乎用户',avatar:url(v.avatar_path,true),headline:text(v.headline),description:text(v.description)};
    sessions.delete(sid);sessions.set(session,{uid:v.uid,profile,token,binding:random(),until:Date.now()+ttl*1000});
    const expiry=setTimeout(()=>sessions.delete(session),ttl*1000);expiry.unref();
    return redirect('/me',[cookie('session',session,ttl),cookie('flow','',0)]);
   }
   if(!['logout','followees','contents'].includes(action))return json({},404);
   if(!user||req.headers.get('x-reader')!==user.binding)return json({error:'登录已过期或账号已切换，请刷新。'},401);
   if(action==='logout'){
    if(req.headers.get('origin')!==cb.origin)return json({},403);
    sessions.delete(sid);return Response.json({ok:true},{headers:{...headers,'Set-Cookie':cookie('session','',0)}});
   }
   const start=q.get('offset')??'0';
   if(!offset(start))return json({error:'分页参数无效'},400);
   const params={Offset:start,Limit:'12'};
   if(action==='contents')params.ContentType='all';
   const d=await data('user/'+action,params,user.token);
   if(!sessions.has(sid))return json({error:'请重新登录'},401);
   const next=d.Paging?.IsEnd===true?null:d.Paging?.NextOffset;
   if(next!==null&&(!offset(next)||BigInt(next)<=BigInt(start)))throw Error();
   const items=d.Items.map(i=>action==='contents'?{title:text(i.Title)||'查看创作',summary:text(i.Summary),url:url(i.Url),kind:i.ContentType,likes:i.LikeCount,comments:i.CommentCount}:{name:text(i.Fullname),avatar:url(i.AvatarUrl,true),headline:text(i.Headline),url:i.UrlToken?'https://www.zhihu.com/people/'+encodeURIComponent(i.UrlToken):'',followers:i.FollowerCount});
   return json({items,next});
  }catch(e){
   if(action==='callback')return redirect('/me?error=oauth');
   if(e.message==='auth'&&user&&action!=='hot'){sessions.delete(sid);return json({error:'授权失效，请重新登录。'},401)}
   return json({error:({missing:'服务端尚未配置数据接口密钥。',limit:'知乎接口已限流或额度不足，请稍后再试。',auth:'请检查服务端数据接口凭证。'})[e.message]||'知乎接口暂时不可用，请重试。'},502);
  }
 }
}
