import {wireVoice,downloadFile,cardImage,shareCard} from './experience.js';
import {demoName,demoId,demoStorage,seedDemo,seededBottle,restoreDemoSources,places} from './demo-data.js';
import {mountReference,mountReplyReference} from './reference.js';

const app=document.querySelector('#app');
const storageKey='xiaoliu-codex-v1';
const levels=[[0,'溪边来客'],[100,'拾光伙伴'],[500,'提灯旅人'],[1500,'回声守护者'],[4000,'星河摆渡人']];
const requests=new Map();
const demoKey='xiaoliu-walkthrough';
function demoBottle(id){
 const demo=JSON.parse(sessionStorage.getItem(demoKey)||'null');
 return demo?.id===id?demo:null;
}
function startDemo(id){
 if(demoActive()){
  sessionStorage.setItem(demoKey,JSON.stringify(seededBottle(0,{id,demo:true,status:'echoing',cursor:0,createdAt:Date.now()})));
  return;
 }
 const examples=[
  ['共鸣认同','最忙的那阵子，我总以为少做一件事，就会落下很多。后来有天提前回了家，那些事还可以明天再做。'],
  ['宽慰安抚','我给自己留了十分钟，只喝水、坐一坐。那十分钟没有解决所有事，但我终于听清自己在想什么。'],
  ['理性拆解','我把今晚要做的事分成两列，一列今天必须完成，一列可以明天接着做。纸上的两列，让心里少挤了一点。'],
  ['回望释然','我后来才发现，让我继续走的常常是那些愿意停下来歇一会儿的日子。'],
 ];
 sessionStorage.setItem(demoKey,JSON.stringify({
  id,demo:true,status:'echoing',cursor:0,createdAt:Date.now(),selectedTags:[],
  text:'最近总觉得脚步太快，想找个安静的地方歇一会儿。',
  speech:'这会儿，可以在溪边歇一歇。',
  echoes:examples.map(([attitude,text],i)=>({id:'demo-'+i,title:'演示回声 '+(i+1),attitude,text})),
 }));
}
let generation=0;
let account,record;
const useDemo=localStorage.getItem(demoStorage+'-active')==='1';
const demoActive=()=>!account?.user&&useDemo;
const profileHeaders=()=>demoActive()?{'X-Tree-Profile':'demo'}:{};
function openDemo(){
 localStorage.setItem(demoStorage+'-active','1');
 if(!['#/account','#/map'].includes(location.hash))history.replaceState(null,'','#/account');
 location.reload();
}
function exitDemo(){
 localStorage.removeItem(demoStorage+'-active');
 location.reload();
}
const desktopOrigins = new Set(['127.0.0.1','localhost']);
const desktopLocal = desktopOrigins.has(location.hostname) && location.protocol === 'http:';
let disposeMap;
const moodKey = 'pet-expression';
const currentMood = () => Math.max(0, Math.min(4, Math.trunc(Number(localStorage.getItem(moodKey) ?? sessionStorage.getItem(moodKey))) || 0));
const desktopStorageKey = () => 'xiaoliu-desktop-' + (account.user?.binding || (demoActive()?demoId:'guest'));

async function desktopRequest(op, payload = {}){
 const key = localStorage.getItem(desktopStorageKey());
 const response = await fetch('/api/desktop-pet',{
  method:'POST',
  headers:{'Content-Type':'application/json',...profileHeaders()},
  body:JSON.stringify({op,key,...payload}),
  signal:AbortSignal.timeout(5000)
 });
 const result = await response.json();
 if(!response.ok)throw Error(result.error);
 return result;
}
function setPetMood(value, sync = true){
 localStorage.setItem(moodKey,String(value));
 window.dispatchEvent(new Event('petmoodchange'));
 if(sync && desktopLocal && localStorage.getItem(desktopStorageKey())){
  desktopRequest('mood',{mood:value}).catch(()=>{});
 }
}
let away=false;
function desktopState(running){
 away=running;
 window.dispatchEvent(new Event('petlocation'));
}
async function openDesktopPet(control){
 if(!desktopLocal){
  notify(Error('请在这台 Windows 电脑的本地网站打开小刘桌宠。'));
  return;
 }
 const storage = desktopStorageKey();
 if(!localStorage.getItem(storage))localStorage.setItem(storage,crypto.randomUUID());
 control.disabled = true;
 try{
  const {mood,running} = await desktopRequest(away?'return':'start',{mood:currentMood()});
  desktopState(running);
  setPetMood(mood,false);
 }catch(error){notify(error)}
 finally{control.disabled = false}
}
let handlingDesktop = false;
function startDesktopPolling(){
 if(!desktopLocal)return;
 const poll = () => {
  if(handlingDesktop || document.visibilityState !== 'visible')return;
  const ticket = location.hash.match(/^#\/desktop\/([a-f\d-]{36})$/i)?.[1];
  if(!ticket && !localStorage.getItem(desktopStorageKey()))return;
  handlingDesktop = true;
  navigator.locks.request('xiaoliu-desktop-action', {ifAvailable:true}, async lock => {
   if(!lock)return;
   if(!localStorage.getItem(desktopStorageKey())){
    if(ticket)throw Error('请在之前打开小刘桌宠的浏览器里继续。');
    return;
   }
   const {running,mood,item} = await desktopRequest('poll', {id:ticket});
   if(running!==away)desktopState(running);
   if(running && mood !== currentMood())setPetMood(mood,false);
   if(!item){
    if(ticket)location.replace('#/');
    return;
   }
   if(item.action === 'throw'||item.action === 'demo'){
    if(item.action==='throw'&&account.user){
     history.replaceState(null,'','#/throw');render();
     const input=app.querySelector('textarea');input.value=item.text;input.dispatchEvent(new Event('input'));input.focus();
    }else if(item.action==='demo'){
     startDemo(item.id);
     location.replace('#/drift/'+item.id);
    }else{
     await storeBottle({id:item.id,text:item.text});
     location.replace('#/drift/'+item.id);
     runBottle(item.id);
    }
   }else if(item.action === 'salvage'){
    location.hash = '/salvage';
   }else if(item.action === 'chat'){
    history.replaceState(null,'','#/');
    render();
    islandChat(runningWorld);
   }
   await desktopRequest('ack',{id:item.id});
  }).catch(error=>{
   if(ticket || document.hasFocus())notify(error);
   if(ticket)history.replaceState(null,'','#/');
  }).finally(()=>{handlingDesktop = false});
 };
 window.addEventListener('hashchange',poll);
 window.addEventListener('focus',poll);
 document.addEventListener('visibilitychange',poll);
 setInterval(poll,1700);
 poll();
}

const channel=new BroadcastChannel('xiaoliu-login');
channel.onmessage=()=>location.reload();
async function accountCall(path,body){
 const res=await fetch(path,{cache:'no-store',method:body?'POST':'GET',headers:{'X-Account':account?.user?.binding||'','Content-Type':'application/json'},body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(15000)});
 const result=await res.json();if(!res.ok){if(res.status===401&&account?.user)location.reload();throw Error(result.error)}return result;
}
function read(){
 if(demoActive()){
  const stored=localStorage.getItem(demoStorage);
  const state=stored===null?seedDemo():JSON.parse(stored);
  if(stored===null||restoreDemoSources(state))localStorage.setItem(demoStorage,JSON.stringify(state));
  return state;
 }
 return account.user?structuredClone(record.data):JSON.parse(localStorage.getItem(storageKey)||'{"bottles":[],"collections":[],"deliveries":[],"events":[]}');
}
async function update(change){
 const save=async()=>{
  if(!account.user){let s=read();change(s);localStorage.setItem(demoActive()?demoStorage:storageKey,JSON.stringify(s));return s}
  const latest=await accountCall('/api/memory');change(latest.data);
  const saved=await accountCall('/api/memory',latest);record={rev:saved.rev,data:latest.data};return read();
 };
 return navigator.locks ? navigator.locks.request(storageKey,save) : save();
}
const place=()=>demoActive()?demoName:account.user?'知乎账号':'本机浏览器';
async function boot(){
 try{
  mode=await call("/mode");account=await accountCall('/api/account');
  if(account.user){
   record=await accountCall('/api/memory');
   setTimeout(()=>location.reload(),Math.max(1000,account.user.until-Date.now()));
  }
  if(location.hash==='#/account/welcome'){history.replaceState(null,'','#/account');channel.postMessage('changed')}
  window.addEventListener('hashchange',render);
  window.addEventListener('storage',e=>{
   if(account.user)return;
   if(e.key===demoStorage+'-active')location.reload();
   else if(e.key===(demoActive()?demoStorage:storageKey))render();
  });
  window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()});
  window.addEventListener('focus',async()=>{try{if((await accountCall('/api/account')).user?.binding!==account.user?.binding)location.reload()}catch{}});
  window.addEventListener('unhandledrejection',e=>notify(e.reason));
 if(desktopLocal&&localStorage.getItem(desktopStorageKey())){
   try{const state=await desktopRequest('poll');away=state.running;if(away)setPetMood(state.mood,false)}catch{}
  }
  render();
  startDesktopPolling();
 }catch{app.replaceChildren(element('p','暂时无法确认账号或读取记录。你的记录没有被改动。'),button('重新连接',()=>location.reload()))}
}
function accountPage(status){
 if(demoActive()){demoAccountPage();return;}
 const box=card(account.user?'你好，'+account.user.name:'知乎账号与记忆');
 if(status==='unverified'||status==='failed')add(box,element('p',status==='unverified'?'知乎授权未完成或回调校验失败，未切换账号。':'登录未完成，请稍后再试。','error'));
 add(box,element('p','登录后，瓶子原文、回声、收藏、演示互动和积分会保存在这台服务的账号数据库。再次登录同一账号即可继续。不会读取知乎收藏，也不会把历史心情自动发给 AI。'));
 if(account.user){
  if(account.user.avatar){
   const avatar=element('img',undefined,'account-avatar');
   avatar.src=account.user.avatar;avatar.alt=account.user.name+'的头像';
   avatar.onerror=()=>avatar.remove();box.prepend(avatar);
  }
  add(box,element('p','已保存 '+read().bottles.length+' 只瓶子 · '+read().collections.length+' 片收藏'),button('退出登录',async()=>{await accountCall('/auth/logout',{});channel.postMessage('changed');location.replace('/#/account');location.reload()}));
 }else{
  add(box,element('p','个人版记录保存在当前浏览器。登录后使用账号记录，退出后可继续查看本机的个人版记录。'));
  const login=button('知乎登录',async()=>{
   if(!account.ready)return notify(Error('需要先部署网站并登记公网 HTTPS 回调地址。'));
   if(account.origin!==location.origin){location.assign(account.origin+'/#/account');return}
   login.disabled=true;
   try{
    const response=await fetch('/auth/prepare',{cache:'no-store',credentials:'same-origin'});
    const config=await response.json();
    if(!response.ok)throw Error(config.error||'暂时无法发起登录。');
    const authorize=new URL('https://openapi.zhihu.com/authorize');
    authorize.search=new URLSearchParams({app_id:config.appId,redirect_uri:config.redirectUri,response_type:'code',state:config.state});
    location.assign(authorize.href);
   }catch(error){login.disabled=false;notify(error)}
  },true);
  add(box,login);
  add(box,button('进入'+demoName,openDemo));
  if(!account.ready)add(box,element('p','真实登录需要已部署的网站和登记完成的公网 HTTPS 回调地址。','muted'));
 }
 const details=read().profileDetails||{};
 add(box,uiRow('◉',details.nickname||account.user?.name||'个人版',details.signature||''),
  add(element('div',undefined,'actions'),link('去我的瓶仓','#/shelf'),button('编辑个人资料',editProfile)));app.append(box);
 const tools=card('个人数据');
 const controls=element('div',undefined,'profile-control-list');
 add(controls,link('我的数据','#/shelf/growth'),link('删除瓶子','#/shelf'),
  button('关于回声长河',aboutRiver),button('导出个人数据',async()=>{
  const data=read();
  if(account.user){
   const [history,notices,online]=await Promise.all([accountCall('/api/pool/history'),accountCall('/api/pool/notices'),accountCall('/api/pool/export')]);
   data.online={...online,history:history.items,notices:notices.items};
  }else data.conversations=await call('/personal-record');
  downloadFile(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}),'小刘回声漂流瓶-个人记录.json');
 }),button('清空个人记录',async()=>{
  if(!confirm('清空当前 '+place()+' 的瓶子、收藏、卡片和成长记录？在线投放和公开分享的瓶子也会被收回。'))return;
  if(account.user)await accountCall('/api/pool/clear',{});
  else mode=await call('/personal-record',{operation:'clear'}).then(()=>call('/mode'));
  await update(state=>{
   const daily=state.catchDay;
   for(const key of Object.keys(state))delete state[key];
   Object.assign(state,{bottles:[],collections:[],events:[],deliveries:[]});
   if(daily)state.catchDay=daily;
  });
  render();
 }));
 add(tools,controls,uiRow('↻','数据同步状态',account.user?'知乎账号记录 · 存储于项目服务端':'个人版 · 保存在本机浏览器'));
 app.append(tools);
 if(account.user){
  const tabs=element('div',undefined,'actions profile-tabs');
  const list=element('section',undefined,'card profile-list');
  let selected='';
  function show(kind){
   if(selected===kind)return;
   selected=kind;list.replaceChildren(element('h2',kind==='followees'?'我关注的人':'我的创作'));
   [...tabs.children].forEach(tab=>tab.setAttribute('aria-pressed',String(tab.dataset.kind===kind)));
   let offset='0',busy=false;
   const items=element('div',undefined,'profile-items');
   const more=button('加载更多',load);
   async function load(){
    if(busy)return;
    busy=true;more.disabled=true;more.textContent='正在读取…';
    try{
     const result=await accountCall('/api/user/'+kind+'?offset='+offset);
     if(selected!==kind)return;
     for(const item of result.items){
      const row=element('article',undefined,'profile-item');
      const title=element('a',item.name||item.title||'查看内容');
      if(item.url){title.href=item.url;title.target='_blank';title.rel='noopener noreferrer'}
      if(kind==='followees'&&item.avatar){
       const image=element('img',undefined,'profile-item-avatar');
       image.src=item.avatar;image.alt='';image.onerror=()=>image.remove();row.append(image);
      }
      add(row,add(element('div'),title,element('p',item.headline||item.summary||'')),element('small',kind==='followees'?(item.followers==null?'':item.followers+' 位关注者'):(item.likes==null?'':item.likes+' 赞同')));
      items.append(row);
     }
     offset=result.next;
     if(!result.items.length&&!items.children.length)items.append(element('p','这里暂时没有公开内容。'));
     more.hidden=offset===null;more.textContent='加载更多';
    }catch(error){if(selected===kind){more.textContent='重试';items.append(element('p',error.message,'error'))}}
    finally{busy=false;more.disabled=false}
   }
   list.append(items,more);load();
  }
  for(const [kind,label] of [['followees','我关注的人'],['contents','我的创作']]){
   const tab=button(label,()=>show(kind));tab.dataset.kind=kind;tabs.append(tab);
  }
  app.append(tabs,list);show('followees');
 }
}
function demoDisplayName(){return read().profileDetails?.nickname||demoName;}
function aboutRiver(){
 const dialog=element('dialog',undefined,'reply-editor');
 const map=link('打开回声长河地图','#/map');map.addEventListener('click',()=>dialog.close());
 add(dialog,element('h2','关于回声长河'),
  element('p','投下心情后，小刘会沿着溪流寻找知友公开留下的相似经历。过去的声音漂到此刻，就是回声。'),
  element('p','世界地图展示有来源记录的投瓶与回声城市，关系网络用标签和关键词连起相近的回声。'),
  add(element('div',undefined,'actions'),map,button('关闭',()=>dialog.close())));
 document.body.append(dialog);dialog.onclose=()=>dialog.remove();dialog.showModal();
}
function editProfile(){
 const details=read().profileDetails||{},dialog=element('dialog',undefined,'reply-editor');
 const name=element('input'),signature=element('input');
 name.maxLength=24;name.value=details.nickname||'';name.placeholder=demoActive()?demoName:account.user?.name||'溪边来客';
 signature.maxLength=80;signature.value=details.signature||'';signature.placeholder='写一句想留在个人主页的话';
 const save=button('保存资料',async()=>{
  await update(s=>{s.profileDetails={nickname:name.value.trim(),signature:signature.value.trim()};});
  dialog.close();render();
 },true);
 add(dialog,element('h2','编辑个人资料'),add(element('label'),'网站昵称',name),add(element('label'),'个人签名',signature),
  add(element('div',undefined,'actions gallery-controls'),button('取消',()=>dialog.close()),save));
 document.body.append(dialog);dialog.onclose=()=>dialog.remove();dialog.showModal();
}
function demoAccountPage(){
 const state=read(),profile=card(demoName);
 add(profile,element('span','演示账号 · '+demoId,'demo-account-label'),uiRow('◉',demoDisplayName(),state.profileDetails?.signature||''),
  element('p','这套示例保存在当前浏览器，可用来演示投瓶、个人记录和双地图。'),
  element('p',state.bottles.length+' 只瓶子 · '+state.collections.length+' 片收藏 · '+(state.cards?.length||0)+' 张卡片'),
  add(element('div',undefined,'actions'),link('我的瓶仓','#/shelf'),link('打开双地图','#/map'),button('编辑个人资料',editProfile),button('退出演示账号',exitDemo)));
 const tools=card('个人数据'),feedback=element('small');
 feedback.setAttribute('role','status');
 add(tools,element('p','导出、清空和恢复都只作用于这个测试模拟账号。'),
  add(element('div',undefined,'profile-control-list'),link('我的数据','#/shelf/growth'),link('删除瓶子','#/shelf'),button('关于回声长河',aboutRiver),
   button('导出全部个人记录',async()=>{
    const conversations=await call('/personal-record');
    const payload={account:{id:demoId,name:demoName,type:'demo'},exportedAt:new Date().toISOString(),...read(),...conversations};
    downloadFile(new Blob([JSON.stringify(payload,null,2)],{type:'application/json'}),demoName+'-个人记录.json');
    feedback.textContent='已导出演示记录。';
   }),
   button('清空演示数据',async()=>{
    if(!confirm('清空测试模拟账号1的演示记录？'))return;
    await call('/personal-record',{operation:'clear'});
    localStorage.setItem(demoStorage,JSON.stringify({bottles:[],collections:[],events:[],deliveries:[],profile:{}}));render();
   }),
   button('恢复示例数据',()=>{
    if(!confirm('用初始示例覆盖当前演示记录？'))return;
    localStorage.setItem(demoStorage,JSON.stringify(seedDemo()));render();
   })),uiRow('↻','数据同步状态','演示记录 · 当前浏览器'),feedback);
 const lists=card('关注与创作'),tabs=element('div',undefined,'actions'),items=element('div');
 function show(kind){
  for(const tab of tabs.children)tab.setAttribute('aria-pressed',String(tab.dataset.kind===kind));
  const rows=state.profile?.[kind]||[];
  items.replaceChildren();
  let offset=0;
  const more=button('加载更多',append);
  function append(){
   for(const [title,text] of rows.slice(offset,offset+2))items.append(add(element('article',undefined,'profile-item'),
    add(element('div'),element('strong',title),element('p',text))));
   offset+=2;more.remove();
   if(offset<rows.length)items.append(more);
  }
  if(rows.length)append();else items.append(emptyState('暂无演示记录。'));
 }
 for(const [kind,label] of [['followees','我关注的人'],['contents','我的创作']]){
  const tab=button(label,()=>show(kind));tab.dataset.kind=kind;tabs.append(tab);
 }
 add(lists,tabs,items);add(app,profile,tools,lists);show('followees');
}
const pages=[
 ['throw','投瓶子','写下此刻的心情','✎'],['drift','漂流中','继续寻找与点亮','≈'],['wall','回声墙','重读知友的经历','✦'],
 ['shelf','我的瓶仓','历史、收藏与成长','▤'],['salvage','打捞瓶子','送出回声或一句话','♡'],['account','账号与记忆','知乎登录与记录','◎']
];
function chooseBottle(route){
 const drift=route==='drift';
 const bottles=read().bottles.filter(b=>!sealed(b)&&(drift?['scheduled','processing','echoing','failed','empty'].includes(b.status):b.echoes.length));
 const box=card(drift?'继续漂流':'选一只瓶子看回声');
 const list=element('div',undefined,drift?'bottle-index':'bottle-index scatter');
 const draw=()=>{
  const shown=[...bottles].sort((a,b)=>b.createdAt-a.createdAt);
  list.replaceChildren();
  if(!shown.length)add(list,element('p',drift?'现在没有正在漂流的瓶子。':'还没有回声，先投一只瓶子吧。'),link('去投瓶','#/throw'));
  for(const b of shown){const a=link(b.text.slice(0,48)+(b.text.length>48?'…':''),'#/'+route+'/'+b.id);a.className='bottleRow';list.append(a)}
 };
 box.append(list);app.append(box);draw();
}
function wallInbox(){
 const state=read();
 const inbox=element('section',undefined,'received-echoes wall-inbox');
 const list=element('div',undefined,'grid received-echo-grid');
 const activity=element('p',undefined,'muted');activity.setAttribute('role','status');activity.hidden=true;
 const entries=[],seen=new Set();
 let sort='new',query='',featured=new Set();
 function draw(){
  const filtered=entries.filter(item=>(sort!=='edit'||item.featured||featured.has(item.bottleId))&&item.search.includes(query));
  filtered.sort((a,b)=>(sort==='likes'?b.likes-a.likes||b.votes-a.votes:0)||b.at-a.at);
  if(!filtered.length){
   const message=query?'没找到符合这次搜索的回声。':sort==='edit'?'你收到的回声里暂时没有编辑精选。':'你收到的回声会出现在这里。';
   list.replaceChildren(emptyState(message,query||sort==='edit'?undefined:link('投放新瓶','#/throw')));
   return;
  }
  const focus=list.contains(document.activeElement)?document.activeElement:null;
  list.replaceChildren(...filtered.map(item=>item.card));
  if(focus?.isConnected)focus.focus({preventScroll:true});
 }
 function appendEcho(echo,target,snapshot,{bottleId,original='',at,featured}){
  const key=echo.url||echo.id;
  if(seen.has(key))return;
  seen.add(key);
  const item={bottleId,at,featured,likes:Number(snapshot.echoLikes?.includes(echo.id)||false),votes:echo.votes??-1,
   search:[echo.text,echo.evidence,echo.note,echo.title,echo.attitude,echo.author,original].join('\n').toLocaleLowerCase()};
  const card=echoCard(echo,{wall:true,state:snapshot,onLike:count=>{item.likes=count;if(sort==='likes')draw();}});
  const bottle=link('查看这只漂流瓶',target);bottle.classList.add('wall-echo-bottle-link');card.append(bottle);
  item.card=card;entries.push(item);
 }
 const bottles=state.bottles.filter(b=>!b.demo&&!sealed(b)).sort((a,b)=>b.createdAt-a.createdAt);
 for(const bottle of bottles)for(const echo of [...bottle.echoes,...(bottle.archive||[])])appendEcho(echo,'#/wall/'+bottle.id,state,{
  bottleId:bottle.id,original:bottle.text,at:Date.parse(echo.answerDate)||Date.parse(echo.fetchedAt)||bottle.createdAt,
  featured:echo.featured===true||bottle.featured===true||(demoActive()&&bottle.id==='example-bottle-1')});
 add(inbox,element('h2','我收到的回声'),list,activity);
 if(account.user){
  activity.hidden=false;activity.textContent='正在读取知友送来的回声…';
  accountCall('/api/pool/received').then(({items})=>{
   if(!inbox.isConnected)return;
   const snapshot=read();
   for(const item of items){
    const target=item.channel==='wall'?'#/shared/'+item.bottleId:'#/wall/'+item.bottleId;
    const echo={id:[item.channel,item.bottleId,item.entryId,item.at].join(':'),text:item.text,author:item.author,
     title:item.relay?'回声接力':'知友送来的回声',replyAt:item.at};
    appendEcho(echo,target,snapshot,{bottleId:item.bottleId,at:item.at});
   }
   activity.hidden=true;draw();
  }).catch(()=>{activity.textContent='暂时没能读取联机回声，刷新页面可重试。';});
 }
 return {inbox,show(nextSort,nextQuery,featuredIds){sort=nextSort;query=nextQuery;featured=featuredIds;draw();}};
}
function wallIndex(){
 const panel=card(demoActive()?'示例漂流瓶':'公开分享的漂流瓶'), filters=element('div',undefined,'actions wall-filters');
 panel.classList.add('wall-head');
 const results=element('div',undefined,'bottle-index scatter wall-results'),search=element('input');
 search.type='search';search.placeholder='搜索回声';search.setAttribute('aria-label','搜索回声');
 const inbox=wallInbox();
 let featured=new Set();
 let list=[],currentSort='new';
 let turn=0;
 function draw(){
  const query=search.value.trim().toLocaleLowerCase();
  inbox.show(currentSort,query,featured);
  results.replaceChildren();
  const items=list.filter(item=>[item.text,item.author,...(item.tags||[])].some(text=>text?.toLocaleLowerCase().includes(query)));
  if(!items.length)results.append(emptyState(query?'没找到符合这次搜索的回声。':currentSort==='edit'?'还没有编辑精选。':'溪面还很安静，公开分享的瓶子会出现在这里。'));
  for(const item of items){
   const target=item.fixture?'#/wall/'+item.id:'#/shared/'+item.id;
   const entry=element('article',undefined,'bottleRow');
   const summary=link(item.text,target);summary.className='wall-card-main';summary.title='查看回声详情';
   const like=button((item.liked?'已点赞':'点赞')+' · '+item.likes,async()=>{
    if(!item.fixture&&!account.user){location.hash='/account';return;}
    like.disabled=true;
    try{
     if(item.fixture){
      await update(s=>{const b=s.bottles.find(b=>b.id===item.id);if(b)b.liked=!item.liked;});
      item.liked=!item.liked;item.likes+=item.liked?1:-1;
     }else Object.assign(item,await accountCall('/api/pool/wall-like',{id:item.id,liked:!item.liked}));
     like.textContent=(item.liked?'已点赞':'点赞')+' · '+item.likes;
     like.setAttribute('aria-pressed',String(item.liked));
    }catch(error){notify(error)}finally{like.disabled=false;}
   });
   like.setAttribute('aria-pressed',String(item.liked));
   add(entry,element('small',(item.fixture?'示例 · ':'')+item.author),summary,
    element('small',(item.tags||[]).join(' · ')),add(element('div',undefined,'wall-card-actions'),like,link(item.count+' 片回声',target)));
   results.append(entry);
  }
 }
 search.oninput=draw;
 async function show(sort,selected){
  const at=++turn;
  currentSort=sort;
  for(const option of filters.querySelectorAll('button'))option.setAttribute('aria-pressed',String(option===selected));
  inbox.show(sort,search.value.trim().toLocaleLowerCase(),featured);
  results.replaceChildren(element('p','正在找公开的瓶子…'));
  try{
   let items;
   if(demoActive()){
    items=read().bottles.filter(b=>!sealed(b)&&(b.echoes.length||b.status==='scheduled')&&(sort!=='edit'||b.id==='example-bottle-1'))
     .map(b=>({id:b.id,text:b.text,fixture:true,author:b.anonymous?'匿名知友':demoDisplayName(),likes:Number(Boolean(b.liked))+(b.sampleLikes||0),
      liked:Boolean(b.liked),count:b.echoes.length+(b.localReplies?.length||0),tags:b.selectedTags,at:b.createdAt}));
    items.sort((a,b)=>sort==='likes'?b.likes-a.likes:b.at-a.at);
   }else ({items}=await call('/api/wall?'+new URLSearchParams({sort})));
   if(at!==turn||!results.isConnected)return;
   if(sort==='edit')featured=new Set(items.map(item=>item.id));
   list=items;draw();
  }catch(error){if(at===turn&&results.isConnected)results.replaceChildren(element('p',error.message));}
 }
 for(const [value,label] of [['new','最近收到'],['likes','点赞数'],['edit','编辑精选']]){
  const option=button(label,()=>show(value,option));filters.append(option);
 }
 filters.append(search);
 add(panel,results);add(app,filters,inbox.inbox,panel);show('new',filters.firstChild);
 if(!demoActive())chooseBottle('wall');
}
async function shareWall(id,control){
 const url=new URL('#/shared/'+id,location.origin+'/').href;
 if(navigator.share){
  try{await navigator.share({title:'小刘回声漂流瓶',url});return}catch(error){if(error.name==='AbortError')return;}
 }
 if(navigator.clipboard){await navigator.clipboard.writeText(url);control.textContent='链接已复制';return}
 const address=element('input');address.readOnly=true;address.value=url;address.setAttribute('aria-label','分享链接');
 control.after(address);address.select();
}
async function sharedWall(id){
 const panel=card('公开的漂流瓶');app.append(panel);
 try{
  const {item}=await call('/api/wall?'+new URLSearchParams({id}));
  if(!panel.isConnected)return;
  const share=button('分享链接',()=>shareWall(id,share).catch(notify));
  const actions=add(element('div',undefined,'actions'),share,link('回声墙','#/wall'));
  if(account.user){
   let liked=item.liked;
   const like=button('点赞 · '+item.likes,async()=>{
    like.disabled=true;
    try{
     const result=await accountCall('/api/pool/wall-like',{id,liked:!liked});
     liked=result.liked;like.textContent=(liked?'已点赞':'点赞')+' · '+result.likes;like.setAttribute('aria-pressed',String(liked));
    }catch(error){notify(error)}finally{like.disabled=false}
   });
   like.textContent=(liked?'已点赞':'点赞')+' · '+item.likes;
   like.setAttribute('aria-pressed',String(liked));actions.prepend(like);
   actions.append(wallMark(id,'',item.saved,0));
   actions.append(button('写回声',()=>replyEditor(async payload=>{
    await accountCall('/api/pool/wall-reply',{id,...payload});render();
   })));
   if(item.own)actions.append(button('收回公开分享',async()=>{
    try{await accountCall('/api/pool/withdraw',{id});location.hash='/wall'}catch(error){notify(error)}
   }));
  }else actions.prepend(element('small',item.likes+' 赞'),link('登录后点赞、收藏或写回声','#/account'));
  add(panel,uiRow('◉',item.author,formatDate(item.postedAt)),question(item),element('small',(item.tags||[]).join(' · ')),actions);
  const list=element('div',undefined,'grid');
  for(const source of item.echoes){
   const origin=add(element('details'),element('summary','看看这片回声的来处'));
   addZhihuSource(origin,source);
   const row=add(card(source.title),element('p',source.text),element('small',source.heat||'热度暂无','heat'),origin);
   if(account.user)row.append(wallMark(id,source.url,source.liked,source.likes));
   add(list,row);
  }
  for(const reply of item.replies||[])add(list,add(card(''),uiRow('◉',reply.author,formatDate(reply.at)),question(reply)));
  list.prepend(element('h2','全部回声'));
  panel.after(list);
 }catch(error){if(panel.isConnected)panel.append(element('p',error.message),link('回声墙','#/wall'));}
}
function wallMark(id,source,active,count){
 const label=()=>source?(active?'已点赞':'点赞')+' · '+count:(active?'已收藏':'收藏瓶子');
 const control=button(label(),async()=>{
  control.disabled=true;
  try{
   ({active,count}=await accountCall('/api/pool/wall-mark',{id,source,active:!active}));
   control.textContent=label();control.setAttribute('aria-pressed',String(active));
  }catch(error){notify(error)}finally{control.disabled=false;}
 });
 control.setAttribute('aria-pressed',String(active));return control;
}
function companion(route){
 const entry=pages.find(p=>p[0]===route);if(!entry||app.querySelector('.character,.voyage'))return;
 const img=element('span',undefined,'ui-pet-illustration');img.setAttribute('role','img');img.setAttribute('aria-label','刘看山');
 const ownBottle=app.querySelector('.own-bottle > h2');
 if(ownBottle){ownBottle.prepend(img);return;}
 const words={throw:'我听着，你慢慢写。',shelf:'你留在这里的心情，我陪你一起看。',wall:'看看哪一片，最像你的心情。',salvage:'今天想送出什么话？',drift:'我陪你等回声。',account:'在这里找回你的瓶子。'};
 app.prepend(add(element('aside',undefined,'companion'),img,add(element('div'),element('strong',entry[1]),element('small',words[route]))));
}

function award(state,key){if(!state.events.some(event=>event.key===key))state.events.push({key,delta:1,createdAt:Date.now()});}
function element(tag,text,className){const node=document.createElement(tag);if(text!==undefined)node.textContent=text;if(className)node.className=className;return node;}
function add(parent,...nodes){parent.append(...nodes);return parent;}
function button(text,action,primary=false){const node=element('button',text,primary?'primary':'');node.onclick=action;return node;}
function link(text,target){const node=element('a',text,'button');node.href=target;return node;}
function character(){const image=element('img',undefined,'character float');image.src=matchMedia('(prefers-reduced-motion:reduce)').matches?'/still.gif':'/character.gif';image.alt='刘看山';return image;}
function card(title){const panel=element('section',undefined,'card');if(title)panel.append(element('h2',title));return panel;}
function emptyState(message,action){
 const illustration=add(element('span',undefined,'empty-illustration'),glassBottle());
 illustration.setAttribute('aria-hidden','true');
 return add(element('div',undefined,'empty-state'),illustration,element('p',message),...(action?[action]:[]));
}
function notify(error){const node=element('p',error.message||String(error),'error');node.setAttribute('role','alert');app.prepend(node);}
async function api(endpoint,data,headers={}){const response=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json',...headers},body:JSON.stringify(data),signal:AbortSignal.timeout(200000)});const result=await response.json();if(!response.ok)throw Error(result.error);return result;}
function glassBottle(className=''){
 const bottle=element('div',undefined,'glass-bottle '+className);
 bottle.setAttribute('aria-hidden','true');
 return add(bottle,element('span','✉','bottle-note'));
}
let runningWorld=null;
function mountWorld(host, options, {track=true}={}){
 const fallback=add(element('div',undefined,'world-fallback'),character(),glassBottle('fallback-bottle'));
 if(options.type!=='home')host.append(fallback);
 let disposed=false,instance;
 const ready=import('/world.js').then(({createWorld})=>{
  if(disposed||!host.isConnected)return null;
  const data=read(),score=data.events.reduce((n,e)=>n+e.delta,0);
  const level=levels.findLastIndex(([n])=>score>=n);
  const saved=data.skinOrder===2?data.skin:previousOutfitOrder[data.skin];
  const skin=Number.isInteger(saved)&&saved>=0&&saved<=level?saved:level;
  instance=createWorld(host,{skin,...options});
  host.classList.add('has-world');
  return instance;
 }).catch(()=>{if(!disposed&&options.type==='home')host.append(fallback);return null});
 const mount={ready,dispose(){disposed=true;instance?.dispose()},motion(name,time){instance?.motion(name,time)},found(index){ready.then(world=>world?.found(index))}};
 if(track)runningWorld=mount;
 return mount;
}
async function sealLetter(text){
 const dialog=element('dialog',undefined,'launch-scene');
 const heading=element('h2','把心事装进漂流瓶');
 const host=element('div',undefined,'world-frame launch-world');
 const preview=element('p',text,'launch-letter');
 const skip=button('跳过动画',()=>dialog.close());
 add(dialog,heading,host,preview,skip);
 document.body.append(dialog);
 dialog.showModal();
 const mount=mountWorld(host,{type:'seal',letterText:text});
 const close=new Promise(resolve=>dialog.addEventListener('close',resolve,{once:true}));
 try{
  if(matchMedia('(prefers-reduced-motion: reduce)').matches)return;
  const animate=async()=>{
   const world=await mount.ready;
   if(world)await world.done;
   else await pause(1800);
  };
  await Promise.race([close,animate(),pause(3900)]);
 }finally{
  mount.dispose();if(runningWorld===mount)runningWorld=null;
  dialog.remove();
 }
}
function islandChat(mount){
 const open=document.querySelector('#island-chat');
 if(open?.open){open.focus();return}
 const dialog=element('dialog',undefined,'island-chat');
 dialog.id='island-chat';
 const heading=element('h2','和刘看山聊聊');heading.id='island-chat-title';
 dialog.setAttribute('aria-labelledby',heading.id);
 const history=element('div',undefined,'island-history');
 history.setAttribute('role','log');
 history.setAttribute('aria-label','陪伴对话记录');
 const field=element('textarea');
 field.maxLength=600;field.placeholder='今天想说些什么？';
 field.setAttribute('aria-label','对刘看山说');
 const status=element('p','正在找回上次对话…','island-status');status.setAttribute('role','status');
 const disable=(value)=>{send.disabled=value;field.readOnly=value};
 function show({messages}){
  history.replaceChildren(element('p','我在岛上。想说什么，都可以慢慢说。','island-line assistant'));
  for(const {role,text} of messages)history.append(element('p',text,'island-line '+(role==='user'?'visitor':'assistant')));
  history.scrollTop=history.scrollHeight;
 }
 const send=button('发送',async()=>{
  const text=field.value.trim();if(!text){field.focus();return}
  disable(true);status.textContent='刘看山正在听…';mount?.motion('listen',4000);
  try{
   const result=await call('/companion',{text});
   if(!dialog.open)return;
   show(result);field.value='';status.textContent='';mount?.motion(result.motion);
  }catch(error){if(dialog.open)status.textContent=error.message}
  finally{if(dialog.open){disable(false);field.focus()}}
 },true);
 const close=button('关闭',()=>dialog.close());
 field.addEventListener('keydown',event=>{
  if(event.key==='Enter'&&!event.shiftKey&&!event.isComposing&&!send.disabled){event.preventDefault();send.click()}
 });
 add(dialog,add(element('div',undefined,'island-chat-heading'),heading,close),
  element('small','对话会保存到当前账号，用于下次接着聊。请勿填写敏感信息。'),
  history,status,field,send);
 document.body.append(dialog);dialog.showModal();dialog.addEventListener('close',()=>dialog.remove(),{once:true});
 disable(true);
 call('/companion').then(result=>{if(dialog.open){show(result);status.textContent=''}})
  .catch(error=>{if(dialog.open)status.textContent=error.message})
  .finally(()=>{if(dialog.open){disable(false);field.focus()}});
}
function home(){
 const hero=element('section',undefined,'hero');
 const stats=element('strong','正在读取投瓶数…','hero-stats');
 const landscape=element('div',undefined,'world-frame home-world');
 const pet=add(element('div',undefined,'island-view'),landscape);
 const restingSpeech='我在这里，慢慢说就好。';
 const speech=element('div',restingSpeech,'pet-speech');
 speech.setAttribute('role','status');
 const moods=[
  ['◡','平静','我在听。你可以慢慢说。'],
  ['☀','开心','见到你，我就想摇摇尾巴。'],
  ['☾','困倦','我陪你歇一会儿。'],
  ['♡','害羞','你靠近的时候，我有一点点害羞。'],
  ['✦','好奇','今天有什么新鲜事，想告诉我吗？']
 ];
 const replies=['你来啦！我在树洞旁等你。','听，溪水又带来一片回声。','今天累了吗？我陪你坐一会儿。'];
 let index=0,hide;
 function speak(line){
  if(away)return;
  clearTimeout(hide);speech.textContent=line;speech.hidden=false;
  hide=setTimeout(()=>{if(!away)speech.textContent=restingSpeech;},3500);
 }
 function touch(){
  island.motion(['wave','nod','listen'][index%3],2200);
  speak(replies[index++%replies.length]);
 }
 const wheel=element('div',undefined,'mood-wheel');wheel.hidden=true;
 wheel.id='home-mood-wheel';
 wheel.setAttribute('role','group');
 wheel.setAttribute('aria-label','刘看山的表情');
 const toggle=button('表情',()=>{wheel.hidden=!wheel.hidden;toggle.setAttribute('aria-expanded',String(!wheel.hidden))});
 toggle.setAttribute('aria-expanded','false');
 toggle.setAttribute('aria-controls',wheel.id);
 const close=button('×',()=>toggle.click());close.setAttribute('aria-label','关闭轮盘');
 wheel.append(close);
 let emotion=currentMood();
 if(!moods[emotion])emotion=0;
 moods.forEach(([icon,label,line],i)=>{
  const pick=button(label,()=>{
   setPetMood(i);
   island.motion(i===1?'wave':'nod',2000);speak(line);toggle.click();

  });
  const portrait=element('span',undefined,'ui-pet-illustration');portrait.dataset.face=String(i);portrait.setAttribute('aria-hidden','true');
  pick.prepend(portrait);
  pick.style.setProperty('--angle',i*72+'deg');
  pick.setAttribute('aria-pressed',String(i===emotion));wheel.append(pick);
 });
 landscape.tabIndex=0;landscape.setAttribute('role','button');landscape.setAttribute('aria-label','轻点刘看山互动');
 landscape.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();touch()}};
 landscape.onclick=()=>{if(!landscape.classList.contains('has-world'))touch()};
 const desktop = button('随时陪着你',()=>openDesktopPet(desktop));
 desktop.classList.add('desktop-pet-launch');
 const wardrobe=button('装扮',openWardrobe);
 wardrobe.classList.add('pet-wardrobe');
 wardrobe.setAttribute('aria-haspopup','dialog');
 add(pet,speech,add(element('div',undefined,'pet-tools'),wardrobe,toggle,button('对话',()=>islandChat(island)),desktop),wheel);
 add(hero,stats,pet);app.append(hero);
 const island=mountWorld(landscape,{type:'home',onTalk:touch,speech,isAway:()=>away,initialMood:emotion,compactCanopy:true});
 function paintMood(){
  emotion=currentMood();
  [...wheel.querySelectorAll('[aria-pressed]')].forEach((option,i)=>option.setAttribute('aria-pressed',String(i===emotion)));
  island.ready.then(world=>world?.expression(emotion));
 }
 const events = new AbortController();
 const dispose = island.dispose;
 island.dispose = () => {events.abort();dispose()};
 window.addEventListener('petmoodchange',paintMood,{signal:events.signal});
 window.addEventListener('storage',event=>{if(event.key===moodKey)paintMood()},{signal:events.signal});
 pet.addEventListener('keydown',event=>{
  if(event.key==='Escape' && !wheel.hidden){toggle.click();toggle.focus()}
 });
 function showLocation(){
  desktop.textContent=away?'小刘回树屋':'随时陪着你';
  landscape.classList.toggle('pet-away',away);
  landscape.setAttribute('aria-disabled',String(away));
  speech.hidden=away;
  if(!away)speech.textContent=restingSpeech;
 }
 window.addEventListener('petlocation',showLocation,{signal:events.signal});
 showLocation();
 paintMood();
}
const emotionTags=['开心','难过','迷茫','治愈','吐槽','许愿','分享','提问'];
const emotionCues=[
 ['孤独',/孤独|没人懂|格格不入|一个人|冷清/],['想家',/想家|想念家里|想念家人|离家/],
 ['焦虑',/焦虑|坐立不安|心里发慌|担心|紧张|怕失败|反复刷新/],
 ['难过',/难过|失落|低落|想哭|心碎|伤心/],['心累',/心累|疲惫|很累|太累|熬不住|喘不过气/],
 ['委屈',/委屈|被误解|被忽略|被否定|不甘心/],['迷茫',/迷茫|不知道|没方向|找不到方向/],
 ['烦躁',/烦躁|生气|火大|气死|想发火/],['开心',/开心|快乐|好高兴|顺利|笑出声/],
 ['期待',/期待|盼着|等不及|希望能/],['感动',/感动|被治愈|松了口气/],
 ['失眠',/失眠|睡不着|整晚没睡/],['心动',/心动|暗恋|暧昧/],['失恋',/失恋|分手/],
];
const sealed=bottle=>Boolean(bottle.releaseAt>Date.now());
const formatDate=value=>new Date(value).toLocaleString('zh-CN');
async function storeBottle({id,text,selectedTags=[],suggestedTags=[],version=0,anonymous=true,releaseAt=null,demo=false,shared=false}){
 if(text.trim().length<2||text.length>500)throw Error('请输入 2 至 500 字。');
 if(shared)await accountCall('/api/pool/post',{id,text,selectedTags,anonymous,releaseAt});
 if(!demo)await call('/bottle',{id,text});
 await update(state=>{
  if(state.bottles.some(bottle=>bottle.id===id))return;
  state.bottles.unshift({
   id,text,suggestedTags,selectedTags,tagPreference:selectedTags.length?'custom':'none',
   tagRequestVersion:version,anonymous,releaseAt,demo,shared,createdAt:Date.now(),status:releaseAt?'scheduled':'processing',echoes:[]
  });
 });
}
function throwPage(){
 const section=card('投瓶子');section.classList.add('throw-sheet');
 const input=element('textarea');
 input.maxLength=500;
 input.placeholder='最近发生了什么，让你想来这里坐一会儿？';
 input.setAttribute('aria-label','心情');
 const defaultSelection=new Set();
 const chosenMatches=new Set();
 const customTags=new Set();
 let suggestions=[],version=0,timer,request;
 const group=(label)=>{const box=element('fieldset',undefined,'tag-group');box.append(element('legend',label));return box};
 const firstTags=['开心','难过','平静','焦虑','期待','孤独','温暖'];
 const defaults=group('情绪标签');
 defaults.classList.add('throw-defaults');
 const defaultList=element('div',undefined,'tags');defaults.append(defaultList);
 const customTrigger=button('自定义',()=>section.querySelector('.throw-custom-dialog')?.showModal());
 customTrigger.classList.add('reference-tag-custom');
 function option(label,selection){
  const pick=button(label,()=>{
   if(selection.has(label))selection.delete(label);else selection.add(label);
   pick.setAttribute('aria-pressed',String(selection.has(label)));

  });
  pick.setAttribute('aria-pressed',String(selection.has(label)));
  return pick;
 }
 function showMatches(){
  const ai=new Set(suggestions);
  const labels=[...new Set([...ai,...firstTags])].slice(0,firstTags.length);
  for(const tag of defaultSelection)if(!labels.includes(tag))defaultSelection.delete(tag);
  const controls=labels.map((label,index)=>{
   const selection=ai.has(label)?chosenMatches:defaultSelection;
   const choice=option(label,selection),toggle=choice.onclick;
   choice.title=label;
   choice.classList.add('reference-tag-choice');
   choice.classList.toggle('reference-tag-replaced',label!==firstTags[index]);
   choice.replaceChildren(element('span',label));
   choice.onclick=()=>{
    if(selection===defaultSelection&&!selection.has(label))selection.clear();
    toggle();
    for(const [position,control] of [...defaultList.children].entries()){
     if(control===customTrigger)continue;
     const tag=labels[position];
     control.setAttribute('aria-pressed',String((ai.has(tag)?chosenMatches:defaultSelection).has(tag)));
    }
   };
   return choice;
  });
  defaultList.replaceChildren(...controls,customTrigger);
 }
 function rematch(){
  clearTimeout(timer);
  request?.abort();
  const current=++version,text=input.value.trim();
  suggestions=emotionCues.filter(([,pattern])=>pattern.test(text)).map(([tag])=>tag).slice(0,6);
  chosenMatches.clear();
  showMatches();
  if(!text)return;
  timer=setTimeout(async()=>{
   request=new AbortController();
   try{
    const response=await fetch('/api/tags',{
     method:'POST',headers:{'Content-Type':'application/json'},
     body:JSON.stringify({text,selected:[...defaultSelection]}),
     signal:AbortSignal.any([request.signal,AbortSignal.timeout(20000)])
    });
    if(!response.ok)return;
    const result=await response.json();
    if(current!==version||!section.isConnected)return;
    if(!Array.isArray(result.tags)||!result.tags.length)return;
    suggestions=result.tags.slice(0,6);
    for(const tag of chosenMatches)if(!suggestions.includes(tag))chosenMatches.delete(tag);
    showMatches();
   }catch{}
  },320);
 }
 const count=element('small','0 / 500','muted char-count');
 count.setAttribute('aria-live','polite');
 input.oninput=()=>{count.textContent=input.value.length+' / 500';rematch()};
 showMatches();
 const customBox=group('自定义标签');
 customBox.classList.add('throw-custom');
 const customList=element('div',undefined,'tags');
 const custom=element('input');
 custom.maxLength=16;
 custom.placeholder='输入你自己的标签';
 custom.setAttribute('aria-label','自定义标签');
 function showCustom(){
  customList.replaceChildren();
  for(const tag of customTags){
   const remove=button(tag+' ×',()=>{customTags.delete(tag);showCustom()});
   remove.setAttribute('aria-label','删除自定义标签 '+tag);
   customList.append(remove);
  }
 }
 function addCustom(){
  const tag=custom.value.trim();
  if(!tag)return;
  customTags.add(tag);
  custom.value='';
  showCustom();
 }
 custom.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();addCustom()}};
 add(customBox,add(element('div',undefined,'tag-entry'),custom,button('添加标签',addCustom)),customList);
 const identity=group('投瓶署名');
 identity.classList.add('throw-identity');
 const anonymous=element('input'),named=element('input');
 for(const field of [anonymous,named]){field.type='radio';field.name='bottle-identity'}
 add(identity,add(element('label'),anonymous,document.createTextNode(' 匿名')),
  add(element('label'),named,document.createTextNode(' 实名（显示知乎昵称）')));
 if(!account.user&&!demoActive()){
  anonymous.checked=true;identity.disabled=true;
  identity.append(element('small','个人版仅支持匿名投递。','muted'));
 }
 const sharing=element('input');sharing.type='checkbox';
 const shareHelp=element('small',undefined,'share-help');
 shareHelp.setAttribute('aria-live','polite');
 sharing.onchange=()=>{
  shareHelp.textContent=sharing.checked&&!account.user?'登录知乎后可在线分享':'';
 };
 const schedule=element('details',undefined,'schedule-control');
 const clock=element('input');clock.type='datetime-local';clock.setAttribute('aria-label','封存至');
 add(schedule,element('summary','设置漂流时间'),element('p','留空立即投放。设定未来时间后，瓶子到点才会解封。'),clock);
 const submit=button('投出瓶子',async()=>{
  const text=input.value.trim();
  if(text.length<2){input.focus();return notify(Error('先写下至少两个字吧。'))}
  if(!anonymous.checked&&!named.checked){anonymous.focus();return notify(Error('请选择匿名或实名。'))}
  if(sharing.checked&&!account.user){
   sharing.focus();
   return notify(Error('在线打捞需要知乎登录。取消勾选即可继续投瓶。'));
  }
  const releaseAt=clock.value?new Date(clock.value).getTime():null;
  if(clock.value&&(!Number.isFinite(releaseAt)||releaseAt<=Date.now())){clock.focus();return notify(Error('请选择未来的解封时间。'))}
  const selectedTags=[...new Set([...defaultSelection,...chosenMatches,...customTags])].slice(0,12);
  const suggestedTags=[...suggestions];
  submit.disabled=true;
  clearTimeout(timer);
  request?.abort();
  const id=submit.dataset.id??=(crypto.randomUUID?.() ?? 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, letter=>{
   const n=crypto.getRandomValues(new Uint8Array(1))[0]&15;
   return (letter==='x'?n:(n&3)|8).toString(16);
  }));
  try{
   await sealLetter(text);
   await storeBottle({id,text,selectedTags,suggestedTags,version,anonymous:anonymous.checked,releaseAt,shared:sharing.checked});
   if(!releaseAt)runBottle(id).catch(notify);
   location.hash='/drift/'+id;
  }catch(error){submit.disabled=false;notify(error)}
 },true);
 submit.classList.add('throw-submit');
 add(section,
  element('p','你写下此刻的心情，投出瓶子后，瓶子在社区里漂流，沿途收集这些真实的回声碎片，最终在回声墙上，你会看见同一种心情被多少人、用多少种方式接住。'),
  input,count,defaults,customBox,
  element('p','标签只用于匹配回声，可以一个都不选。页面不会向他人展示你的隐私信息。推荐标签和检索会处理你写下的文字，请勿填写敏感信息。','muted'),
  identity,add(element('label',undefined,'share-toggle'),sharing,element('span','允许在线知友打捞瓶子'),shareHelp),schedule,submit);
 app.append(section);
}
async function streamEcho(payload,greeting){
 const response=await fetch('/api/echo',{method:'POST',headers:{'Content-Type':'application/json',Accept:'application/x-ndjson'},body:JSON.stringify(payload),signal:AbortSignal.timeout(200000)});
 if(!response.ok)throw Error((await response.json()).error);
 if(!response.headers.get('content-type')?.includes('ndjson'))return response.json();
 const reader=response.body.pipeThrough(new TextDecoderStream()).getReader();
 let buffer='';
 while(true){
  const {value,done}=await reader.read();if(done)break;
  buffer+=value;
  let end;
  while((end=buffer.indexOf('\n'))!==-1){
   const message=JSON.parse(buffer.slice(0,end));buffer=buffer.slice(end+1);
   if(message.error)throw Error(message.error);
   if(message.echo)(greeting.incoming??=[]).push(message.echo);
   if(message.result)return message.result;
  }
 }
 throw Error('溪流暂时断开，请再试一次。');
}

async function runBottle(id){
  if(requests.has(id))return;
  const bottle=read().bottles.find(item=>item.id===id);if(!bottle||sealed(bottle))return;
  const legacy=!bottle.queries&&bottle.echoes.length>0;const payload={text:bottle.text,tags:bottle.selectedTags,seed:bottle.echoes.length?Date.now():0,exclude:legacy?[]:bottle.echoes.map(e=>e.url),savedTexts:bottle.echoes.flatMap(e=>[e.text,e.evidence||''])};requests.set(id,api('/api/greeting',payload).catch(()=>[]));
  try{
    await update(state=>{const item=state.bottles.find(item=>item.id===id);if(item){item.status='processing';item.error='';}});
    const result=await streamEcho(payload,requests.get(id));
    await update(state=>{const item=state.bottles.find(item=>item.id===id);if(!item)return;if(legacy&&result.echoes.length&&!item.queries){item.archive=item.echoes;item.echoes=[]}const prior=item.echoes,more=result.echoes.filter(e=>!prior.some(x=>x.id===e.id)).slice(0,6-prior.length);
    if(!more.length&&prior.length){item.status=prior.length>=4?'lit':'partial';item.warning=result.warning||'这次没有新的匹配，已保留原有回声。';return}
    Object.assign(item,result,{echoes:[...prior,...more],status:more.length?'echoing':'empty',cursor:prior.length});});
  }catch(error){await update(state=>{const item=state.bottles.find(item=>item.id===id);if(item){item.status='failed';item.error=error.message;item.warning=error.message;}});}
  finally{requests.delete(id);const indicator=app.querySelector('.galaxy-wait');if(indicator?.dataset.bottle===id)indicator.hidden=true;if(location.hash.includes(id)&&!document.querySelector('.voyage')||location.hash==='#/shelf')render();}
}
const meanings={'共鸣认同':'你的感受值得被理解','宽慰安抚':'先让自己缓一缓','理性拆解':'换个角度把事情拆开看','反向提醒':'留意可能忽略的一面','回望释然':'回头看，感受有了变化','中立旁观':'看看另一种选择'};
const tagLine=b=>b.selectedTags?.join(' · ')||'这一瓶心情';
const heat=e=>e.id?.startsWith('demo-')?'演示回声':e.heat?'赞同热度 · '+e.heat:'赞同热度 · 暂无数据';
const story=e=>!e.replyAt&&/答主|该作者|该用户|你/.test(e.text)?e.evidence||'点开来处，读一读原文。':e.text;
function addZhihuSource(parent,echo){
 if(echo.fixture){
  parent.append(element('p','这条是测试账号的演示回声，没有对应的知乎原回答。'));
  return;
 }
 const origin=element('div',undefined,'zhihu-source');
 if(typeof echo.url==='string'&&/^https:\/\/www\.zhihu\.com\/question\/\d+\/answer\/\d+\/?(?:[?#][^\s]*)?$/.test(echo.url)){
  const source=link('查看知乎原回答 ↗',echo.url);
  source.className='zhihu-source-link';source.target='_blank';source.rel='noopener noreferrer';
  origin.append(source);
 }
 if(echo.evidence){
  const excerpt=element('blockquote',echo.evidence);excerpt.cite=origin.querySelector('a')?.href||'';
  add(origin,element('strong','知乎原文节选'),excerpt);
 }else origin.append(element('p',origin.hasChildNodes()?'这条记录没有保存原文节选，可以通过知乎原回答查看全文。':'这条记录未保存原文节选或可用的知乎链接。'));
 parent.append(origin);
}
function echoCard(e,{wall=false,state=read(),onLike}={}){
 let flight;
 function fly(){
  if(!wall||!saved||matchMedia('(prefers-reduced-motion:reduce)').matches)return;
  flight?.remove();
  flight=element('span',undefined,'echo-firefly');
  flight.setAttribute('aria-hidden','true');
  flight.addEventListener('animationend',()=>flight?.remove(),{once:true});
  section.append(flight);
 }
 let saved=state.collections.some(item=>item.id===e.id);
 const section=element('section',undefined,'card echo');
 section.classList.toggle('wall-favorite',wall&&saved);
 const badge=e.replyAt?element('strong',e.title,'tone t4'):element('strong',e.attitude,'tone t'+Object.keys(meanings).indexOf(e.attitude));
 const marked=element('small',saved?'★ 已收藏':e.fixture?'演示回声':'知友的回声');
 add(section,add(element('div',undefined,'row'),badge,marked),element('p',story(e),'echo-copy'));
 if(e.replyAt)add(section,element('small',e.author+' · '+formatDate(e.replyAt),'topic'));
 else{
  const sourceCount=wall&&Number.isFinite(e.votes)?'知乎赞同 · '+e.votes.toLocaleString('zh-CN'):heat(e);
  add(section,element('small',e.title,'topic'),element('strong',sourceCount,'heat'));
 }
 const d=element('details');add(d,element('summary','看看这片回声的来处'));
 if(e.replyAt)add(d,element('p',e.author+' 在 '+formatDate(e.replyAt)+' 为这只漂流瓶留下了回应。'));
 else{
  addZhihuSource(d,e);
  if(e.note)add(d,element('p','和你同频 · '+e.note));
  add(d,element('p',e.attitude+' · '+(meanings[e.attitude]||'暂未归类')),element('p','后来怎样了 · '+(e.outcome||'这段资料里没有明确的后续。')),element('p',e.title));
  if(e.fixture)add(d,element('small','城市与热度为示例数据。'));
  else if(e.fetchedAt)add(d,element('small','检索于 '+new Date(e.fetchedAt).toLocaleDateString()+' · 转述与节选请以原文为准。'));
 }
 const save=button(saved?'已收藏 · 取消':'收藏这片回声',async()=>{
  save.disabled=true;
  try{
   const next=await update(state=>{
    const already=state.collections.some(item=>item.id===e.id);
    state.collections=state.collections.filter(item=>item.id!==e.id);
    if(!already)state.collections.push(e);
   });
   saved=next.collections.some(item=>item.id===e.id);
   marked.textContent=saved?'★ 已收藏':e.fixture?'演示回声':'知友的回声';
   save.textContent=saved?'已收藏 · 取消':'收藏这片回声';
   save.setAttribute('aria-pressed',String(saved));
   section.classList.toggle('wall-favorite',wall&&saved);
   if(saved)fly();
  }catch(error){save.setAttribute('title',error.message)}
  finally{save.disabled=false}
 });
 save.setAttribute('aria-pressed',String(saved));
 d.addEventListener('toggle',()=>{if(d.open)fly()});
 section.addEventListener('click',event=>{
  if(!event.target.closest('button,a,details')&&!getSelection()?.toString())d.open=!d.open;
 });
 section.append(d);
 if(wall){
  let liked=Boolean(state.echoLikes?.includes(e.id));
  const likeLabel=()=> (liked?'已点赞':'点赞')+' · '+Number(liked);
  const like=button(likeLabel(),async()=>{
   like.disabled=true;
   let changed=false;
   try{
    const next=await update(state=>{
     const keys=state.echoLikes||[];
     state.echoLikes=keys.includes(e.id)?keys.filter(id=>id!==e.id):[...keys,e.id];
    });
    liked=next.echoLikes.includes(e.id);
    like.textContent=likeLabel();like.setAttribute('aria-pressed',String(liked));
    changed=true;
   }catch(error){notify(error)}finally{like.disabled=false;}
   if(changed)onLike?.(Number(liked));
  });
  like.setAttribute('aria-pressed',String(liked));section.append(add(element('div',undefined,'echo-card-actions'),save,like));
 }else section.append(save);
 return section;
}
const pause=ms=>new Promise(r=>setTimeout(r,ms));
async function collect(id,n){
 const example=demoBottle(id);
 if(example){
  example.cursor=Math.max(n,example.cursor);
  if(example.cursor===example.echoes.length)example.status='lit';
  sessionStorage.setItem(demoKey,JSON.stringify(example));
  return;
 }
 await update(s=>{const b=s.bottles.find(x=>x.id===id);if(!b||b.status!=='echoing')return;
 if(!b.demo)for(let i=b.cursor;i<n;i++)award(s,'collect:'+id+':'+b.echoes[i].id);
 b.cursor=Math.max(n,b.cursor);if(n===b.echoes.length)b.status=n>=4?'lit':'partial';
 });
}
async function voyage(id){
 const token=generation;
 const active=()=>generation===token&&['#/drift/'+id,'#/wall/'+id].includes(location.hash);
 const get=()=>demoBottle(id)||read().bottles.find(x=>x.id===id),quiet=matchMedia('(prefers-reduced-motion:reduce)').matches;
 const panel=element('section',undefined,'voyage');
 const scene=element('div',undefined,'world-frame river-world');
 const bubble=element('div',undefined,'bubble'),preview=element('div',undefined,'pass'),dots=element('div',undefined,'lights');
 let line=0;
 function say(t){const l=++line;bubble.textContent='';bubble.setAttribute('aria-label',t);if(quiet){bubble.textContent=t;return}
 bubble.animate([{transform:'scale(.95)'},{transform:'scale(1.02)'},{transform:'none'}],350);
 (async()=>{for(let c of t){if(l!==line||!active())return;bubble.textContent+=c;await pause(25)}})()}
 const wall=()=>{if(active()){if(location.hash==='#/wall/'+id)render();else location.replace('#/wall/'+id)}};
 let skipAnimation=false;
 const skip=button('直接看回声',async()=>{
  if(skipAnimation)return;
  skipAnimation=true;
  skip.disabled=true;
  if(requests.has(id)){skip.textContent='找到后直接显示回声';return;}
  try{await collect(id,get().echoes.length);wall();}
  catch(error){skipAnimation=false;skip.disabled=false;notify(error)}
 });
 skip.classList.add('drift-skip');
 const waiting=element('div',undefined,'galaxy-wait');
 waiting.hidden=!requests.has(id);
 waiting.dataset.bottle=id;
 waiting.setAttribute('role','status');
 const orbit=element('span',undefined,'galaxy-orbit');
 orbit.setAttribute('aria-hidden','true');
 const track=element('progress',undefined,'drift-progress');track.max=100;track.value=0;track.setAttribute('aria-label','漂流进度');
 const progressText=element('small','正在寻找第一片回声','voyage-progress-text');
 const summary=add(element('div',undefined,'voyage-summary'),
  uiRow('⌖','漂流里程','暂无可计算点位'),uiRow('✦','回声','0 片'),uiRow('◉','经过人数','暂无可用统计'));
 const foundCount=summary.children[1].querySelector('small');
 foundCount.textContent=(get().cursor||0)+' 片';
 add(waiting,orbit,element('span','小刘正在为你在银河里奔跑，请稍等一下哦'),track,progressText);
 add(panel,element('h2','漂流中'),add(element('details'),element('summary','你写下的话'),question(get())),
  bubble,scene,dots,summary,waiting,preview,add(element('div',undefined,'actions'),link('返回首页等待','#/'),skip));app.append(panel);
 const river=mountWorld(scene,{type:'river'});
 const initialProgress=new Promise(resolve=>{
  const start=performance.now(),duration=quiet?800:7200;
  function tick(now){
   if(!active()||skipAnimation){resolve();return;}
   track.value=80*Math.min(1,(now-start)/duration);
   if(track.value<80)requestAnimationFrame(tick);else resolve();
  }
  requestAnimationFrame(tick);
 });
 if(!requests.has(id))progressText.textContent='正在点亮回声';
 bubble.textContent='刘看山正在接住你的瓶子…';
 const greeting=requests.get(id)||Promise.resolve([]);
 const first=await Promise.race([greeting,pause(2000).then(()=>[])]);
 if(!active())return;
 say(first[0]||'我接住啦，你可以先把这份心情放下来。');
 if(!get().cursor)await pause(quiet?100:1900);if(!active())return;
 const second=await Promise.race([greeting,pause(2000).then(()=>[])]);if(!active())return;say(second[1]||'我陪你往下漂，看看有没有相似的经历。');
 preview.textContent='正在按你的原话从多个角度寻找，少于四片会继续补搜…';
 const shown=new Set();
 while(active()&&requests.has(id)){
  const found=greeting.incoming?.length||0;
  if(found){
   foundCount.textContent=((get()?.cursor||0)+found)+' 片';
   const progress='本次已找到 '+found+' 片回声';
   if(progressText.textContent!==progress)progressText.textContent=progress;
  }
  const e=!skipAnimation&&greeting.incoming?.[shown.size];
  if(!e){await pause(80);continue}
  river.found((get().cursor||0)+shown.size);
  shown.add(e.id);
  preview.replaceChildren(element('strong',e.attitude+' · '+heat(e)),element('p',story(e)));
  dots.textContent='✦ '.repeat(shown.size);
  await pause(quiet?150:1450);
 }
 if(!active())return;
 waiting.hidden=true;
 const b=get();if(b?.status!=='echoing'){render();return}
 const count=b.echoes.length;
 progressText.textContent='正在点亮回声';
 if(skipAnimation){await collect(id,count);wall();return;}
 await initialProgress;
 if(!active()||skipAnimation)return;
 track.dataset.phase='fragments';
 const start=b.cursor||0;
 for(let i=start;i<count;i++){
  if(!active()||skipAnimation)return;
  const e=b.echoes[i],k=i===0?0:i===count-1?2:1;
  const alreadyShown=shown.has(e.id);
  if(!alreadyShown){
   river.found(i);
   if(i===start||i===1||i===count-1)say(b.lines?.[k]||['你看，也有人把这件事说出来过。','我陪你看看，不同的人怎么接住这份心情。','你看，瓶子慢慢亮起来了。'][k]);
   preview.replaceChildren(element('small',e.title,'topic'),element('strong',e.attitude+' · '+heat(e)),element('p',story(e)));
   if(!quiet)preview.animate([{opacity:0,transform:'translateX(34px)'},{opacity:1,transform:'none',offset:.18},{opacity:1,offset:.88},{opacity:0,transform:'translateX(-24px)'}],2000);
   await pause(quiet?100:850);
  }
  if(!active()||skipAnimation)return;
  await collect(id,i+1);
  if(!active()||skipAnimation)return;
  foundCount.textContent=Math.max(parseInt(foundCount.textContent,10)||0,i+1)+' 片';
  track.value=80+20*(i+1-start)/(count-start);
  dots.textContent='✦ '.repeat(i+1)+'◇ '.repeat(count-i-1)+'  +1';
  await pause(quiet?150:alreadyShown?550:1150);
 }
 if(!active()||skipAnimation)return;preview.textContent='带回 '+count+' 片回声';say(b.lines?.[3]||'我把瓶子还给你，喜欢哪片就留下哪片。');
 await pause(quiet?300:2350);wall();
}
function question(b){
 const q=element('p',b.text,'question');q.style.whiteSpace='pre-wrap';q.style.overflowWrap='anywhere';return q;
}
function bottlePage(id,drift){
 const example=demoBottle(id);
 const b=example||read().bottles.find(i=>i.id===id);
 if(!b){app.append(card('这只瓶子已经离开了'));return}
 if(sealed(b)){app.append(add(card('漂流瓶正在封存'),element('p','解封时间：'+formatDate(b.releaseAt)),link('回到瓶仓','#/shelf')));return}
 if(b.status==='scheduled'){
  runBottle(id).catch(notify);
  if(!requests.has(id)){app.append(card('时间漂流瓶正在开始漂流'));return;}
 }
 if(requests.has(id)||b.status==='echoing'){voyage(id).catch(notify);return}
 if(example){
  const top=card('演示瓶的回声');
  add(top,element('small','预设演示内容 · 不计入投瓶、瓶仓或积分','muted'),question(b),
   add(element('div',undefined,'echo-speech-bubble'),element('strong','刘看山'),element('p',b.speech)));
  const grid=element('div',undefined,'grid');
  for(const echo of b.echoes){
   const entry=add(card(echo.attitude),element('p',echo.text));
   if(echo.url){
    const source=add(element('details'),element('summary','看看这片回声的来处'));
    addZhihuSource(source,echo);entry.append(source);
   }
   grid.append(entry);
  }
  add(app,top,grid,link('试着投一只真的瓶子','#/throw'));
  return;
 }
 if(!b.echoes.length){
 const box=card(b.error||b.warning||(b.status==='processing'?'上次寻找已暂停':'这次没找到有依据的回声'));
 add(box,question(b),character(),element('p','你的心情还在瓶仓。我可以陪你再找一次。'),button('继续寻找回声',()=>{runBottle(id);render()},true),link('再投一只','#/throw'));app.append(box);return}
 const top=card('我的漂流瓶'),meter=element('progress');top.classList.add('own-bottle');
 meter.max=b.queries?Math.max(10,b.queries.length*10):10;meter.value=b.sample??b.echoes.length;meter.setAttribute('aria-label','同话题样本热度');
 if(b.demo)top.append(element('small','演示瓶 · 不计入投瓶和积分','muted'));
 const owner=demoActive()?demoDisplayName():account.user?.name||'个人版';
 add(top,add(element('div',undefined,'own-bottle-meta'),element('time',formatDate(b.createdAt)),element('span',owner)),
  add(element('section',undefined,'own-bottle-letter'),element('strong','我投进瓶子的话'),question(b),element('small',tagLine(b))),
  add(element('div',undefined,'wall-speech'),add(element('div',undefined,'echo-speech-bubble'),
   element('strong','刘看山'),element('p',b.speech))));
 if(!b.fixture)add(top,element('h2','此刻社区同频热度'),meter,element('small','按最近一次检索中不同回答占请求条数的比例估算。'));
 add(top,element('p','带回 '+b.echoes.length+' 片回声 · '+(b.echoes.length>=4?'瓶子已点亮':'还没集齐四片')));
 if(b.queries){const d=element('details');add(d,element('summary','最近搜了 '+b.queries.length+' 组词 · 去重 '+b.sample+' 条 · 细读 '+b.reviewed+' 条摘要'),...b.queries.map(q=>element('p',q)));top.append(d)}
 if(b.warning)top.append(element('p',b.warning));
 if(b.example)top.append(element('small','示例心情 · 回声来自知乎公开回答','demo-account-label'));
 const findAgain=!b.fixture&&(!b.queries||b.echoes.length<6)
  ?button('再找不同的回声',()=>{runBottle(id);render()},true):null;
 if(b.echoes.some(e=>!('heat' in e)))add(top,button('更新旧回声',async ev=>{const btn=ev.currentTarget;btn.disabled=true;btn.textContent='正在核对原回答…';try{
 const r=await api('/api/echo',{text:b.text,tags:b.selectedTags});let n=0;
 await update(s=>{const bottle=s.bottles.find(i=>i.id===id);if(!bottle)return;
 for(const e of bottle.echoes){const fresh=r.echoes.find(f=>f.url===e.url);if(!fresh)continue;n++;Object.assign(e,fresh);for(const x of [...s.collections,...s.deliveries.map(d=>d.echo)])if(x?.url===e.url)Object.assign(x,fresh)}});
 if(top.isConnected){render();app.prepend(element('p','已匹配 '+n+' 片，未匹配的保留原记录。'))}
 }catch(error){notify(error)}finally{btn.disabled=false;btn.textContent='更新旧回声'}}));
 const like=button(b.liked?'已点赞 · 1':'点赞',async()=>{
  const next=await update(s=>{const bottle=s.bottles.find(item=>item.id===id);if(bottle)bottle.liked=!bottle.liked;});
  const liked=Boolean(next.bottles.find(item=>item.id===id)?.liked);
  like.textContent=liked?'已点赞 · 1':'点赞';like.setAttribute('aria-pressed',String(liked));
 });
 like.setAttribute('aria-pressed',String(Boolean(b.liked)));
 const buildCard=button('制作漂流瓶卡片',()=>cardMaker(b));
 const save=button(b.saved?'已收藏':'收藏瓶子',async()=>{
  const changes=await update(state=>{const item=state.bottles.find(x=>x.id===id);if(item)item.saved=!item.saved;});
  const saved=Boolean(changes.bottles.find(x=>x.id===id)?.saved);
  save.textContent=saved?'已收藏':'收藏瓶子';save.setAttribute('aria-pressed',String(saved));
 });
 const share=button('分享',()=>cardMaker(b));
 const reply=button('写回声',()=>replyEditor(async({text,anonymous})=>{
  await update(state=>{
   const item=state.bottles.find(x=>x.id===id);
   if(item)(item.localReplies??=[]).push({text,at:Date.now(),author:anonymous?'匿名知友':demoActive()?demoDisplayName():account.user?.name||'我'});
  });
  render();
 }));
 const actions=add(element('div',undefined,'actions own-bottle-actions'),...(findAgain?[findAgain]:[]),like,save,share,reply,buildCard);
 top.append(actions);
 if(account.user&&!b.demo)actions.append(button('公开到回声墙',async event=>{
  if(!confirm('将这只瓶子的原话和回声公开，任何打开分享链接的人都可查看。继续吗？'))return;
  const control=event.currentTarget;control.disabled=true;
  try{await accountCall('/api/pool/publish',{id});location.hash='/shared/'+id}
  catch(error){notify(error)}finally{control.disabled=false}
 }));
 if(b.shared)readPoolDetail(id,top).catch(notify);
 if(b.archive){const history=element('details');add(history,element('summary','旧版回声 · '+b.archive.length+' 片，积分与收藏保留'),...b.archive.map(e=>echoCard(e,{wall:true})));top.append(history)}
 const grid=element('div',undefined,'grid received-echo-grid');
 b.echoes.forEach(e=>grid.append(echoCard(e,{wall:true})));
 for(const reply of b.localReplies||[])grid.append(add(card(''),uiRow('◉',reply.author,formatDate(reply.at)),question(reply)));
 const received=add(element('section',undefined,'received-echoes'),element('h2','你收到的回声'),grid);
 add(app,top,received,add(element('div',undefined,'actions'),link('回到瓶仓','#/shelf'),link('回赠一片回声','#/salvage'),link('再投一只','#/throw')));
}
function cardMaker(bottle){
 const panel=element('dialog'),selected=new Set(),preview=element('section',undefined,'card card-preview');
 panel.classList.add('card-maker');
 const count=element('p','已选 0 / 6 条','card-selection-count');
 count.setAttribute('aria-live','polite');
 const make=button('预览卡片',()=>draw(),true);make.disabled=true;
 const drafts=new Map();
 const choices=[];
 function draw(){
  if(!selected.size)return;
  const key=JSON.stringify([...selected].sort());
  const created=drafts.get(key)||{id:crypto.randomUUID(),question:bottle.text,postedAt:bottle.createdAt,createdAt:Date.now(),fixture:bottle.fixture,
   echoes:bottle.echoes.filter(e=>selected.has(e.id)).map(e=>({text:story(e),url:e.url}))};
  drafts.set(key,created);
  preview.replaceChildren(element('h2','小刘回声漂流瓶'),element('p',created.question),...created.echoes.map(e=>element('blockquote',e.text)));
  const saved=read().cards?.some(c=>c.id===created.id);
  const save=button(saved?'已收藏':'收藏卡片',async()=>{
   save.disabled=true;
   try{
    await update(s=>{s.cards??=[];if(!s.cards.some(c=>c.id===created.id))s.cards.push(created);});
    save.textContent='已收藏';
   }catch(error){save.disabled=false;notify(error);}
  });
  save.disabled=Boolean(saved);
  const controls=add(element('div',undefined,'actions'),save);
  add(preview,element('small','投放 '+formatDate(created.postedAt)+' · 制作 '+formatDate(created.createdAt)),controls);
  cardFileControls(created,controls)();
 }
 const selector=element('div');
 add(panel,element('h2','生成我的回声卡片'),element('p','选 1–6 条回声。预览里会显示瓶子的原话。'));
 for(const echo of bottle.echoes){
  const choice=element('input');choice.type='checkbox';
  choices.push(choice);
  choice.onchange=()=>{
   if(choice.checked)selected.add(echo.id);else selected.delete(echo.id);
   for(const option of choices)option.disabled=selected.size>=6&&!option.checked;
   count.textContent='已选 '+selected.size+' / 6 条';
   make.disabled=!selected.size;preview.replaceChildren();
   if(selected.size)draw();
  };
  add(selector,add(element('label',undefined,'card-choice'),choice,element('span',story(echo))));
 }
 add(panel,add(element('div',undefined,'card-maker-layout'),
  add(selector,count,add(element('div',undefined,'actions'),make,button('关闭',()=>panel.close()))),preview));
 document.body.append(panel);panel.onclose=()=>panel.remove();panel.showModal();
}
function cardFileControls(card,controls){
 let image,preparing;
 const status=element('small');status.setAttribute('role','status');
 const download=button('下载高清图',()=>downloadFile(image,'小刘回声漂流瓶.png'));
 const share=button('分享卡片',async()=>{
  try{if(!await shareCard(image))status.textContent='已下载图片，可以转发给朋友。';}
  catch(error){if(error.name!=='AbortError')status.textContent=error.message;}
 });
 download.disabled=share.disabled=true;
 add(controls,download,share,status);
 return async()=>{
  if(image||preparing)return;
  preparing=true;status.textContent='正在生成图片…';
  try{image=await cardImage(card);download.disabled=share.disabled=false;status.textContent='';}
  catch(error){status.textContent=error.message;}
  finally{preparing=false;}
 };
}
function savedCards(state){
 const container=element('section',undefined,'saved-cards');container.append(element('h2','收藏的卡片'));
 const items=[...(state.cards||[])].sort((a,b)=>b.createdAt-a.createdAt);
 if(!items.length){
  container.append(emptyState('还没有卡片。可以在回声墙里选几条喜欢的回声制成卡片。',link('去回声墙','#/wall')));
  return container;
 }
 const grid=element('div',undefined,'grid saved-card-grid');grid.id='saved-card-grid';
 for(const item of items){
  const preview=button('',()=>openSavedCard(item));preview.className='card saved-card-preview';
  add(preview,element('small',item.echoes.length+' 片回声','saved-card-count'),element('strong',item.question,'saved-card-question'));
  if(item.echoes[0])add(preview,element('span',item.echoes[0].text,'saved-card-excerpt'));
  add(preview,element('small',formatDate(item.createdAt),'saved-card-date'));
  grid.append(preview);
 }
 const more=limitVisibleCards(grid,2,'张');
 add(container,grid,more.toggle);
 return container;
}

function openSavedCard(item){
 const dialog=element('dialog',undefined,'saved-card-dialog');dialog.setAttribute('aria-label','漂流瓶卡片');
 const controls=element('div',undefined,'actions'),prepare=cardFileControls(item,controls);
 controls.append(button('删除',async()=>{
  if(!confirm('删除这张收藏卡片？'))return;
  await update(s=>{s.cards=s.cards.filter(c=>c.id!==item.id)});dialog.close();render();
 }));
 const detail=add(card(''),question({text:item.question}),...item.echoes.map(e=>element('blockquote',e.text)),
  element('small','投放 '+formatDate(item.postedAt)+' · 制作 '+formatDate(item.createdAt)));
 add(dialog,add(element('div',undefined,'saved-card-dialog-heading'),element('h2','漂流瓶卡片'),button('关闭',()=>dialog.close())),detail,controls);
 document.body.append(dialog);dialog.onclose=()=>dialog.remove();dialog.showModal();prepare();
}

function historyBottle({text,time,tones=[],label,actions}){
 const row=element('article',undefined,'card history-bottle');
 const date=new Date(time);
 const valid=Number.isFinite(date.getTime());
 const stamp=element('time',valid?formatDate(time):'时间暂无');
 if(valid)stamp.dateTime=date.toISOString();
 return add(row,add(element('div',undefined,'history-date'),stamp,...tones.map(tone=>element('span',tone,'history-tone'))),
  question({text}),add(element('div',undefined,'history-controls'),element('small',label),...actions));
}
function limitVisibleCards(list,limit,unit){
 let expanded=false;
 const toggle=button('展开',()=>{expanded=!expanded;refresh();});toggle.className='history-expand';toggle.setAttribute('aria-controls',list.id);
 function refresh(){
  const remaining=list.childElementCount-limit;
  [...list.children].forEach((row,index)=>row.hidden=!expanded&&index>=limit);
  toggle.hidden=remaining<=0;
  toggle.setAttribute('aria-expanded',String(expanded));
  toggle.textContent=expanded?'收起':'展开剩余 '+Math.max(0,remaining)+' '+unit;
 }
 refresh();return {toggle,refresh};
}
function bottleHistory(title,records,empty,headingLink){
 const section=element('section',undefined,'shelf-history-section');
 const list=element('div',undefined,'shelf-history');list.id=headingLink?'sent-bottle-history':'caught-bottle-history';
 const more=limitVisibleCards(list,3,'条');
 function show(next){
  const sorted=[...next].sort((a,b)=>b.time-a.time);
  list.replaceChildren(...(sorted.length?sorted.map(historyBottle):[empty]));
  more.refresh();
 }
 const heading=add(element('div',undefined,'shelf-history-heading'),element('h2',title));
 if(headingLink)add(heading,headingLink);
 add(section,heading,list,more.toggle);
 show(records);
 return {section,show};
}
function openDemoCatch(item){
 const dialog=element('dialog');document.body.append(dialog);dialog.onclose=()=>dialog.remove();
 const inner=element('div');add(dialog,button('关闭',()=>dialog.close()),inner);
 demoSalvage([item.id,item.text,item.tags],inner,undefined,item.caughtAt);dialog.showModal();
}
function shelf(view='history'){
 const state=read();
 const score=state.events.reduce((sum,event)=>sum+event.delta,0);
 const index=levels.findLastIndex(([threshold])=>score>=threshold);
 const top=element('section',undefined,'card');
 const heading=add(element('div',undefined,'shelf-heading'),element('h2','我的瓶仓'),
  add(element('div',undefined,'shelf-actions'),link('私聊','#/chats'),link('试用装扮','#/outfits')));
 const mine=state.bottles.filter(bottle=>!bottle.demo);
 const stats=add(element('div',undefined,'shelf-stats'),
  uiRow('◉',demoActive()?demoName:account.user?.name||'溪边来客','Lv.'+(index+1)+' '+levels[index][1]),
  uiRow('♧','投放 '+mine.length+' 瓶','历史'),uiRow('≈','打捞 '+(state.catches?.length||0)+' 瓶','打捞记录'),
  uiRow('♡','收到 '+mine.reduce((n,b)=>n+b.echoes.length,0)+' 片','回声'));
 const caughtHistory=account.user?accountCall('/api/pool/history'):null;
 caughtHistory?.then(({items})=>{stats.children[2].querySelector('strong').textContent='打捞 '+items.length+' 瓶';}).catch(()=>{});
 const tabs=element('nav',undefined,'shelf-tabs actions');tabs.setAttribute('aria-label','瓶仓分类');
 for(const [route,label] of [['history','历史'],['collection','收藏'],['growth','成长'],['cards','卡片']]){
  const tab=link(label,'#/shelf'+(route==='history'?'':'/'+route));
  if(view===route)tab.setAttribute('aria-current','page');tabs.append(tab);
 }
 add(top,heading,tabs,stats,element('p','成长积分 '+score));
 if(index<4){
  const progress=element('progress');progress.max=levels[index+1][0]-levels[index][0];progress.value=score-levels[index][0];
  add(top,progress,element('p','距离下一级还差 '+(levels[index+1][0]-score)+' 分'));
 }
 add(top,element('small','已解锁装饰 '+outfits.slice(0,index+1).map(outfit=>outfit.icon).join(' ')));
 app.append(top);
 if(view==='collection'){app.append(collectionShelf(state));return;}
 if(view==='growth'){app.append(growthShelf(state,mine));return;}
 if(view==='cards'){app.append(savedCards(state));return;}
 const sent=mine.map(bottle=>{
  const tones=[...new Set(bottle.echoes.map(item=>item.attitude).filter(Boolean))];
  const locked=sealed(bottle);
  const status=locked?'封存中':{lit:'已点亮',partial:'已有回声',echoing:'继续点亮',failed:'等待重试',empty:'暂未找到',processing:'沉睡中',scheduled:'已解封'}[bottle.status]||'等待中';
  const deleteBottle=button('删除这只瓶子',async()=>{
   if(!confirm('删除这只瓶子和其中的心情记录？已获得的成长积分会保留。'))return;
   if(account.user)await accountCall('/api/pool/delete',{id:bottle.id});
   await update(state=>{state.bottles=state.bottles.filter(item=>item.id!==bottle.id)});
   render();
  });
  const actions=locked?[deleteBottle]:[link('打开瓶子','#/wall/'+bottle.id),deleteBottle];
  return {text:locked?'将于 '+formatDate(bottle.releaseAt)+' 解封':bottle.text,time:bottle.createdAt,tones,label:tagLine(bottle)+' · '+status,actions};
 });
 const personalCatches=(state.catches||[]).map(item=>{
  const reply=state.deliveries.find(delivery=>delivery.id===item.id);
  const status=reply?.text||reply?.echo?'已送回声':'已打开';
  return {text:item.text,time:item.caughtAt,label:'演示瓶 · '+status,actions:[button('打开瓶子',()=>openDemoCatch(item))]};
 });
 const history=bottleHistory('我投的瓶子',sent,emptyState('瓶架还是空的。',link('写下第一份心情','#/throw')),link('投放新瓶','#/throw'));
 const caught=bottleHistory('我捞到的瓶子',personalCatches,emptyState('暂时没有打捞记录。',link('去打捞','#/salvage')));
 caughtHistory?.then(({items})=>{
  if(!caught.section.isConnected||!items.length)return;
  caught.show([...personalCatches,...items.map(item=>({text:item.text,time:item.caughtAt,label:item.tags?.join(' · ')||'已打开',
   actions:[button('打开瓶子',()=>openCatch(item).catch(notify))]}))]);
 }).catch(notify);
 add(app,history.section,caught.section);
 const notices=card('站内通知');
 const show=(kind,time,id)=>notices.append(add(element('div',undefined,'actions'),element('p',kind+' · '+formatDate(time)),...(id?[link('查看瓶子','#/wall/'+id)]:[])));
 for(const item of mine.filter(b=>b.releaseAt&&!sealed(b)&&!b.shared))show('时间漂流瓶已解封',item.releaseAt,item.id);
 if(account.user)accountCall('/api/pool/notices').then(({items})=>{
  if(!notices.isConnected)return;
  for(const n of items)show(n.kind==='relay'?'一场回声接力已完成':'时间漂流瓶已解封',n.at,mine.some(b=>b.id===n.id)?n.id:null);
  if(notices.children.length===1)notices.append(emptyState('还没有新消息。'));
 }).catch(notify);
 else if(notices.children.length===1)notices.append(emptyState('还没有新消息。'));
 app.append(notices);
}
function collectionShelf(state){
 const panel=card('收藏的回声');
 const tabs=element('div',undefined,'actions collection-filters'),items=element('div',undefined,'grid collection-grid'),sort=element('select');
 let active='';
 sort.setAttribute('aria-label','收藏的回声排序');
 for(const [key,label] of [['date','按提问时间'],['heat','按赞同热度']]){
  const option=element('option',label);option.value=key;sort.append(option);
 }
 const rank={'高赞':1000,'中赞':100,'少于百赞':0};
 const show=()=>{
  const all=state.collections.filter(e=>!active||e.attitude===active);
  all.sort((a,b)=>sort.value==='heat'?(b.votes??rank[b.heat]??-1)-(a.votes??rank[a.heat]??-1):
   (Date.parse(b.questionDate)||0)-(Date.parse(a.questionDate)||0));
  items.replaceChildren();
  if(!all.length)items.append(emptyState('这个分类还没有收藏。',link('去回声墙','#/wall')));
  for(const echo of all){
   const node=echoCard(echo);
   const year=echo.answerDate?new Date(echo.answerDate).getFullYear():null;
   node.append(element('small',(year?'回答年份 · '+year:'回答年份 · 暂无')+(echo.votes==null?'':' · '+echo.votes+' 赞同')));
   const bottle=state.bottles.find(b=>!sealed(b)&&b.echoes.some(e=>e.id===echo.id));
   if(bottle)node.append(link('回声详情','#/wall/'+bottle.id));
   items.append(node);
  }
  for(const tab of tabs.children)tab.setAttribute('aria-pressed',String(tab.dataset.tone===active));
 };
 for(const tone of ['',...Object.keys(meanings)]){
  const tab=button(tone||'全部',()=>{active=tone;show()});tab.dataset.tone=tone;
  if(tone)tab.classList.add('tone','t'+Object.keys(meanings).indexOf(tone));
  tabs.append(tab);
 }
 const saved=(state.bottles||[]).filter(b=>b.saved&&!sealed(b));
 sort.onchange=show;add(panel,tabs,sort,items);
 if(saved.length)add(panel,element('h3','收藏的瓶子'),...saved.map(b=>link(b.title||b.text.slice(0,40),'#/wall/'+b.id)));
 const caught=(state.catches||[]).filter((item,index,rows)=>(state.demoBookmarks||[]).includes(item.id)&&rows.findIndex(row=>row.id===item.id)===index);
 for(const item of caught)panel.append(button(item.text,()=>openDemoCatch(item)));
 if(account.user)accountCall('/api/pool/bookmarks').then(({items})=>{
  if(!panel.isConnected||!items.length)return;
  for(const item of items)panel.append(item.kind==='wall'?link(item.text,'#/shared/'+item.id):button(item.text,()=>openCatch(item)));
 }).catch(()=>{});
 show();return panel;
}
function growthShelf(state,bottles){
 const panel=card('成长记录');
 const data=element('div',undefined,'actions growth-stats');
 const count=bottles.reduce((n,b)=>n+b.echoes.length,0);
 const echoes=element('strong','收到回声 · '+count);
 const lit=element('strong',demoActive()?'演示点亮人数 · '+count:account.user?'点亮人数 · 加载中':'点亮人数 · 个人版');
 let mileage=0;
 if(demoActive())for(const bottle of bottles){
  if(!places[bottle.city])continue;
  for(const echo of bottle.echoes){
   if(!places[echo.city])continue;
   const [lat,lon]=places[bottle.city].map(n=>n*Math.PI/180);
   const [otherLat,otherLon]=places[echo.city].map(n=>n*Math.PI/180);
   const chord=Math.sin((otherLat-lat)/2)**2+Math.cos(lat)*Math.cos(otherLat)*Math.sin((otherLon-lon)/2)**2;
   mileage+=12742*Math.asin(Math.min(1,Math.sqrt(chord)));
  }
 }
 add(data,element('strong','投瓶数 · '+bottles.length),echoes,lit,element('strong',
  demoActive()?'示例漂流里程 · '+Math.round(mileage).toLocaleString('zh-CN')+' 公里':'漂流里程 · 暂无可计算点位'));
 if(account.user)accountCall('/api/pool/insights').then(({received,litBy})=>{
  echoes.textContent='收到回声 · '+(count+received);lit.textContent='点亮人数 · '+litBy;
 }).catch(()=>{lit.textContent='点亮人数 · 暂不可用'});
 const picker=element('input');picker.type='month';picker.setAttribute('aria-label','选择情绪日历月份');
 const date=new Date();picker.value=date.getFullYear()+'-'+String(date.getMonth()+1).padStart(2,'0');
 const days=element('div',undefined,'mood-calendar');
 const detail=element('div',undefined,'mood-calendar-detail');detail.setAttribute('aria-live','polite');
 const draw=()=>{
  const [year,month]=picker.value.split('-').map(Number);
  days.replaceChildren();
  detail.replaceChildren();
  if(!year||!month)return;
  for(const weekday of ['一','二','三','四','五','六','日'])days.append(element('small',weekday,'mood-weekday'));
  const first=new Date(year,month-1,1);
  for(let n=0;n<(first.getDay()+6)%7;n++){
   const blank=element('div',undefined,'mood-blank');blank.setAttribute('aria-hidden','true');days.append(blank);
  }
  const byDay=new Map();
  for(const bottle of bottles){
   const date=new Date(bottle.createdAt);
   if(date.getFullYear()!==year||date.getMonth()+1!==month)continue;
   const day=date.getDate();
   if(!byDay.has(day))byDay.set(day,[]);
   byDay.get(day).push(bottle);
  }
  for(let n=1;n<=new Date(year,month,0).getDate();n++){
   const matches=byDay.get(n)||[];
   const cell=matches.length?button(String(n),()=>{
    for(const selected of days.querySelectorAll('[aria-pressed=true]'))selected.setAttribute('aria-pressed','false');
    cell.setAttribute('aria-pressed','true');
    detail.replaceChildren(element('strong',month+' 月 '+n+' 日 · '+matches.length+' 瓶'));
    for(const bottle of matches){
     if(sealed(bottle)){detail.append(element('p','封存中 · '+formatDate(bottle.releaseAt)+' 解封'));continue}
     const title=bottle.text.length>30?bottle.text.slice(0,30)+'…':bottle.text;
     detail.append(link(title,'#/wall/'+bottle.id));
    }
   }):element('div',String(n));
   if(matches.length){
    cell.className='has-bottle';
    cell.setAttribute('aria-label',month+' 月 '+n+' 日，'+matches.length+' 瓶');
    cell.setAttribute('aria-pressed','false');
    cell.append(element('small',[...new Set(matches.flatMap(b=>b.selectedTags||[]))].slice(0,2).join(' · ')||matches.length+' 瓶'));
    cell.dataset.mood=matches[0].selectedTags?.[0]||'分享';
   }
   days.append(cell);
  }
  if(!byDay.size)detail.append(element('small','这个月还没有投瓶记录。'));
 };
 picker.onchange=draw;draw();
 const cities=[...new Set(bottles.flatMap(b=>b.echoes.map(e=>e.city).filter(Boolean)))];
 const footprints=add(element('div',undefined,'footprint-list'),element('p',cities.length?'回声跨过 '+cities.length+' 个城市':'还没有可公开的城市来源。'));
 if(cities.length){
  const surface=element('div',undefined,'map-globe footprint-globe');footprints.append(surface);
  const points=cities.filter(city=>places[city]).map(city=>({city,bottles:[],echoes:bottles.flatMap(b=>b.echoes.filter(e=>e.city===city))}));
  let globe;
  const current=element('small');current.setAttribute('role','status');
  const select=city=>{globe?.focus(city);current.textContent=city+' · '+points.find(p=>p.city===city).echoes.length+' 片回声';};
  const cityActions=add(element('div',undefined,'actions map-cities'),
   ...points.map(({city})=>button(city,()=>select(city))),link('查看回声长河','#/map'));
  add(footprints,cityActions,current);
  import('./echo-map.js').then(({renderGlobe})=>{
   if(surface.isConnected){globe=renderGlobe(surface,points,select);disposeMap=()=>globe?.dispose();}
  }).catch(()=>{});
 }
 return add(panel,data,element('h3','情绪日历'),picker,days,detail,element('h3','漂流足迹'),
  footprints);
}
async function readPoolDetail(id,container){
 const {replies}=await accountCall('/api/pool/detail',{id});
 if(!container.isConnected)return;
 const panel=element('section',undefined,'pool-replies');
 add(panel,element('h3','真人回声 · 接力 '+replies.filter(r=>r.relay).length+' / 5'));
 if(!replies.length)panel.append(element('p','这只瓶子还没有收到真人回声。'));
 for(const reply of replies)add(panel,uiRow('◉',reply.author,(reply.relay?'接力 · ':'回声 · ')+formatDate(reply.at)),element('p',reply.text));
 container.append(panel);
 return replies;
}
function replyEditor(send,{initial='',relay=false,gifting=false,anonymousOnly=!account.user&&!demoActive()}={}){
 const dialog=element('dialog',undefined,'reply-editor');
 const message=element('textarea');message.maxLength=500;message.value=initial;
 message.placeholder='分享此刻的感受，让回声停一会儿……';message.setAttribute('aria-label','写下你的回声');
 const meter=element('small',message.value.length+' / 500','char-count'),error=element('p',undefined,'error');
 error.setAttribute('role','alert');
 message.oninput=()=>{meter.textContent=message.value.length+' / 500';error.textContent='';};
 const anonymous=element('input');anonymous.type='checkbox';anonymous.checked=true;anonymous.disabled=anonymousOnly;
 const submit=button(relay?'加入接力':'发送回声',async()=>{
  const text=message.value.trim();
  if(text.length<2){error.textContent='请写下至少两个字。';message.focus();return;}
  submit.disabled=true;
  try{await send({text,anonymous:anonymous.checked,relay});dialog.close();}
  catch(reason){error.textContent=reason.message;submit.disabled=false;}
 },true);
 add(dialog,element('h2','写下你的回声'),message,meter,
  add(element('label'),anonymous,document.createTextNode(' 匿名发送')),error,
  add(element('div',undefined,'actions gallery-controls'),button('取消',()=>dialog.close()),submit));
 if(gifting)dialog.append(button('赠送我收藏的回声',()=>{
  const picker=element('dialog',undefined,'reference-editor-dialog gift-picker');
  picker.setAttribute('aria-label','我的回声墙');
  const choices=element('div',undefined,'gift-picker-choices');
  const status=element('p',undefined,'error');status.setAttribute('role','alert');
  const close=button('返回写回声',()=>picker.close());
  for(const echo of read().collections){
   const excerpt=story(echo);
   const choice=button('',async()=>{
    picker.querySelectorAll('button').forEach(control=>control.disabled=true);
    status.textContent='';
    try{
     const source=!echo.fixture&&echo.url?.length<=250&&/^https:\/\/(?:[\w-]+\.)?zhihu\.com\//.test(echo.url)?'\n知乎原回答 '+echo.url:'';
     const text='送你一片我收藏的回声\n'+excerpt.slice(0,480-source.length)+source;
     await send({text,anonymous:anonymous.checked,relay,echo});
     picker.close();dialog.close();
    }catch(reason){
     status.textContent=reason.message;
     picker.querySelectorAll('button').forEach(control=>control.disabled=false);
    }
   });
   choices.append(add(choice,element('strong',echo.title||'收藏的回声'),element('span',excerpt)));
  }
  if(!choices.childElementCount)choices.append(element('p','收藏一片回声后，就可以来这里把它送出去。'));
  add(picker,element('h2','我的回声墙'),element('p','点选一片收藏的回声，直接送进这只瓶子。'),choices,status,close);
  document.body.append(picker);picker.onclose=()=>picker.remove();picker.showModal();
 }));
 mountReplyReference(dialog);
 document.body.append(dialog);dialog.onclose=()=>dialog.remove();dialog.showModal();message.focus();
}
function catchTitle(item){
 return add(element('div',undefined,'catch-copy'),
  element('strong',item.author,'catch-author'),element('small',(item.tags||[]).join(' · '),'catch-tags'),
  question(item),element('small',item.time,'catch-time'));
}
function catchMore(parent,...contents){
 if(!parent.closest('.reference-catch-result')){parent.append(...contents);return;}
 let panel=parent.querySelector('.catch-more-dialog');
 if(!panel){
  panel=element('dialog',undefined,'reference-editor-dialog catch-more-dialog');
  add(panel,element('h2','漂流瓶详情'),button('关闭',()=>panel.close()));
  const show=button('更多瓶子内容',()=>panel.showModal());show.className='catch-more';
  add(parent,panel,show);
 }
 panel.append(...contents);
}
async function openCatch(item,container,next){
 const panel=container||element('dialog');
 panel.replaceChildren();
 const contents=catchTitle({...item,time:formatDate(item.createdAt)});
 add(panel,element('h2','你捞到一只瓶子'),contents);
 if(!matchMedia('(prefers-reduced-motion:reduce)').matches)contents.querySelector('.question').animate([{opacity:0},{opacity:1}],420);
 const actions=element('div',undefined,'salvage-action-tray');
 if(!container){document.body.append(panel);panel.onclose=()=>panel.remove();panel.showModal();}
 const replies=await readPoolDetail(item.id,panel);
 const details=panel.querySelector('.pool-replies');
 if(details)catchMore(panel,details);
 if(!panel.isConnected)return;
 if(!replies?.some(r=>r.mine)){
  const send=relay=>()=>replyEditor(async({text,anonymous,relay})=>{
   await accountCall('/api/pool/reply',{id:item.id,text,anonymous,relay});
   await openCatch(item,panel,next);
  },{relay,gifting:!relay});
  const reply=button('送回声',send(false),true);reply.dataset.catchAction='reply';actions.append(reply);
  catchMore(panel,button('加入接力',send(true)));
 }
 let saved=item.saved;
 const save=button(saved?'取消收藏':'收藏',async()=>{
  await accountCall('/api/pool/save',{id:item.id,saved:!saved});saved=!saved;item.saved=saved;save.textContent=saved?'取消收藏':'收藏';
 });
 const close=()=>panel instanceof HTMLDialogElement?panel.close():panel.replaceChildren();
 save.dataset.catchAction='save';save.setAttribute('aria-pressed',String(saved));
 const originalSave=save.onclick;
 save.onclick=async()=>{await originalSave();save.setAttribute('aria-pressed',String(saved));};
 const skip=button('跳过',()=>{close();next?.();});skip.dataset.catchAction='skip';
 const report=button('举报',async()=>{
  if(!confirm('举报这只瓶子并从你的打捞中隐藏？'))return;
  await accountCall('/api/pool/report',{id:item.id});close();
 });report.dataset.catchAction='report';
 add(actions,save,skip,report);
 panel.append(actions);
}
async function chatPage(){
 const box=card('私聊');
 add(box,link('返回瓶仓','#/shelf'));
 app.append(box);
 const keys=await call('/chats');
 for(const key of keys){
  const entry=button(key==='support'?'和刘看山打招呼':'溪边旅人 · 模拟私聊',()=>chat(key));
  entry.className='chat-entry';
  box.append(entry);
 }
}
function fillWardrobe(panel,{popup=false,onApply=render}={}){
 const state=read();
 const score=state.events.reduce((sum,event)=>sum+event.delta,0);
 const level=levels.findLastIndex(([threshold])=>score>=threshold);
 const saved=state.skinOrder===2?state.skin:previousOutfitOrder[state.skin];
 const selected=Number.isInteger(saved)&&saved>=0&&saved<=level?saved:level;
 const stage=element('div',undefined,'world-frame fitting');
 const choices=element('div',undefined,popup?'wardrobe-options':'actions');
 const stateLabel=element('p');stateLabel.setAttribute('role','status');
 let preview=selected,world;
 const apply=button('使用装扮',async()=>{
  const chosen=preview;
  apply.disabled=true;
  try{
   await update(record=>{
    if(record.events.reduce((n,e)=>n+e.delta,0)<levels[chosen][0])throw Error('积分还没达到这套装扮的解锁要求。');
    record.skin=chosen;record.skinOrder=2;
   });
   onApply();
  }catch(error){stateLabel.textContent=error.message;apply.disabled=preview===selected||preview>level;}
 },true);
 function show(index){
  preview=index;world?.dispose();stage.replaceChildren();
  world=mountWorld(stage,{type:'home',skin:index},{track:!popup});
  stateLabel.textContent=outfits[index].name+' · '+(selected===index?'正在使用':index>level?'仅供试用，'+levels[index][0]+' 分解锁':'已解锁');
  apply.disabled=index>level||selected===index;
  [...choices.children].forEach((pick,i)=>pick.setAttribute('aria-pressed',String(index===i)));
 }
 outfits.forEach(({icon,name},i)=>{
  const option=button(icon+' '+name,()=>show(i));
  if(popup){
   option.append(element('small',i===selected?'正在使用':i<=level?'已解锁':levels[i][0]+' 分解锁'));
  }
  choices.append(option);
 });
 if(popup){
  const previewPane=add(element('div',undefined,'wardrobe-preview'),stage,stateLabel,apply);
  const options=add(element('div',undefined,'wardrobe-selection'),element('p','我的积分 · '+score),choices);
  panel.append(add(element('div',undefined,'wardrobe-layout'),previewPane,options));
 }else add(panel,link('返回瓶仓','#/shelf'),choices,stage,stateLabel,apply);
 show(selected);
 return ()=>world?.dispose();
}
function outfitPage(){
 const panel=card('试用装扮');
 app.append(panel);fillWardrobe(panel);
}
function openWardrobe(){
 const panel=element('dialog',undefined,'wardrobe-popup');
 const title=element('h2','装扮');title.id='wardrobe-title';
 panel.setAttribute('aria-labelledby',title.id);
 const close=button('关闭',()=>panel.close());
 add(panel,add(element('div',undefined,'wardrobe-heading'),title,close));
 document.body.append(panel);
 const dispose=fillWardrobe(panel,{popup:true,onApply:()=>{if(panel.open){panel.close();render();}}});
 panel.addEventListener('close',()=>{dispose();panel.remove();},{once:true});
 panel.showModal();
}
const demoBottles=[
 ['demo-home','刚来陌生城市，总想念家里的一顿晚饭。',['难过','治愈']],
 ['demo-exam','考试结束了，还是忍不住反复想有没有答错。',['迷茫','提问']],
 ['demo-work','投出的简历没有回应，想找个地方歇一会儿。',['迷茫','吐槽','许愿']],
 ['demo-joy','下班时看见天边有一大片很漂亮的晚霞。',['开心','分享']],
];
function salvage(){
 const shell=card('打捞一只瓶子'),result=element('div',undefined,'salvage-result');
 const mode=element('select'),mood=element('select');
 mode.setAttribute('aria-label','匹配方式');mood.setAttribute('aria-label','用来打捞的情绪');
 for(const [key,label] of [['random','随机打捞'],['emotion','按情绪打捞']]){
  const option=element('option',label);option.value=key;mode.append(option);
 }
 for(const tag of emotionTags){const option=element('option',tag);mood.append(option)}
 mood.hidden=true;mode.onchange=()=>mood.hidden=mode.value!=='emotion';
 const quota=element('p','','muted');quota.setAttribute('role','status');
 const today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Shanghai'}).format(new Date());
 const personalUsed=()=>read().catchDay?.date===today()?read().catchDay.count:0;
 const setRemaining=count=>{quota.replaceChildren(element('span','今日次数'),element('strong','剩余 '+count+' 次'));};
 setRemaining(account.user?20:Math.max(0,20-personalUsed()));
 if(account.user)accountCall('/api/pool/status').then(({remaining})=>setRemaining(remaining)).catch(notify);
 const draw=button('打捞开瓶',async()=>{
  draw.disabled=true;result.replaceChildren();
  try{
   if(account.user){
    const {item,remaining}=await accountCall('/api/pool/catch',{mode:mode.value,tags:[mood.value]});
    setRemaining(remaining);
    if(item)await openCatch(item,result,()=>draw.click());
    else result.append(element('p','这会儿没捞到合适的瓶子。可以换一种匹配方式再试，次数没有扣。'));
    return;
   }
   if(personalUsed()>=20)return setRemaining(0);
   const blocked=new Set(read().demoReports||[]);
   const choices=demoBottles.filter(([id,,tags])=>!blocked.has(id)&&(mode.value!=='emotion'||tags.includes(mood.value)));
   const item=choices[Math.floor(Math.random()*choices.length)];
   if(!item){result.append(emptyState('没有找到符合这个情绪的瓶子，今天的剩余次数没变。'));return;}
   let delivered=false;
   const next=await update(s=>{
    if(s.catchDay?.date!==today())s.catchDay={date:today(),count:0};
    if(s.catchDay.count>=20)return;
    delivered=true;
    s.catchDay.count++;
    (s.catches??=[]).unshift({id:item[0],text:item[1],caughtAt:Date.now()});
    s.catches=s.catches.slice(0,250);
   });
   setRemaining(Math.max(0,20-next.catchDay.count));
   if(delivered)demoSalvage(item,result,()=>draw.click(),next.catches[0].caughtAt);
  }catch(error){result.append(element('p',error.message,'error'))}
  finally{draw.disabled=false;}
 },true);
 const heading=shell.querySelector('h2');
 shell.classList.add('salvage-shell');
 const tip=element('p','点击漂流瓶开始打捞','salvage-tip');
 add(shell,add(element('div',undefined,'salvage-head'),heading,quota),tip,mode,mood,draw);
 draw.classList.add('salvage-draw');
 mode.classList.add('salvage-mode');mood.classList.add('salvage-mood');
 add(app,shell,result);
}
function demoSalvage([id,text,tags],mount,next,caughtAt){
  const section=card('溪边漂来一只瓶子');add(section,catchTitle({author:'匿名知友',tags,text,time:caughtAt?'示例 · '+formatDate(caughtAt):'演示瓶 · 单人互动'}));
  if(!matchMedia('(prefers-reduced-motion:reduce)').matches)section.querySelector('.question').animate([{opacity:0},{opacity:1}],420);
  const state=read();const existing=state.deliveries.find(item=>item.id===id)||{};
 const demo=element('details');demo.append(element('summary','看看这只演示瓶的知乎回声'));
  const list=element('div',undefined,'grid');demo.append(list);
  const show=items=>items.forEach(e=>list.append(echoCard(e)));
  if(state.demoWalls?.[id]?.some(e=>e.url))show(state.demoWalls[id].filter(e=>e.url));
  else {const find=button('寻找相关回答',async()=>{
    find.disabled=true;find.textContent='正在寻找…';
    try{const r=await api('/api/echo',{text});if(!r.echoes.length)throw Error('暂时没找到合适的回答');
    await update(s=>{(s.demoWalls??={})[id]=r.echoes});find.remove();show(r.echoes)}
    catch(error){find.disabled=false;find.textContent='再找一次';notify(error)}
  });demo.append(find)}
  const send=button('送回声',()=>replyEditor(async({text:reply,anonymous,echo})=>{
   await update(state=>{
    let delivery=state.deliveries.find(item=>item.id===id);
    if(!delivery){delivery={id};state.deliveries.push(delivery);}
    delivery.anonymous=anonymous;
    if(echo){delivery.echo=echo;award(state,`gift:${id}`);}
    else{delivery.text=reply;award(state,`message:${id}`);}
   });
   mount.replaceChildren();demoSalvage([id,text,tags],mount,next,caughtAt);
  },{initial:existing.text||'',gifting:true}),true);
  const extras=element('div');
  if(existing.text)add(extras,uiRow('♡','我送出的回声',existing.text));
  if(existing.echo)add(extras,element('p','收到回赠 · 首次回赠 +1 分，可在下方更换。'),echoCard(existing.echo));
  const saved=Boolean(state.demoBookmarks?.includes(id));
  add(section,add(element('div',undefined,'salvage-action-tray'),send,button(saved?'取消收藏':'收藏',async()=>{
   await update(s=>{s.demoBookmarks=(s.demoBookmarks||[]).filter(key=>key!==id);if(!saved)s.demoBookmarks.push(id)});
   mount.replaceChildren();demoSalvage([id,text,tags],mount,next,caughtAt);
  }),button('跳过',()=>{mount.replaceChildren();next?.();}),button('举报',async()=>{
   if(!confirm('举报并从当前个人版的匹配里隐藏这只示例瓶？'))return;
   await update(s=>{s.demoReports=[...new Set([...(s.demoReports||[]),id])];});
   mount.replaceChildren();
  })));mount.append(section);
  const tray=section.querySelector('.salvage-action-tray');
  [...tray.children].forEach((action,index)=>{action.dataset.catchAction=['reply','save','skip','report'][index];});
  tray.children[1].setAttribute('aria-pressed',String(saved));
  catchMore(section,element('small','演示瓶没有在线收件人。'),demo,extras);
}
const themeSelect=document.querySelector('#theme');
function theme(){
 const selected=sessionStorage.getItem('theme')||'',hour=new Date().getHours();
 const before=document.body.classList.contains('night'),night=selected?selected==='night':hour<6||hour>=18;
 document.body.classList.toggle('night',night);
 themeSelect.value=selected;
 if(before!==night&&app.querySelector('.home-world')&&!document.querySelector('dialog[open]'))render();
}
themeSelect.onchange=()=>{sessionStorage.setItem('theme',themeSelect.value);theme();};
setInterval(theme,60000);theme();
function uiRow(icon,title,text){
 const marker=element('span',icon,'ui-row-icon');marker.setAttribute('aria-hidden','true');
 return add(element('div',undefined,'ui-row'),marker,add(element('div'),element('strong',title),element('small',text)));
}
function render(){
 document.querySelector('.wardrobe-popup[open]')?.close();
 generation++;runningWorld?.dispose();runningWorld=null;disposeMap?.();disposeMap=null;app.replaceChildren();
 let [,route,id]=(location.hash.slice(1)||'/').split('/');
 if(route==='sent'){
  route='drift';
  history.replaceState(null,'',id?'#/drift/'+id:'#/drift');
 }
 document.querySelector('#back').hidden=!route;
 document.body.dataset.page=(route==='wall'&&id)||route==='shared'?'echo-detail':route||'home';
 const views={directory:()=>{},hot:homeHot,map:mapPage,throw:throwPage,shelf:()=>shelf(id),salvage,chats:chatPage,outfits:outfitPage,account:()=>accountPage(id),
  desktop:()=>app.append(element('p','小刘正在为你打开网页…')),
  wall:()=>id?bottlePage(id,false):wallIndex(),shared:()=>sharedWall(id),drift:()=>id?bottlePage(id,true):chooseBottle('drift')};
 document.querySelectorAll('header nav a[href]').forEach(a=>{
  if(route&&a.hash==='#/'+route)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');
 });
 try{
  Promise.resolve((Object.hasOwn(views,route)?views[route]:home)()).catch(notify);
  companion(route);extras(route,id).catch(notify);
  mountReference(app,route,pages,id);
 }catch(error){notify(error)}
 window.scrollTo(0,0);
}
async function mapPage(){
 const panel=card('回声地图');
 app.append(panel);
 if(!demoActive()&&!account.user){
  add(panel,element('p','进入测试模拟账号即可体验回声长河世界地图和思绪关系网络图。'),button('用'+demoName+'查看',openDemo,true));
  return;
 }
 const fixture=demoActive();
 const [{mountEchoMap},stats]=await Promise.all([import('./echo-map.js'),
  fixture?{}:accountCall('/api/pool/resonance').catch(()=>({}))]);
 if(panel.isConnected)disposeMap=mountEchoMap(panel,read().bottles.filter(b=>!sealed(b)),{fixture,people:stats.people});
}
let mode
async function call(path,data){const headers=profileHeaders();if(data)return api(path,data,headers);let r=await fetch(path,{cache:'no-store',headers}),v=await r.json();if(!r.ok)throw Error(v.error||'读取失败');return v}
const outfits=[
 {name:'新芽',icon:'🌱',color:'#cce6d2'},
 {name:'森林',icon:'🌳',color:'#a6e2dc'},
 {name:'春花',icon:'🌼',color:'#ffe6a4'},
 {name:'暖灯',icon:'🏮',color:'#ffc5ab'},
 {name:'月夜',icon:'🌙',color:'#d9d3ff'}
];
const previousOutfitOrder=[0,2,3,4,1];
async function chat(key){
 const dlg=element('dialog'),list=element('div'),input=element('textarea'),path='/chat/'+key+'/messages'
 input.maxLength=500;input.placeholder='请勿填写联系方式等隐私信息'
 const show=rows=>{list.replaceChildren();for(const r of rows){add(list,element('p',r.body,'mine'));if(key==='demo')add(list,element('p','溪边旅人（模拟）· 谢谢你，我收到了。'))}list.scrollTop=list.scrollHeight}
 const send=button('发送',async()=>{if(!input.value.trim())return;send.disabled=true;try{show(await call(path,{text:input.value}));input.value=''}catch(e){alert(e.message)}finally{send.disabled=false}},true)
 add(dlg,button('关闭',()=>dlg.close()),element('h2',key==='support'?'和刘看山打招呼':'溪边旅人 · 模拟私聊'),element('small',key==='support'?'反馈会保存到服务端，运营可查看。':'没有真人收件人。'),list,input,send)
 const rows=await call(path);document.body.append(dlg);dlg.onclose=()=>dlg.remove();dlg.showModal();show(rows)
}
async function homeHot(){
 const hot=card('热榜');
 hot.classList.add('home-hot','full-hot');
 add(hot,element('p','想看有多少同款故事？点它塞进漂流瓶。'));
 const list=element('ul',undefined,'hot-list');
 list.id='homepage-hot-list';
 list.classList.add('is-expanded');
 const status=element('p','正在读取知乎热榜…','muted');
 status.setAttribute('role','status');
 add(hot,status,list);
 app.append(hot);
 try{
  const {items}=await call('/api/hot');
  if(!hot.isConnected)return;
  if(!items.length){status.textContent='暂时没有热榜话题。';return}
  status.remove();
  for(const topic of items){
   const row=element('li',undefined,'hotRow');
   const title=button(topic.title,()=>{
    history.pushState(null,'','#/throw');
    render();
    const input=app.querySelector('textarea');
    input.value=topic.title.slice(0,500);
    input.dispatchEvent(new Event('input'));
    input.focus();
    if(!account.user&&!demoActive())app.querySelector('.primary').click();
   });
   title.className='hot-title';
   title.title='把这个话题塞进漂流瓶';
   const content=add(element('div',undefined,'hot-content'),title);
   const summary=topic.summary?.trim().replace(/\s+/g,' ').match(/^.*?[。！？](?:[”’」』])?|^.+$/)?.[0];
   if(summary)content.append(element('p',summary,'hot-summary'));
   const side=element('div',undefined,'hot-side');
   if(topic.image){
    const img=element('img',undefined,'hot-thumb');
    img.src=topic.image;
    img.alt='';
    img.loading='lazy';
    img.referrerPolicy='no-referrer';
    img.onerror=()=>img.remove();
    side.append(img);
   }
   if(topic.url){
    const original=link('查看原文',topic.url);
    original.target='_blank';
    original.rel='noopener noreferrer';
    side.append(original);
   }
   list.append(add(row,content,side));
  }
 }catch(error){
  if(hot.isConnected){status.textContent=error.message;hot.append(button('重试',()=>{hot.remove();homeHot()}))}
 }
}
async function extras(route,id){
 const s=read(),lvl=levels.findLastIndex(([n])=>s.events.reduce((a,e)=>a+e.delta,0)>=n),saved=s.skinOrder===2?s.skin:previousOutfitOrder[s.skin],skin=Number.isInteger(saved)&&saved>=0&&saved<=lvl?saved:lvl
 document.body.style.setProperty('--skin',outfits[skin].color);
 const portrait=document.querySelector('#portrait');
 portrait.replaceChildren();
 if(account.user?.avatar){
  const image=element('img');image.src=account.user.avatar;image.alt='';
  image.onerror=()=>{portrait.textContent=account.user.name.slice(0,1)};
  portrait.append(image);
 }else portrait.textContent=account.user?.name?.slice(0,1)||outfits[skin].icon;
 portrait.title=account.user?.name||'个人主页';
 document.querySelector('#account-id').textContent=account.user?'知乎账号':mode.alias?'ID '+mode.alias:'';
 const modeControl=document.querySelector('#header-mode');
 const paintMode=()=>{
  const active=!demoActive()&&mode.enabled;
  modeControl.textContent=active?'联机版':'个人版';
  modeControl.disabled=demoActive();
  modeControl.title=demoActive()?'测试模拟账号使用独立演示数据':active?'切回个人版':'开启模拟联机，仅影响之后投放的瓶子';
  modeControl.setAttribute('aria-pressed',String(active));
 };
 paintMode();
 modeControl.onclick=async()=>{
  modeControl.disabled=true;
  try{
   mode=await call('/mode',{enabled:!mode.enabled});
   if(['shelf','wall'].includes(location.hash.split('/')[1]))render();
  }catch(error){notify(error)}finally{paintMode();}
 };
 if(!route){
  const stats=app.querySelector('.hero-stats');
  async function count(){
   if(!stats.isConnected)return;
   try{
    const v=await call('/stats');
    stats.textContent='全站累计 '+v.total_bottles+' 瓶　·　'+(demoActive()?'演示投过 '+s.bottles.length:'我投过 '+v.my_bottles)+' 瓶';
   }catch{stats.textContent='计数暂不可用'}
   if(stats.isConnected)setTimeout(count,2000);
  }
  count();
 }
 if(demoActive()){
  portrait.textContent='🌱';portrait.title=demoDisplayName();
  document.querySelector('#account-id').textContent=demoId;
  if(route!=='account')app.prepend(add(element('div',undefined,'demo-account-bar'),element('small',demoName+' · 演示数据'),link('个人主页','#/account')));
  return;
 }
 if(mode.enabled&&['shelf','wall'].includes(route)){
 const current=await call('/mode');if(!current.enabled||location.hash.split('/')[1]!==route)return
 const b=s.bottles.find(b=>(!id||id===b.id)&&current.shared.includes(b.id))
 if(b){const box=card('溪边旅人捞起了你的瓶子 · 模拟');add(box,element('small',b.text.slice(0,60)),element('p','送你一句话 · 今天辛苦了，我愿意听你慢慢说。'))
 if(b.echoes[0])add(box,element('p','模拟回赠 · '+story(b.echoes[0])))
 add(box,button(current.unlocked?'打开模拟私聊':'点亮这份回应，解锁私聊',async()=>{await call('/light',{id:b.id});render();await chat('demo')}));app.querySelector('.card')?.after(box)}
 }
}
wireVoice(document.body);
const rotateDevice=document.querySelector('#rotate-device');
const portraitTouch=matchMedia('(orientation: portrait) and (any-pointer: coarse)');
function syncOrientation(){
 if(portraitTouch.matches&&!rotateDevice.open)rotateDevice.showModal();
 else if(!portraitTouch.matches&&rotateDevice.open)rotateDevice.close();
}
rotateDevice.addEventListener('cancel',event=>event.preventDefault());
portraitTouch.addEventListener('change',syncOrientation);
syncOrientation();
boot();

