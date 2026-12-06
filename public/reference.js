const artwork = {
  home: { id:'01', label:'首页', headerRows:106 },
  directory: { id:'02', label:'目录', headerRows:122 },
  throw: { id:'03', label:'投瓶子', headerRows:0 },
  drift: { id:'04', label:'漂流中', headerRows:0 },
  salvage: { id:'05', label:'打捞瓶子', headerRows:0 },
};

function element(tag, text, className) {
  const node=document.createElement(tag);
  if(text)node.textContent=text;
  if(className)node.className=className;
  return node;
}

function place(node, [left, top, width, height]) {
  Object.assign(node.style, {left:left+'%', top:top+'%', width:width+'%', height:height+'%'});
  return node;
}

function link(label, route, className) {
  const anchor=element('a',label,className);
  anchor.href='#/'+route;
  return anchor;
}

function restoreBackground(stage,rectangle,kind){
  const [left,top,width,height]=rectangle;
  const patch=element('span',null,'reference-art-repair');
  if(kind)patch.dataset.repair=kind;
  patch.setAttribute('aria-hidden','true');
  patch.style.backgroundSize=10000/width+'% '+10000/height+'%';
  patch.style.backgroundPosition=100*left/(100-width)+'% '+100*top/(100-height)+'%';
  stage.append(place(patch,rectangle));
}

function homeAction(stage,label,route,rectangle){
  const button=link('',route,'reference-hotspot reference-main-action');
  button.dataset.action=route;
  button.setAttribute('aria-label',label);
  const icon=element('span',null,'reference-action-icon');
  icon.setAttribute('aria-hidden','true');
  button.append(icon,element('span',label));
  stage.append(place(button,rectangle));
}

function canvasAction(label,action){
  const control=element('button',label,'reference-hotspot reference-overlay-action');
  control.type='button';control.onclick=action;
  return control;
}

function editorDialog(label,...contents){
  const dialog=element('dialog',null,'reference-editor-dialog');
  const title=element('h2',label);
  dialog.setAttribute('aria-label',label);
  const close=element('button','完成');close.type='button';close.onclick=()=>dialog.close();
  dialog.append(title,...contents,close);
  return dialog;
}

export function mountReplyReference(dialog){
  const field=dialog.querySelector('textarea');
  const count=dialog.querySelector('.char-count');
  const anonymous=dialog.querySelector('label');
  const error=dialog.querySelector('.error');
  const gift=dialog.querySelector(':scope > button');
  const [cancel,submit]=dialog.querySelectorAll('.gallery-controls button');
  const stage=element('div',null,'reference-stage reference-reply-stage');
  const image=element('img',null,'reference-image');image.src='/reference-ui/p-06.png';
  image.alt='';image.width=2048;image.height=1152;
  stage.append(image);
  restoreBackground(stage,[63.4,51.2,5.95,4.15],'reply');
  const editLayer=element('span',null,'reference-art-repair');
  editLayer.dataset.repair='reply';
  Object.assign(editLayer.style,{backgroundSize:'248% 500%',backgroundPosition:'50% 42.5%'});
  place(editLayer,[30.1,34,40.3,20]);
  editLayer.setAttribute('aria-hidden','true');
  field.removeAttribute('placeholder');
  const paint=()=>{editLayer.hidden=!field.value;};
  field.addEventListener('input',paint);
  paint();
  anonymous.classList.add('reference-reply-anonymous');
  const switchVisual=element('span',null,'reference-reply-switch');
  switchVisual.setAttribute('aria-hidden','true');
  anonymous.append(switchVisual);
  cancel.classList.add('reference-hotspot','reference-overlay-action');
  submit.classList.add('reference-hotspot','reference-overlay-action');
  stage.append(element('h2','写下你的回声','reference-screen-reader'),editLayer,
    place(field,[31.7,34.6,37.35,16.2]),place(count,[61.7,51.2,7.8,4]),
    place(anonymous,[57.6,59.1,12.6,7.25]),place(error,[39.6,66.5,28.5,4.9]),
    place(cancel,[31.75,71.8,17.2,9.3]),place(submit,[51.1,71.8,17.3,9.3]));
  if(gift){
    gift.classList.add('reference-reply-gift');
    stage.append(place(gift,[35.85,59.15,19.2,7.15]));
  }
  if(!(window.SpeechRecognition||window.webkitSpeechRecognition)){
    const mic=canvasAction('语音输入',()=>{error.textContent='当前浏览器暂不支持语音输入，可以直接打字。';});
    mic.classList.add('reference-reply-mic');
    stage.append(place(mic,[29.8,58.2,4.9,8.5]));
  }
  dialog.classList.add('reference-reply-dialog');
  dialog.setAttribute('aria-label','写下你的回声');
  dialog.replaceChildren(stage);
}

function mountThrow(stage,sheet){
  const input=sheet.querySelector('textarea');
  const count=sheet.querySelector('.char-count');
  const identity=sheet.querySelector('.throw-identity');
  const defaults=sheet.querySelector('.throw-defaults');
  const share=sheet.querySelector('.share-toggle');
  const submit=sheet.querySelector('.throw-submit');
  const schedule=sheet.querySelector('.schedule-control');
  schedule.open=true;
  const scheduleDialog=editorDialog('设置漂流时间',schedule);
  const tagsDialog=editorDialog('自定义标签',sheet.querySelector('.throw-custom'));
  tagsDialog.classList.add('throw-custom-dialog');
  const openSchedule=canvasAction('设置漂流时间',()=>scheduleDialog.showModal());
  const field=element('div',null,'reference-throw-field');
  input.removeAttribute('placeholder');
  function paintField(){field.toggleAttribute('data-typed',Boolean(input.value));}
  input.addEventListener('input',paintField);
  paintField();
  field.append(input);
  const [anonymous,named]=identity.querySelectorAll('input[name=bottle-identity]');
  let availability, drag, suppressClick=false;
  function setAnonymous(value){
    (value?anonymous:named).click();
  }
  const switchButton=canvasAction('切换匿名或实名投递',event=>{
    if(suppressClick&&event.detail!==0){suppressClick=false;return;}
    if(availability){availability.showModal();return;}
    setAnonymous(!anonymous.checked);
  });
  switchButton.classList.add('reference-identity-switch');
  switchButton.setAttribute('role','switch');
  if(identity.disabled){
    availability=editorDialog('投递署名',
      element('p','个人版使用匿名投递。登录知乎或进入测试模拟账号后，可以切换投递署名。'),
      link('去个人主页','account','button'));
    switchButton.title='个人版使用匿名投递，点击查看实名切换方式';
    switchButton.setAttribute('aria-haspopup','dialog');
  }else{
    const ratio=event=>{
      const box=switchButton.getBoundingClientRect();
      return Math.max(0,Math.min(1,(event.clientX-box.left)/box.width));
    };
    switchButton.onpointerdown=event=>{
      if(event.button!==0)return;
      suppressClick=false;
      drag={id:event.pointerId,x:event.clientX};
      switchButton.setPointerCapture(event.pointerId);
    };
    switchButton.onpointermove=event=>{
      if(drag?.id!==event.pointerId||(!drag.moved&&Math.abs(event.clientX-drag.x)<3))return;
      drag.moved=true;
      switchButton.dataset.dragging='';
      switchButton.style.setProperty('--drag-thumb',(4+ratio(event)*44)+'%');
    };
    function endDrag(){
      drag=undefined;
      delete switchButton.dataset.dragging;
      switchButton.style.removeProperty('--drag-thumb');
    }
    switchButton.onpointerup=event=>{
      if(drag?.id!==event.pointerId)return;
      if(drag.moved){suppressClick=true;setAnonymous(ratio(event)>=.5);}
      endDrag();
    };
    switchButton.onpointercancel=endDrag;
    switchButton.onlostpointercapture=endDrag;
  }
  const syncIdentity=()=>{
    switchButton.setAttribute('aria-checked',String(anonymous.checked));
  };
  identity.addEventListener('change',syncIdentity);
  identity.hidden=true;
  syncIdentity();
  sheet.classList.add('reference-throw-sheet');
  submit.classList.add('reference-hotspot','reference-overlay-action');
  stage.append(sheet);
  sheet.replaceChildren(element('h1','投瓶子','reference-screen-reader'),
    place(link('返回主页','','reference-hotspot reference-overlay-action'),[3,3,6,10]),
    place(field,[39.8,17.5,41.1,25.8]),place(count,[73.8,46.2,7.9,5.6]),
    identity,place(switchButton,[55.85,47.65,4.31,4.1]),place(share,[61.56,46.2,12.04,5.6]),
    place(defaults,[37.69,57.44,44.55,4.03]),
    place(openSchedule,[53.86,67.15,19.85,8.6]),
    place(submit,[33.3,80.7,33.1,12.4]),scheduleDialog,tagsDialog);
  if(availability)sheet.append(availability);
}

function mountDrift(stage,view,voyage){
  if(voyage)restoreBackground(stage,[81.4,24.65,12.75,41.3],'drift-status');
  stage.append(view);
  view.classList.add('reference-drift-view');
  if(!voyage){
    view.classList.add('reference-drift-index');
    place(view,[75.5,24,21.2,46]);
    const wall=link('直接看回声','wall','reference-hotspot reference-overlay-action');
    const idle=element('div',null,'reference-drift-progress');
    idle.append(element('output','0%'));
    stage.append(element('h1','漂流中','reference-screen-reader'),place(idle,[36.22,72.17,27.8,5.18]),
      place(wall,[36.85,83.6,26.3,10.35]));
    return;
  }
  const scene=view.querySelector('.river-world');
  const summary=view.querySelector('.voyage-summary');
  const bubble=view.querySelector('.bubble');
  const skip=view.querySelector('.drift-skip');
  const track=view.querySelector('progress');
  const dots=view.querySelector('.lights');
  const preview=view.querySelector('.pass');
  const original=view.querySelector('details');
  const waiting=view.querySelector('.galaxy-wait');
  const progressText=waiting.querySelector('.voyage-progress-text');
  waiting.classList.add('reference-drift-wait');
  // Keep the live status and controls attached to the original voyage.
  const progress=element('div',null,'reference-drift-progress');
  const fill=element('span',null,'reference-drift-fill'),percentage=element('output');
  function paintProgress(){
    const value=track.value/track.max*100;
    fill.style.width=value+'%';percentage.textContent=Math.floor(value)+'%';
  }
  const progressObserver=new MutationObserver(paintProgress);
  progressObserver.observe(track,{attributes:true,attributeFilter:['value','max']});
  paintProgress();
  progress.append(track,fill,percentage);
  scene.hidden=true;
  const showRiver=element('button','3D 漂流','reference-drift-toggle');showRiver.type='button';
  showRiver.setAttribute('aria-pressed','false');
  showRiver.onclick=()=>{
    scene.hidden=!scene.hidden;
    showRiver.textContent=scene.hidden?'3D 漂流':'返回原图';
    showRiver.setAttribute('aria-pressed',String(!scene.hidden));
  };
  const status=element('div',null,'reference-drift-status');
  status.append(bubble,summary);
  const notes=editorDialog('漂流记录',original,preview);
  const showNotes=canvasAction('打开漂流记录',()=>notes.showModal());
  skip.classList.add('reference-hotspot','reference-overlay-action');
  view.replaceChildren(element('h1','漂流中','reference-screen-reader'),
    place(status,[82.05,24.8,12.1,42]),place(scene,[16,22,57,47]),
    place(showNotes,[77.55,26.2,4.5,7]),place(showRiver,[86.6,4.3,10.2,6.2]),notes,
    place(dots,[37,66,25,4]),place(progress,[36.22,72.17,27.8,5.18]),
    place(waiting,[32.3,78.65,35.4,4]),place(skip,[36.85,83.6,26.3,10.35]));
  // The progress bar remains readable during the animation after lookup ends.
  waiting.append(progressText);
}

function mountSalvage(stage,shell,result){
  const quota=shell.querySelector('.salvage-head [role=status]');
  const tip=shell.querySelector('.salvage-tip');
  const mode=shell.querySelector('.salvage-mode');
  const mood=shell.querySelector('.salvage-mood');
  const draw=shell.querySelector('.salvage-draw');
  restoreBackground(stage,[43.8,18.25,12.7,4.25],'salvage');
  restoreBackground(stage,[89.15,3.9,7.15,7.55],'salvage');
  restoreBackground(stage,[40.95,62.75,14,4.65],'salvage');
  restoreBackground(stage,[36.1,70,27.5,6.85],'salvage');
  restoreBackground(stage,[38.7,76.8,7.95,2.4],'salvage');
  draw.classList.add('reference-hotspot','reference-overlay-action');
  const idle=element('p','点亮上方的瓶子，打捞一封来信。','reference-catch-idle');
  result.classList.add('reference-catch-result');
  stage.append(element('h1','打捞瓶子','reference-screen-reader'),
    place(quota,[89.3,4.15,6.85,7.1]),place(tip,[43.9,18.6,12.2,3.8]),
    place(mode,[7.8,65.7,13.6,5.45]),place(mood,[9.2,72.15,12.2,5.1]),
    place(draw,[38.4,23,24.5,36.5]),place(idle,[37.4,71.05,24.2,6.4]),result);
}

export function mountReference(root,route,pages,id) {
  const voyage=root.querySelector('.voyage');
  const key=voyage?'drift':route==='drift'&&id?null:route||'home';
  const frame=artwork[key];
  root.classList.toggle('reference-app',Boolean(frame));
  if(!frame){delete document.body.dataset.reference;return;}
  document.body.dataset.reference=frame.id;

  const viewport=element('section',null,'reference-viewport');
  viewport.setAttribute('aria-label',frame.label);
  viewport.style.setProperty('--reference-header-height',100*frame.headerRows/2048+'cqw');
  const stage=element('div',null,'reference-stage');
  const image=element('img',null,'reference-image');
  image.src='/reference-ui/p-'+frame.id+'.png';
  image.alt='';
  image.width=2048;image.height=1152;
  image.fetchPriority='high';
  image.draggable=false;
  stage.append(image);viewport.append(stage);

  if(frame.id==='01'){
    restoreBackground(stage,[12.2,31.7,21,7.3]);
    restoreBackground(stage,[3,73.3,56,19.2]);
    restoreBackground(stage,[56.9,21.5,42,67],'scene');
    restoreBackground(stage,[13.5,55,38.7,12.5],'home-copy');
    const stats=root.querySelector('.hero-stats');
    stats.classList.add('reference-stat');
    const copy=element('p',null,'reference-copy');
    copy.append(
      document.createTextNode('知乎里过去留下的想法、经历与声音，会顺着溪流漂到此刻的你面前'),
      element('br'),document.createTextNode('这些真实的声音，就是'),element('strong','「回声」')
    );
    const pet=root.querySelector('.island-view');
    pet.classList.add('reference-live-scene');
    stage.append(element('h1','今天的心情，交给小刘吧','reference-screen-reader'),
      place(stats,[14,33.7,17.4,3.8]),place(copy,[18.6,56.25,32.05,10.1]),
      place(pet,[60.3,31.1,33.5,43.1]));
    homeAction(stage,'投下我的心情','throw',[12.5,78.3,20.7,9.2]);
    homeAction(stage,'打捞一只瓶子','salvage',[34.1,78.3,20.7,9.2]);
  }else if(frame.id==='02'){
    stage.append(place(element('h1','目录','reference-directory-title'),[32,16,36,7.5]));
    for(const [index,[href,label,description]] of pages.entries()){
      const column=index%3,row=Math.floor(index/3);
      const base=[10.5,37.6,64.3][column];
      const textLeft=[20.05,46.7,73.5][column];
      restoreBackground(stage,[textLeft,31.1+22.1*row,11.55,11.1],'directory');
      const tile=link('',href,'reference-hotspot reference-directory-card');
      tile.setAttribute('aria-label',label+' · '+description);
      const title=element('strong',label,'reference-directory-label');
      const subtitle=element('small',description,'reference-directory-description');
      tile.append(title,subtitle);
      stage.append(place(tile,[base,25.5+23.4*row,25.5,20]));
    }
  }else if(frame.id==='03'){
    mountThrow(stage,root.querySelector('.throw-sheet'));
  }else if(frame.id==='04'){
    mountDrift(stage,voyage||root.querySelector('.card'),Boolean(voyage));
  }else if(frame.id==='05'){
    mountSalvage(stage,root.querySelector('.salvage-shell'),root.querySelector('.salvage-result'));
  }
  root.replaceChildren(viewport);
}
