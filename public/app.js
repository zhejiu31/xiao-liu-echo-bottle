const app=document.querySelector('#app');
const storageKey='xiaoliu-codex-v1';
const levels=[[0,'溪边来客'],[100,'拾光伙伴'],[500,'提灯旅人'],[1500,'回声守护者'],[4000,'星河摆渡人']];
const requests=new Map();
let generation=0;
let account,record;
const desktopOrigins = new Set(['127.0.0.1','localhost']);
const desktopLocal = desktopOrigins.has(location.hostname) && location.protocol === 'http:';
const moodKey = 'pet-expression';
const currentMood = () => Math.max(0, Math.min(4, Math.trunc(Number(localStorage.getItem(moodKey) ?? sessionStorage.getItem(moodKey))) || 0));
const desktopStorageKey = () => 'xiaoliu-desktop-' + (account.user?.binding || 'guest');

async function desktopRequest(op, payload = {}){
 const key = localStorage.getItem(desktopStorageKey());
 const response = await fetch('/api/desktop-pet',{
  method:'POST',
  headers:{'Content-Type':'application/json'},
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
   if(item.action === 'throw'){
    await storeBottle({id:item.id,text:item.text,anonymous:true});
    location.replace('#/drift/'+item.id);
    runBottle(item.id);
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
function read(){return account.user?structuredClone(record.data):JSON.parse(localStorage.getItem(storageKey)||'{"bottles":[],"collections":[],"deliveries":[],"events":[]}')}
async function update(change){
 const save=async()=>{
  if(!account.user){let s=read();change(s);localStorage.setItem(storageKey,JSON.stringify(s));return s}
  const latest=await accountCall('/api/memory');change(latest.data);
  const saved=await accountCall('/api/memory',latest);record={rev:saved.rev,data:latest.data};return read();
 };
 return navigator.locks ? navigator.locks.request(storageKey,save) : save();
}
const place=()=>account.user?'知乎账号':'本机浏览器';
async function boot(){
 try{
  mode=await call("/mode");account=await accountCall('/api/account');
  if(account.user){
   record=await accountCall('/api/memory');
   setTimeout(()=>location.reload(),Math.max(1000,account.user.until-Date.now()));
   document.querySelector('#user').textContent='我的账号';
  }
  if(location.hash==='#/account/welcome'){history.replaceState(null,'','#/account');channel.postMessage('changed')}
  window.addEventListener('hashchange',render);
  window.addEventListener('storage',e=>{if(!account.user&&e.key===storageKey)render()});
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
  if(!account.ready)add(box,element('p','真实登录需要已部署的网站和登记完成的公网 HTTPS 回调地址。','muted'));
 }
 add(box,link('去我的瓶仓','#/shelf'));app.append(box);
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
const pages=[
 ['throw','投瓶子','写下此刻的心情','✎'],['drift','漂流中','继续寻找与点亮','≈'],['wall','回声墙','重读知友的经历','✦'],
 ['shelf','我的瓶仓','历史、收藏与成长','▤'],['salvage','打捞瓶子','送出回声或一句话','♡'],['account','账号与记忆','知乎登录与记录','◎']
];
function directory(){
 const layout=element('section',undefined,'directory');add(layout,element('h2','枝条书屋'));
 const tiles=element('nav',undefined,'tiles');tiles.setAttribute('aria-label','枝条书屋');
 for(const [route,title,desc,icon] of pages){
  const a=element('a',undefined,'tile');a.href='#/'+route;
  add(a,element('span',icon,'symbol'),add(element('div'),element('strong',title),element('small',desc)),element('span','›','arrow'));tiles.append(a);
 }add(layout,tiles);app.append(layout);
}
function chooseBottle(route){
 const drift=route==='drift';
 const bottles=read().bottles.filter(b=>drift?['processing','echoing','failed','empty'].includes(b.status):b.echoes.length);
 const box=card(drift?'继续漂流':'选一只瓶子看回声');
 if(!bottles.length)add(box,element('p',drift?'现在没有正在漂流的瓶子。':'还没有回声，先投一只瓶子吧。'),link('去投瓶','#/throw'));
 for(const b of bottles){const a=link(b.text.slice(0,48)+(b.text.length>48?'…':''),'#/'+route+'/'+b.id);a.className='bottleRow';box.append(a)}
 app.append(box);
}
function companion(route){
 const entry=pages.find(p=>p[0]===route);if(!entry||app.querySelector('.character,.voyage'))return;
 const img=character();if(!matchMedia('(prefers-reduced-motion:reduce)').matches)img.src=route==='salvage'?'/sway.gif':route==='account'?'/wave.gif':'/character.gif';
 const words={throw:'我听着，你慢慢写。',shelf:'你留在这里的心情，我陪你一起看。',wall:'看看哪一片，最像你的心情。',salvage:'今天想送出什么话？',drift:'我陪你等回声。',account:'在这里找回你的瓶子。'};
 app.prepend(add(element('aside',undefined,'companion'),img,add(element('div'),element('strong',entry[1]),element('small',words[route]))));
}

function award(state,key){if(!state.events.some(event=>event.key===key))state.events.push({key,delta:1,createdAt:Date.now()});}
function element(tag,text,className){const node=document.createElement(tag);if(text!==undefined)node.textContent=text;if(className)node.className=className;return node;}
function add(parent,...nodes){parent.append(...nodes);return parent;}
function button(text,action,primary=false){const node=element('button',text,primary?'primary':'');node.onclick=action;return node;}
function link(text,target){const node=element('a',text,'button');node.href=target;return node;}
function character(){const image=element('img',undefined,'character float');image.src=matchMedia('(prefers-reduced-motion:reduce)').matches?'/still.gif':'/character.gif';image.alt='刘看山';return image;}
function card(title){return add(element('section',undefined,'card'),element('h2',title));}
function notify(error){const node=element('p',error.message||String(error),'error');node.setAttribute('role','alert');app.prepend(node);}
async function api(endpoint,data){const response=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data),signal:AbortSignal.timeout(200000)});const result=await response.json();if(!response.ok)throw Error(result.error);return result;}
function glassBottle(className=''){
 const bottle=element('div',undefined,'glass-bottle '+className);
 bottle.setAttribute('aria-hidden','true');
 return add(bottle,element('span','✉','bottle-note'));
}
let runningWorld=null;
function mountWorld(host, options){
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
 runningWorld=mount;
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
 const meta=add(element('div',undefined,'hero-meta'),
  element('strong','正在读取投瓶数…','hero-stats'),
  element('small','溪水一直在，这里也一直在。'));
 const intro=element('div',undefined,'hero-copy');
 const send=link('投下我的心情','#/throw');
 send.classList.add('hero-primary');
 send.prepend(element('span','🌿','hero-leaf'));
 send.firstChild.setAttribute('aria-hidden','true');
 const find=link('打捞一只瓶子','#/salvage');
 find.classList.add('hero-secondary');
 find.prepend(glassBottle('hero-icon-bottle'));
 const invitation=add(element('div',undefined,'hero-invitation'),
  element('p','把说不出口的心事放进瓶子','hero-intro-line'),
  add(element('p',undefined,'hero-echo-line'),
   document.createTextNode('知乎里过去留下的想法、经历与声音，会顺着溪流漂到此刻的你面前'),
   element('br'),document.createTextNode('这些真实的声音，就是'),element('strong','「回声」')));
 add(intro,element('h1','今天的心情，交给小刘吧'),
  invitation,
  add(element('div',undefined,'actions hero-actions'),send,find));
 const landscape=element('div',undefined,'world-frame home-world');
 const pet=add(element('div',undefined,'island-view'),landscape);
 const speech=element('div',undefined,'pet-speech');
 speech.hidden=true;speech.setAttribute('role','status');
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
  hide=setTimeout(()=>speech.hidden=true,3500);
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
  const pick=button(icon+' '+label,()=>{
   setPetMood(i);
   island.motion(i===1?'wave':'nod',2000);speak(line);toggle.click();

  });
  pick.style.setProperty('--angle',i*72+'deg');
  pick.setAttribute('aria-pressed',String(i===emotion));wheel.append(pick);
 });
 landscape.tabIndex=0;landscape.setAttribute('role','button');landscape.setAttribute('aria-label','轻点刘看山互动');
 landscape.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();touch()}};
 landscape.onclick=()=>{if(!landscape.classList.contains('has-world'))touch()};
 const desktop = button('随时陪着你',()=>openDesktopPet(desktop));
 desktop.classList.add('desktop-pet-launch');
 add(pet,speech,add(element('div',undefined,'pet-tools'),toggle,button('对话',()=>islandChat(island)),desktop),wheel);
 add(hero,meta,intro,pet);app.append(hero);
 const island=mountWorld(landscape,{type:'home',onTalk:touch,speech,isAway:()=>away,initialMood:emotion});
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
  if(away)speech.hidden=true;
 }
 window.addEventListener('petlocation',showLocation,{signal:events.signal});
 showLocation();
 paintMood();
}
async function storeBottle({id,text,selectedTags=[],suggestedTags=[],version=0,anonymous}){
 await call('/bottle',{id,text});
 await update(state=>{
  if(state.bottles.some(bottle=>bottle.id===id))return;
  state.bottles.unshift({
   id,text,suggestedTags,selectedTags,tagPreference:selectedTags.length?'custom':'none',
   tagRequestVersion:version,anonymous,createdAt:Date.now(),status:'processing',echoes:[]
  });
 });
}
function throwPage(){
 const section=card('把心事放进树洞');
 const input=element('textarea');
 input.maxLength=600;
 input.placeholder='最近发生了什么，让你想来这里坐一会儿？';
 input.setAttribute('aria-label','心情');
 const defaultSelection=new Set();
 const chosenMatches=new Set();
 const customTags=new Set();
 let suggestions=[],matched=false,version=0,timer,request;
 const group=(label)=>{const box=element('fieldset',undefined,'tag-group');box.append(element('legend',label));return box};
 const defaults=group('默认情绪标签');
 const matches=group('AI 匹配标签');
 const matchList=element('div',undefined,'tags');
 add(matches,element('p','平台根据你的文字猜了几个标签，可以改、删，也可以都不要'),matchList);
 matches.hidden=true;
 function option(label,selection){
  const pick=button(label,()=>{
   if(selection.has(label))selection.delete(label);else selection.add(label);
   pick.setAttribute('aria-pressed',String(selection.has(label)));

  });
  pick.setAttribute('aria-pressed',String(selection.has(label)));
  return pick;
 }
 function showMatches(){
  matchList.replaceChildren();
  matches.hidden=!matched;
  defaults.hidden=matched;
  for(const tag of suggestions){
   const remove=button('×',()=>{
    chosenMatches.delete(tag);
    suggestions=suggestions.filter(value=>value!==tag);
    showMatches();
   });
   remove.setAttribute('aria-label','删除推荐标签 '+tag);
   matchList.append(add(element('span',undefined,'tag-chip'),option(tag,chosenMatches),remove));
  }
 }
 function rematch(){
  clearTimeout(timer);
  request?.abort();
  const current=++version,text=input.value.trim();
  suggestions=[];
  matched=false;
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
    suggestions=result.tags.slice(0,6);
    matched=suggestions.length>0;
    showMatches();
   }catch{}
  },320);
 }
 input.oninput=rematch;
 const defaultList=element('div',undefined,'tags');
 for(const tag of ['焦虑','委屈','孤独','内耗','迷茫','想家','其他'])defaultList.append(option(tag,defaultSelection));
 defaults.append(defaultList);
 const customBox=group('自定义标签');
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
 const anonymous=element('input');
 anonymous.type='checkbox';
 anonymous.checked=true;
 const submit=button('投出瓶子',async()=>{
  const text=input.value.trim();
  if(text.length<2){input.focus();return notify(Error('先写下至少两个字吧。'))}
  const selectedTags=[...new Set([...(matched?chosenMatches:defaultSelection),...customTags])];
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
   await storeBottle({id,text,selectedTags,suggestedTags,version,anonymous:anonymous.checked});
   location.hash='/drift/'+id;
   runBottle(id);
  }catch(error){submit.disabled=false;notify(error)}
 },true);
 add(section,
  element('p','你写下此刻的心情，投出瓶子后，瓶子在社区里漂流，沿途收集这些真实的回声碎片，最终在回声墙上，你会看见同一种心情被多少人、用多少种方式接住。'),
  input,defaults,matches,customBox,
  element('p','标签只用于匹配回声，可以一个都不选。页面不会向他人展示你的隐私信息。推荐标签和检索会处理你写下的文字，请勿填写敏感信息。','muted'),
  add(element('label'),anonymous,document.createTextNode(' 匿名署名 · 单人模式不会显示身份')),submit);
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
  const bottle=read().bottles.find(item=>item.id===id);if(!bottle)return;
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
const heat=e=>e.heat?'赞同热度 · '+e.heat:'赞同热度 · 暂无数据';
const story=e=>/答主|该作者|该用户|你/.test(e.text)?e.evidence||'点开来处，读一读原文。':e.text;
function echoCard(e,{wall=false}={}){
 let flight;
 function fly(){
  if(!wall||!saved||matchMedia('(prefers-reduced-motion:reduce)').matches)return;
  flight?.remove();
  flight=element('span',undefined,'echo-firefly');
  flight.setAttribute('aria-hidden','true');
  flight.addEventListener('animationend',()=>flight?.remove(),{once:true});
  section.append(flight);
 }
 let saved=read().collections.some(item=>item.id===e.id);
 const section=element('section',undefined,'card echo');
 section.classList.toggle('wall-favorite',wall&&saved);
 const badge=element('strong',e.attitude,'tone t'+Object.keys(meanings).indexOf(e.attitude));
 const marked=element('small',saved?'★ 已收藏':'知友的回声');
 add(section,add(element('div',undefined,'row'),badge,marked),element('p',story(e)),element('small',e.title,'topic'),element('strong',heat(e),'heat'));
 const d=element('details');add(d,element('summary','看看这片回声的来处'));
 if(e.note)add(d,element('p','和你同频 · '+e.note));
 add(d,element('p',e.attitude+' · '+(meanings[e.attitude]||'暂未归类')),element('p','后来怎样了 · '+(e.outcome||'这段资料里没有明确的后续。')),element('p',e.title));
 if(e.evidence)add(d,element('blockquote',e.evidence));
 add(d,element('small','检索于 '+new Date(e.fetchedAt).toLocaleDateString()+' · 转述与节选请以原文为准。'));
 const source=link('查看知乎原回答',e.url);source.target='_blank';source.rel='noopener noreferrer';add(d,source);
 const save=button(saved?'已收藏 · 取消':'收藏这片回声',async()=>{
  save.disabled=true;
  try{
   const next=await update(state=>{
    const already=state.collections.some(item=>item.id===e.id);
    state.collections=state.collections.filter(item=>item.id!==e.id);
    if(!already)state.collections.push(e);
   });
   saved=next.collections.some(item=>item.id===e.id);
   marked.textContent=saved?'★ 已收藏':'知友的回声';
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
 add(section,d,save);
 return section;
}
const pause=ms=>new Promise(r=>setTimeout(r,ms));
async function collect(id,n){
 await update(s=>{const b=s.bottles.find(x=>x.id===id);if(!b||b.status!=='echoing')return;
 for(let i=b.cursor;i<n;i++)award(s,'collect:'+id+':'+b.echoes[i].id);
 b.cursor=Math.max(n,b.cursor);if(n===b.echoes.length)b.status=n>=4?'lit':'partial';
 });
}
async function voyage(id){
 const token=generation;
 const active=()=>generation===token&&['#/drift/'+id,'#/wall/'+id].includes(location.hash);
 const get=()=>read().bottles.find(x=>x.id===id),quiet=matchMedia('(prefers-reduced-motion:reduce)').matches;
 const panel=element('section',undefined,'voyage');
 const scene=element('div',undefined,'world-frame river-world');
 const bubble=element('div',undefined,'bubble'),preview=element('div',undefined,'pass'),dots=element('div',undefined,'lights');
 let line=0;
 function say(t){const l=++line;bubble.textContent='';bubble.setAttribute('aria-label',t);if(quiet){bubble.textContent=t;return}
 bubble.animate([{transform:'scale(.95)'},{transform:'scale(1.02)'},{transform:'none'}],350);
 (async()=>{for(let c of t){if(l!==line||!active())return;bubble.textContent+=c;await pause(25)}})()}
 const wall=()=>{if(active()){if(location.hash==='#/wall/'+id)render();else location.replace('#/wall/'+id)}};
 const skip=button('直接看回声',async()=>{await collect(id,get().echoes.length);wall()});skip.hidden=true;
 const waiting=element('div',undefined,'galaxy-wait');
 waiting.hidden=!requests.has(id);
 waiting.dataset.bottle=id;
 waiting.setAttribute('role','status');
 const orbit=element('span',undefined,'galaxy-orbit');
 orbit.setAttribute('aria-hidden','true');
 add(waiting,orbit,element('span','小刘正在为你在银河里奔跑，请稍等一下哦'));
 add(panel,waiting,add(element('details'),element('summary','你写下的话'),question(get())),bubble,scene,dots,preview,add(element('div',undefined,'actions'),link('先回瓶仓','#/shelf'),skip));app.append(panel);
 const river=mountWorld(scene,{type:'river'});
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
  const e=greeting.incoming?.[shown.size];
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
 const count=b.echoes.length;skip.hidden=false;
 for(let i=b.cursor;i<count;i++){
 if(!active())return;
 const e=b.echoes[i],k=i===0?0:i===count-1?2:1;
 if(shown.has(e.id)){await collect(id,i+1);continue}
 river.found(i);
 if(i===b.cursor||i===1||i===count-1)say(b.lines?.[k]||['你看，也有人把这件事说出来过。','我陪你看看，不同的人怎么接住这份心情。','你看，瓶子慢慢亮起来了。'][k]);
 preview.replaceChildren(element('small',e.title,'topic'),element('strong',e.attitude+' · '+heat(e)),element('p',story(e)));
 if(!quiet)preview.animate([{opacity:0,transform:'translateX(34px)'},{opacity:1,transform:'none',offset:.18},{opacity:1,offset:.88},{opacity:0,transform:'translateX(-24px)'}],2000);
 await pause(quiet?100:850);if(!active())return;
 await collect(id,i+1);if(!active())return;
 dots.textContent='✦ '.repeat(i+1)+'◇ '.repeat(count-i-1)+'  +1';
 await pause(quiet?150:1150);
 }
 if(!active())return;preview.textContent='带回 '+count+' 片回声';say(b.lines?.[3]||'我把瓶子还给你，喜欢哪片就留下哪片。');
 await pause(quiet?300:2350);wall();
}
function question(b){
 const q=element('p',b.text,'question');q.style.whiteSpace='pre-wrap';q.style.overflowWrap='anywhere';return q;
}
function bottlePage(id,drift){
 const b=read().bottles.find(i=>i.id===id);
 if(!b){app.append(card('这只瓶子已经离开了'));return}
 if(requests.has(id)||b.status==='echoing'){voyage(id).catch(notify);return}
 if(!b.echoes.length){
 const box=card(b.error||b.warning||(b.status==='processing'?'上次寻找已暂停':'这次没找到有依据的回声'));
 add(box,question(b),character(),element('p','你的心情还在瓶仓。我可以陪你再找一次。'),button('继续寻找回声',()=>{runBottle(id);render()},true),link('再投一只','#/throw'));app.append(box);return}
 const top=card('你写下的话'),meter=element('progress');meter.max=b.queries?Math.max(10,b.queries.length*10):10;meter.value=b.sample??b.echoes.length;meter.setAttribute('aria-label','同话题样本热度');
 add(top,question(b),element('small',tagLine(b)),add(element('div',undefined,'wall-speech'),add(element('div',undefined,'echo-speech-bubble'),element('strong','刘看山'),element('p',b.speech))),element('h2','此刻社区同频热度'),meter,element('small','按最近一次检索中不同回答占请求条数的比例估算，不代表社区总量。'+(b.sample==null?'旧瓶仅按保存的片段估算。':'')),element('p','带回 '+b.echoes.length+' 片回声 · '+(b.echoes.length>=4?'瓶子已点亮':'还没集齐四片')),element('small','单片热度按检索时赞同量分档：百赞起为中赞，千赞起为高赞。'));
 if(b.queries){const d=element('details');add(d,element('summary','最近搜了 '+b.queries.length+' 组词 · 去重 '+b.sample+' 条 · 细读 '+b.reviewed+' 条摘要'),...b.queries.map(q=>element('p',q)));top.append(d)}
 if(b.warning)top.append(element('p',b.warning));
 if(!b.queries||b.echoes.length<6)top.append(button(!b.queries?'按原话重新寻找（保留旧版）':b.echoes.length<4?'按原问题补搜到四片':'再找不同的回声',()=>{runBottle(id);render()},true));
 if(b.echoes.some(e=>!('heat' in e)))add(top,button('更新旧回声',async ev=>{const btn=ev.currentTarget;btn.disabled=true;btn.textContent='正在核对原回答…';try{
 const r=await api('/api/echo',{text:b.text,tags:b.selectedTags});let n=0;
 await update(s=>{const bottle=s.bottles.find(i=>i.id===id);if(!bottle)return;
 for(const e of bottle.echoes){const fresh=r.echoes.find(f=>f.url===e.url);if(!fresh)continue;n++;Object.assign(e,fresh);for(const x of [...s.collections,...s.deliveries.map(d=>d.echo)])if(x?.url===e.url)Object.assign(x,fresh)}});
 if(top.isConnected){render();app.prepend(element('p','已匹配 '+n+' 片，未匹配的保留原记录。'))}
 }catch(error){notify(error)}finally{btn.disabled=false;btn.textContent='更新旧回声'}}));
 if(b.archive){const history=element('details');add(history,element('summary','旧版回声 · '+b.archive.length+' 片，积分与收藏保留'),...b.archive.map(e=>echoCard(e,{wall:true})));top.append(history)}const grid=element('div',undefined,'grid');b.echoes.forEach(e=>grid.append(echoCard(e,{wall:true})));
 add(app,top,grid,add(element('div',undefined,'actions'),link('回到瓶仓','#/shelf'),link('回赠一片回声','#/salvage'),link('再投一只','#/throw')));
}

function shelf(){
 const state=read();
 const score=state.events.reduce((sum,event)=>sum+event.delta,0);
 const index=levels.findLastIndex(([threshold])=>score>=threshold);
 const top=element('section',undefined,'card');
 const heading=add(element('div',undefined,'shelf-heading'),element('h2','我的瓶仓'),
  add(element('div',undefined,'shelf-actions'),link('私聊','#/chats'),link('试用装扮','#/outfits')));
 add(top,heading,element('p','Lv.'+(index+1)+' '+levels[index][1]+' · 成长积分 '+score));
 if(index<4){
  const progress=element('progress');progress.max=levels[index+1][0]-levels[index][0];progress.value=score-levels[index][0];
  add(top,progress,element('p','距离下一级还差 '+(levels[index+1][0]-score)+' 分'));
 }
 add(top,element('small','已解锁装饰 '+outfits.slice(0,index+1).map(outfit=>outfit.icon).join(' ')));
 add(app,top,element('h2','我留下的漂流瓶'));
 if(!state.bottles.length)app.append(add(card('瓶架还是空的'),link('写下第一份心情','#/throw')));
 const history=element('div',undefined,'shelf-history');
 for(const bottle of state.bottles){
  const row=element('article',undefined,'card history-bottle');
  const time=element('time',new Date(bottle.createdAt).toLocaleString());
  const tones=[...new Set(bottle.echoes.map(item=>item.attitude).filter(Boolean))];
  const timestamp=add(element('div',undefined,'history-date'),time);
  for(const tone of tones)timestamp.append(element('span',tone,'history-tone'));
  const status={lit:'已点亮',partial:'已有回声',echoing:'继续点亮',failed:'等待重试',empty:'暂未找到',processing:'沉睡中'}[bottle.status]||'等待中';
  const deleteBottle=button('删除这只瓶子',async()=>{
   if(!confirm('删除这只瓶子和其中的心情记录？已获得的成长积分会保留。'))return;
   await update(state=>{state.bottles=state.bottles.filter(item=>item.id!==bottle.id)});
   render();
  });
  add(row,timestamp,question(bottle),add(element('div',undefined,'history-controls'),
   element('small',tagLine(bottle)+' · '+status),link('打开瓶子','#/wall/'+bottle.id),deleteBottle));
  history.append(row);
 }
 add(app,history,element('h2','收藏的回声'));
 const grid=element('div',undefined,'grid');
 state.collections.forEach(e=>grid.append(echoCard(e)));
 app.append(grid);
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
function outfitPage(){
 const state=read();
 const score=state.events.reduce((sum,event)=>sum+event.delta,0);
 const level=levels.findLastIndex(([threshold])=>score>=threshold);
 const saved=state.skinOrder===2?state.skin:previousOutfitOrder[state.skin];
 const selected=Number.isInteger(saved)&&saved>=0&&saved<=level?saved:level;
 const wardrobe=card('试用装扮');
 const stage=element('div',undefined,'world-frame fitting');
 const choices=element('div',undefined,'actions');
 const stateLabel=element('p');stateLabel.setAttribute('role','status');
 let preview=selected,world;
 const apply=button('使用装扮',async()=>{
  const chosen=preview;
  await update(record=>{
   if(record.events.reduce((n,e)=>n+e.delta,0)<levels[chosen][0])return;
   record.skin=chosen;record.skinOrder=2;
  });
  render();
 },true);
 function show(index){
  preview=index;world?.dispose();stage.replaceChildren();
  world=mountWorld(stage,{type:'home',skin:index});
  stateLabel.textContent=outfits[index].name+' · '+(selected===index?'正在使用':index>level?'仅供试用，'+levels[index][0]+' 分解锁':'已解锁');
  apply.disabled=index>level||selected===index;
  [...choices.children].forEach((pick,i)=>pick.setAttribute('aria-pressed',String(index===i)));
 }
 outfits.forEach(({icon,name},i)=>choices.append(button(icon+' '+name,()=>show(i))));
 add(wardrobe,link('返回瓶仓','#/shelf'),choices,stage,stateLabel,apply);
 app.append(wardrobe);show(selected);
}
function salvage(){
  const examples=[['demo-home','刚来陌生城市，总想念家里的一顿晚饭。'],['demo-exam','考试结束了，还是忍不住反复想有没有答错。'],['demo-work','投出的简历没有回应，想找个地方歇一会儿。']];
  let index=Number(sessionStorage.getItem('salvage-index')||0)%examples.length;
  const [id,text]=examples[index];const section=card('溪边漂来一只瓶子');add(section,element('small','演示瓶 · 单人互动'),element('p',text));
  const state=read();const existing=state.deliveries.find(item=>item.id===id)||{};
  const demo=element('details');demo.append(element('summary','看看这只演示瓶的知乎回声'));section.append(demo);
  const list=element('div',undefined,'grid');demo.append(list);
  const show=items=>items.forEach(e=>list.append(echoCard(e)));
  if(state.demoWalls?.[id])show(state.demoWalls[id]);
  else {const find=button('寻找相关回答',async()=>{
    find.disabled=true;find.textContent='正在寻找…';
    try{const r=await api('/api/echo',{text});if(!r.echoes.length)throw Error('暂时没找到合适的回答');
    await update(s=>{(s.demoWalls??={})[id]=r.echoes});find.remove();show(r.echoes)}
    catch(error){find.disabled=false;find.textContent='再找一次';notify(error)}
  });demo.append(find)}
  const message=element('textarea');message.maxLength=500;message.value=existing.text||'';message.placeholder='写一句自己的话……';message.setAttribute('aria-label','送给这只瓶子的话');
  const save=button('送出这句话',async()=>{if(message.value.trim().length<2)return notify(Error('请写下至少两个字。'));try{await update(state=>{let delivery=state.deliveries.find(item=>item.id===id);if(!delivery){delivery={id};state.deliveries.push(delivery);}delivery.text=message.value.trim();award(state,`message:${id}`);});render();}catch(error){notify(error);}},true);
  add(section,message,save,element('p',existing.text?'这只演示瓶已收到你的话，已保存在'+place()+'。':'首次向这只瓶子写一句话，成长积分 +1。','muted'));
  if(existing.echo)add(section,element('p','收到回赠 · 首次回赠 +1 分，可在下方更换。'),echoCard(existing.echo));
  add(section,element('h2','也可以送一片收藏回声'));
  for(const echo of state.collections)add(section,button(story(echo).slice(0,35)+'…',async()=>{await update(state=>{let delivery=state.deliveries.find(item=>item.id===id);if(!delivery){delivery={id};state.deliveries.push(delivery);}delivery.echo=echo;award(state,`gift:${id}`);});render();}));
  if(!state.collections.length)add(section,element('p','收藏一片回声之后，就可以把它送出去。'));
  add(section,button('再捞一只',()=>{sessionStorage.setItem('salvage-index',String((index+1+Math.floor(Math.random()*(examples.length-1)))%examples.length));render();}),element('small','演示瓶没有在线收件人。真人点亮与私信将在账号联机后开放。'));app.append(section);
}
function theme(){const selected=sessionStorage.getItem('theme');const hour=new Date().getHours();const before=document.body.classList.contains('night');const isNight=selected?selected==='night':hour<6||hour>=18;document.body.classList.toggle('night',isNight);if(before!==isNight&&app.querySelector('.home-world')&&!document.querySelector('dialog[open]'))render();}
document.querySelector('#theme').onclick=()=>{sessionStorage.setItem('theme',document.body.classList.contains('night')?'day':'night');theme();};
document.querySelector('#auto').onclick=()=>{sessionStorage.removeItem('theme');theme();};
setInterval(theme,60000);theme();
function render(){generation++;runningWorld?.dispose();runningWorld=null;app.replaceChildren();const [,route,id]=(location.hash.slice(1)||'/').split('/');try{document.querySelector('#back').hidden=!route;if(route==='desktop'){app.append(element('p','小刘正在为你打开网页…'))}else if(route==='chats')chatPage().catch(notify);else if(route==='outfits')outfitPage();else if(route==='account')accountPage(id);else if(!id&&['wall','drift'].includes(route))chooseBottle(route);else if(route==='throw')throwPage();else if(route==='drift'||route==='wall')bottlePage(id,route==='drift');else if(route==='shelf')shelf();else if(route==='salvage')salvage();else {home();directory()}companion(route);extras(route,id).catch(notify);if(route){const back=link('返回主页','#/');back.classList.add('footHome');app.append(back)}}catch(error){notify(error);}window.scrollTo(0,0);}
let mode
async function call(path,data){if(data)return api(path,data);let r=await fetch(path,{cache:'no-store'}),v=await r.json();if(!r.ok)throw Error(v.error||'读取失败');return v}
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
 const hot=card('知乎热榜');
 hot.classList.add('home-hot');
 add(hot,element('p','想看有多少同款故事？点它塞进漂流瓶。'));
 const list=element('ul',undefined,'hot-list');
 list.id='homepage-hot-list';
 const toggle=button('展开全部热榜',()=>{
  const open=list.classList.toggle('is-expanded');
  toggle.textContent=open?'收起热榜':'展开全部热榜';
  toggle.setAttribute('aria-expanded',String(open));
 });
 toggle.className='hot-toggle';
 toggle.setAttribute('aria-controls',list.id);
 toggle.setAttribute('aria-expanded','false');
 toggle.hidden=true;
 const status=element('p','正在读取知乎热榜…','muted');
 status.setAttribute('role','status');
 add(hot,status,list,toggle);
 app.append(hot);
 try{
  const {items}=await call('/api/hot');
  if(!hot.isConnected)return;
  if(!items.length){status.textContent='暂时没有热榜话题。';return}
  status.remove();
  for(const topic of items.slice(0,8)){
   const row=element('li',undefined,'hotRow');
   const title=button(topic.title,()=>{
    history.pushState(null,'','#/throw');
    render();
    app.querySelector('textarea').value=topic.title.slice(0,600);
    app.querySelector('.primary').click();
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
  toggle.hidden=list.children.length<=3;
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
 document.querySelector('#user').textContent=account.user?.name||'个人主页';
 document.querySelector('#account-id').textContent=account.user?'知乎账号':mode.alias?'ID '+mode.alias:'';
 if(['','account','throw','shelf'].includes(route)){
 const bar=element('div',undefined,'actions'),toggle=button(mode.enabled?'模拟联机已开 · 关闭':'个人版 · 开启模拟联机',async()=>{toggle.disabled=true;try{mode=await call('/mode',{enabled:!mode.enabled});if(route==='throw')toggle.textContent=mode.enabled?'模拟联机已开 · 关闭':'个人版 · 开启模拟联机';else render()}finally{toggle.disabled=false}})
 if(!route)bar.classList.add('home-mode');
 add(bar,element('small','仅开启后新投的瓶子参与模拟'),toggle);app.prepend(bar)
 }
 if(!route){
 const stats=app.querySelector('.hero-stats');
 async function count(){if(!stats.isConnected)return;try{let v=await call('/stats');stats.textContent='全站累计 '+v.total_bottles+' 瓶　·　我投过 '+v.my_bottles+' 瓶'}catch{stats.textContent='计数暂不可用'}setTimeout(count,2000)}count()
 await homeHot();
 }
 if(mode.enabled&&['shelf','wall'].includes(route)){
 const current=await call('/mode');if(!current.enabled||location.hash.split('/')[1]!==route)return
 const b=s.bottles.find(b=>(!id||id===b.id)&&current.shared.includes(b.id))
 if(b){const box=card('溪边旅人捞起了你的瓶子 · 模拟');add(box,element('small',b.text.slice(0,60)),element('p','送你一句话 · 今天辛苦了，我愿意听你慢慢说。'))
 if(b.echoes[0])add(box,element('p','模拟回赠 · '+story(b.echoes[0])))
 add(box,button(current.unlocked?'打开模拟私聊':'点亮这份回应，解锁私聊',async()=>{await call('/light',{id:b.id});render();await chat('demo')}));app.querySelector('.card')?.after(box)}
 }
}
document.querySelector('#back').onclick=()=>window.scrollTo(0,0);boot();

