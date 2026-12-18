import * as T from './vendor/three.module.js';

// Lay the print out on the fabric in bind space. The graphics follow the
// skinned folds, including when a sleeve is bent over the chest.
const patterns = {
  hoodie: `
    float arm = x + (y-600.)*.63;
    float t = y - .58*x;
    bool sleeve = arm>111. && x>67.;
    vec3 fabric = ink;
    if (sleeve) {
      if (t<536. && t>404.) {
        fabric = mod(t-404.,37.)<17. ? white : ink;
        if(t>517.) fabric = p.x<0. ? pink : ice;
      }
      if(t<404.) fabric = ink*.48;
      if(t>394. && t<399.) fabric=pink;
    } else {
      if (y<546. || y>685.) fabric=ink*.6;
      if (y>706. && y<712.) fabric=violet;
      if (p.z> -13. || p.z< -84.) {
        // Two slashes for each eye and a serrated, curved grin.
        vec2 q=vec2(p.x,y-611.);
        q=mat2(.99,-.14,.14,.99)*q;
        q.x=abs(q.x);
        float r=length(q*vec2(.91,1.05));
        if (r<54.) fabric = pink;
        if (r<48.) fabric = white;
        vec2 eye=abs(q-vec2(21.,13.));
        if(max(eye.x,eye.y)<12. && abs(eye.x-eye.y)<5.4) fabric=ink*.2;
        float grin=q.y-.011*q.x*q.x;
        if(q.x<38. && grin< -9. && grin> -34.+.013*q.x*q.x) {
          float fang=abs(mod(q.x,13.)-6.5);
          fabric = grin< -9.-fang*1.65 ? ink*.12 : white;
        }
      }
    }
    diffuseColor.rgb=fabric*clamp(.24+1.6*diffuseColor.r,.3,1.15);
  `,
  shoes: `
    float side=abs(x-86.-.22*p.z);
    float h=y-.085*p.z;
    vec3 leather=ink*.48;
    if (h>95. && h<120. || p.z>124. || p.z< -82.) leather=white;
    if (side>55. && abs(h-77.-p.z*.27)<6.) leather=pink;
    if (y<54.) leather=ink;
    if (y<48.) leather=white;
    if (y<39.) leather=ink*.26;
    if (y<13. || (y<16. && mod(p.z+y*.19,36.)<4.)) leather=ink*.6;
    diffuseColor.rgb=leather*clamp(.28+1.52*diffuseColor.r,.2,1.24);
  `,
  shtani: `
    vec3 cloth=vec3(.039,.032,.069);
    if(x>103. && abs(p.z+43.)<17.) cloth*=.58;
    if(y<182.) cloth*=.42;
    if(y>187. && y<192.) cloth=violet;
    if(y>205. && y<270. && x>115.) {
      vec2 patchUV=vec2(p.z+43.,y-238.);
      patchUV.x-=.21*patchUV.y;
      if(abs(patchUV.x)<27. && abs(patchUV.y)<25.) {
        cloth=abs(abs(patchUV.x)-abs(patchUV.y))<6. ? (p.x<0. ? pink : ice) : ink*.24;
      }
    }
    diffuseColor.rgb=cloth*clamp(.35+sqrt(max(diffuseColor.r,0.))*6.,.25,1.28);
  `,
  chel: `
    diffuseColor.rgb=diffuseColor.rgb*vec3(1.13,1.29,1.47)+vec3(.025,.025,.038);
    if (x<121. && y<550.) diffuseColor.rgb=ink;
    float wrist=y-.62*(x-170.);
    if (x>133. && wrist<478. && wrist>391.+1.8*max(0.,p.z) && p.z<16.) {
      vec3 glove=wrist>454. ? ink*.38 : ink;
      if(abs(wrist-467.)<4.) glove=pink;
      if(abs(wrist-453.)<2.) glove=white;
      diffuseColor.rgb=glove*(.52+.95*diffuseColor.r);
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
          vec3 ink=vec3(.019,.013,.036);
          vec3 violet=vec3(.133,.047,.237);
          vec3 white=vec3(.88,.855,.96);
          vec3 pink=vec3(1.,.017,.278);
          vec3 ice=vec3(.009,.84,1.);
          ${patterns[type]}
        }`);
    if(type==='shoes') shader.fragmentShader=shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',`
      #include <emissivemap_fragment>
      if(clothPoint.y>15. && clothPoint.y<35.) totalEmissiveRadiance+=vec3(.001,.52,1.18);
      `);
  };
  if(type==='hoodie' || type==='shtani') {
    // Adjust silhouette on a private copy without changing Orange's geometry.
    part.geometry=shape.clone();
    const pos=part.geometry.attributes.position;
    for(let i=0;i<pos.count;i++) {
      const x=pos.getX(i), y=pos.getY(i), z=pos.getZ(i);
      if(type==='hoodie') {
        const lower=1-T.MathUtils.smoothstep(y,.575,.694);
        const torso=1-T.MathUtils.smoothstep(Math.abs(x)+(y-.6)*.63,.092,.121);
        pos.setXYZ(i,x*(1+.11*lower*torso),y-.027*lower*torso,z+(z+.045)*.11*lower);
      } else {
        const baggy=1-T.MathUtils.smoothstep(y,.31,.48);
        pos.setXYZ(i,x*(1+.065*baggy),y,z+(z+.04)*.085*baggy);
      }
    }
  }
  part.material=fabric;
  return ()=>{
    part.material=original;
    fabric.dispose();
    if(part.geometry!==shape) {part.geometry.dispose();part.geometry=shape;}
  };
}

// A single skinned draw for the steel wallet chains and shoe laces.
function addAccessories(jacket) {
  const bone=new Map(jacket.skeleton.bones.map((b,i)=>[b.name,i]));
  const positions=[], colors=[], normals=[], joints=[], weights=[], faces=[];
  function append(geom,tint,main,second=main,mix=0) {
    const {position,normal}=geom.attributes;
    const c=new T.Color(tint), offset=positions.length/3;
    for(let i=0;i<position.count;i++) {
      positions.push(position.getX(i)*.001,position.getY(i)*.001,position.getZ(i)*.001);
      normals.push(normal.getX(i),normal.getY(i),normal.getZ(i));
      colors.push(c.r,c.g,c.b);
      joints.push(bone.get(main),bone.get(second),0,0);
      weights.push(1-mix,mix,0,0);
    }
    for(let i=0;i<(geom.index?.count??position.count);i++)faces.push(offset+(geom.index?geom.index.getX(i):i));
    geom.dispose();
  }
  for(const sign of [-1,1]) {
    const foot=sign<0?'footr':'footl';
    const thigh=sign<0?'thigh_stretchr':'thigh_stretchl';
    const accent=sign<0?'#ff3e9a':'#46edff';
    for (const [j,z] of [47,67,87,107].entries()) {
      const y=150-j*12;
      const frame=new T.Matrix4().makeRotationFromEuler(new T.Euler(.52,sign*.205,0,'YXZ'));
      frame.setPosition(sign*(86+z*.22),y,z);
      append(new T.BoxGeometry(86,19,25).translate(0,-12,0).applyMatrix4(frame),'#1c152d',foot);
      append(new T.CapsuleGeometry(5,70,2,6).rotateZ(Math.PI/2).rotateY(j%2 ? .15 : -.15).applyMatrix4(frame),j===0?accent:'#faf6ff',foot);
    }
    for(const depth of (sign<0?[99,68]:[76])) {
      const chain=new T.CatmullRomCurve3([
        [67,510,5],[89,468,8],[108,503-depth,0],[119,488-depth,-43],
        [108,506-depth,-89],[88,464,-101],[65,510,-97]
      ].map(([x,y,z])=>new T.Vector3(sign*x,y,z)));
      const count=Math.ceil(chain.getLength()/12);
      for(let j=0;j<=count;j++) {
        const t=j/count;
        const axis=chain.getTangentAt(t);
        const q=new T.Quaternion().setFromUnitVectors(new T.Vector3(1,0,0),axis);
        const g=new T.TorusGeometry(5.8,2.1,5,9).scale(1.55,1,1);
        g.rotateX(j%2 ? .22 : 1.26).applyQuaternion(q).translate(...chain.getPointAt(t));
        append(g,j%2?'#e7e7fc':'#c3c4d8','rootx',thigh,.79*Math.sin(Math.PI*t));
      }
    }
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  geo.setAttribute('normal',new T.Float32BufferAttribute(normals,3));
  geo.setAttribute('skinIndex',new T.Uint16BufferAttribute(joints,4));
  geo.setAttribute('skinWeight',new T.Float32BufferAttribute(weights,4));
  geo.setIndex(faces);
  const material=new T.MeshStandardMaterial({vertexColors:true,metalness:.18,roughness:.36});
  const gear=new T.SkinnedMesh(geo,material);
  gear.name='SliderChainsAndLaces';
  gear.castShadow=gear.receiveShadow=true;
  gear.frustumCulled=false;
  gear.bind(jacket.skeleton,jacket.bindMatrix);
  jacket.add(gear);
  return ()=>{gear.removeFromParent();geo.dispose();material.dispose();};
}

export function addSliderOutfit(mesh) {
  const cleanup=['hoodie','shtani','shoes1','shoes2','chel'].map(name=>customize(mesh.getObjectByName(name)));
  cleanup.push(addAccessories(mesh.getObjectByName('hoodie')));
  return ()=>cleanup.forEach(dispose=>dispose());
}
