import * as T from '/vendor/three.module.js';

const clamp = T.MathUtils.clamp;
const mix = T.MathUtils.lerp;
const smooth = (a,b,x)=>T.MathUtils.smoothstep(x,a,b);
const rand = (seed)=>{let x=seed;return ()=>((x=Math.imul(1664525,x)+1013904223|0)>>>0)/4294967296};
const paint=(color,flat=false)=>new T.MeshStandardMaterial({color,roughness:.76,flatShading:flat});
const tone=(color,opacity=1)=>new T.MeshBasicMaterial({color,transparent:opacity<1,opacity,depthWrite:opacity===1});
const ball=new T.IcosahedronGeometry(1,1), facet=new T.IcosahedronGeometry(1,0), cube=new T.BoxGeometry(1,1,1);
const tube=new T.CylinderGeometry(1,1,1,12);
const v=(x,y,z)=>new T.Vector3(x,y,z);
function mesh(parent,g,m,x,y,z,sx=1,sy=1,sz=1){
 const node=new T.Mesh(g,m);node.position.set(x,y,z);node.scale.set(sx,sy,sz);parent.add(node);return node;
}
function limb(parent,base,end,width,color){
 const item=mesh(parent,new T.CylinderGeometry(width*.68,width,base.distanceTo(end),6),color,0,0,0);
 item.position.copy(base).lerp(end,.5);
 item.quaternion.setFromUnitVectors(v(0,1,0),end.clone().sub(base).normalize());
 return item;
}
function haloTexture(){
 const c=document.createElement('canvas');c.width=c.height=96;
 const ctx=c.getContext('2d'),g=ctx.createRadialGradient(48,48,0,48,48,48);
 g.addColorStop(0,'rgba(255,255,255,1)');g.addColorStop(.14,'rgba(255,255,255,.85)');g.addColorStop(.32,'rgba(255,255,255,.32)');g.addColorStop(1,'rgba(255,255,255,0)');
 ctx.fillStyle=g;ctx.fillRect(0,0,96,96);
 return new T.CanvasTexture(c);
}
function light(parent,texture,x,y,z,color,size,opacity,additive=true){
 const node=new T.Sprite(new T.SpriteMaterial({map:texture,color,transparent:true,opacity,depthWrite:false,blending:additive?T.AdditiveBlending:T.NormalBlending}));
 node.position.set(x,y,z);node.scale.set(size,size,1);parent.add(node);return node;
}
function shore(parent,cx,cz,rx,rz,seed,colors){
 const random=rand(seed),vertices=[],ids=[],buckets=colors.map(()=>[]),pal=colors.map(color=>paint(color,true));
 const g=new T.BufferGeometry(),rings=[[.02,.58],[.66,.61],[1,.36],[1.08,.08],[.76,-.44]],steps=20;
 const noise=Array.from({length:steps},()=>.89+random()*.19);
 rings.forEach(([r,y],j)=>{
  for(let i=0;i<steps;i++){
   const a=i/steps*Math.PI*2;
   vertices.push(cx+Math.cos(a)*r*rx*noise[i],y+(random()-.5)*.13,cz+Math.sin(a)*r*rz*noise[i]);
   if(!j)continue;
   const k=j*steps+i,prev=(j-1)*steps+i,next=j*steps+(i+1)%steps,inside=(j-1)*steps+(i+1)%steps;
   buckets[j<3?Math.floor(random()*3):j===3?3:4].push(prev,inside,k,k,inside,next);
  }
 });
 buckets.forEach((triangles,material)=>{g.addGroup(ids.length,triangles.length,material);ids.push(...triangles)});
 g.setAttribute('position',new T.Float32BufferAttribute(vertices,3));g.setIndex(ids);g.computeVertexNormals();
 for(const material of pal)material.side=T.DoubleSide;
 mesh(parent,g,pal,0,0,0);
}
// Sky, haze, meadow, canopy, reflections and glints share a palette.
const palettes=[
 ['#aacaca','#c0d8cd','#86ab88','#aed393','#598f74','#287e79','#fff4b1'],
 ['#178777','#aaeccc','#427963','#96cb97','#195844','#166960','#cbffe0'],
 ['#a687c2','#ffddba','#869769','#f8bcc3','#b5618a','#916f9c','#fff0da'],
 ['#dc9968','#fff3a3','#ab9048','#ffcf65','#b56838','#bd804b','#fff5ad'],
 ['#101437','#8677bb','#374069','#8187be','#30345f','#212760','#bdeaff']
];
function skyTexture(palette,night){
 const sheet=document.createElement('canvas');sheet.width=1200;sheet.height=720;
 const c=sheet.getContext('2d'),random=rand(621);
 const grad=c.createLinearGradient(0,0,0,410);
 grad.addColorStop(0,palette[0]);grad.addColorStop(1,palette[1]);
 c.fillStyle=grad;c.fillRect(0,0,1200,720);
 const glow=c.createRadialGradient(846,132,1,846,132,224);
 glow.addColorStop(0,'#fffbea');glow.addColorStop(.16,palette[6]+'88');glow.addColorStop(1,palette[6]+'00');
 c.fillStyle=glow;c.fillRect(0,0,1200,430);
 c.fillStyle='#ffffed';c.beginPath();c.arc(846,132,night?24:17,0,7);c.fill();
 if(night)for(let i=0;i<520;i++){c.fillStyle='rgba(235,238,255,'+(.15+random()*.8)+')';c.beginPath();c.arc(random()*1200,random()*330,.5+random()*1.9,0,7);c.fill()}
 const texture=new T.CanvasTexture(sheet);texture.colorSpace=T.SRGBColorSpace;return texture;
}
function grove(scene,river,p,texture,theme){
 const random=rand(410),tx=river?-6:-1.52,tz=river?-3.75:-.42;
 const trunk=new T.Group();scene.add(trunk);trunk.position.set(tx,.42,tz);
 const bark=paint(theme===4?0x50405c:0x815743,true);
 const shape=new T.Shape();
 shape.moveTo(-1.05,0);shape.lineTo(-.77,1.18);shape.lineTo(-.65,2.84);shape.lineTo(-.88,4.7);
 shape.lineTo(.48,4.82);shape.lineTo(.72,2.43);shape.lineTo(.76,1.13);shape.lineTo(1.14,0);
 if(!river){
  const house=new T.Group();trunk.add(house);house.rotation.y=.61;
  const wood=paint(0xb67b54),cream=paint(0xffdb9d),roof=paint(0x477f79),gold=tone(0xffdc85);
  const box=(m,x,y,z,w,h,d)=>mesh(house,cube,m,x,y,z,w,h,d);
  box(wood,0,1.22,.92,2.25,.15,1.65);
  box(cream,0,1.86,.84,1.76,1.18,1.16);
  for(let i=0;i<8;i++)box(cream,0,2.47+i*.07,.84,1.72-i*.21,.08,1.16);
  for(const side of [-1,1]){
   box(roof,side*.52,2.69,.88,1.31,.13,1.62).rotation.z=-side*.568;
   box(wood,side*.85,1.85,1.43,.09,1.18,.08);
   box(wood,-.37+side*.24,.63,1.76,.065,1.32,.075);
  }
  for(let i=1;i<6;i++)box(wood,-.37,i*.21,1.76,.5,.055,.07);
  box(bark,-.37,1.72,1.45,.49,.86,.08);
  box(wood,.37,1.91,1.44,.55,.55,.07);
  for(const x of [-1,1])for(const y of [-1,1])box(gold,.37+x*.115,1.91+y*.115,1.49,.19,.19,.03);
  mesh(house,ball,gold,0,2.56,1.44,.12,.12,.035);
  light(house,texture,.37,1.91,1.55,0xffb658,1.25,.55);
 }
 const hollow=new T.Path();hollow.absellipse(0,1.34,.49,.77,0,Math.PI*2,false,.07);shape.holes.push(hollow);
 mesh(trunk,new T.ExtrudeGeometry(shape,{depth:.95,bevelSize:.085,bevelThickness:.09,bevelSegments:2,curveSegments:9}),bark,0,0,-.71);
 mesh(trunk,ball,tone(0x362535),0,1.31,-.53,.62,.92,.16);
 light(trunk,texture,0,.99,.04,0xffb354,1.15,.62);
 for(const side of [-1,1]){
  limb(trunk,v(side*.65,.87,.17),v(side*1.5,0,.8),.22,bark);
  limb(trunk,v(side*.62,.05,.18),v(side*.57,3.5,.12),.18,bark);
 }
 const foliage=[];
 for(let i=0;i<11;i++){
  const angle=i*2.40,len=1.4+random()*1.55;
  const end=v(Math.cos(angle)*len,3.7+random()*1.6,Math.sin(angle)*len*.7);
  limb(trunk,v(0,2.4+random(),0),end,.19,bark);
  for(let j=0;j<62;j++){
   const size=.12+random()*.46;
   foliage.push([tx+end.x+random()*2-1,end.y+.45+random()*.98-.54,tz+end.z+random()*1.6-.8,size,size*.69,size*.89,random()>.52?p[3]:p[4]]);
  }
 }
 function instances(geo,items){
  const im=new T.InstancedMesh(geo,paint(0xffffff,true),items.length);
  const obj=new T.Object3D();
  items.forEach(([x,y,z,w,h,d,color],i)=>{
   obj.position.set(x,y,z);obj.rotation.y=random()*6.28;obj.scale.set(w,h,d);obj.updateMatrix();
   im.setMatrixAt(i,obj.matrix);im.setColorAt(i,new T.Color(color).multiplyScalar(.78+random()*.4));
  });scene.add(im);
 }
 instances(facet,foliage);
 const grass=[],flowers=[],pines=[],peaks=[],cone=new T.ConeGeometry(1,1,5);
 for(let i=0;i<2400;i++){
  const x=river?random()*24-12:random()*8-3.75;
  const z=river?-3.3-random()*3:random()*4.6-2.3;
  const r=river?0:Math.hypot((x-.25)/4.2,z/2.7);
  if(r>.91)continue;
  const y=.56-Math.max(0,r-.61)*.72,h=.10+random()*.23;
  grass.push([x,y+h*.36,z,.035,h,.026,random()>.45?p[2]:p[3]]);
  if(random()<.12)flowers.push([x,y+h*.83,z,.046,.036,.048,random()>.4?p[6]:p[3]]);
 }
 instances(cone,grass);instances(facet,flowers);
 for(let i=0;i<62;i++){
  const x=random()*66-33,z=-11-random()*13,h=1.65+random()*4;
  for(let j=0;j<5;j++)pines.push([x,h*(.12+j*.18),z,h*(.16-j*.022),h*.4,h*(.16-j*.022),p[4]]);
 }
 instances(cone,pines);
 for(let i=0;i<19;i++){
  const h=4+random()*8;
  peaks.push([i*5-45,h*.40,-23-random()*10,7+random()*5,h,7,p[4]]);
 }
 instances(cone,peaks);
 if(theme===3)for(let i=0;i<4;i++){
  const x=(i-1.5)*1.28,y=2.35+random()*.84;
  limb(trunk,v(x,y,1),v(x,4,1),.016,bark);
  mesh(trunk,ball,tone(0xffdc83),x,y,1,.16,.24,.16);
  light(trunk,texture,x,y,1.15,0xffbd55,1.68,.87);
 }
}
function figure(parent){
 const g=new T.Group();parent.add(g);
 const white=paint(0xffffe8),gray=paint(0xd2bbad),dark=paint(0x2a3235),shine=paint(0x465159);
 mesh(g,ball,white,0,.7,0,.43,.51,.37);
 const eyes=[];const head=new T.Group();head.position.set(0,1.16,.05);g.add(head);
 mesh(head,ball,white,0,0,0,.46,.38,.4);
 const face=mesh(head,ball,white,0,-.055,.34,.31,.245,.31);face.rotation.x=.14;
 mesh(head,ball,dark,0,.01,.60,.195,.148,.155);
 mesh(head,ball,shine,-.045,.067,.714,.067,.027,.027);
 for(const sign of [-1,1]){
  const ear=mesh(head,new T.ConeGeometry(.155,.39,5),white,sign*.27,.35,-.07,1,1,1);ear.rotation.z=-sign*.17;
  mesh(head,facet,gray,sign*.272,.31,.047,.078,.12,.028);
  eyes.push(mesh(head,ball,dark,sign*.275,.072,.32,.052,.062,.048));
 }
 const legs=[],arms=[];
 for(const sign of [-1,1]){
  const leg=new T.Group();leg.position.set(sign*.19,.36,0);g.add(leg);
  mesh(leg,ball,dark,0,-.12,0,.10,.23,.11);mesh(leg,ball,dark,0,-.305,.066,.115,.075,.16);legs.push(leg);
  const arm=new T.Group();arm.position.set(sign*.34,.86,0);g.add(arm);
  mesh(arm,ball,white,0,-.13,0,.105,.197,.11);mesh(arm,ball,dark,0,-.255,.025,.096,.092,.10);arm.rotation.z=sign*.32;arms.push(arm);
 }
 const tail=mesh(g,ball,white,0,.64,-.35,.13,.16,.28);tail.rotation.x=.22;
 return {g,head,legs,arms,tail,eyes};
}
function bottle(parent,color=0xa2f1de){
 const g=new T.Group();parent.add(g);
 const profile=[v(0,0,0),v(.21,0,0),v(.25,.07,0),v(.25,.48,0),v(.20,.55,0),v(.098,.63,0),v(.092,.79,0),v(.12,.81,0),v(.12,.87,0)].map(p=>new T.Vector2(p.x,p.y));
 const glass=new T.MeshPhysicalMaterial({color,roughness:.18,metalness:.08,transparent:true,opacity:.47,depthWrite:false,clearcoat:1,side:T.DoubleSide});
 mesh(g,new T.LatheGeometry(profile,12),glass,0,0,0).renderOrder=2;
 mesh(g,tube,paint(0xc39267),0,.86,0,.095,.18,.095);
 const note=mesh(g,cube,paint(0xffe6aa),0,.26,0,.29,.39,.055);note.rotation.z=.19;
 mesh(g,ball,tone(0xf9ffec,.62),-.162,.31,.17,.033,.162,.015).renderOrder=3;
 return g;
}
const waterVert=`varying vec3 p;void main(){vec4 pos=modelMatrix*vec4(position,1.);p=pos.xyz;gl_Position=projectionMatrix*viewMatrix*pos;}`;
const waterFrag=`varying vec3 p;uniform float clock;uniform float dark;uniform float river; uniform float themed;uniform vec3 tint;uniform vec3 mist;
void main(){
 float a=sin(p.z*10.+sin(p.x*1.8+clock*.42)*1.7-clock*1.3);
 float b=cos(p.z*7.+p.x*.65-clock*.6);
 vec3 sky=mix(vec3(.53,.73,.77),vec3(.108,.205,.30),dark);
 vec3 shallow=mix(vec3(.31,.64,.60),vec3(.046,.094,.19),dark);
 vec3 distanceTint=mix(vec3(.71,.82,.78),vec3(.12,.17,.27),dark);
 float rim=mix(abs(length((p.xz-vec2(.25,0.))*vec2(1.,1.65))-4.08),abs(abs(p.z)-2.3),river);
 vec3 col=mix(sky,shallow,exp(-rim*.9)*.63);
 float bend=sin(p.z*19.+clock)*.09;
 float reflected=exp(-pow((p.x-.8+bend)*.57,2.)-pow((p.z-3.8)*.63,2.))*(1.-river);
 reflected+=exp(-pow((p.z-1.9)*1.9,2.))*.51*river;
 col=mix(col,mix(vec3(.36,.59,.51),vec3(.065,.115,.20),dark),reflected*.37);
 float light=exp(-abs(p.x+3.7+sin(p.z)*.88)*.31)*pow(max(0.,a),8.)*.11;
 light+=exp(-pow((p.x+.66+bend)*2.5,2.)-pow((p.z-2.9)*.9,2.))*(.15+a*.045)*(1.-river);
 col+=light*vec3(1.,.88,.57)+max(a*b-.62,0.)*.061;
 col=mix(col,distanceTint, smoothstep(7.,46.,length(p.xz)));
 if(themed>0.){float reflectedSky=smoothstep(4.,35.,length(p.xz));
 col=mix(tint*.66,mist,.055+reflectedSky*.72+(.5+.5*b)*.055);
 col+=light*vec3(1.,.83,.58)+max(a*b-.65,0.)*.14;
 col*=1.-reflected*.32;}
 gl_FragColor=vec4(col,1.);
 #include <colorspace_fragment>
}`;
function terrain(scene,type,texture,night,p,theme){
 const river=type!=='home',random=rand(987);
 const grass=theme?[p[2],p[2],p[2],0x987a66,0x526962]:night?[0x384961,0x43536c,0x526078,0x5b596d,0x384354]:[0x86ab88,0x96ba90,0x9eb592,0xb4b08b,0x778d82];
 const sand=night&&!theme?[0x4c536d,0x596177,0x475671,0x545568,0x3e4c67]:[0xb3c593,0xc3cda1,0xbac29a,0xc4b796,0x7c9890];
 const w=new T.ShaderMaterial({uniforms:{clock:{value:0},dark:{value:+night},river:{value:+river}},vertexShader:waterVert,fragmentShader:waterFrag});
 const water=mesh(scene,new T.PlaneGeometry(150,150),w,0,0,0);water.rotation.x=-Math.PI/2;
 if(river){
  shore(scene,0,-5.6,16,3.4,68,grass);shore(scene,0,6.35,17,3.15,69,sand);
 }else shore(scene,.25,0,4.2,2.7,18,grass);
 grove(scene,river,p,texture,theme);
 w.uniforms.themed={value:theme};w.uniforms.tint={value:new T.Color(p[5])};
 w.uniforms.mist={value:new T.Color(p[1])};
 return w.uniforms.clock;
}
export function createWorld(host,{type='home',onTalk,speech,isAway,initialMood=0,letterText='',skin=0,compactCanopy=false}={}){
 const night=skin===4||(!skin&&document.body.classList.contains('night')),reduce=matchMedia('(prefers-reduced-motion: reduce)').matches,random=rand(47);
 const renderer=new T.WebGLRenderer({alpha:true,antialias:true,powerPreference:'low-power'});
 renderer.setPixelRatio(Math.min(devicePixelRatio,1.6));
 renderer.setClearColor(night?0x334d62:0xaacaca);
 renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.32;
 renderer.domElement.className='world-canvas';renderer.domElement.setAttribute('aria-hidden','true');
 host.append(renderer.domElement);
 const scene=new T.Scene(),tex=haloTexture();
 const palette=!skin&&night?['#131c37','#313e5b','#33435b','#4d5d7c','#253653','#293b5c','#cbdaf5']:palettes[skin];
 scene.background=skyTexture(palette,night);
 scene.fog=new T.FogExp2(palette[1],skin?.031:.042);
 scene.add(new T.HemisphereLight(night?0xc1dfff:0xfff4df,!skin&&night?0x4c557d:0x75a48e,skin?(night?1.1:1.55):(night?1.65:2.5)));
 const skylight=new T.DirectionalLight(night?0xcedbff:0xffedbe,skin?(night?1.3:2.15):(night?1.25:2));
 skylight.position.set(-6,10,4);scene.add(skylight);
 const water=terrain(scene,type,tex,night,palette,skin),character=figure(scene);
 const speechAnchor=new T.Vector3();
 const groundShade=new T.Mesh(new T.PlaneGeometry(1.05,.75),new T.MeshBasicMaterial({map:tex,color:0x405b4e,transparent:true,opacity:.27,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1}));
 groundShade.rotation.x=-Math.PI/2;
 scene.add(groundShade);
 const camera=new T.PerspectiveCamera(35,1,.1,140);
 const look=type==='home'?v(.15,compactCanopy?1.49:1.8,0):type==='seal'?v(-3.7,1.25,.9):v(.2,1.2,.1);
 function resize(){
  const {width,height}=host.getBoundingClientRect();
  if(!width||!height)return;
  camera.aspect=width/height;
  if(type==='home'){
   camera.position.set(7.8,5.7,10.5);
   camera.fov=camera.aspect<1.2?43:38;
  }else if(type==='seal'){
   camera.position.set(-.6,4.5,7.6);
   camera.fov=camera.aspect<1.25?42:36;
  }else{
   camera.position.set(1.6,6.3,11.8);
   camera.fov=camera.aspect<1.25?51:42;
  }
  camera.lookAt(look);camera.updateProjectionMatrix();renderer.setSize(width,height,false);
 }
 const resizeObserver=new ResizeObserver(resize);resizeObserver.observe(host);resize();
 const pointer=new T.Vector2(),offset=new T.Vector2();
 renderer.domElement.onpointermove=e=>{
  if(reduce||type!=='home'||e.pointerType!=='mouse')return;
  const r=renderer.domElement.getBoundingClientRect();
  pointer.set((e.clientX-r.left)/r.width-.5,(e.clientY-r.top)/r.height-.5);
 };
 renderer.domElement.onpointerleave=()=>pointer.set(0,0);
 const cheeks=[-1,1].map(n=>mesh(character.head,ball,paint(0xff9797),n*.328,-.059,.274,.079,.035,.039));
 const accessory=skin?mesh(character.g,new T.TorusGeometry(.39,.075,8,22),paint(palette[3]),0,.94,0):null;
 if(accessory)accessory.rotation.x=Math.PI/2;
 let emotion=0;
 function expression(index){
  emotion=index;
  cheeks.forEach(node=>node.visible=index===1||index===3);
  character.eyes.forEach((eye,i)=>{
   eye.scale.y=[.062,.021,.015,.045,.087][index];
   eye.rotation.z=(i?1:-1)*(index===1?-.35:index===2?.18:0);
  });
 }
 expression(0);
 const start=performance.now(),driftBottle=type==='home'?null:bottle(scene),lanterns=[],particles=[];
 const ripple=type==='home'?null:mesh(scene,new T.RingGeometry(.89,1,40),tone(0xe7fff2,0),0,.036,0);
 if(ripple)ripple.rotation.x=-Math.PI/2;
 const letter=type==='seal'?new T.Group():null;
 let letterTexture;
 if(letter){
  scene.add(letter);mesh(letter,cube,paint(0xffedc1),0,0,0,1.15,.78,.04);
  const sheet=document.createElement('canvas');sheet.width=380;sheet.height=252;
  const ink=sheet.getContext('2d');
  ink.fillStyle='#fff3d2';ink.fillRect(0,0,380,252);ink.strokeStyle='#dfc493';ink.strokeRect(13,13,354,226);
  ink.font='21px Microsoft YaHei';ink.fillStyle='#735745';ink.textBaseline='top';
  const letters=[...letterText.replace(/\s+/g,' ')],count=15;
  for(let row=0;row<5;row++)ink.fillText(letters.slice(row*count,(row+1)*count).join('')+(row===4&&letters.length>75?'…':''),26,29+row*36);
  letterTexture=new T.CanvasTexture(sheet);letterTexture.colorSpace=T.SRGBColorSpace;
  mesh(letter,new T.PlaneGeometry(1.12,.745),new T.MeshBasicMaterial({map:letterTexture}),0,0,.023);
 }
 const particleCount=type==='home'?47:56;
 for(let i=0;i<particleCount;i++){
  const x=(random()-.5)*(type==='home'?9:19),z=(random()-.5)*7,y=.28+random()*4,phase=random()*Math.PI*2;
  const p=light(scene,tex,x,y,z,night?0xffe3a3:0xffe7a6,.09+random()*.27,.65);
  particles.push({p,x,z,y,phase});
 }
 let frame,last=performance.now(),disposed=false,gesture='idle',actionUntil=0,reveal=0,manualUntil=0;
 const target=v(1.77,.64,1.12),ray=new T.Raycaster(),ground=new T.Plane(v(0,1,0),-.59);
 character.g.position.copy(type==='home'?v(1.65,.62,1.18):v(-4.3,.60,-2.96));
 let ended=false,resolveDone;
 const done=new Promise(resolve=>{resolveDone=resolve});
 const motion=(next='wave',duration=1600)=>{gesture=next;actionUntil=performance.now()+duration};
 function notice(){
  if(type!=='home')return;
  motion('wave');onTalk?.();
 }
 function tap(event){
  if(type!=='home')return;
  const r=renderer.domElement.getBoundingClientRect();
  const pointer=new T.Vector2((event.clientX-r.left)/r.width*2-1,-(event.clientY-r.top)/r.height*2+1);
  ray.setFromCamera(pointer,camera);
  if(ray.intersectObject(character.g,true).length){notice();return}
  const point=ray.ray.intersectPlane(ground,new T.Vector3());
  if(point){
   const x=(point.x-.25)/3.35,z=point.z/1.92,r=Math.hypot(x,z),scale=Math.max(1,r);
   target.set(.25+x/scale*3.25,.62,Math.max(.83,z/scale*1.86));manualUntil=performance.now()+17000;
  }
 }
 renderer.domElement.addEventListener('pointerup',tap);
 function found(index){
  if(disposed||type!=='river')return;
  const x=-3.9+index*1.22,z=driftBottle.position.z+.34+(index%2?-.8:.48);
  const model=bottle(scene,index%2?0xffd498:0xc3adeb);model.scale.setScalar(.69);
  model.position.set(x,.018,z);model.rotation.z=-.69;
  const glow=light(scene,tex,x,.48,z,0xffdc90,1.84,.91);
  const fire=Array.from({length:10},(_,i)=>light(scene,tex,x,.4,z,i%2?0xffd891:0xfff5d3,.25,.69));
  lanterns.push({model,glow,fire,x,z,at:performance.now()});
  reveal=performance.now();
 }
 if(isAway){
  expression(initialMood);
  character.g.rotation.y=.36;
  try{
   const lastPose=JSON.parse(sessionStorage.getItem('island-pose'));
   if(lastPose?.length===3&&lastPose.every(Number.isFinite)){
    character.g.position.set(lastPose[0],.62,lastPose[1]);
    character.g.rotation.y=lastPose[2];
   }
  }catch{}
  target.copy(character.g.position);
  window.addEventListener('pagehide',savePose);
 }
 function savePose(){
  const {position,rotation}=character.g;
  sessionStorage.setItem('island-pose',JSON.stringify([position.x,position.z,rotation.y]));
 }
 function tick(now){
  if(disposed)return;
  if(!host.isConnected){dispose();return}
  frame=requestAnimationFrame(tick);
  const dt=Math.min(.065,(now-last)/1000);last=now;
  const t=(now-start)/1000,alive=reduce?0:t,active=now<actionUntil;
  water.value=alive;
  for(const {p,x,y,z,phase} of particles){
   p.position.set(x+Math.sin(alive*.61+phase)*.27,y+Math.sin(alive*.9+phase)*.25,z+Math.cos(alive*.42+phase)*.38);
   p.material.opacity=.34+Math.sin(alive*1.3+phase)*.25;
  }
  if(type==='home'){
   offset.lerp(pointer,1-Math.exp(-dt*5));
   camera.position.set(7.8+offset.x*2.3,5.7-offset.y*1.25,10.5);
   camera.lookAt(look);
   if(now>manualUntil&&!active&&!reduce&&t>3.7){
    const age=(t-3.7)*.31;
    target.set(1.46+Math.sin(age)*1.38,.62,1.12+Math.sin(age*1.36)*.42);
   }
   const pos=character.g.position,delta=target.clone().sub(pos),moving=!reduce&&!active&&delta.length()>.04;
   if(moving){
    const turn=Math.atan2(delta.x,delta.z);
    character.g.rotation.y+=Math.atan2(Math.sin(turn-character.g.rotation.y),Math.cos(turn-character.g.rotation.y))*Math.min(1,dt*6);
    pos.addScaledVector(delta.normalize(),Math.min(.65*dt,pos.distanceTo(target)));
   }else if(active){
    character.g.rotation.y+=Math.atan2(Math.sin(.36-character.g.rotation.y),Math.cos(.36-character.g.rotation.y))*Math.min(1,dt*6);
   }
   pos.y=.62+(moving?Math.abs(Math.sin(alive*12))*.052:Math.sin(alive*2)*.018);
   character.legs.forEach((leg,i)=>{leg.rotation.x=moving?Math.sin(alive*12+i*Math.PI)*.68:0});
   character.arms.forEach((arm,i)=>{arm.rotation.x=moving?Math.sin(alive*12+i*Math.PI+Math.PI)*.4:0});
   character.arms[1].rotation.z=active&&gesture==='wave'&&!reduce?1.55+Math.sin(alive*9)*.29:.32;
   character.head.rotation.x=active&&gesture==='nod'&&!reduce?Math.sin(alive*9)*.15:0;
   character.head.rotation.z=active&&gesture==='listen'?.17:Math.sin(alive*1.7)*.035;
   character.head.rotation.z+=emotion===3?.25:emotion===4?-.17:0;
   if(emotion===2)character.head.rotation.x+=.24;
   character.tail.rotation.y=Math.sin(alive*(active?9:3))*.35;
  }else if(type==='seal'){
   character.g.position.set(-5.1,.63,-2.95);
   character.g.rotation.y=.63;
   const slip=smooth(.3,1.2,t),send=smooth(1.45,2.4,t),p=reduce?1:slip;
   driftBottle.position.set(-3.7+send*.62,.48+Math.sin(send*Math.PI)*.73-send*.53,.35+send*.19);
   driftBottle.rotation.z=-send*.95;driftBottle.scale.setScalar(1.22);
   letter.position.set(-3.7,mix(2.95,1.22,p),.35);letter.rotation.set(-.1-p*.8,0,-.2*p);
   letter.scale.setScalar(1-p*.81);letter.visible=p<.98&&!reduce;
   if((t>=2.67||reduce)&&!ended){ended=true;resolveDone()}
  }else{
   const drop=reduce?1:smooth(.13,1.37,t);
   const distance=reduce?0:Math.max(0,t-1.35)*.40;
   const flow=distance<11.3?-3.64+distance:-7.6+(distance-11.3)%15.2;
   driftBottle.position.set(drop>.98?flow:mix(-4.15,-3.64,drop),mix(1.65,.02,drop)+Math.sin(alive*2.6)*.045,mix(-2.39,.32,drop)+Math.sin(alive*.64)*.18);
   driftBottle.rotation.z=-drop*1.16+Math.sin(alive*1.87)*.11;driftBottle.rotation.y=.17+Math.sin(alive*.72)*.22;
   character.g.rotation.y=.48;
   character.head.rotation.z=drop>.95?.10:-.12;
   character.arms[1].rotation.x=(1-drop)*-.9+(now-reveal<1050?-.45:0);
  }
  for(const {model,glow,fire,x,z,at} of lanterns){
   const age=(now-at)/1000,level=reduce?1:smooth(0,.34,age);
   model.position.y=.035+Math.sin(alive*2+at)*.045;
   glow.material.opacity=(.64+Math.sin(alive*2.1)*.16)*level;
   fire.forEach((p,i)=>{const angle=i*.62+alive*1.02;p.position.set(x+Math.cos(angle)*(.3+i*.034),.32+Math.sin(angle*1.4)*.20+i*.035,z+Math.sin(angle)*.47);p.material.opacity=level*(.41+.28*Math.sin(angle*2))});
  }
  groundShade.position.set(character.g.position.x,.645,character.g.position.z);
  if(ripple){
   const age=t-(type==='seal'?2.16:1.23),size=clamp(age,0,1)*.80+.13;
   ripple.position.x=type==='seal'?-3.12:-3.64;
   ripple.position.z=type==='seal'?.53:.28;
   ripple.scale.setScalar(size);
   ripple.material.opacity=reduce||age<0?0:(1-smooth(0,1.15,age))*.66;
  }
  if(isAway)character.g.visible=groundShade.visible=!isAway();
  renderer.render(scene,camera);
  if(speech&&!speech.hidden){
   character.head.getWorldPosition(speechAnchor).project(camera);
   const x=clamp((speechAnchor.x+1)*50,11,89);
   const y=(1-speechAnchor.y)*50;
   speech.style.setProperty('--pet-x',x+'%');
   speech.style.setProperty('--pet-y',y+'%');
   speech.dataset.side=x>50?'left':'right';
  }
 }
 function dispose(){
  if(isAway){savePose();window.removeEventListener('pagehide',savePose)}
  if(disposed)return;disposed=true;resolveDone();
  cancelAnimationFrame(frame);resizeObserver.disconnect();renderer.domElement.removeEventListener('pointerup',tap);
  const geometry=new Set(),materials=new Set();
  scene.traverse(node=>{if(node.geometry&&!([ball,facet,cube,tube].includes(node.geometry)))geometry.add(node.geometry);for(const m of (Array.isArray(node.material)?node.material:[node.material]))if(m)materials.add(m)});
  scene.traverse(node=>{if(node.isInstancedMesh)node.dispose()});
  geometry.forEach(g=>g.dispose());materials.forEach(m=>m.dispose());scene.background.dispose();tex.dispose();letterTexture?.dispose();
  renderer.dispose();renderer.forceContextLoss();renderer.domElement.remove();
 }
 frame=requestAnimationFrame(tick);
 return {dispose,done,found,motion,expression,talk:notice};
}
