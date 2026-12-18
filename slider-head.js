import * as T from './vendor/three.module.js';

// Sculpt in the bind pose, in millimetres. Each copy owns its two batches.
export function addSliderHead(mesh) {
  const head = mesh.getObjectByName('headx');
  const {skeleton} = mesh.getObjectByName('chel');
  const mount = new T.Group();
  mount.name = 'SliderHead';
  mount.applyMatrix4(skeleton.boneInverses[skeleton.bones.indexOf(head)]);
  mount.scale.multiplyScalar(.001);
  head.add(mount);
  const old = ['hair','hairchel'].map(n=>mesh.getObjectByName(n));
  const visible = old.map(part=>part.visible);
  for (const part of old) part.visible=false;

  const {PI, sin, cos} = Math;
  const vec = (x,y,z)=>new T.Vector3(x,y,z);
  const ink=0x141121, black=0x090b15, blue=0x27253c, gloss=0x38334d;
  const teal=0x007e95, cyan=0x11ebe9, pink=0xff2e86, steel=0x989ebd;
  const matte = {xyz:[],rgb:[]}, bright = {xyz:[],rgb:[]};
  function triangle(a,b,c,hex,batch=matte) {
    const color=new T.Color(hex);
    for(const v of [a,b,c]) {
      batch.xyz.push(v.x,v.y,v.z);
      batch.rgb.push(color.r,color.g,color.b);
    }
  }
  function part(geometry,hex,batch=matte) {
    const {index,attributes:{position}}=geometry;
    const at=i=>vec().fromBufferAttribute(position,index?index.getX(i):i);
    for(let i=0;i<(index?.count??position.count);i+=3)triangle(at(i),at(i+1),at(i+2),hex,batch);
    geometry.dispose();
  }
  function cord(points,r,hex,batch=matte) {
    const path=new T.CatmullRomCurve3(points.map(p=>vec(...p)));
    part(new T.TubeGeometry(path,points.length*2,r,6),hex,batch);
  }

  // A convex centre ridge catches the rim light along each tapered, curled lock.
  function lock(start,knot,end,width,depth,hex,normal=[0,0,1]) {
    const curve = new T.QuadraticBezierCurve3(vec(...start),vec(...knot),vec(...end));
    const across=curve.getTangent(.5).cross(vec(...normal)).normalize();
    const out=across.clone().cross(curve.getTangent(.5)).normalize();
    let prev, prevRadius;
    for(const [t,r] of [[0,0],[.2,.83],[.4,1],[.6,.94],[.82,.55],[1,0]]) {
      const row=[[1,0],[.2,1],[-1,0],[-.2,-.6]].map(([u,v])=>
        curve.getPoint(t).addScaledVector(across,width*u*r).addScaledVector(out,depth*v*r));
      if(prev)for(let i=0;i<4;i++){
        const j=(i+1)%4;
        const batch=hex===cyan&&i===0?bright:matte;
        if(prevRadius)triangle(prev[i],prev[j],row[i],hex,batch);
        if(r)triangle(row[i],prev[j],row[j],hex,batch);
      }
      prev=row;
      prevRadius=r;
    }
  }
  part(new T.SphereGeometry(1,20,14).scale(75,77,65).translate(0,862,-55),black);
  part(new T.SphereGeometry(1,18,12).scale(75,66,69).translate(0,886,-12),ink);
  // Shaggy nape, two-tiered back spikes, shorter locks on the exposed temple.
  for(const s of [-1,1]) {
    for(let i=0;i<5;i++){
      const x=s*(10+i*13), z=-104+i*7;
      lock([x,875,z+12],[x*1.35,810,z-31],[x*1.32,754+i*5,z-5],20,16,i===3?teal:i%2?ink:blue,[s,0,-1]);
      lock([x*.68,918,z+42],[x,894,z-27],[x*1.22,855-i*6,z-46],20,13,i%2?blue:black,[s,0,-1]);
    }
    lock([s*14,920,-39],[s*84,945,-43],[s*95,875,-72],26,19,blue,[s,0,0]);
    lock([s*8,928,-24],[s*88,932,-22],[s*85,857,-6],18,12,ink,[s,.4,0]);
    lock([s*19,924,-27],[s*95,939,-17],[s*87,870,-15],8,6,teal,[s,.4,0]);
    lock([s*29,923,-17],[s*76,896,8],[s*67,795,25],18,12,black,[s,0,.4]);
    lock([s*30,908,7],[s*74,873,30],[s*56,787,17],15,11,ink,[s,0,.5]);
    lock([s*51,894,14],[s*85,843,21],[s*58,798,20],7,7,cyan,[s,0,.5]);
  }
  // Strong diagonal fringe, keeping the near eye clear.
  lock([-25,897,16],[-68,881,40],[-61,817,27],21,16,blue);
  lock([-20,900,20],[-68,866,56],[-49,826,40],13,10,black);
  lock([-42,903,22],[-13,882,73],[58,813,37],26,16,black);
  lock([-39,901,33],[7,875,86],[23,793,51],20,13,ink);
  lock([-32,903,23],[62,893,71],[50,784,29],23,13,blue);
  lock([-36,910,27],[33,888,83],[40,794,51],19,11,black);
  lock([-42,906,24],[28,882,88],[19,811,63],11,7,cyan);
  lock([-33,885,44],[-17,858,78],[13,834,69],12,8,blue);
  lock([-31,887,44],[-54,863,59],[-56,832,47],6,5,cyan);
  lock([-41,907,31],[57,886,82],[57,824,40],5,4,teal);
  lock([-55,891,10],[-35,973,-25],[43,959,-43],20,17,blue,[0,1,.4]);
  lock([-45,891,-10],[-45,974,9],[26,967,-22],18,12,ink,[0,1,.4]);
  lock([-56,895,31],[-30,964,17],[16,942,17],18,12,ink,[0,1,.4]);
  lock([-39,911,41],[5,958,15],[61,922,18],19,14,black);
  lock([-37,909,40],[1,938,46],[67,894,19],17,10,blue);
  lock([-48,893,36],[7,936,53],[51,886,50],17,11,ink);
  lock([-30,904,51],[14,927,59],[36,901,51],4,4,cyan);
  // Winged liner, tiny cheek markings and a lip piercing.
  cord([[-54,825,29],[-43,819,35],[-32,815,41],[-20,816,42]],1.65,black);
  cord([[-53,820,30],[-43,819,35],[-31,817,40]],1.1,black);
  cord([[-44,812,33],[-42,806,34]],1.5,black);
  cord([[-39,811,36],[-36,807,37]],1.1,pink);
  part(new T.TorusGeometry(3.1,.9,6,12).rotateY(PI/2).translate(-14,785,29),steel);

  // The headband and each earcup are separate from the hair silhouette.
  const band = Array.from({length:19},(_,i)=>{
    const a=PI*i/18;
    return [101*cos(a),825+135*sin(a),-43-14*sin(a)];
  });
  cord(band,10.5,ink);
  cord(band.map(([x,y,z])=>[x,y,z+9]),2.2,steel);
  cord(band.map(([x,y,z])=>[x*1.075,825+(y-825)*1.06,z]),3.2,gloss);
  for(const s of [-1,1]) {
    const disc=(x,r,d,c)=>part(new T.CylinderGeometry(r,r,d,24).rotateZ(PI/2).translate(s*x,816,-39),c);
    const rim=(x,r,d,c,batch)=>part(new T.TorusGeometry(r,d,6,26).rotateY(PI/2).translate(s*x,816,-39),c,batch);
    disc(91,44,21,black);
    rim(88,39,9,ink);
    disc(105,43,9,gloss);
    disc(113,40,9,black);
    rim(116,38,2.1,steel);
    rim(118,34,2,cyan,bright);
    disc(118,30,4,blue);
    disc(121,27,3,ink);
    const star=(i,r,x)=>{
      const a=i*PI/5+.15;
      const d=(i%2 ? .46 : 1)*r;
      return vec(s*x,816+cos(a)*d,-39+sin(a)*d);
    };
    for(let i=0;i<10;i++){
      triangle(vec(s*123,816,-39),star(i,26,123),star(i+1,26,123),pink,bright);
      triangle(vec(s*124,816,-39),star(i,11,124),star(i+1,11,124),0xff8cc7,bright);
    }
    for(const a of [-.54,.54,PI-.54,PI+.54]){
      part(new T.SphereGeometry(1.7,6,4).translate(s*119,816+31*cos(a),-39+31*sin(a)),steel);
    }
    part(new T.BoxGeometry(15,26,23).translate(s*104,861,-42),blue);
    for(const h of [856,866]){
      part(new T.BoxGeometry(3,3,19).translate(s*112,h,-42),steel);
    }
  }

  function build(batch,material){
    const geometry=new T.BufferGeometry();
    geometry.setAttribute('position',new T.Float32BufferAttribute(batch.xyz,3));
    geometry.setAttribute('color',new T.Float32BufferAttribute(batch.rgb,3));
    geometry.computeVertexNormals();
    const detail=new T.Mesh(geometry,material);
    detail.castShadow=detail.receiveShadow=batch===matte;
    mount.add(detail);
  }
  build(matte,new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:.65}));
  build(bright,new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide,toneMapped:false}));
  return ()=>{
    mount.removeFromParent();
    for(const child of mount.children){child.geometry.dispose();child.material.dispose();}
    old.forEach((part,i)=>{part.visible=visible[i];});
  };
}
