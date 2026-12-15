import * as T from './vendor/three.module.js';

// All styling is in the Orange rig's bind pose, in mm. One batch for cloth,
// hair and the expression, plus the metal hoop with its own surface response.
export function addRiderHead(mesh) {
  const head = mesh.getObjectByName('headx');
  const skin = mesh.getObjectByName('chel');
  const base = skin.geometry;
  const mount = new T.Group();
  mount.name = 'RiderHead';
  const boneIndex = skin.skeleton.bones.indexOf(head);
  mount.applyMatrix4(skin.skeleton.boneInverses[boneIndex]);
  mount.scale.multiplyScalar(.001);
  head.add(mount);
  const oldHair = [mesh.getObjectByName('hair'),mesh.getObjectByName('hairchel')];
  for (const hair of oldHair) hair.visible = false;

  const {sin,cos,PI,abs} = Math;
  const vec = (x,y,z) => new T.Vector3(x,y,z);
  const color = hex => new T.Color(hex);
  const positions = [], colors = [];
  let seed = 127;
  function random() {
    seed = Math.imul(1664525,seed) + 1013904223 >>> 0;
    return seed / 4294967296;
  }
  function triangle(a,b,c,tint) {
    positions.push(...a.toArray(),...b.toArray(),...c.toArray());
    for (let i=0;i<3;i++) colors.push(tint.r,tint.g,tint.b);
  }
  function quad(a,b,c,d,tint) {
    triangle(a,b,c,tint);
    triangle(a,c,d,tint);
  }
  function detail(shape,tint,transform) {
    const p = shape.getAttribute('position');
    const vertex = i => transform(vec().fromBufferAttribute(p,shape.index ? shape.index.getX(i) : i));
    for (let i=0;i<(shape.index?.count ?? p.count);i+=3) {
      triangle(vertex(i),vertex(i+1),vertex(i+2),color(tint));
    }
    shape.dispose();
  }

  // Swept, tapered five-sided locks. The roots stay under the cap band.
  function lock(start, bend, tip, width, tint) {
    const path = new T.QuadraticBezierCurve3(vec(...start),vec(...bend),vec(...tip));
    const axis = path.getTangent(.5);
    const across = vec(0,0,1).cross(axis).normalize();
    const depth = across.clone().cross(axis).normalize();
    const twist = random()*PI;
    let prev;
    for (const [t,r] of [[0,.58],[.45,1],[.78,.63],[1,0]]) {
      const row = [];
      for (let i=0;i<5;i++) {
        const a = i*PI*2/5 + twist + t*.65;
        row.push(path.getPoint(t).addScaledVector(across,width*r*cos(a)).addScaledVector(depth,width*r*sin(a)));
      }
      if (prev) for (let i=0;i<5;i++) {
        const j=(i+1)%5;
        quad(prev[i],prev[j],row[j],row[i],color(tint).multiplyScalar((.87+random()*.23)*(.68+.32*t)));
      }
      prev=row;
    }
  }
  detail(new T.SphereGeometry(1,16,10),0xd59b63,p=>p.multiply(vec(70,65,58)).add(vec(0,859,-46)));
  for (const side of [-1,1]) {
    const x = n => n*side;
    for (let i=0;i<5;i++) {
      const z=8-i*16;
      lock([x(46),881,z],[x(70),859,z-9],[x(69+i*1.6),820+i*4,z-17],18,0xffcf89);
    }
    for (let i=0;i<4;i++) {
      const a=i*.35;
      const bx=x(55*cos(a)), bz=-59-41*sin(a);
      lock([bx,854,bz],[bx*1.16,805,bz-12],[bx*1.32,784+9*sin(i*4),bz-27],18,0xe6ac65);
    }
    lock([x(41),880,17],[x(74),865,21],[x(82),846,3],13,0xffda92);
    lock([x(38),889,26],[x(58),861,30],[x(61),826,14],13,0xffe6ae);
  }
  for(let i=0;i<6;i++) {
    const x=i*15-42, z=56-x*x*.007;
    lock([x-9,898,z-21],[x-11,862,z+3],[x+23,856+sin(i*3.5)*5,z+13],15,i%2?0xffdda1:0xffe3af);
  }
  lock([-35,885,32],[-57,878,52],[-69,845,21],16,0xffe8b4);
  lock([27,895,29],[46,858,53],[70,878,35],13,0xffd789);

  lock([-25,874,20],[-7,938,42],[33,883,44],19,0xffd489);
  lock([-6,885,29],[28,925,32],[35,887,44],17,0xedc074);

  // The cut-out faces forward on a backwards cap. Separate snap strip and holes.
  const crown = p=>p.applyEuler(new T.Euler(-.18,.025,-.045)).add(vec(0,873,-34));
  function panel(angle,t) {
    return crown(vec(86*cos(t)*sin(angle),85*sin(t),100*cos(t)*cos(angle)));
  }
  for (let i=-16; i<16; i++) {
    const a=PI*i/16, b=PI*(i+1)/16;
    const opening = u => Math.sqrt(Math.max(0,1-(u/.59)**2))*.50;
    const tint=color(i>=0&&i<6 || i>=-11&&i< -5 ? 0x50234f : 0x451b47);
    const point=(u,j)=>panel(u,T.MathUtils.lerp(opening(u),PI/2,j/8));
    for (let j=0;j<8;j++) {
      quad(point(a,j),point(b,j),point(b,j+1),point(a,j+1),
        tint.clone().multiplyScalar(.96+random()*.08));
    }
  }
  function cord(points, radius, tint) {
    detail(new T.TubeGeometry(new T.CatmullRomCurve3(points),points.length*2,radius,5),
      tint,p=>p);
  }
  cord(Array.from({length:9},(_,i)=>panel((i-4)*PI/16,Math.sqrt(Math.max(0,1-((i-4)/3)**2))*.5)),1.6,0x331933);
  for (const i of [-11,-5,6,11]) {
    cord(Array.from({length:9},(_,j)=>panel(PI*i/16,PI*j/16)),.65,0x55244f);
  }
  for (let i=-6;i<6;i++) {
    const strap = (n,h)=>crown(vec(n*8,h,103-(n*8)**2*.0077));
    quad(strap(i,-1),strap(i+1,-1),strap(i+1,12),strap(i,12),color(0x6a2b67));
  }
  for(let i=-3;i<=3;i++) {
    detail(new T.SphereGeometry(2.2,8,4),0x1d1024,p=>crown(p.add(vec(i*10,5,103-(i*10)**2*.0077))));
  }
  const visor = (i,h,edge)=> {
    const r=i/9;
    return crown(vec(78*r,h-13*r*r-edge*12,-46-(edge?124:37)*Math.sqrt(1-r*r*.87)));
  };
  for (let i=-9;i<9;i++) {
    for(const h of [0,5]) {
      quad(visor(i,h,0),visor(i+1,h,0),visor(i+1,h,1),visor(i,h,1),color(h?0x4c1e49:0x26142a));
    }
    quad(visor(i,0,1),visor(i,5,1),visor(i+1,5,1),visor(i+1,0,1),color(0x693060));
  }
  detail(new T.SphereGeometry(1,10,5),0x61295b,p=>crown(p.multiply(vec(7,4,7)).add(vec(0,85,0))));

  // Lift the mouth corners on a private copy, retaining the original skin weights.
  skin.geometry = base.clone();
  const face = skin.geometry.attributes.position;
  for (let i=0;i<face.count;i++) {
    const x=face.getX(i)*1000, y=face.getY(i)*1000;
    if (y<770 || y>808 || face.getZ(i)<.008) continue;
    const lift = Math.exp(-(((abs(x)-23)/14)**2 + ((y-788)/11)**2)) * (x<0 ? 5 : 2.8);
    face.setY(i,(y+lift)/1000);
  }

  cord([vec(-24,794,26),vec(-14,790,32),vec(0,788.5,33.5),vec(15,789,31),vec(22,790,28)],1.05,0x55201b);
  // Scatter short dark whiskers directly on chin and cheek triangles.
  const at=i=>vec().fromBufferAttribute(face,base.index.getX(i)).multiplyScalar(1000);
  for (let i=0;i<base.index.count;i+=3) {
    const a=at(i);
    if(a.y<758 || a.y>821 || a.z< -37 || abs(a.x)>62) continue;
    const u=at(i+1).sub(a), v=at(i+2).sub(a);
    const normal=u.clone().cross(v);
    const count=Math.floor(normal.length()*.065+random());
    normal.normalize();
    for(let n=0;n<count;n++) {
      const f=random(), g=random()*(1-f);
      const p=a.clone().addScaledVector(u,f).addScaledVector(v,g);
      if (p.z< -18 || p.y<764 || p.y>779+Math.max(0,abs(p.x)-16)*.76+random()*5 || abs(p.x)>57) continue;
      const tangent=normal.clone().cross(vec(0,1,0)).normalize().multiplyScalar(.67);
      const tip=p.clone().addScaledVector(normal,2+random()).add(vec(random()*1.7-.85,-2.5,-1));
      triangle(p.clone().add(tangent),p.clone().sub(tangent),tip,color(random()<.7?0x422832:0x753f31));
    }
  }

  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  geo.computeVertexNormals();
  const hat=new T.Mesh(geo,new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:.8}));
  const hoop=new T.Mesh(new T.TorusGeometry(9,2.4,8,20),new T.MeshStandardMaterial({color:0xffffff,metalness:.5,roughness:.21}));
  hoop.position.set(-80,781,-31);
  hoop.rotation.y=-.75;
  mount.add(hat,hoop);
  for(const part of mount.children) part.castShadow=part.receiveShadow=true;
  return ()=>{
    mount.removeFromParent();
    for(const part of mount.children) {
      part.geometry.dispose();
      part.material.dispose();
    }
    for(const hair of oldHair) hair.visible=true;
    skin.geometry.dispose();
    skin.geometry=base;
  };
}
