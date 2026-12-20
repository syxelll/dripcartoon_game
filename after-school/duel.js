import {makeBrain} from './brain.js';
const strikes={
  jab:{time:.25,end:.52,reach:1.10,dot:.76,power:10},
  kick:{time:.44,end:.83,reach:1.55,dot:.77,power:17},
  grab:{time:.32,end:.70,reach:.86,dot:.81,power:22},
  dodge:{time:Infinity,end:.4}
};
const clamp=(x,l,h)=>Math.min(h,Math.max(l,x));
const lim=f=>{f.x=clamp(f.x,-3.2,3.2);f.z=clamp(f.z,-1.8,1.8);};
const dist=(a,b)=>Math.hypot(b.x-a.x,b.z-a.z);
function spawn(side) {
  return {x:-side*1.25,z:side*.14,dx:side,dz:0,hp:100,block:false,down:0,stun:0,cooldown:0,
    moving:false,forward:0,side:0,attack:null,throwPose:null,lock:0,slideX:0,slideZ:0};
}
function face(f,p) {
  const d=dist(f,p)||1;
  f.dx=(p.x-f.x)/d;f.dz=(p.z-f.z)/d;
}
function steer(f,other,input,dt) {
  f.moving=f.block=false;
  f.forward=f.side=0;
  for(const key of ['down','stun','cooldown','lock']) f[key]=Math.max(0,f[key]-dt);
  f.x+=f.slideX*dt;f.z+=f.slideZ*dt;
  f.slideX*=Math.exp(-dt*12); f.slideZ*=Math.exp(-dt*12);
  if(f.down||f.stun||f.lock||f.hp<=0)return;
  if(!f.attack) {
    face(f,other);
    if(input.action && !f.cooldown) {
      f.attack={type:input.action,time:0,side:Math.sign(input.side)||1,hit:false};
      f.cooldown=strikes[input.action].end+(input.action==='dodge'?.38:0);
    } else {
      f.block=!!input.block;
      const length=Math.max(1,Math.hypot(input.forward,input.side));
      f.forward=input.forward/length;
      f.side=input.side/length;
      const speed=dt*(f.block?.93:2.34);
      f.x+=speed*(f.dx*f.forward-f.dz*f.side);
      f.z+=speed*(f.dz*f.forward+f.dx*f.side);
      f.moving=!!(f.forward||f.side);
    }
  }
  const a=f.attack;
  if(!a)return;
  a.time+=dt;
  if (a.type==='dodge') {
    const shift=a.side*dt*4.5*Math.sin(a.time/.4*Math.PI);
    f.x-=shift*f.dz; f.z+=shift*f.dx;
  }
}
function separate(a,b) {
  lim(a);lim(b);
  const gap=dist(a,b);
  if(gap>=.61)return;
  const x=gap?(a.x-b.x)/gap:-1,z=gap?(a.z-b.z)/gap:0;
  for(let i=0;i<3;i++){
    const adjust=(.61-dist(a,b))*.5;
    a.x+=x*adjust;a.z+=z*adjust;b.x-=x*adjust;b.z-=z*adjust;
    lim(a);lim(b);
  }
}
function contact(f,p){
  if(!f.attack)return;
  const a=f.attack,stats=strikes[a.type];
  if(a.time<stats.time || a.checked)return;
  a.checked=true;
  const gap=dist(f,p);
  const dot=(f.dx*(p.x-f.x)+f.dz*(p.z-f.z))/(gap||1);
  const dodging=p.attack?.type==='dodge' && p.attack.time>.035 && p.attack.time<.31;
  if(p.down || p.lock || dodging || gap>stats.reach || dot<stats.dot)return;
  a.hit=true;
  return a.type;
}
export function createDuel(index,throwDuration,effect=()=>{}) {
  const fighters=[spawn(1),spawn(-1)];
  const [a,b]=fighters;
  const brain=makeBrain(index);
  const game={fighters,remaining:60,result:null,idea:'Присматривается',pair:null,step};
  function grab(f,p){
    face(f,p);face(p,f);
    for (const obj of fighters) {
      obj.attack=null;obj.block=obj.moving=false;
      obj.stun=obj.slideX=obj.slideZ=0;
      obj.throwPose={role:obj===f?'throw':'thrown',time:0};
    }
    game.pair={f,p,x:f.x,z:f.z,t:0,range:dist(f,p)};
    game.idea=f===a?'Попался на захвате':'Проводит бросок';
    effect('grip',f,p,false);
  }
  function toss(dt){
    const g=game.pair,{f,p}=g;
    g.t+=dt;
    f.throwPose.time=p.throwPose.time=g.t;
    // Make room for the shared authored throw as the two fighters grapple.
    const blend=1-(1-Math.min(1,g.t/.55))**3;
    f.x=g.x+blend*(clamp(g.x+1.95*f.dx,-3.2,3.2)-1.95*f.dx-g.x);
    f.z=g.z+blend*(clamp(g.z+1.95*f.dz,-1.8,1.8)-1.95*f.dz-g.z);
    const gap=g.range+(.52-g.range)*Math.min(1,g.t/.12);
    p.x=f.x+gap*f.dx;p.z=f.z+gap*f.dz;
    if(g.t<throwDuration)return;
    p.x=f.x+1.95*f.dx;p.z=f.z+1.95*f.dz;
    f.x+=1.01*f.dx;f.z+=1.01*f.dz;
    p.throwPose=f.throwPose=null;
    p.hp=Math.max(0,p.hp-strikes.grab.power);
    p.down=.95;f.cooldown=1.04;f.lock=.47;
    game.pair=null;
    effect('grab',f,p,false);
  }
  function hit(f,p,type){
    const blocked=p.block;
    p.hp=Math.max(0,p.hp-(blocked?1:strikes[type].power));
    if(!blocked){
      p.attack=null;
      p.stun=type==='kick'?.34:.23;
      p.cooldown=Math.min(p.cooldown,p.stun);
    }
    const force=blocked?1.6:type==='kick'?5:2;
    p.slideX=force*f.dx;p.slideZ=force*f.dz;
    effect(type,f,p,blocked);
  }
  function step(input,dt) {
    if(game.result)return;
    game.remaining=Math.max(0,game.remaining-dt);
    if(game.pair)toss(dt);
    else {
      const bot=brain(b,a,dt);
      game.idea=bot.intent;
      steer(a,b,input,dt);steer(b,a,bot,dt);
      separate(a,b);
      const first=contact(a,b),second=contact(b,a);
      if(first==='grab'&&second==='grab') {
        for (const f of fighters) {f.attack=null;f.stun=.17;f.slideX=-3*f.dx;f.slideZ=-3*f.dz;}
      } else if(first==='grab'&&!second)grab(a,b);
      else if(second==='grab'&&!first)grab(b,a);
      else {
        if(first&&first!=='grab')hit(a,b,first);
        if(second&&second!=='grab')hit(b,a,second);
      }
      for(const f of fighters)if(f.attack&&f.attack.time>=strikes[f.attack.type].end)f.attack=null;
    }
    if(!game.pair && (!a.hp || !b.hp || !game.remaining)) {
      game.result=a.hp===b.hp?'draw':a.hp>b.hp?'win':'loss';
      for(const f of fighters) {f.moving=f.block=false;f.attack=null;}
    }
  }
  return game;
}
