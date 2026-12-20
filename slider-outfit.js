import * as T from './vendor/three.module.js';
import {RoundedBoxGeometry} from './vendor/geometries/RoundedBoxGeometry.js';

const {sin,cos,PI} = Math;
const {smoothstep,damp,clamp} = T.MathUtils;

// The sources are shared with Orange. Tailor a private copy in bind space
// and let the original skin weights and fabric folds move with the body.
function fit(part,type) {
  const pos = part.geometry.attributes.position;
  for (let i=0; i<pos.count; i++) {
    const x=pos.getX(i), y=pos.getY(i), z=pos.getZ(i), side=Math.sign(x);
    if (type==='hoodie') {
      const body = 1-smoothstep(Math.abs(x)+.58*(y-.6),.083,.104);
      const waist = body*(1-smoothstep(y,.547,.644));
      const hood = smoothstep(y,.667,.728);
      const cuff=.32*(1-body)*(1-smoothstep(y,.56,.637));
      const arm=side*(.17-.53*(y-.5));
      pos.setXYZ(i,x*(1-.15*waist)+cuff*(arm-x),y,
        z-(z+.046)*(.145*waist+.34*hood)-cuff*(z+.056));
    } else if (type==='shtani') {
      const narrow = .26*(1-smoothstep(y,.27,.508));
      const centre = side*(.066+.043*(.32-y));
      pos.setXYZ(i,x+(centre-x)*narrow,y,z-(z+.045)*narrow);
    } else {
      const centre = side*(.086+.22*z);
      pos.setX(i,centre+.86*(x-centre));
    }
  }
}

const cloth = {
  hoodie: `
    float arm=x+.63*(y-600.);
    float sleeve=y-.58*x;
    vec3 fabric=coat;
    if(arm>104. && x>69.) {
      if(sleeve>585.) {
        fabric=leather;
        if(mod(sleeve,10.)<2.) fabric*=.42;
      }
      if(sleeve<437.) fabric=leather*.62;
      if(abs(sleeve-432.)<2. || abs(sleeve-407.)<2.) fabric=steel*.19;
    } else {
      // Standing collar, stitched placket, two rows of silver snaps.
      if (y>684.-.05*x) fabric=leather*.68;
      if (p.z>-22.) {
        if(x<2.3) fabric=mod(y,5.)<2.5 ? steel*.5 : leather*.3;
        if(abs(x-6.)<.95) fabric=leather;
        if(y>577. && y<682.) {
          float lapel=(y-585.)*.47;
          if(x<lapel && x>lapel*.47) fabric=leather;
          if(abs(x-lapel)<1.4) fabric*=2.2;
          vec2 q=vec2(x-31.-.08*(y-586.),mod(y-580.,32.)-16.);
          if(length(q)<5.) fabric=leather*.24;
          if(length(q)<3.8) fabric=steel*(.64+.07*q.y);
        }
      }
    }
    diffuseColor.rgb=fabric*clamp(.3+1.44*diffuseColor.r,.4,1.22);
  `,
  shoes: `
    float h=y-.085*p.z;
    float offset=abs(x-86.-.22*p.z);
    vec3 boot=leather*.76;
    if(h>78. && h<84. || p.z>144. || p.z< -87.) boot=coat*.64;
    if(p.z>135. && p.z<139.) boot=steel*.095;
    if(y<54.) boot=vec3(.005,.005,.008);
    if(abs(y-47.)<2.5) boot=steel*.19;
    if(y<25.) {
      bool lug=mod(p.z+offset*.25,31.)<22.;
      boot=lug ? coat*.52 : vec3(.002);
    }
    diffuseColor.rgb=boot*clamp(.42+1.24*diffuseColor.r,.48,1.12);
  `,
  shtani: `
    vec3 pants=coat*.81;
    if(y<221.) pants=leather*.48;
    if(y>200. && y<224.) pants=leather;
    if(abs(y-222.)<2.) pants=steel*.12;
    if(abs(p.z+45.)<2. && x>94.) pants*=.42;
    if(p.z> -15. && y>292. && y<369.) {
      pants=leather*.74;
      if(abs(y-300.)<2. || abs(y-361.)<2.) pants*=.28;
    }
    diffuseColor.rgb=pants*clamp(.3+sqrt(max(diffuseColor.r,0.))*6.,.36,1.2);
  `,
  chel: `
    if(y<740.) {
      float wrist=y-.62*(x-170.);
      vec3 glove=leather*.54;
      if(x>132. && abs(wrist-472.)<3.) glove=steel*.24;
      diffuseColor.rgb=glove*(.5+.81*diffuseColor.r);
    }
  `
};

function customize(part) {
  const type=part.name.replace(/[12]$/,'');
  const original=part.material, shape=part.geometry;
  const fabric=original.clone();
  fabric.customProgramCacheKey=()=>'slider-'+type;
  fabric.onBeforeCompile=(shader,renderer)=>{
    original.onBeforeCompile(shader,renderer);
    shader.vertexShader='varying vec3 clothPoint;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\n clothPoint=position*1000.;');
    shader.fragmentShader='varying vec3 clothPoint;\n'+shader.fragmentShader.replace(
      '#include <map_fragment>',`
        #include <map_fragment>
        {
          vec3 p=clothPoint;
          float x=abs(p.x), y=p.y;
          vec3 coat=vec3(.018,.019,.028);
          vec3 leather=vec3(.034,.033,.045);
          vec3 steel=vec3(.46,.49,.54);
          ${cloth[type]}
        }`);
    // Tame the saturated edge light on the black fabrics. The head keeps
    // the game's original rim and the face material's own shading.
    shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
      if(clothPoint.y<740.) {
        float value=dot(outgoingLight,vec3(.24,.64,.12));
        outgoingLight=.71*mix(outgoingLight,vec3(value),.56);
      }
      #include <opaque_fragment>`);
  };
  if(type!=='chel') {
    part.geometry=shape.clone();
    fit(part,type);
  }
  part.material=fabric;
  return ()=>{
    part.material=original;
    fabric.dispose();
    if(part.geometry!==shape) {part.geometry.dispose();part.geometry=shape;}
  };
}

// Belt, eyelets, buckle and boot hardware share one draw call. The belt
// uses the same pelvis and spine blend as the waist of the original jacket.
function tailoring(jacket) {
  const bones=new Map(jacket.skeleton.bones.map((b,i)=>[b.name,i]));
  const positions=[], colors=[], normals=[], joints=[], weights=[], faces=[];
  function append(geom,tint,bone) {
    const {position,normal}=geom.attributes;
    const c=new T.Color(tint), offset=positions.length/3;
    for(let i=0;i<position.count;i++) {
      positions.push(position.getX(i)*.001,position.getY(i)*.001,position.getZ(i)*.001);
      normals.push(normal.getX(i),normal.getY(i),normal.getZ(i));
      colors.push(c.r,c.g,c.b);
      if(bone) {
        joints.push(bones.get(bone),0,0,0);
        weights.push(1,0,0,0);
      } else {
        joints.push(bones.get('rootx'),bones.get('spine_01x'),bones.get('spine_02x'),0);
        weights.push(.73,.18,.09,0);
      }
    }
    for(let i=0;i<(geom.index?.count??position.count);i++) faces.push(offset+(geom.index?geom.index.getX(i):i));
    geom.dispose();
  }
  const metal=0xb6b7c3, gunmetal=0x585964;
  append(new T.CylinderGeometry(1,1.04,60,44,1,true).scale(85,1,78).translate(0,550,-46),0x1c1a23);
  for(const row of [-1,0,1]) {
    const radius=1.033-row*.015;
    append(new T.CylinderGeometry(radius,radius,16,44,1,true).scale(85,1,78).translate(0,550+row*19,-46),0x38343d);
    for(let i=-10;i<=10;i++) {
      if(Math.abs(i)<2)continue;
      const a=i*.195;
      const ring=new T.TorusGeometry(4.2,1.55,5,10).rotateY(a)
        .translate(86*radius*sin(a),550+row*19,79*radius*cos(a)-46);
      append(ring,metal);
    }
  }
  append(new T.BoxGeometry(39,48,10).translate(0,549,33),0x11121a);
  append(new T.TorusGeometry(17,3.9,6,22).scale(1,1.09,1).translate(0,550,40),metal);
  append(new T.BoxGeometry(24,4,5).translate(-6,550,43),metal);
  append(new T.TorusGeometry(10,2.7,5,16).translate(0,523,37),gunmetal);
  append(new T.CylinderGeometry(.73,1,49,26,1,true).scale(42,1,43).translate(0,727,-42),0x21212a,'spine_03x');
  append(new T.CylinderGeometry(1,1,3,26,1,true).scale(31,1,32).translate(0,751,-42),0x42434a,'spine_03x');
  for(const sign of [-1,1]){
    const shoulder=sign<0?'shoulderr':'shoulderl';
    const pad=new T.SphereGeometry(1,14,8).scale(35,13,33).rotateZ(-sign*.42);
    append(pad.translate(sign*68,677,-49),0x26262e,shoulder);
    for(let j=0;j<3;j++) {
      const band=new T.TorusGeometry(1,.069,4,14).scale(31,12,12).rotateY(PI/2).rotateZ(-.42*sign);
      append(band.translate(sign*(66+7*j),678-3*j,-49),0x40404d,shoulder);
    }
    const snap=new T.SphereGeometry(4.8,9,6).translate(sign*67,679,-17);
    append(snap,metal,shoulder);
    // Padded knees rotate with the shin so the curved front bears the
    // weight of a slide when the trailing foot rolls onto its toe.
    const shin=sign<0?'leg_stretchr':'leg_stretchl';
    const knee=new T.Vector3().setFromMatrixPosition(
      jacket.skeleton.boneInverses[bones.get(shin)].clone().invert()
    ).multiplyScalar(1000);
    const guard=new RoundedBoxGeometry(77,101,66,3,31);
    append(guard.translate(knee.x,knee.y-7,knee.z+17),0x262632,shin);
    for(let row=-1;row<=1;row++){
      const rib=new RoundedBoxGeometry(48,12,12,1,6);
      append(rib.translate(knee.x,knee.y-7+row*15,knee.z+48),0x383842,shin);
    }
    for(const offset of [-1,1]){
      const rivet=new T.SphereGeometry(3.9,7,6);
      append(rivet.translate(knee.x+sign*33,knee.y-7+offset*21,knee.z+34),gunmetal,shin);
    }
    const foot=sign<0?'footr':'footl';
    for(let j=0;j<5;j++){
      const z=40+j*17;
      const frame=new T.Matrix4().makeRotationFromEuler(new T.Euler(.52,sign*.205,0,'YXZ'));
      frame.setPosition(sign*(86+z*.22),155-j*10,z);
      append(new T.BoxGeometry(72,16,21).translate(0,-12,0).applyMatrix4(frame),0x13131a,foot);
      for(const s of [-1,1]) {
        append(new T.TorusGeometry(4.1,1.6,5,10).rotateX(-PI/2).translate(s*31,0,0).applyMatrix4(frame),gunmetal,foot);
        const lace=new T.CapsuleGeometry(2.9,63,2,6).rotateZ(PI/2).rotateY(s*.23).translate(0,2,0);
        append(lace.applyMatrix4(frame),s<0?0x363540:0x22222b,foot);
      }
    }
  }
  const geo=new T.BufferGeometry();
  for(const [name,data,stride] of [['position',positions,3],['color',colors,3],['normal',normals,3],['skinWeight',weights,4]]) {
    geo.setAttribute(name,new T.Float32BufferAttribute(data,stride));
  }
  geo.setAttribute('skinIndex',new T.Uint16BufferAttribute(joints,4));
  geo.setIndex(faces);
  const material=new T.MeshStandardMaterial({vertexColors:true,metalness:.32,roughness:.39,side:T.DoubleSide});
  const gear=new T.SkinnedMesh(geo,material);
  gear.name='SliderBeltAndBoots';
  gear.castShadow=gear.receiveShadow=true;
  gear.frustumCulled=false;
  gear.bind(jacket.skeleton,jacket.bindMatrix);
  jacket.add(gear);
  return gear;
}
// The two vents pivot on the skinned belt. Below the hips the hem hangs
// under gravity, flares behind the glide, and skims the floor on kneeling.
function coatTails(gear) {
  const cols=24, rows=12, colors=[], faces=[], strips=[];
  const geo=new T.BufferGeometry();
  const pos=new T.BufferAttribute(new Float32Array(2*(cols+1)*(rows+1)*3),3);
  pos.setUsage(T.DynamicDrawUsage);
  for(const sign of [-1,1]) {
    for(let i=0;i<=cols;i++) {
      const u=i/cols;
      const theta=.51+u*(PI-.51);
      const start=sign*sin(theta);
      const back=cos(theta);
      const first=colors.length/3;
      strips.push({first,sign,u,theta,start,back,anchor:new T.Vector3()});
      for(let j=0;j<=rows;j++) {
        const k=colors.length/3;
        const edge=j===rows || i===0 || i===cols;
        const c=new T.Color(edge ? 0x3d3d48 : i%6===1 ? 0x1c1c26 : 0x242430);
        colors.push(c.r,c.g,c.b);
        if(i && j) {
          const prev=k-rows-1;
          if(sign>0) faces.push(prev-1,k-1,k,prev-1,k,prev);
          else faces.push(prev-1,k,k-1,prev-1,prev,k);
        }
      }
    }
  }
  geo.setAttribute('position',pos);
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  geo.setIndex(faces);
  const tails=new T.Mesh(geo,new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:.77}));
  tails.name='SliderCoatTails';
  tails.castShadow=tails.receiveShadow=true;
  tails.frustumCulled=false;
  gear.parent.add(tails);
  let time=0,lift=0;
  const centre=new T.Vector3(), across=new T.Vector3(), forward=new T.Vector3();
  function update(f,dt,intro) {
    // All belt vertices use the same weights, so three samples define its frame.
    gear.parent.updateWorldMatrix(true,false);
    gear.updateMatrixWorld(true);
    gear.applyBoneTransform(0,centre.set(0,.532,-.046));
    gear.applyBoneTransform(0,across.set(.087,.532,-.046)).sub(centre);
    gear.applyBoneTransform(0,forward.set(0,.532,.034)).sub(centre);
    const matrix=gear.matrixWorld.elements;
    const floor=(.022-matrix[13])/matrix[5];
    const squat=1-smoothstep(centre.y-floor,.22,.435);
    const glide=clamp((f.speed||0)*f.facing/330,-1,1);
    const wave=intro!=null ? 1-smoothstep(intro,1.03,1.96) :
      f.attack?.type==='slide' ? 1-smoothstep(f.attack.time,.29,.63) : Math.abs(glide);
    lift=damp(lift,wave,11,dt);
    time+=dt;
    for(const {first,sign,u,theta,start,back,anchor} of strips) {
      anchor.copy(centre).addScaledVector(across,start).addScaledVector(forward,back);
      const length=.236+.094*sin(u*PI*.68);
      const drop=Math.max(.01,Math.min(length*(1-.44*lift),anchor.y-floor-.008));
      const bend=Math.sqrt(Math.max(0,length*length-drop*drop));
      for(let j=0;j<=rows;j++) {
        const v=j/rows;
        const angle=theta+v*((1-u)*(.61+.43*squat)-u*.075);
        const fold=sin(8*PI*u+.55*sin(4*time+sign))*(.011+.009*v);
        const sway=sin(8*time+u*4-v*7+sign)*lift;
        const flare=1+v*(.82+1.04*squat+fold*13)+.2*sin(PI*v);
        const x=centre.x+(anchor.x-centre.x)*(1-v)+
          v*(sign*across.x*sin(angle)*flare+forward.x*cos(angle)*flare+.016*sway);
        const z=centre.z+(anchor.z-centre.z)*(1-v)+
          v*(sign*across.z*sin(angle)*flare+forward.z*cos(angle)*flare)-bend*v*.76;
        const y=Math.max(floor,anchor.y-drop*v+(sway*.026-.009*cos(5*theta))*v*v);
        pos.setXYZ(first+j,x,y,z);
      }
    }
    pos.needsUpdate=true;
    geo.computeVertexNormals();
  }
  return {tails,update};
}

export function addSliderOutfit(mesh) {
  const cleanup=['hoodie','shtani','shoes1','shoes2','chel'].map(name=>customize(mesh.getObjectByName(name)));
  const gear=tailoring(mesh.getObjectByName('hoodie'));
  const {tails,update}=coatTails(gear);
  function dispose(){
    for (const obj of [tails,gear]) {
      obj.removeFromParent();
      obj.geometry.dispose();
      obj.material.dispose();
    }
    cleanup.forEach(release=>release());
  }
  return {dispose,update};
}
