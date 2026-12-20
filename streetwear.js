import * as T from './vendor/three.module.js';
import {RoundedBoxGeometry} from './vendor/geometries/RoundedBoxGeometry.js';

// The clothes and prints are cut in the common rig's bind pose (millimetres).
// Keep the original fabric shading and normal maps as the character moves.
const prints = {
  basic: `
    cloth=cream;
    if(trim || hood) cloth*=.68;
    if(cuff || y<542.) cloth*=.84;
    if(!sleeve && y>552. && y<592. && x<62.-(y-552.)*.46) {
      cloth*=.93;
      if(x>60.-(y-552.)*.46) cloth*=.71;
    }
    if(front){
      vec2 q=vec2(p.x-.18*(y-638.),y-638.);
      if(dc(q,2.)) cloth=ink;
      if(dc(q,0.)) cloth=vec3(.021,.032,.072);
      if(abs(q.y+35.)<2.5 && abs(q.x)<42.) cloth=ink;
      if(bolt(q)) cloth=orange;
    }
    if(p.z< -74. && bolt(vec2(p.x,y-620.)*.75)) cloth=ink;
    if(sleeve && t>438. && t<462. && p.x<0.) {
      cloth=ink;
      if(abs(p.z+52.)<15. && abs(t-449.)<3.) cloth=orange;
    }
  `,
  racing: `
    cloth=vec3(.88,.018,.024);
    float h=sleeve ? t+59. : y;
    float band=h-(sleeve ? 0. : 10.-.33*x);
    if((sleeve && band<588.) || hood || trim) cloth=ink;
    if((band>589. && band<598.) || (sleeve && band>662. && band<675.)) cloth=cream;
    if(!sleeve && y>608. && y<660.) cloth=p.x<0. ? cream : ink;
    if(band>=598. && band<610.) cloth=mod(floor(p.x/6.)+floor((band-598.)/6.),2.)<1. ? ink : cream;
    if(front){
      vec2 q=vec2(p.x-.23*(y-634.),y-634.);
      float u=abs(q.x);
      if(u>2. && u<41. && abs(q.y)<22.) {
        bool bar=abs(q.y)>14. || abs(q.y)<4.;
        if(bar || (q.x<0. && q.y>0. ? u<11. : u>32.)) cloth=q.x<0. ? ink : cream;
      }
      if(x<2. || abs(y-548.-.82*x)<3. && x>33. && x<66.) cloth=ink*.45;
    }
  `,
  storm: `
    vec3 purple=vec3(.29,.028,.82);
    cloth=ink;
    float boltY=sleeve ? t+121. : y;
    float edge=74.-abs(boltY-622.)*.39+sin(boltY*.14)*12.;
    if(x>edge || hood) cloth=purple*.68;
    if(hood) cloth=ink;
    if(x>edge+13. && sleeve && t<535.) cloth=purple*.24;
    if(abs(x-edge)<2.6 || sleeve && abs(t-462.)<3.) cloth=vec3(.51,.18,.96);
    if(trim) cloth=ink;
    if(!sleeve){
      vec2 q=vec2(p.x-.21*(y-624.),y-624.);
      if(bolt(q*.43)) cloth=purple;
      if(bolt((q-vec2(2.,0.))*.57)) cloth=vec3(.72,.52,1.);
    }
  `,
  college: `
    vec3 blue=vec3(.022,.077,.31), ochre=vec3(.89,.37,.033);
    cloth=sleeve?ochre:blue;
    if(hood) cloth=blue*.74;
    if(trim){
      cloth=blue;
      float u=mod(sleeve ? t+2. : y,10.);
      if(u<4.) cloth=cream;
    }
    if(sleeve && abs(t-554.)<12. && abs(t-554.)>4.) cloth=cream;
    if(front){
      vec2 q=(p.xy-vec2(29.,643.))*2.1;
      if(dc(q,3.)) cloth=ochre;
      if(dc(q,0.)) cloth=cream;
      if(x<2.) cloth=ink;
      if(length(vec2(p.x+4.,mod(y,30.)-15.))<3.5) cloth=cream;
      if(abs(y-548.-.82*x)<3. && x>33. && x<66.) cloth=cream;
    }
    if(p.z< -71. && dc(vec2(p.x,y-620.)*.86,0.)) cloth=cream;
  `
};

const logos=`
  bool dc(vec2 q, float stroke) {
    float x=abs(q.x), y=abs(q.y);
    float d=abs(x-24.);
    bool outside=d<20.+stroke && y<24.+stroke && d+y<37.+stroke;
    bool inside=d<10.-stroke && y<14.-stroke && d+y<21.-stroke;
    return outside && !inside && !(q.x>24. && y<10.-stroke);
  }
  bool bolt(vec2 p) {
    float x=p.x, y=p.y;
    return y> -4. && y<36. && x>.29*y-15. && x<.53*y+1.5
      || y<4. && y> -39. && x>y*.31-2. && x> -15. && x<.72*y+14.;
  }
`;

function shirt(style) {
  return `
    vec3 cloth;
    bool sleeve=x+.26*max(0.,y-560.)>94. && x>69.;
    bool hood=y>699.-.13*x && !sleeve;
    bool front=!sleeve && !hood && p.z> -23.;
    float t=y-.58*x;
    bool cuff=sleeve && t<422.;
    bool trim=cuff || (!sleeve && y<550.);
    ${prints[style] ?? prints.basic}
    diffuseColor.rgb=cloth*clamp(.26+1.39*diffuseColor.r,.36,1.25);
  `;
}

const trousers={
  denim:`
    cloth=vec3(.028,.048,.086);
    if(x>92.) cloth*=.76;
    if(abs(p.z+44.)<2. && x>94.) cloth*=1.76;
  `,
  camo:`
    vec3 u=p*.075;
    float noiseShape=sin(u.x+cos(u.z*1.4))+cos(1.3*u.y+sin(u.z)+cos(u.x*1.8))+sin(u.z-u.y*.72);
    cloth=vec3(.122,.146,.064);
    if(noiseShape< -.44) cloth=vec3(.045,.065,.024);
    if(noiseShape< -1.32) cloth=vec3(.016,.019,.015);
    if(noiseShape>.87) cloth=vec3(.31,.29,.15);
  `,
  track:`
    cloth=ink;
    float line=abs(abs(p.z+49.)-9.);
    if(x>95. && line<5.) cloth=cream;
    if(p.z> -28. && abs(y-420.+x*.51)<2.) cloth=vec3(.085,.088,.099);
  `
};

const sneakerColors={
  classic:'vec3(.66,.64,.59)',
  heat:'vec3(.85,.019,.022)',
  volt:'vec3(.48,.96,.001)'
};

function shoe(style) {
  return `
    vec3 accent=${sneakerColors[style] ?? sneakerColors.classic};
    float h=y-.085*p.z;
    float mid=abs(x-86.-.22*p.z);
    vec3 upper=accent;
    if(h>114. || p.z>132. || p.z< -83.) upper=ink;
    if(h>141. || p.z>147. && y<82.) upper=accent;
    if(p.z>137. && y>82. && h<95.) upper=ink*.66;
    if(h<79. && p.z<119.) upper=ink;
    if(abs(p.z+.91*y-77.)<16. && mid>40. && y>63.) upper=cream;
    if(p.z>35. && p.z<113. && mid<43. && y>89.) upper=ink;
    if(abs(h-88.)<13. && mid>59. && p.z> -54. && p.z< -9.) upper=accent;
    if(abs(h-85.)<4. && mid>55. && p.z> -32. && p.z<37.) upper=cream;
    if(y<58.) upper=cream;
    if(abs(y-57.)<2.) upper=ink;
    if(y<17.) upper=ink;
    if(y<46. && mod(p.z,30.)<2.) upper*=.63;
    diffuseColor.rgb=upper*clamp(.27+1.42*diffuseColor.r,.31,1.27);
  `;
}

// Style only the clone. Orange, Rider, Slider and both players share source buffers.
function paint(part, key, code, definitions='') {
  const original=part.material;
  const privateMat=original.clone();
  privateMat.customProgramCacheKey=()=>'street-'+key;
  privateMat.onBeforeCompile=(shader,renderer)=>{
    original.onBeforeCompile(shader,renderer);
    shader.vertexShader='varying vec3 bindPosition;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>','#include <begin_vertex>\n bindPosition=position*1000.;');
    shader.fragmentShader='varying vec3 bindPosition;\n'+definitions+shader.fragmentShader.replace(
      '#include <map_fragment>',`
      #include <map_fragment>
      {
        vec3 p=bindPosition;
        float x=abs(p.x), y=p.y;
        vec3 cream=vec3(.82,.77,.66), ink=vec3(.009,.012,.023), orange=vec3(1.,.21,.002);
        ${code}
      }`);
  };
  part.material=privateMat;
  return ()=>{part.material=original;privateMat.dispose();};
}
// Batch rigid pieces on their supporting bones. All pieces use the same bind
// coordinates and skeleton as the sweatshirt; no separate mixer or draw per rivet.
function makeGear(jacket, {head,face,legs,shoes}) {
  const positions=[], normals=[], colors=[], joints=[], weights=[], indices=[];
  const bones=new Map(jacket.skeleton.bones.map((b,i)=>[b.name,i]));
  const vec=(x,y,z)=>new T.Vector3(x,y,z);
  const {sin,cos,PI}=Math;
  const ink=0x13131f, rubber=0x282534, cream=0xfff5dc, gold=0xffae2b;
  function add(g,color,bone='headx'){
    const {position,normal}=g.attributes;
    const c=new T.Color(color), start=positions.length/3;
    for(let i=0;i<position.count;i++){
      positions.push(position.getX(i)*.001,position.getY(i)*.001,position.getZ(i)*.001);
      normals.push(normal.getX(i),normal.getY(i),normal.getZ(i));
      colors.push(c.r,c.g,c.b);
      joints.push(bones.get(bone),0,0,0);
      weights.push(1,0,0,0);
    }
    for(let i=0;i<(g.index?.count ?? position.count);i++) indices.push(start+(g.index?g.index.getX(i):i));
    g.dispose();
  }
  function box(w,h,d,r=0){
    return r?new RoundedBoxGeometry(w,h,d,1,r):new T.BoxGeometry(w,h,d);
  }
  function cord(points,radius,color){
    const path=new T.CatmullRomCurve3(points.map(p=>vec(...p)));
    add(new T.TubeGeometry(path,points.length*2,radius,5),color);
  }
  function patch(w,h,f,color){
    const g=new T.PlaneGeometry(1,1,w,h);
    const p=g.attributes.position;
    for(let i=0;i<p.count;i++)p.setXYZ(i,...f(p.getX(i)*2,p.getY(i)));
    g.computeVertexNormals();
    add(g,color);
  }
  function flash(y,z,scale,color) {
    const shape=new T.Shape();
    const path=[[-1,8],[5,8],[1,2],[6,2],[-5,-9],[-1,-1],[-6,-1]];
    path.forEach(([x,h],i)=>shape[i?'lineTo':'moveTo'](x*scale,h*scale));
    add(new T.ShapeGeometry(shape).translate(0,y,z),color);
  }
  function lock(points,radius,color){
    const path=new T.CatmullRomCurve3(points.map(p=>vec(...p)));
    const g=new T.TubeGeometry(path,10,radius,9);
    const p=g.attributes.position;
    for(let i=0;i<p.count;i++){
      const t=Math.floor(i/10)/10;
      const center=path.getPointAt(t);
      const size=.56+.52*sin(PI*t)-.54*t*t*t;
      const v=vec().fromBufferAttribute(p,i).sub(center).multiplyScalar(size).add(center);
      p.setXYZ(i,v.x,v.y,v.z);
    }
    g.computeVertexNormals();
    add(g,color);
  }
  const brown=0x311f23, dark=0x21171c;
  if(head==='cap'){
    const panel=(t,y)=>[85*cos(y)*sin(t),864+85*sin(y),-26+101*cos(y)*cos(t)];
    patch(36,8,(u,v)=>panel(PI*u,(v+.5)*PI/2),ink);
    for(let i=0;i<6;i++){
      const t=(i+.5)*PI/3;
      cord(Array.from({length:9},(_,j)=>panel(t,j*PI/16)),.85,0x37313d);
    }
    add(new T.CylinderGeometry(1,1,11,36).scale(86,1,102).translate(0,865,-26),rubber);
    const brim=(u,v,h)=>[u*82,862+h-8*u*u-7*v,47-15*u*u+(v+.5)*(.96-.36*u*u)*89];
    patch(16,2,(u,v)=>brim(u,v,0),ink);
    patch(16,2,(u,v)=>brim(u,v,-6),0x302839);
    patch(16,1,(u,v)=>brim(u,.5,6*v-3),0x443b49);
    for(const s of [-1,1])patch(2,1,(u,v)=>brim(s,.5*u,6*v-3),rubber);
    add(new T.SphereGeometry(6,10,5).translate(0,948,-26),ink);
    add(box(41,42,8,4).rotateX(-.52).translate(0,901,66),rubber);
    flash(900,80,2,cream);
  }else if(head==='beanie'){
    add(new T.SphereGeometry(1,32,10,0,PI*2,0,PI/2).scale(83,76,98).translate(0,884,-25),0xd64a0c);
    add(new T.CylinderGeometry(1,.91,42,36).scale(89,1,105).translate(0,882,-25),0xff6d16);
    for(let i=0;i<52;i++){
      const a=i*PI/26;
      const point=(r,h)=>[89*r*sin(a),h,105*r*cos(a)-25];
      cord([point(.91,862),point(.95,879),point(1,901)],1.3,0xe65710);
      if(i%2===0)cord([point(.91,902),point(.8,923),point(.56,944),point(0,960)],1.3,0xed5c10);
    }
    add(box(40,33,8,4).translate(0,883,80),ink);
    flash(884,85,1.47,gold);
  }else{
    // Asymmetric swept forelock over closely cropped sides.
    add(new T.SphereGeometry(1,20,10).scale(78,53,90).translate(0,882,-25),dark);
    for(const side of [-1,1]){
      for(let i=0;i<4;i++){
        const z=20-i*30;
        lock([[side*44,870,z],[side*72,886,z-12],[side*74,861,z-20],[side*60,840,z-14]],
          18,i%2?brown:dark);
      }
    }
    for(let i=0;i<6;i++){
      const x=i*19-50,h=932-13*Math.cos(i*.94);
      lock([[x,880,-62],[x-9,h-17,-39],[x+6,h,4],[x+16,h-24,38],[x+8,h-50,30]],
        21,i%2?brown:0x432c2e);
    }
    lock([[-55,873,15],[-36,911,47],[3,901,60],[37,883,52],[66,894,33]],28,brown);
    lock([[-48,884,29],[-43,895,54],[-26,873,65],[-3,858,63],[13,859,57]],18,0x432b2b);
    lock([[-39,899,34],[6,920,55],[43,902,47],[59,884,39],[71,881,12]],19,0x4a2f2b);
  }
  add(new T.TorusGeometry(8,2.7,6,18).rotateY(-.6).translate(-80,779,-35),gold);

  if(face==='visor'){
    add(box(24,8,9,2).translate(0,835,62),ink);
    for(const s of [-1,1]){
      const lens=(shape,c)=>add(shape.rotateY(.46*s).translate(38*s,830,50),c);
      lens(box(72,42,14,6),ink);
      lens(box(63,32,8,4).translate(0,0,6),0x177eaa);
      lens(box(63,22,4,2).translate(0,5,9),0x22deff);
      for(const x of [-16,-6])lens(box(x===-6?3:6,28,2).rotateZ(-.47).translate(x,1,11),0xb3faff);
      cord([[s*68,834,36],[s*72,834,8],[s*69,827,-39]],4,ink);
      add(box(6,5,20).translate(s*74,834,17),0x12ddfd);
    }
  }else if(face==='mask'){
    const cloth=(u,v)=>[u*(52+v*20),790+v*55+u*u*10,52+19*v-(44+v*10)*u*u-13*Math.pow(u,6)];
    patch(16,7,cloth,0x1c1926);
    for(const v of [-.5,.5])cord(Array.from({length:11},(_,i)=>cloth(i/5-1,v)),1.8,0x3a3644);
    for(const s of [-1,1]){
      cord([cloth(s,.47),[s*60,821,-2],[s*62,823,-44],[s*61,791,-44],cloth(s,-.41)],2.5,ink);
      for(const angle of [0,PI/2])add(box(14,4,4).rotateZ(angle).rotateX(-.3)
        .rotateY(s*.59).translate(s*19,791,48),cream);
    }
  }

  for(const s of [-1,1]){
    const foot=s<0?'footr':'footl';
    const laces=shoes==='volt'?0xc3ff19:cream;
    for(let i=0;i<4;i++){
      const z=43+i*19, y=154-i*12;
      const lace=(g,c)=>add(g.rotateX(.52).rotateY(.205*s).translate(s*(86+.22*z),y,z),c,foot);
      lace(box(78,16,23).translate(0,-11,0),rubber);
      lace(box(75,8,12,3).rotateY(i%2 ? .08 : -.08),laces);
      for(const x of [-1,1])lace(box(10,13,18,2).translate(x*36,-2,0),ink);
    }
    if(legs!=='track'){
      const camo=legs==='camo';
      const pocket=(shape,c)=>add(shape.rotateY(s*1.38).translate(s*106,390,-44),
        c,s<0?'thigh_stretchr':'thigh_stretchl');
      pocket(box(80,76,49,6).translate(0,0,-10),camo?0x4e5135:0x26354e);
      pocket(box(82,29,18,4).translate(0,24,12),camo?0x767852:0x34445d);
      for(const x of [-1,1])pocket(box(13,51,6,2).translate(x*24,7,16),ink);
      pocket(box(20,9,4).translate(0,26,22),camo?0xe6debc:0xff7119);
    }
  }

  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  g.setAttribute('normal',new T.Float32BufferAttribute(normals,3));
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  g.setAttribute('skinWeight',new T.Float32BufferAttribute(weights,4));
  g.setAttribute('skinIndex',new T.Uint16BufferAttribute(joints,4));
  g.setIndex(indices);
  const material=new T.MeshStandardMaterial({vertexColors:true,roughness:.69,side:T.DoubleSide});
  const gear=new T.SkinnedMesh(g,material);
  gear.name='RookieGear';
  gear.castShadow=gear.receiveShadow=true;
  gear.frustumCulled=false;
  gear.bind(jacket.skeleton,jacket.bindMatrix);
  jacket.add(gear);
  return ()=>{gear.removeFromParent();g.dispose();material.dispose();};
}

export function wear(mesh, outfit={}) {
  const {top='basic',legs='denim',shoes='classic'}=outfit;
  const part=name=>mesh.getObjectByName(name);
  const spikes=part('hairchel'), visible=spikes.visible;
  spikes.visible=false;
  const restore=[
    paint(part('hoodie'),top,shirt(top),logos),
    paint(part('shtani'),legs,`
      vec3 cloth;
      ${trousers[legs] ?? trousers.denim}
      if(y<186.) cloth*=.64;
      diffuseColor.rgb=cloth*clamp(.29+sqrt(max(diffuseColor.r,0.))*5.,.29,1.25);
    `),
    ...['shoes1','shoes2'].map(name=>paint(part(name),shoes,shoe(shoes))),
    paint(part('chel'),'skin',`
      if(x<126. && y<543.) diffuseColor.rgb=ink;
      else diffuseColor.rgb=diffuseColor.rgb*vec3(.69,.67,.62);
    `),
    paint(part('hair'),'fade',`diffuseColor.rgb=vec3(.029,.021,.028);`),
    makeGear(part('hoodie'),outfit)
  ];
  return ()=>{
    spikes.visible=visible;
    for(const release of restore)release();
  };
}
