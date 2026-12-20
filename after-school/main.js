import * as T from '../vendor/three.module.js';
import {createActors} from './poses.js';
import {createDuel} from './duel.js';
import {rivals} from './brain.js';
import {loadSchoolToilet} from '../school-toilet.js';
import {createCombatEffects} from '../combat-effects.js';

const $=id=>document.getElementById(id);
const body=document.body;
const mobile=matchMedia('(pointer:coarse)').matches;
const held=new Set(),touches=new Map(), actions={KeyJ:'jab',KeyK:'kick',KeyE:'grab',KeyQ:'dodge',Space:'dodge'};
let index=0, duel, phase='loading',hints=true, shake=0,delay=0,buffer=0,move,audio;
let yaw,zoom,cx,cy,cz;
const z0=2.05;
const clip=new T.Plane();
const camera=new T.PerspectiveCamera(40,1,.05,50);
const scene=new T.Scene(),stage=new T.Group();
scene.add(stage);
stage.position.z=z0;
scene.background=new T.Color(0x313541);
let actors,effects,renderer;

function marker(player){
  const group=new T.Group();
  const arc=(r,s,color,opacity)=>{
    const mesh=new T.Mesh(new T.RingGeometry(r,s,100),new T.MeshBasicMaterial({color,transparent:true,opacity,depthWrite:false}));
    mesh.rotation.x=-Math.PI/2;
    group.add(mesh);
    return mesh;
  };
  arc(.39,.48,0x06121b,.66);
  const band=arc(.402,.468,0xeaff37,.95);
  band.position.y=.002;
  if(player)band.scale.setScalar(.98);
  stage.add(group);
  return f=>{
    group.visible=!f.throwPose && f.hp>0 && !f.down;
    group.position.set(f.x,.016,f.z);
    band.geometry.setDrawRange(0,f.hp*6);
    if(!player)band.material.color.set(f.hp>55?0x52fbe1:f.hp>25?0xffc641:0xff4148);
  };
}
const markers=[marker(true),marker(false)];

function resize(){
  renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,mobile?1.5:1.6,Math.sqrt(2800000/(innerWidth*innerHeight))));
  renderer.setSize(innerWidth,innerHeight,false);
  camera.aspect=innerWidth/innerHeight;
  camera.fov=camera.aspect<1?53:40;
  camera.updateProjectionMatrix();
  zoom=undefined;
}
function follow(dt){
  const [a,b]=duel.fighters;
  const start=phase==='menu',aspect=camera.aspect,portrait=aspect<1;
  const gap=Math.hypot(a.x-b.x,a.z-b.z);
  const wanted=Math.atan2(b.z-a.z,b.x-a.x);
  const turn=Math.atan2(Math.sin(wanted-yaw),Math.cos(wanted-yaw));
  yaw+=turn*(1-Math.exp(-dt*8));
  const angle=yaw+(start?(portrait?2.65:1.93):(portrait?2.58:2.27));
  const tx=Math.cos(angle),tz=Math.sin(angle);
  const pair=duel.pair;
  let x=(a.x+b.x)/2,z=(a.z+b.z)/2;
  if(pair){
    const shift=.98*Math.min(1,pair.t/actors[0].throwDuration);
    x+=pair.f.dx*shift; z+=pair.f.dz*shift;
  }
  const ratio=1-Math.exp(-dt*10);
  cx+=(x-cx)*ratio;cz+=(z-cz)*ratio;
  const tangent=Math.tan(camera.fov*Math.PI/360);
  const minDist=Math.max(
    ...duel.fighters.map(f=>{
      const dx=f.x-cx,dz=f.z-cz;
      const depth=tx*dx+tz*dz;
      const width=Math.abs(dx*tz-dz*tx)+(portrait?.45:.55);
      return depth+Math.max(width/(aspect*tangent*.91), (start?1.65:portrait?1.36:1.43)/tangent);
    })
  );
  const dest=Math.max(minDist,(start?1.64:1.36)/tangent+.14*gap);
  zoom=zoom==null?dest:Math.max(minDist,zoom+(dest-zoom)*(1-Math.exp(-dt*5)));
  const low=a.down||b.down||!a.hp||!b.hp;
  const lift=pair?.16*Math.sin(Math.PI*Math.min(1,pair.t/actors[0].throwDuration)):0;
  const targetY=start?.74:low?.66:.875+lift;
  cy=cy==null?targetY:cy+(targetY-cy)*(1-Math.exp(-dt*13));
  const jiggle=()=>shake*(Math.random()-.5);
  camera.position.set(cx+tx*zoom+jiggle(),(portrait?1.82:1.55)+.06*gap+jiggle(),cz+tz*zoom+z0);
  camera.lookAt(cx,cy+jiggle(),cz+z0);
  // Hide only the near side of the walls and fixtures. The floor stays uncut.
  clip.normal.set(-tx,0,-tz);
  clip.constant=tx*cx+tz*(cz+z0)+1.07+Math.max(...duel.fighters.map(f=>(f.x-cx)*tx+(f.z-cz)*tz));
  camera.updateProjectionMatrix();
  shake*=Math.exp(-dt*16);
}
function sound(freq,volume,length) {
  if(!audio || audio.state!=='running')return;
  const osc=audio.createOscillator(),gain=audio.createGain(),t=audio.currentTime;
  osc.type='triangle';osc.frequency.setValueAtTime(freq,t);
  osc.frequency.exponentialRampToValueAtTime(42,t+length);
  gain.gain.setValueAtTime(volume,t);gain.gain.exponentialRampToValueAtTime(.001,t+length);
  osc.connect(gain).connect(audio.destination);osc.start(t);osc.stop(t+length);
}
function impact(type,f,p,blocked){
  if(type==='grip'){sound(195,.18,.09);return;}
  const ground=type==='grab',kick=type==='kick';
  const at=new T.Vector3(p.x-f.dx*.18,ground?.13:kick?1.08:1.40,z0+p.z-f.dz*.18);
  effects.hit(at,{direction:f===duel.fighters[0]?1:-1,blocked,kick,finisher:ground});
  if(ground)effects.dust(at,{strength:1.35});
  shake=blocked?.026:ground?.16:kick?.11:.063;
  sound(blocked?440:ground?110:kick?155:240,blocked?.13:.37,ground?.34:.18);
  if(p===duel.fighters[0]&&!blocked) $('flash').animate([{boxShadow:'inset 0 0 15vh #ff452e75'},{boxShadow:'inset 0 0 10vh #ff452e00'}],{duration:280});
}
function clearInput(){
  held.clear();touches.clear();
  for(const b of document.querySelectorAll('.pressed'))b.classList.remove('pressed');
  buffer=0;move=null;
}
function setPhase(next){
  phase=body.dataset.phase=next;
  clearInput();
  if(document.activeElement instanceof HTMLButtonElement)document.activeElement.blur();
}
function reset(n){
  index=n;
  duel=createDuel(index,actors[0].throwDuration,impact);
  const r=rivals[n];
  actors[1].setOutfit(r.outfit);
  $('tactic').textContent=r.hint;
  $('rival').textContent=r.name;
  Array.from($('roster').children).forEach((b,i)=>b.setAttribute('aria-pressed',String(i===index)));
  effects.reset();
  yaw=-.1115;cx=cz=shake=lag=0;cy=zoom=undefined;
  hud();
}
function start(n=index){
  if(window.AudioContext){
    audio??=new AudioContext();
    audio.resume().catch(()=>{});
  }
  reset(n);setPhase('fight');
  sound(680,.11,.24);
}
function hud(){
  const [a,b]=duel.fighters;
  $('aHP').textContent=a.hp;$('bHP').textContent=b.hp;
  $('barA').style.width=a.hp+'%';$('barB').style.width=b.hp+'%';
  $('time').textContent=String(Math.ceil(duel.remaining)).padStart(2,'0');
  $('idea').textContent=duel.idea;
  $('idea').classList.toggle('warn',/Готовит|Тянется|Ловит|Идёт на бросок/.test(duel.idea));
}
function overlay(pause){
  setPhase(pause?'pause':'end');
  const [a,b]=duel.fighters;
  const won=duel.result==='win', draw=duel.result==='draw';
  $('stat').textContent=pause?'После звонка':(!a.hp||!b.hp?'Нокаут':'Время вышло')+'  /  '+a.hp+' – '+b.hp;
  $('title').textContent=pause?'Пауза':draw?'Ничья':won?'Победа':'Поражение';
  $('recap').textContent=pause?'Нокаутируй соперника или сохрани больше здоровья к концу минуты.':won?'Следующий соперник — '+rivals[(index+1)%rivals.length].name:rivals[index].hint;
  $('again').textContent=pause?'Продолжить':won?'Следующий бой':'Реванш';
}
function resume(){
  if(phase==='menu')start();
  else if(phase==='pause')setPhase('fight');
  else if(phase==='end')start(duel.result==='win'?(index+1)%rivals.length:index);
}
function press(code){
  if(phase!=='fight')return;
  held.add(code);
  if(actions[code]){move=actions[code];buffer=.155;}
}
function controls(){
  for(const [i,r] of rivals.entries()){
    const btn=document.createElement('button');
    btn.innerHTML='<em>0'+(i+1)+'</em><span>'+r.name+'<small>'+r.style+'</small></span>';
    btn.onclick=()=>reset(i);
    $('roster').appendChild(btn);
  }
  $('start').onclick=()=>start();
  $('back').onclick=()=>{setPhase('menu');reset(index);};
  $('pause').onclick=()=>{if(phase==='fight')overlay(true);};
  $('again').onclick=resume;
  $('hints').onclick=()=>{
    hints=!hints;
    $('hints').setAttribute('aria-pressed',String(hints));
    $('idea').hidden=!hints;
  };
  addEventListener('keydown',e=>{
    if(e.repeat||e.metaKey||e.ctrlKey||e.altKey)return;
    if(e.code==='Enter'){
      if(document.activeElement instanceof HTMLButtonElement)return;
      e.preventDefault();resume();
    }
    if(e.code==='Escape'){
      if(phase==='fight')overlay(true);
      else if(phase==='pause')resume();
    }
    if(phase==='menu'&&/^Digit[123]$/.test(e.code))reset(Number(e.code.slice(-1))-1);
    if(e.code==='Space')e.preventDefault();
    press(e.code);
  });
  addEventListener('keyup',e=>held.delete(e.code));
  addEventListener('blur',()=>{if(phase==='fight')overlay(true);});
  document.addEventListener('visibilitychange',()=>{if(document.hidden&&phase==='fight')overlay(true);});
  document.querySelectorAll('[data-key]').forEach(btn=>{
    const code=btn.dataset.key;
    btn.onpointerdown=e=>{
      e.preventDefault();btn.setPointerCapture(e.pointerId);
      touches.set(e.pointerId,code);btn.classList.add('pressed');press(code);
    };
    btn.onlostpointercapture=e=>{
      touches.delete(e.pointerId);
      if(!Array.from(touches.values()).includes(code)){
        btn.classList.remove('pressed');held.delete(code);
      }
    };
    btn.oncontextmenu=e=>e.preventDefault();
  });
}
const clock=new T.Clock();
let lag=0;
function tick(){
  const dt=Math.min(.09,clock.getDelta());
  if(phase==='fight'){
    lag+=dt;
    const d=1/90, player=duel.fighters[0];
    while(lag>=d && !duel.result){
      lag-=d;
      const allowed=!player.cooldown&&!player.attack&&!player.lock&&!player.stun&&!player.down&&!duel.pair;
      const action=buffer>0&&allowed?move:undefined;
      buffer=action?0:buffer-d;
      duel.step({forward:+held.has('KeyW')-held.has('KeyS'),side:+held.has('KeyD')-held.has('KeyA'),block:held.has('KeyL'),action},d);
    }
    hud();
    if(duel.result){setPhase('finish');delay=1.1;lag=0;}
  }
  if(phase==='finish'){
    delay-=dt;
    if(delay<=0)overlay(false);
  }
  if(phase!=='pause'&&phase!=='end'){
    for(const [i,f] of duel.fighters.entries()){
      actors[i].update(f,dt);markers[i](f);
    }
    follow(dt);effects.update(dt,camera);
  }
  renderer.render(scene,camera);
  requestAnimationFrame(tick);
}
async function boot(){
  renderer=new T.WebGLRenderer({canvas:$('arena'),antialias:true,powerPreference:'high-performance'});
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap;
  renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.06;
  resize();addEventListener('resize',resize);
  const [models,school]=await Promise.all([createActors(stage),loadSchoolToilet({x:0,mobile})]);
  actors=models;
  const room=school.root.children[0],opposite=new T.Group();
  opposite.position.z=z0*2/room.scale.z;
  opposite.rotation.y=Math.PI;
  for(const name of ['Wall','Fixtures','Outside','Graffiti']){
    const original=room.getObjectByName(name);
    if(original)opposite.add(original.clone());
  }
  room.add(opposite);
  renderer.localClippingEnabled=true;
  room.traverse(obj=>{
    if(obj.isMesh && !obj.receiveShadow)obj.material.clippingPlanes=[clip];
  });
  scene.add(school.root);
  effects=createCombatEffects(scene,{mobile});
  controls();reset(0);setPhase('menu');
  tick();
}
boot().catch(error=>{
  console.error(error);setPhase('loading');
  $('status').textContent='Не удалось загрузить арену. Проверь WebGL 2 и открой файл в актуальном Chrome или Edge.';
});
