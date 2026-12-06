import * as T from '/vendor/three.module.js';
import {places} from './demo-data.js';

const continents=[
 [[-168,67],[-140,70],[-125,70],[-93,74],[-65,65],[-52,48],[-81,26],[-92,17],[-112,24],[-126,49],[-151,59]],
 [[-83,12],[-65,11],[-50,1],[-35,-9],[-43,-24],[-59,-39],[-67,-55],[-75,-40],[-72,-25],[-82,-5]],
 [[-55,82],[-15,80],[-19,66],[-42,60],[-61,70]],
 [[-11,35],[-10,54],[10,61],[31,71],[76,73],[132,73],[168,64],[173,52],[142,42],[121,22],[105,7],[92,19],[82,8],[67,23],[52,26],[43,39],[26,39],[12,44]],
 [[-17,15],[-7,35],[18,36],[34,31],[43,13],[51,11],[40,-10],[32,-31],[20,-35],[10,-24],[9,-3],[-4,5]],
 [[96,5],[112,4],[127,4],[148,-5],[140,-10],[116,-9],[106,-6]],
 [[113,-22],[123,-13],[145,-13],[154,-28],[145,-40],[126,-33],[113,-34]],
 [[166,-34],[178,-36],[176,-46],[168,-48]],
];
function contains(polygon,x,y){
 let inside=false;
 for(let i=0,j=polygon.length-1;i<polygon.length;j=i++){
  const [xi,yi]=polygon[i],[xj,yj]=polygon[j];
  if((yi>y)!==(yj>y)&&x<(xj-xi)*(y-yi)/(yj-yi)+xi)inside=!inside;
 }
 return inside;
}
function vector(lat,lon,radius){
 const y=T.MathUtils.degToRad(lat),x=T.MathUtils.degToRad(lon);
 // SphereGeometry puts the equirectangular texture's Greenwich meridian at u=0.5.
 return new T.Vector3(radius*Math.cos(y)*Math.cos(x),radius*Math.sin(y),-radius*Math.cos(y)*Math.sin(x));
}
function illustratedEarth(){
 const geometry=new T.IcosahedronGeometry(1.12,15),vertices=geometry.attributes.position,colors=[];
 const sea=new T.Color(0x4c9aa3),earthColor=new T.Color(0x9abb7f);
 for(let i=0;i<vertices.count;i+=3){
  const x=(vertices.getX(i)+vertices.getX(i+1)+vertices.getX(i+2))/3;
  const y=(vertices.getY(i)+vertices.getY(i+1)+vertices.getY(i+2))/3;
  const z=(vertices.getZ(i)+vertices.getZ(i+1)+vertices.getZ(i+2))/3;
  const lon=T.MathUtils.radToDeg(Math.atan2(-z,x)),lat=T.MathUtils.radToDeg(Math.asin(y/Math.hypot(x,y,z)));
  const color=(lat< -67||continents.some(poly=>contains(poly,lon,lat))?earthColor:sea).clone();
  color.multiplyScalar(.93+.12*(.5+.5*Math.sin(i*74.1)));
  for(let j=0;j<3;j++)colors.push(color.r,color.g,color.b);
 }
 geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
 return new T.Mesh(geometry,new T.MeshLambertMaterial({vertexColors:true,flatShading:true}));
}

const earthVertex=`
 varying vec2 vUv;
 varying vec3 worldNormal;
 varying vec3 worldPosition;
 void main() {
  vUv=uv;
  worldNormal=mat3(modelMatrix)*normal;
  worldPosition=(modelMatrix*vec4(position,1.0)).xyz;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);
 }`;

function satelliteEarth(group,renderer,draw){
 const sunDirection={value:new T.Vector3(-.74,.47,.76).normalize()};
 const dayMap={value:null},nightMap={value:null},cloudMap={value:null};
 const material=(fragmentShader,uniforms,options={})=>new T.ShaderMaterial({
  vertexShader:earthVertex,fragmentShader,uniforms:{sunDirection,...uniforms},...options});
 const earth=new T.Mesh(new T.SphereGeometry(1.12,128,80),material(`
  uniform vec3 sunDirection;
  uniform sampler2D dayMap;
  uniform sampler2D nightMap;
  varying vec2 vUv;
  varying vec3 worldNormal;
  varying vec3 worldPosition;
  void main() {
   vec3 normal=normalize(worldNormal);
   vec3 view=normalize(cameraPosition-worldPosition);
   float towardSun=dot(normal,sunDirection);
   float daylight=smoothstep(-0.19,0.16,towardSun);
   float rim=pow(1.0-max(dot(normal,view),0.0),3.6);
   vec3 day=texture2D(dayMap,vUv).rgb;
   vec3 lights=max(texture2D(nightMap,vUv).rgb-vec3(0.019,0.023,0.043),vec3(0.0));
   vec3 lit=day*(0.14+0.90*pow(max(towardSun,0.0),0.65));
   vec3 dark=day*vec3(0.10,0.13,0.20)+lights*vec3(0.95,0.74,0.51);
   vec3 air=vec3(0.04,0.21,0.51)*rim*(0.18+0.74*daylight);
   gl_FragColor=vec4(mix(dark,lit,daylight)+air,1.0);
   #include <colorspace_fragment>
  }`,{dayMap,nightMap}));
 const clouds=new T.Mesh(new T.SphereGeometry(1.127,96,64),material(`
  uniform vec3 sunDirection;
  uniform sampler2D cloudMap;
  varying vec2 vUv;
  varying vec3 worldNormal;
  void main() {
   float sun=smoothstep(-0.15,0.66,dot(normalize(worldNormal),sunDirection));
   float coverageFade=smoothstep(0.17,0.23,min(vUv.y,1.0-vUv.y));
   float cover=smoothstep(0.21,0.88,texture2D(cloudMap,vUv).r)*coverageFade;
   vec3 cloud=mix(vec3(0.027,0.050,0.098),vec3(0.78,0.88,0.97),sun);
   gl_FragColor=vec4(cloud,cover*(0.30+0.48*sun));
   #include <colorspace_fragment>
  }`,{cloudMap},{transparent:true,depthWrite:false}));
 const atmosphere=new T.Mesh(new T.SphereGeometry(1.142,96,64),material(`
  uniform vec3 sunDirection;
  varying vec3 worldNormal;
  varying vec3 worldPosition;
  void main() {
   vec3 normal=normalize(worldNormal);
   vec3 view=normalize(cameraPosition-worldPosition);
   float angle=clamp(dot(normal,view),0.0,1.0);
   float limb=pow(1.0-angle,5.5)*smoothstep(0.0,0.16,angle);
   float sun=smoothstep(-0.40,0.58,dot(normal,sunDirection));
   gl_FragColor=vec4(mix(vec3(0.025,0.09,0.27),vec3(0.15,0.47,0.94),sun),limb*(0.20+0.58*sun));
   #include <colorspace_fragment>
  }`,{},{transparent:true,depthWrite:false}));
 earth.visible=clouds.visible=atmosphere.visible=false;
 clouds.renderOrder=1;atmosphere.renderOrder=2;
 group.add(clouds,atmosphere);
 const textures=[],loader=new T.TextureLoader();
 let disposed=false,cloudsReady=false;
 function load(name,uniform,colorSpace,onLoad){
  const texture=loader.load('/earth/'+name+'.webp',texture=>{
   if(disposed){texture.dispose();return;}
   onLoad?.();draw();
  },undefined,()=>{if(!disposed&&name==='surface')renderer.domElement.dataset.earth='unavailable';});
  texture.colorSpace=colorSpace;
  texture.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());
  texture.wrapS=T.RepeatWrapping;
  uniform.value=texture;textures.push(texture);
 }
 load('surface',dayMap,T.SRGBColorSpace,()=>{
  earth.visible=atmosphere.visible=true;
  clouds.visible=cloudsReady;
  renderer.domElement.dataset.earth='ready';
 });
 load('lights',nightMap,T.SRGBColorSpace);
 load('clouds',cloudMap,T.NoColorSpace,()=>{cloudsReady=true;clouds.visible=earth.visible;});
 return {earth,dispose(){disposed=true;textures.forEach(texture=>texture.dispose());}};
}

function starField(pixelRatio){
 const positions=[],appearance=[],random=T.MathUtils.seededRandom;
 random(70183);
 for(let i=0;i<720;i++){
  positions.push(random()*2-1,random()*2-1,0);
  const bright=Math.pow(random(),5);
  appearance.push(pixelRatio*(1+2.2*bright),0.16+0.76*bright);
 }
 const geometry=new T.BufferGeometry();
 geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
 geometry.setAttribute('appearance',new T.Float32BufferAttribute(appearance,2));
 const stars=new T.Points(geometry,new T.ShaderMaterial({transparent:true,depthWrite:false,vertexShader:`
  attribute vec2 appearance;
  varying float brightness;
  void main(){gl_Position=vec4(position.xy,0.9995,1.0);gl_PointSize=appearance.x;brightness=appearance.y;}`,
 fragmentShader:`
  varying float brightness;
  void main(){
   float fade=1.0-smoothstep(0.10,0.52,length(gl_PointCoord-vec2(0.5)));
   gl_FragColor=vec4(0.71,0.83,1.0,brightness*fade);
  }`}));
 stars.renderOrder=-1;stars.frustumCulled=false;
 return stars;
}

function markerGlow(){
 const canvas=document.createElement('canvas');canvas.width=canvas.height=32;
 const context=canvas.getContext('2d');
 const glow=context.createRadialGradient(16,16,0,16,16,16);
 glow.addColorStop(0,'rgba(255,255,255,.48)');
 glow.addColorStop(.35,'rgba(255,255,255,.27)');
 glow.addColorStop(1,'rgba(255,255,255,0)');
 context.fillStyle=glow;context.fillRect(0,0,32,32);
 return new T.CanvasTexture(canvas);
}

export function renderGlobe(host,points,select,routes=[],{realistic=false}={}){
 let renderer;
 try{renderer=new T.WebGLRenderer({alpha:true,antialias:true});}
 catch{return null;}
 renderer.setPixelRatio(Math.min(devicePixelRatio,1.7));
 const canvas=renderer.domElement;
 canvas.setAttribute('aria-label','可拖动的回声地球。下方城市按钮也可以选点。');
 host.append(canvas);
 const scene=new T.Scene(),group=new T.Group(),camera=new T.PerspectiveCamera(35,1,.1,30);
 scene.add(group);
 const draw=()=>renderer.render(scene,camera);
 let satellite;
 if(realistic){
  scene.add(starField(renderer.getPixelRatio()));
  satellite=satelliteEarth(group,renderer,draw);
 }else{
  scene.add(new T.HemisphereLight(0xfff4d2,0x74abb9,2.35));
  const sun=new T.DirectionalLight(0xfff5d7,2.3);sun.position.set(-3,4,6);scene.add(sun);
 }
 const earth=satellite?.earth||illustratedEarth();
 group.add(earth);
 for(const [from,to] of routes){
  if(from===to||!places[from]||!places[to])continue;
  const a=vector(...places[from],1),b=vector(...places[to],1);
  const positions=Array.from({length:41},(_,index)=>{
   const t=index/40;
   return a.clone().lerp(b,t).normalize().multiplyScalar(1.13+Math.sin(t*Math.PI)*.12);
  });
  const arc=new T.Line(new T.BufferGeometry().setFromPoints(positions),new T.LineBasicMaterial({color:0xffe2a1,transparent:true,opacity:.73}));
  group.add(arc);
 }
 const markers=[],pickTargets=[];
 const glowMap=realistic&&points.length?markerGlow():null;
 for(const point of points){
  const [lat,lon]=places[point.city],green=0xc4ffc2,yellow=0xffd779;
  const color=point.bottles.length?green:yellow;
  const colors=realistic&&point.bottles.length&&point.echoes.length?[green,yellow]:[color];
  colors.forEach((color,index)=>{
   const offset=colors.length===2?(index*2-1)*.85:0;
   const marker=new T.Mesh(new T.SphereGeometry(realistic ? .0105 : .035,12,8),new T.MeshBasicMaterial({color}));
   marker.position.copy(vector(lat,lon+offset,1.145));marker.userData.city=point.city;
   if(glowMap){
    const glow=new T.Sprite(new T.SpriteMaterial({map:glowMap,color,depthWrite:false,blending:T.AdditiveBlending}));
    glow.scale.set(.058,.058,1);glow.renderOrder=3;marker.add(glow);
   }
   group.add(marker);markers.push(marker);
   if(!realistic)pickTargets.push(marker);
  });
  if(realistic){
   const target=new T.Mesh(new T.SphereGeometry(.049,10,8),new T.MeshBasicMaterial({visible:false}));
   target.position.copy(vector(lat,lon,1.145));target.userData.city=point.city;
   group.add(target);pickTargets.push(target);
  }else{
   const halo=new T.Mesh(new T.SphereGeometry(.06,12,8),new T.MeshBasicMaterial({color:point.echoes.length?yellow:color,transparent:true,opacity:.4,depthWrite:false}));
   halo.position.copy(vector(lat,lon,1.145));group.add(halo);
  }
 }
 const orient=(lat,lon)=>group.rotation.set(T.MathUtils.degToRad(lat),-T.MathUtils.degToRad(lon+90),0);
 orient(...(realistic?[24,101]:[16,-66]));
 camera.position.z=realistic?4.65:4.25;
 const resize=()=>{
  const {clientWidth:w,clientHeight:h}=host;if(!w||!h)return;
  renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();draw();
 };
 const observer=new ResizeObserver(resize);observer.observe(host);resize();
 const zoom=factor=>{camera.position.z=T.MathUtils.clamp(camera.position.z*factor,2.9,7);draw();};
 const focus=city=>{
  const [lat,lon]=places[city];
  orient(lat,lon);
  for(const marker of markers)marker.scale.setScalar(marker.userData.city===city?(realistic?1.18:1.45):1);
  draw();
 };
 let drag;
 canvas.addEventListener('pointerdown',event=>{
  drag={x:event.clientX,y:event.clientY,moved:false};canvas.setPointerCapture(event.pointerId);
 });
 canvas.addEventListener('pointermove',event=>{
  if(!drag)return;
  const dx=event.clientX-drag.x,dy=event.clientY-drag.y;
  if(!drag.moved&&Math.hypot(dx,dy)<4)return;
  group.rotation.y+=dx*.008;group.rotation.x=T.MathUtils.clamp(group.rotation.x+dy*.007,-1.5,1.5);
  drag={x:event.clientX,y:event.clientY,moved:true};draw();
 });
 canvas.addEventListener('pointerup',event=>{
  if(!drag?.moved){
   const box=canvas.getBoundingClientRect(),ray=new T.Raycaster();
   ray.setFromCamera(new T.Vector2((event.clientX-box.left)/box.width*2-1,1-(event.clientY-box.top)/box.height*2),camera);
   const hit=ray.intersectObjects([earth,...pickTargets],false)[0];
   if(hit?.object.userData.city)select(hit.object.userData.city);
  }
  drag=null;
 });
 canvas.addEventListener('pointercancel',()=>{drag=null;});
 canvas.addEventListener('wheel',event=>{event.preventDefault();zoom(event.deltaY>0?1.1:.91);},{passive:false});
 return {zoom,focus,dispose(){
  observer.disconnect();satellite?.dispose();glowMap?.dispose();
  scene.traverse(object=>{if(!object.isSprite)object.geometry?.dispose();object.material?.dispose();});
  renderer.dispose();canvas.remove();
 }};
}

function node(tag,text,className){
 const el=document.createElement(tag);
 if(text)el.textContent=text;if(className)el.className=className;
 return el;
}
function control(text,action,className){
 const el=node('button',text,className);el.type='button';el.onclick=action;return el;
}
const palette={治愈:'#a6cba0',难过:'#a3c9e2',开心:'#ebcb78',迷茫:'#c5aed8',吐槽:'#e4ae88',焦虑:'#bd91d4',内耗:'#b589bb',孤独:'#78c4df',想家:'#92bcea',其他:'#a5d8ae'};
function renderNetwork(host,entries,select){
 const diagram=node('div',null,'echo-network');
 const lines=node('canvas');lines.width=900;lines.height=540;lines.setAttribute('aria-hidden','true');diagram.append(lines);
 const ctx=lines.getContext('2d'),n=entries.length;
 const nodes=entries.map((entry,index)=>{
  const angle=index*2.39996,r=n===1?0:.21+.71*Math.sqrt(index/(n-1));
  return {entry,x:.5+r*Math.cos(angle)*.44,y:.5+r*Math.sin(angle)*.44,
   terms:new Set([...entry.tags,...(entry.echo.keywords||[])])};
 });
 const edges=[];
 for(const [i,a] of nodes.entries())for(let j=i+1;j<n;j++){
  const b=nodes[j],matches=[...a.terms].filter(term=>b.terms.has(term));
  if(matches.length)edges.push({a,b,matches});
 }
 function highlight(entry){
  ctx.clearRect(0,0,900,540);
  for(const {a,b,matches} of edges){
   const lit=a.entry===entry||b.entry===entry;
   ctx.strokeStyle=lit?'#f4df92':'#c9e6dc6b';ctx.lineWidth=lit?1.5+matches.length:1;
   ctx.beginPath();ctx.moveTo(a.x*900,a.y*540);ctx.lineTo(b.x*900,b.y*540);ctx.stroke();
  }
 }
 for(const item of nodes){
  const {entry,x,y}=item,marker=control('',()=>{
   highlight(entry);
   for(const el of diagram.querySelectorAll('button'))el.setAttribute('aria-pressed',String(el===marker));
   const matches=[...new Set(edges.filter(edge=>edge.a===item||edge.b===item).flatMap(edge=>edge.matches))];
   select(entry,matches);
  },'network-node');
  marker.style.left=x*100+'%';marker.style.top=y*100+'%';
  marker.style.setProperty('--node-color',palette[entry.tags[0]]||palette.其他);
  marker.style.setProperty('--node-size',Math.min(53,29+Math.sqrt(entry.echo.votes||0)*1.35)+'px');
  marker.append(node('span',entry.tags[0]||'回声','network-badge'),node('strong',entry.echo.title),node('small',entry.echo.text));
  marker.setAttribute('aria-label',entry.echo.title+'，'+(entry.echo.votes||0)+' 个演示赞同');
  marker.setAttribute('aria-pressed','false');marker.title=entry.echo.title;
  diagram.append(marker);
 }
 highlight();host.append(diagram);
 if(n)diagram.querySelector('button').click();
}

export function mountEchoMap(host,bottles,{fixture=true,people}={}){
 const actions=node('div',null,'actions'),stage=node('div'),detail=node('section',null,'map-point-details');
 detail.setAttribute('aria-live','polite');
 const entries=bottles.flatMap(b=>b.echoes.map(echo=>({echo,bottle:b,tags:b.selectedTags||[]})));
 const cities=new Map();
 function point(city){
  if(!places[city])return null;
  if(!cities.has(city))cities.set(city,{city,bottles:[],echoes:[]});
  return cities.get(city);
 }
 for(const bottle of bottles)point(bottle.city)?.bottles.push(bottle);
 for(const entry of entries)point(entry.echo.city)?.echoes.push(entry);
 let globe;
 function details(entry,matches){
  const {echo,bottle}=entry;
  const link=node('a','打开这只瓶子','button');link.href='#/wall/'+bottle.id;
  detail.replaceChildren(node('h3',echo.title),node('small',[echo.city,echo.attitude,echo.votes==null?'':echo.votes+(fixture&&echo.sourceType!=='zhihu_live'?' 个演示赞同':' 个赞同')].filter(Boolean).join(' · ')),
   node('p',echo.text),node('small',matches.length?'关联标签与关键词 · '+matches.join(' · '):null),link);
 }
 function show(kind){
  globe?.dispose();globe=null;stage.replaceChildren();detail.replaceChildren();
  for(const button of actions.children)button.setAttribute('aria-pressed',String(button.dataset.kind===kind));
  if(kind==='network'){
   stage.append(node('p','按标签和关键词连线。节点大小表示示例赞同数，颜色对应主要情绪。','muted'));
   const legend=node('div',null,'actions map-legend');
   for(const tag of ['治愈','难过','开心','迷茫','吐槽']){
    const item=node('span',tag);item.style.setProperty('--mood-color',palette[tag]);legend.append(item);
   }
   stage.append(legend);
   if(entries.length)renderNetwork(stage,entries,details);
   else stage.append(node('p','还没有回声节点。投一只演示瓶后再来看看。'));
   return;
  }
  stage.append(node('p','绿色是我投下的瓶子，黄色是收到的回声。可以拖动地球、缩放，或者点选城市。','muted'));
  const surface=node('div',null,'map-globe realistic-globe'),cityList=node('div',null,'actions map-cities');
  const loading=node('span','正在加载卫星地图…','globe-loading');loading.setAttribute('role','status');
  const unavailable=node('span','卫星地图暂时无法加载，仍可查看城市点位。','globe-unavailable');unavailable.setAttribute('role','status');
  surface.append(loading,unavailable);
  const mapButtons=node('div',null,'actions');
  function select(city){
   globe?.focus(city);
   const selected=cities.get(city);
   for(const b of cityList.children)b.setAttribute('aria-pressed',String(b.dataset.city===city));
   detail.replaceChildren(node('h3',city),node('small',selected.bottles.length+' 只投瓶 · '+selected.echoes.length+' 片回声'));
   for(const bottle of selected.bottles){
    const entry=node('a',bottle.title||bottle.text.slice(0,32),'button');entry.href='#/wall/'+bottle.id;
    detail.append(entry);
   }
   for(const {echo,bottle} of selected.echoes){
    const entry=node('a',echo.title,'button');entry.href='#/wall/'+bottle.id;detail.append(entry);
   }
  }
  stage.append(surface);
  const paths=entries.map(({bottle,echo})=>[bottle.city,echo.city]);
  globe=renderGlobe(surface,[...cities.values()],select,paths,{realistic:true});
  if(globe){
   mapButtons.append(control('放大',()=>globe.zoom(.84)),control('缩小',()=>globe.zoom(1.2)));
   stage.append(mapButtons);
   const credit=node('p','影像来源 ','globe-credit muted');
   for(const [label,url] of [
    ['NASA Blue Marble','https://science.nasa.gov/earth/earth-observatory/blue-marble-next-generation/base-topography/'],
    ['NASA Black Marble','https://science.nasa.gov/earth/earth-observatory/earth-at-night/maps/'],
    ['NOAA CPC 卫星云图','https://svs.gsfc.nasa.gov/4439/'],
   ]){
    const source=node('a',label);source.href=url;source.target='_blank';source.rel='noopener noreferrer';credit.append(source);
   }
   surface.after(credit);
  }else surface.replaceWith(node('p','地球渲染不可用。仍可通过下方城市查看详情。','muted'));
  for(const {city,bottles,echoes} of cities.values()){
   const cityButton=control(city,()=>select(city));
   cityButton.dataset.city=city;
   cityButton.classList.add(bottles.length?'map-city-bottle':'map-city-echo');
   if(bottles.length&&echoes.length)cityButton.classList.add('map-city-both');
   cityList.append(cityButton);
  }
  stage.append(cityList);
  if(cities.size)select(cities.keys().next().value);
  else detail.append(node('p','地图上还没有记录。可以投瓶或恢复示例数据。'));
 }
 for(const [kind,label] of [['globe','回声长河世界地图'],['network','思绪关系网络图']]){
  const tab=control(label,()=>show(kind));tab.dataset.kind=kind;actions.append(tab);
 }
 host.append(actions,node('p',fixture?'演示共鸣 '+entries.length+' 人 · '+cities.size+' 个模拟城市点位。':
  '全站共鸣 '+(people??'暂无')+(people==null?'':' 人')+' · 我的点位涵盖 '+cities.size+' 个城市。','muted'),stage,detail);
 show('globe');
 return ()=>globe?.dispose();
}
