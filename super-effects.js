import * as THREE from './vendor/three.module.js';

const {sin,cos,PI} = Math;
const {smoothstep,clamp} = THREE.MathUtils;
const tau = PI * 2;
const color = hex => new THREE.Color(hex);
const acid = color(0xa6ec1b), green = color(0x43b816), shadow = color(0x187830);
const lemon = color(0xf8ff91), lime = color(0xcfff19), ice = color(0xf6ffdb);
const red = color(0xff3d0a), amber = color(0xff9818), white = color(0xfffbc4);
const cobalt = color(0x255aff), cyan = color(0x42eaff), flash = color(0xf4ffff);
const surface = {toneMapped:false, fog:false, depthWrite:false, transparent:true};
const fade = (t,a,b,c,d) => smoothstep(t,a,b)*(1-smoothstep(t,c,d));
const streamBands = [
  [-1,-.38,shadow,green],[-.38,.46,green,acid],
  [.46,.79,acid,lemon],[.79,1,lemon,acid]
];

// All ribbons, highlights and tapered sparks of an attack share one draw call.
// Coordinates are relative to the moving joint, with positive X facing the rival.
function brush(root) {
  const capacity = 768;
  const position = new THREE.BufferAttribute(new Float32Array(3*capacity),3);
  const rgba = new THREE.BufferAttribute(new Float32Array(4*capacity),4);
  const triangles = new THREE.BufferAttribute(new Uint16Array(3*capacity),1);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position',position.setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('color',rgba.setUsage(THREE.DynamicDrawUsage));
  geo.setIndex(triangles.setUsage(THREE.DynamicDrawUsage));
  const mesh = new THREE.Mesh(geo,new THREE.MeshBasicMaterial({
    ...surface,vertexColors:true,side:THREE.DoubleSide
  }));
  mesh.material.forceSinglePass = true;
  mesh.frustumCulled = false;
  root.add(mesh);
  let count, indices;
  function edge(i,x,y,z,dx,dy,a,b,alpha=1) {
    position.setXYZ(count,x-dx,y-dy,z);
    position.setXYZ(count+1,x+dx,y+dy,z);
    rgba.setXYZW(count,a.r,a.g,a.b,alpha);
    rgba.setXYZW(count+1,b.r,b.g,b.b,alpha);
    if (i) {
      triangles.setXYZ(indices,count-2,count-1,count);
      triangles.setXYZ(indices+3,count,count-1,count+1);
      indices+=6;
    }
    count+=2;
  }
  function streak(x,y,z,angle,length,width,tint,hot,opacity) {
    const dx=cos(angle),dy=sin(angle);
    edge(0,x-length*dx,y-length*dy,z,0,0,tint,tint,0);
    edge(1,x,y,z,-dy*width,dx*width,tint,hot,opacity);
    edge(2,x+dx*width*2,y+dy*width*2,z,0,0,hot,hot,opacity);
  }
  function arc(x,y,z,r,from,sweep,width,tint,hot,alpha) {
    for(let i=0;i<=30;i++) {
      const t=i/30, a=from+sweep*t, w=width*sin(PI*t);
      const dx=cos(a),dy=sin(a);
      edge(i,x+dx*r,y+dy*r,z,dx*w,dy*w,tint,hot,alpha);
    }
  }
  function commit() {
    mesh.visible = indices>0;
    geo.setDrawRange(0,indices);
    for(const a of [position,rgba,triangles]) {
      a.clearUpdateRanges();
      a.addUpdateRange(0,a===triangles?indices:count*a.itemSize);
      a.needsUpdate = true;
    }
  }
  return {edge,streak,arc,commit,begin(){count=indices=0;}};
}

// One instanced mesh of liquid drops. A pale cap and dark underside keep the
// droplets readable against both the sunset and the neon night backgrounds.
function droplets(root) {
  const geo = new THREE.SphereGeometry(1,10,8);
  const normals=geo.getAttribute('normal'), tints=[];
  for(let i=0;i<normals.count;i++){
    const y=normals.getY(i);
    const c=shadow.clone().lerp(acid,smoothstep(y,-1,.42)).lerp(lemon,smoothstep(y,.46,.91));
    tints.push(c.r,c.g,c.b);
  }
  geo.setAttribute('color',new THREE.Float32BufferAttribute(tints,3));
  const mesh=new THREE.InstancedMesh(geo,new THREE.MeshBasicMaterial({...surface,vertexColors:true}),64);
  mesh.frustumCulled=false;
  mesh.renderOrder=1;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  root.add(mesh);
  const mat=new THREE.Matrix4();
  return {
    begin(){mesh.count=0;},
    add(x,y,z,w,h,angle=0) {
      if(w<=.001 || h<=.001) return;
      const c=cos(angle),s=sin(angle);
      mat.set(c*w,-s*h,0,x, s*w,c*h,0,y, 0,0,h,z, 0,0,0,1);
      mesh.setMatrixAt(mesh.count++,mat);
    },
    commit(){
      mesh.visible=mesh.count>0;
      if(mesh.visible) mesh.instanceMatrix.needsUpdate=true;
    }
  };
}

function glowMap() {
  const bytes=new Uint8Array(64*64*4);
  for(let i=0;i<4096;i++){
    const d=Math.hypot((i%64)-31.5,Math.floor(i/64)-31.5)/32;
    bytes.set([255,255,255,255*Math.max(0,1-d)**2.8],i*4);
  }
  const map=new THREE.DataTexture(bytes,64,64);
  map.magFilter=map.minFilter=THREE.LinearFilter;
  map.needsUpdate=true;
  return map;
}

function createEmitter(scene,map) {
  const root=new THREE.Group();
  root.visible=false;
  root.renderOrder=13;
  scene.add(root);
  const {arc,edge,streak,begin,commit}=brush(root);
  const drops=droplets(root);
  const flare=new THREE.Sprite(new THREE.SpriteMaterial({...surface,map,blending:THREE.AdditiveBlending}));
  root.add(flare);
  const target=new THREE.Vector3();
  let source,anchor;
  function glow(x,y,z,size,tint,power) {
    flare.visible=power>.001;
    flare.position.set(x,y,z);
    flare.scale.setScalar(size);
    flare.material.color.copy(tint);
    flare.material.opacity=power;
  }

  function spray(t,range,drop,hit) {
    const flow=fade(t,.34,.45,.84,.99);
    const charge=fade(t,.06,.33,.41,.69);
    glow(.08,0,.07,.63,acid,.8*charge);
    // Expanding seed bubbles around the mouth during the wind-up.
    for(let i=0;i<6;i++) {
      const a=i*2.4+t*8;
      drops.add(.07+.07*cos(a),.07*sin(a)+t*.13,.04,.019*charge,.024*charge);
    }
    if(t<.34)return;
    const front=smoothstep(t,.34,.47),back=smoothstep(t,.82,1);
    const phase=u=>22*u-43*t;
    const y=u=>drop*u+.48*u*(1-u)+.018*sin(phase(u));
    // Four connected bands form a curved stream with a shaded belly, foam
    // and a specular crest. The release travels down the same ballistic arc.
    if(flow>0) {
      for(const [low,high,a,b] of streamBands) {
        for(let i=0;i<=32;i++) {
          const u=back+(front-back)*(i/32);
          const radius=(.032+.105*u+.013*sin(phase(u)))*Math.sqrt(flow);
          edge(i,u*range,y(u)+radius*(low+high)/2,.022+.18*u,
            0,radius*(high-low)/2,a,b);
        }
      }
      for(let i=0;i<26;i++) {
        const u=(i*.618+t*3.8)%1;
        if(u<back || u>front) continue;
        const radius=(.011+.03*(.5+.5*cos(i*8)))*Math.sqrt(flow);
        drops.add(range*u,y(u)+(.044+.18*u)*sin(i*4.3),.035+.16*u+.08*cos(i),radius*1.6,radius,-u*.55);
      }
      drops.add(range*front,y(front),.18*front,.1*flow,.12*flow);
    }
    // Back-splash from the opponent, or a falling end to a missed stream.
    for(let i=0;i<23;i++){
      const progress=(t-.45-(i%8)*.047)/.42;
      if(progress<=0 || progress>=1) continue;
      const vx=hit?-.48*cos(i*1.3):.28+.11*cos(i*3);
      const vy=.56*sin(i*2.3);
      const r=(.026+.026*(.5+.5*sin(i)))*(1-progress*progress);
      drops.add(range+vx*progress,drop+vy*progress-.9*progress*progress,
        .21+.2*sin(i*6)*progress,r,r*(1.3+progress),vx);
    }
  }

  function solar(t) {
    const heat=fade(t,.06,.55,.8,1.02),blaze=fade(t,.48,.65,.76,.98);
    glow(.01,.02,.12,.87+.38*blaze,amber,1.2*heat);
    // Plasma wraps the fist, then flares out along the rising punch.
    for(let i=0;i<3;i++) {
      const end=11*t+i*tau/3,r=.135+.026*i;
      arc(0,0,.085,r,end-2.2,2.2,.018*heat,red,white,heat);
    }
    for(let i=0;i<19;i++) {
      const u=(t*2.2+i*.618)%1,theta=i*2.4+t*5;
      const r=(.34-.18*u)*heat;
      streak(r*cos(theta),r*sin(theta),.11,theta+2,.16*u,.013,red,white,heat*sin(u*PI));
    }
    if(!blaze)return;
    for(let i=0;i<4;i++) {
      const r=.55+.066*i;
      const sweep=(1.34+.23*sin(i*2.1))*blaze;
      arc(-r,0,.11,r,-sweep,sweep+.21,.074-i*.015,i<2?red:amber,i===1?white:amber,.89*blaze);
    }
    for(let i=0;i<17;i++){
      const u=(t*3.9+i*.618)%1,a=-u*1.35;
      const r=.47+.33*((i*.39)%1);
      streak(r*cos(a)-.61,r*sin(a),.09,1.55+a,.19*blaze,.012,amber,white,(1-u)*blaze);
    }
  }

  function lightning(t) {
    const power=fade(t,.03,.22,.52,.76);
    const rush=fade(t,.22,.42,.54,.73);
    glow(0,0,.14,.9+.54*rush,cyan,power);
    if(!power)return;
    // The charge collapses into the slipstream of the right cross. Sample
    // the zigzags on the attack clock so that hit stop freezes every branch.
    const tick=Math.floor(t*21);
    for(let branch=0;branch<5;branch++) {
      const angle=PI+(branch-2)*(1.25-1.09*rush);
      const dx=cos(angle), dy=sin(angle);
      const length=(.22+.08*sin(7*branch+tick)+rush*(1.32-.2*Math.abs(branch-2)))*power;
      for(let layer=0;layer<2;layer++) {
        const tint=layer ? flash : cobalt;
        for(let i=0;i<=8;i++){
          const u=i/8;
          const kink=.081*sin(9*branch+tick+4*i)*sin(u*PI)*length;
          const w=(layer ? .008 : .025)*power*(1-u);
          // Let the long tails pass behind the fighter's face and torso.
          const z=.15-.7*rush*smoothstep(u,.15,.55);
          edge(i,u*length*dx-kink*dy,u*length*dy+kink*dx,z+.01*layer,
            -dy*w,dx*w,tint,layer ? flash : cyan,power);
        }
      }
    }
    // A broken halo opens up at full extension and disperses into sparks.
    const spread=smoothstep(t,.4,.76);
    for(let i=0;i<3;i++){
      const angle=9*t+i*tau/3;
      arc(0,0,.16,.15+.38*spread,angle,1.72,.022*power,cyan,flash,power);
    }
    for(let i=0;i<16;i++){
      const a=i*2.4,r=.13+(.28+.44*(i%4)/3)*spread;
      streak(r*cos(a),r*sin(a),.17,a,.23*rush,.015,cyan,flash,rush);
    }
  }

  function turbine(t,superMove) {
    const power=superMove?fade(t,.02,.38,.76,1.03):fade(t,.04,.18,.28,.52)*.64;
    const surge=superMove?fade(t,.26,.49,.69,.97):power;
    const z=.31;
    glow(0,0,z,1.3,lime,power*.55);
    for(let i=0;i<3;i++){
      const a=-18*t+i*2.1;
      arc(0,0,z,.325+i*.026,a,2.42,.022*power,lime,ice,power);
    }
    if(!surge)return;
    for(let i=0;i<3;i++){
      const r=.44+i*.048;
      arc(0,0,z+.02,r,3.8-i*.8-11*t,3.2,.031*surge,i===1?ice:lime,lime,surge);
    }
    for(let i=0;i<24;i++){
      const u=(t*3.6+i*.618)%1,a=2.1+2.1*((i*.17)%1);
      const x=.35*cos(a)-u*(superMove?1.26:.62);
      const y=.35*sin(a)-u*(.24+.15*sin(i*1.6));
      streak(x,y,.19,.15+.19*sin(i*2.4),(.08+.27*u)*surge,.013,lime,ice,(1-u)*surge);
    }
  }

  function update(model,f,other) {
    const attack=f.attack;
    const superMove=attack?.type==='super' && attack.id!=='slider';
    root.visible=superMove || attack?.type==='wheel';
    if(!root.visible)return;
    const id=superMove?attack.id:'rider';
    if(source!==model) {
      source=model;
      const name={bomzh:'c_lips_topx',character1:'middle1l',rookie:'middle1r',rider:'Motor and tyre'}[id];
      anchor=model.root.getObjectByName(name) || model.head || model.root;
    }
    anchor.getWorldPosition(root.position);
    const scale=model.root.scale.y;
    root.scale.set(f.facing*scale,scale,scale);
    begin();
    drops.begin();
    if(id==='bomzh') {
      other.root.getWorldPosition(target);
      const gap=(target.x-root.position.x)*f.facing/scale;
      // When the rival jumps clear, the jet continues below them.
      const airborne=other.root.position.y>.84;
      const reach=airborne ? 2.04/scale : clamp(gap-.05,.19,2.04/scale);
      const drop=clamp((target.y-other.root.position.y-root.position.y)/scale+1.14,-.59,-.14);
      spray(attack.time,reach,drop,attack.hit);
    } else if(id==='character1')solar(attack.time);
    else if(id==='rookie')lightning(attack.time);
    else turbine(attack.time,superMove);
    commit();
    drops.commit();
  }
  return {update,reset(){root.visible=false;source=anchor=null;}};
}

// Driven by simulation time only: a hit stop or pause freezes the whole effect.
export function createSuperEffects(scene) {
  const map=glowMap();
  const slots=[createEmitter(scene,map),createEmitter(scene,map)];
  return {
    update(models,fighters) {
      for(let i=0;i<2;i++)slots[i].update(models[i],fighters[i],models[1-i]);
    },
    reset(){for(const slot of slots)slot.reset();}
  };
}
