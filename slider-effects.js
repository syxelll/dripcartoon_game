import * as T from './vendor/three.module.js';

const cyan = new T.Color(0x20f4ff), pink = new T.Color(0xff2489), white = new T.Color(0xf3ffff);
const silver = new T.Color(0xb5c6e5), ash = new T.Color(0x758197);
const {smoothstep,clamp} = T.MathUtils;
const envelope=(t,a,b,c,d)=>smoothstep(t,a,b)*(1-smoothstep(t,c,d));
const translucent={transparent:true,depthWrite:false,toneMapped:false,side:T.DoubleSide};

// Combine the major skinned surfaces once. The swept hair uses
// the same bind pose in millimetres, rigidly attached to the head joint.
function silhouette(model,skin) {
  const surfaces=[], head=skin.bones.indexOf(model.head);
  let vertices=0, elements=0;
  model.mesh.traverseVisible(obj=>{
    const hair=obj.parent?.name==='SliderHead';
    if (!hair && !['chel','hoodie','shtani','shoes1','shoes2'].includes(obj.name)) return;
    surfaces.push({geometry:obj.geometry,hair});
    vertices+=obj.geometry.attributes.position.count;
    elements+=obj.geometry.index?.count??obj.geometry.attributes.position.count;
  });
  const pos=new Float32Array(3*vertices),weights=new Float32Array(4*vertices);
  const bones=new Uint16Array(4*vertices);
  const indices=vertices<65535 ? new Uint16Array(elements) : new Uint32Array(elements);
  let start=0,offset=0;
  for(const {geometry,hair} of surfaces){
    const {index,attributes:{position,skinWeight,skinIndex}}=geometry;
    if(hair){
      for(let i=0;i<position.array.length;i++)pos[3*start+i]=position.array[i]*.001;
      for(let i=0;i<position.count;i++){
        bones[4*(start+i)]=head;
        weights[4*(start+i)]=1;
      }
    }else{
      pos.set(position.array,3*start);
      bones.set(skinIndex.array,4*start);
      weights.set(skinWeight.array,4*start);
    }
    const count=index?.count??position.count;
    for(let i=0;i<count;i++)indices[offset++]=start+(index?index.array[i]:i);
    start+=position.count;
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.BufferAttribute(pos,3));
  geo.setAttribute('skinWeight',new T.BufferAttribute(weights,4));
  geo.setAttribute('skinIndex',new T.BufferAttribute(bones,4));
  geo.setIndex(new T.BufferAttribute(indices,1));
  return geo;
}

// Frozen world-space bones let each echo lag the real pose, including kicks,
// without allocating a second animation mixer or duplicating costume materials.
function echoes(root,model) {
  const source=model.mesh.getObjectByName('chel').skeleton;
  const geometry=silhouette(model,source);
  const copies=[cyan,pink].map(tint=>{
    const material=new T.ShaderMaterial({
      ...translucent,
      uniforms:{tint:{value:tint},strength:{value:0},tick:{value:0}},
      vertexShader:`
        #include <skinning_pars_vertex>
        varying vec3 point;
        uniform float tick;
        void main(){
          #include <skinbase_vertex>
          #include <begin_vertex>
          #include <skinning_vertex>
          point=(modelViewMatrix * vec4(transformed,1.)).xyz;
          float band=floor(point.y*15.);
          float tear=sin(band*17.+tick);
          if(tear>.83) point.x+=.047*tear;
          gl_Position=projectionMatrix*vec4(point,1.);
        }`,
      fragmentShader:`
        uniform vec3 tint;
        uniform float strength;
        varying vec3 point;
        void main(){
          vec3 n=normalize(cross(dFdx(point),dFdy(point)));
          float rim=pow(1.-abs(n.z),2.);
          float stripe=step(.73,fract(point.y*25.));
          gl_FragColor=vec4(mix(tint,vec3(1.),rim*.55),
            strength*(.19+.45*rim+.17*stripe));
          #include <colorspace_fragment>
        }`
    });
    material.forceSinglePass=true;
    const echo=new T.SkinnedMesh(geometry,material);
    const frozen=source.bones.map(()=>({matrixWorld:new T.Matrix4()}));
    echo.bindMode=T.DetachedBindMode;
    echo.bind(new T.Skeleton(frozen,source.boneInverses),new T.Matrix4());
    echo.frustumCulled=false;
    root.add(echo);
    return echo;
  });
  const sampledX=[0,0];
  let stamp=-1;
  function show(t,facing,origin){
    const sample=Math.floor(t*13);
    if(sample!==stamp){
      model.mesh.updateWorldMatrix(true,true);
      for(let j=1;j>=0;j--){
        const src=j && stamp>=0 ? copies[0].skeleton : source;
        sampledX[j]=src===source ? origin.x : sampledX[0];
        const dst=copies[j].skeleton;
        for(let b=0;b<src.bones.length;b++)dst.bones[b].matrixWorld.copy(src.bones[b].matrixWorld);
      }
      stamp=sample;
    }
    for(let j=0;j<2;j++){
      const mesh=copies[j];
      mesh.visible=true;
      const gap=(origin.x-sampledX[j])*facing;
      const shift=clamp(gap,.21*(j+1),.7*(j+1))-gap;
      mesh.position.set(-facing*shift,.014*j,-.22*(j+1));
      const u=mesh.material.uniforms;
      u.strength.value=(1-.31*j)*envelope(t,0,.2,.91,1.18);
      u.tick.value=stamp+3*j;
    }
  }
  return {
    show,
    hide(){stamp=-1;for(const m of copies)m.visible=false;},
    dispose(){
      geometry.dispose();
      for(const m of copies){m.removeFromParent();m.skeleton.dispose();m.material.dispose();}
    }
  };
}

// A single dynamic mesh for the shoe trails, four-point sparkles, attack
// strokes and glitch fragments. Positions are in world space.
function strokes(root) {
  const geometry=new T.BufferGeometry(),capacity=1440;
  const pos=new T.BufferAttribute(new Float32Array(3*capacity),3).setUsage(T.DynamicDrawUsage);
  const col=new T.BufferAttribute(new Float32Array(4*capacity),4).setUsage(T.DynamicDrawUsage);
  geometry.setAttribute('position',pos);
  geometry.setAttribute('color',col);
  const material=new T.MeshBasicMaterial({...translucent,vertexColors:true});
  material.forceSinglePass=true;
  const mesh=new T.Mesh(geometry,material);
  mesh.frustumCulled=false;
  mesh.renderOrder=2;
  root.add(mesh);
  let count=0;
  function vertex(x,y,z,c,a) {
    pos.setXYZ(count,x,y,z);
    col.setXYZW(count++,c.r,c.g,c.b,a);
  }
  function line(x,y,z,dx,dy,w,c,a,end=c,b=a,spread=0) {
    const k=w/(Math.hypot(dx,dy)||1);
    const u=-dy*k,v=dx*k;
    vertex(x-u,y-v,z-spread,c,a);vertex(x+u,y+v,z+spread,c,a);vertex(x+dx+u,y+dy+v,z+spread,end,b);
    vertex(x-u,y-v,z-spread,c,a);vertex(x+dx+u,y+dy+v,z+spread,end,b);vertex(x+dx-u,y+dy-v,z-spread,end,b);
  }
  function star(x,y,z,r,c,a) {
    for(let i=0;i<4;i++){
      const dx=Math.cos(i*Math.PI/2)*r,dy=Math.sin(i*Math.PI/2)*r;
      vertex(x-dy*.18,y+dx*.18,z,white,a);
      vertex(x+dy*.18,y-dx*.18,z,white,a);
      vertex(x+dx,y+dy,z,c,a*.28);
    }
  }
  function finish() {
    geometry.setDrawRange(0,count);
    for(const a of [pos,col]) {
      a.clearUpdateRanges();
      a.addUpdateRange(0,count*a.itemSize);
      a.needsUpdate=true;
    }
    count=0;
  }
  return {line,star,finish};
}

function slot(scene) {
  const root=new T.Group();
  scene.add(root);
  root.visible=false;
  root.renderOrder=11;
  const {line,star,finish}=strokes(root);
  const origin=new T.Vector3(),p=new T.Vector3(),tip=new T.Vector3();
  let model,ghosts,feet,knees,hands,time=0,lastX=0,speed=0;
  function reset(){
    ghosts?.dispose();
    ghosts=model=feet=knees=hands=null;
    root.visible=false;
    time=speed=0;
  }
  function update(m,f,dt) {
    if(f?.id!=='slider'||!m?.root.visible){
      if(model)reset();
      return;
    }
    if(model!==m){
      reset();
      model=m;
      feet=['footl','footr'].map(n=>m.mesh.getObjectByName(n));
      knees=['leg_stretchl','leg_stretchr'].map(n=>m.mesh.getObjectByName(n));
      hands=['handl','handr'].map(n=>m.mesh.getObjectByName(n));
      lastX=m.root.position.x;
    }
    const attack=f.attack, t=attack?.time ?? 0;
    const type=attack?.type, special=type==='super';
    const onGround=m.root.position.y<.03;
    const active=type==='slide'?envelope(t,0,.18,.42,.64)
      :type==='shove'?envelope(t,0,.15,.24,.46)
      :type==='rebound'?envelope(t,0,.13,.53,.73)
      :special?envelope(t,0,.19,.91,1.17):0;
    if(dt>0){
      time+=dt;
      // The entrance glides along the world axis while the fighter's game
      // coordinates stay fixed. Only actual displacement leaves a trail.
      const glide=f.moving || f.dodgeTime || (!attack && !f.stun && m.activeClip==='Idle_Fight');
      const v=onGround && glide ? clamp((m.root.position.x-lastX)/(dt*2.4),-1,1) : 0;
      speed=T.MathUtils.damp(speed,v,18,dt);
      lastX=m.root.position.x;
    }
    const power=Math.max(active,Math.abs(speed));
    root.visible=power>.025 && !f.throwPose && f.hp>0 && !f.getupTime;
    if(!root.visible || !special)ghosts?.hide();
    if(!root.visible)return;
    m.root.getWorldPosition(origin);
    const face=f.facing;
    const dir=active ? (type==='rebound'&&t<.22?-face:face) : Math.sign(speed);
    if(onGround)for(let j=0;j<2;j++){
      knees[j].getWorldPosition(p);
      const kneeling=p.y-origin.y<.19;
      if(!kneeling)feet[j].getWorldPosition(p);
      if(p.y-origin.y>.21)continue;
      const x=p.x+.055*dir,y=origin.y+.03,z=p.z;
      const c=special ? (j?cyan:pink) : (j?silver:ash);
      const dist=dir*power*(kneeling ? .77 : .46+.78*special);
      const intensity=power*(special ? 1 : kneeling ? .61 : .32);
      // The centre streak and broader reflection lie across the floor plane.
      line(x,y,z,-dist,0,.018,c,.48*intensity,c,0,.08);
      line(x,y+.003,z,-dist*.84,0,.009,white,intensity,c,0,.045);
      line(x,y+.006,z+.11,-dist,0,.005,c,intensity,c,.06,.012);
      for(let i=0;i<9;i++){
        const a=(time*2.9+i*.618+j*.3)%1;
        const h=(.07+.24*(i%3))*a*(1-a);
        const X=x-a*dist,Y=y+h*power,Z=z+.06+.12*Math.sin(i);
        if(i%3===0)star(X,Y,Z,.049*power,c,intensity*(1-a));
        else line(X,Y,Z,-dir*.105*power,-.02,.007,c,intensity*(1-a),white,0);
      }
    }
    if(active && !special){
      const shove=type==='shove';
      const strike=shove ? .18 : type==='slide' ? .24 : .43;
      const pulse=envelope(t,strike-.115,strike,strike+.09,strike+.24);
      for(const node of shove?hands:type==='slide'?knees:feet){
        node.getWorldPosition(p);
        if(type==='rebound' && (p.x-origin.x)*face<.12) continue;
        const x=p.x+face*(shove ? .075 : .16),y=p.y,z=p.z+(shove ? .18 : .34);
        for(let j=0;j<3;j++){
          const c=j===1?white:silver;
          line(x,y+(j-1)*.056,z,-face*(.47+.12*j)*pulse,shove ? .03 : -.06,.014,c,pulse,c,0);
        }
        star(x,y,z,.16*pulse,silver,pulse);
      }
    }
    if(special){
      ghosts??=echoes(root,m);
      ghosts.show(t,face,origin);
      const flash=Math.max(0,1-Math.min(Math.abs(t-.32),Math.abs(t-.59),Math.abs(t-.86))*8);
      for(let i=0;i<34;i++){
        const c=i%2?pink:cyan;
        const a=(t*4+.618*i)%1;
        const x=origin.x-face*(a*1.35-.31), y=origin.y+.13+((i*.413)%1)*1.58;
        const z=origin.z+(i%4===0 ? .34 : -.14);
        line(x,y,z,-face*(.055+.29*(i%5)*.24*active),0,.005+.004*(i%4),c,active*(1-a),c,.06);
        if(i%4===0)star(x,y,z,.063*active,c,active*(1-a));
      }
      if(flash){
        // Glitch opens low, punches forward, then launches upward.
        const nodes=t<.445 ? feet : hands;
        nodes[0].getWorldPosition(tip);
        nodes[1].getWorldPosition(p);
        if(face*(p.x-tip.x)>0)tip.copy(p);
        const z=tip.z+(nodes===feet ? .34 : .18);
        if(t>.715)tip.y+=.08;
        for(let i=0;i<16;i++){
          const angle=i*2.4,r=(.13+.36*(1-flash))*(.45+(i%7)*.22);
          const x=tip.x+face*(.12+r*Math.cos(angle)),y=tip.y+r*Math.sin(angle);
          const size=.011+.006*(i%3),c=i%2?cyan:pink;
          if(i%5===0)star(x,y,z,.13*flash,c,flash);
          else line(x,y,z,face*size*(2+i%4),0,size,c,flash,white,flash);
        }
      }
    }
    finish();
  }
  return {reset,update};
}

export function createSliderEffects(scene) {
  const slots=[slot(scene),slot(scene)];
  return {
    update(models,fighters,dt){
      slots.forEach((s,i)=>s.update(models[i],fighters[i],dt));
    },
    reset(){for(const s of slots)s.reset();}
  };
}
