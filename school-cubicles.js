import * as T from './vendor/three.module.js';
import {RoundedBoxGeometry} from './vendor/geometries/RoundedBoxGeometry.js';
import {mergeGeometries} from './vendor/utils/BufferGeometryUtils.js';

// All three doors share a single atlas of worn enamel and hand-drawn marks.
function enamel() {
  const canvas=document.createElement('canvas');
  canvas.width=1152; canvas.height=640;
  const ctx=canvas.getContext('2d');
  let seed=604;
  const rand=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
  for(let i=0;i<3;i++) {
    ctx.save();
    ctx.translate(i*384,0);
    const gradient=ctx.createLinearGradient(0,0,0,640);
    gradient.addColorStop(0,'#1a4855');
    gradient.addColorStop(.05,'#27727a');
    gradient.addColorStop(.33,'#297177');
    gradient.addColorStop(.87,'#245964');
    gradient.addColorStop(1,'#153c4c');
    ctx.fillStyle=gradient;
    ctx.fillRect(0,0,384,640);
    ctx.strokeStyle='#11373e'; ctx.lineWidth=6;ctx.strokeRect(3,3,378,634);
    ctx.strokeStyle='#9ed5be66';ctx.lineWidth=2;ctx.strokeRect(8,8,368,624);
    for (let j=0;j<2300;j++){
      ctx.fillStyle=rand()>.6?'#b9f5d814':'#14282e18';
      ctx.fillRect(10+rand()*357,10+rand()*588,rand()*2+1,2+rand()*20);
    }
    for(let j=0;j<86;j++){
      ctx.fillStyle=rand()>.4?'#d7ccb18d':'#673f32a1';
      ctx.fillRect(rand()>.5?5*rand():375+3*rand(),rand()*626,2+4*rand(),rand()**3*17);
      ctx.fillRect(rand()*360,627+rand()*11,1+rand()*17,2);
    }
    if(i===1) {
      ctx.save();
      ctx.translate(182,211);ctx.rotate(-.23);
      ctx.lineCap='round';ctx.lineJoin='round';
      const tag=new Path2D('M-40 -7 C-9 -48 -83 -66 -85 -15 C-87 21 -39 10 -28 -39 Q-22 -3 -72 44 M77 -42 L16 -42 L5 38 C67 53 90 -20 10 -2 M-108 55 Q-25 39 101 55 L34 65');
      for(const [color,width] of [['#151f39',32],['#59cdc8',23],['#fff4bf',13]]){
        ctx.strokeStyle=color;ctx.lineWidth=width;ctx.stroke(tag);
      }
      ctx.lineWidth=8;ctx.strokeStyle='#ffbb43';
      ctx.stroke(new Path2D('M-29 -67 L-40 -98 L-15 -83 L-3 -108 L6 -83 L36 -99 L19 -67 Z'));
      ctx.restore();
      ctx.save();ctx.translate(265,432);ctx.rotate(.19);
      ctx.fillStyle='#eadeb9';ctx.fillRect(-20,-25,40,50);
      ctx.fillStyle='#ce5837';ctx.fillRect(-16,-21,32,34);
      ctx.fillStyle='#f8eacf';ctx.font='bold 30px sans-serif';ctx.fillText('★',-14,7);
      ctx.fillStyle='#202737';ctx.fillRect(-13,16,26,3);
      ctx.restore();
    }
    ctx.restore();
  }
  const texture=new T.CanvasTexture(canvas);
  texture.colorSpace=T.SRGBColorSpace;texture.anisotropy=4;
  return texture;
}

export function addCubicles(root) {
  const paint=new T.MeshStandardMaterial({vertexColors:true,roughness:.62});
  const metal=new T.MeshStandardMaterial({vertexColors:true,roughness:.3,metalness:.32});
  const face=new T.MeshStandardMaterial({map:enamel(),roughness:.5});
  const shadow=new T.MeshBasicMaterial({transparent:true,depthWrite:false,vertexColors:true,side:T.DoubleSide});
  shadow.forceSinglePass=true;
  const dark=0x172733, edge=0x214751, steel=0xa2b4b2, glaze=0xe4e7db;
  const groups=new Map();
  let hinge;
  function add(geometry,x,y,z,color,mat=paint) {
    const g=geometry.index?geometry.toNonIndexed():geometry;
    g.translate(x,y,z);
    if(hinge)g.applyMatrix4(hinge);
    if(color!=null){
      const rgb=new T.Color(color),count=g.attributes.position.count;
      const colors=new T.BufferAttribute(new Float32Array(count*3),3);
      for(let i=0;i<count;i++) {
        const v=T.MathUtils.clamp(.66+g.attributes.position.getY(i)*.32,.67,1.1);
        colors.setXYZ(i,rgb.r*v,rgb.g*v,rgb.b*v);
      }
      g.setAttribute('color',colors);
    }
    if(!groups.has(mat))groups.set(mat,[]);
    groups.get(mat).push(g);
  }
  const box=(x,y,z,w,h,d,color,round=0,mat)=>add(round?
    new RoundedBoxGeometry(w,h,d,1,round):new T.BoxGeometry(w,h,d),x,y,z,color,mat);
  const rod=(x,y,z,r,h,color,axis='y',mat=metal)=>{
    const g=new T.CylinderGeometry(r,r,h,12);
    if(axis==='z')g.rotateX(Math.PI/2);
    if(axis==='x')g.rotateZ(Math.PI/2);
    add(g,x,y,z,color,mat);
  };
  function shade(x,y,z,w,h,opacity,floor=false) {
    const g=new T.PlaneGeometry(w,h,10,10);
    const p=g.attributes.position;
    const colors=new T.BufferAttribute(new Float32Array(p.count*4),4);
    for(let i=0;i<p.count;i++){
      const u=2*p.getX(i)/w,v=2*p.getY(i)/h;
      colors.setXYZW(i,.015,.027,.049,opacity*(1-u*u)*(1-v*v));
    }
    g.setAttribute('color',colors);
    if(floor)g.rotateX(-Math.PI/2);
    add(g,x,y,z,null,shadow);
  }
  const left=1.39, span=1.37, front=-1.04;
  function fixture(x) {
    shade(x,.006,-2.15,1.12,1,.67,true);
    shade(x,.64,-2.639,1.38,1.58,.58);
    // Ceramic pedestal and a lathed bowl with a recessed water line.
    const profile=[[.01,.015],[.15,.015],[.153,.046],[.134,.06],[.105,.20],
      [.168,.28],[.202,.39],[.20,.42],[.162,.42],[.148,.36],[.08,.28],[.001,.28]];
    const bowl=new T.LatheGeometry(profile.map(p=>new T.Vector2(...p)),24).scale(1,1,1.37);
    add(bowl,x,0,-2.09,glaze);
    add(new T.TorusGeometry(.18,.024,8,30).rotateX(Math.PI/2).scale(1,1,1.36),x,.443,-2.09,0xfffceb);
    add(new T.CircleGeometry(.103,20).rotateX(-Math.PI/2).scale(1,1,1.38),x,.309,-2.09,0x244650);
    box(x,.345,-2.33,.255,.16,.40,glaze,.04);
    box(x,.585,-2.386,.37,.32,.20,glaze,.035);
    box(x,.754,-2.386,.392,.05,.217,0xf7f4e4,.014);
    rod(x,.794,-2.38,.028,.031,steel);
    rod(x-.265,.365,-2.49,.016,.61,steel);
    rod(x-.19,.66,-2.49,.016,.184,steel,'x');
    rod(x-.265,.355,-2.44,.036,.03,0x9f5342,'z');
    // Wall-mounted roll with an exposed cardboard core and a loose tail.
    const t=x+.295;
    shade(t,.935,-2.634,.45,.54,.54);
    box(t,.995,-2.61,.208,.10,.056,edge,.01);
    rod(t,.983,-2.52,.018,.235,steel,'x');
    rod(t,.983,-2.52,.081,.164,glaze,'x',paint);
    rod(t-.084,.983,-2.52,.033,.013,0x785d48,'x',paint);
    rod(t-.095,.983,-2.52,.021,.015,dark,'x');
    add(new T.BoxGeometry(.161,.167,.004).rotateX(-.125),t,.897,-2.427,0xfcf7e3);
  }
  for(let i=0;i<4;i++){
    const x=left+span*i;
    box(x,1.114,-1.86,.052,1.868,1.554,0x20545d,.012);
    box(x,1.098,front,.153,1.89,.097,edge,.013);
    box(x-.052,1.10,front+.051,.012,1.857,.007,0x548888);
    for(const z of [front,-2.42]){
      rod(x,.104,z,.037,.208,steel);
      rod(x,.022,z,.069,.039,dark);
      rod(x,.176,z,.046,.052,steel);
      shade(x,.008,z,.362,.32,.68,true);
    }
    if(i===3)break;
    fixture(x+span*.53);
    if(i===0){
      // Exposed shutoff and supply run above the cistern.
      rod(x+.37,1.68,-2.58,.021,1.98,steel);
      rod(x+.37,2.651,-2.615,.028,.109,steel,'z');
      rod(x+.37,2.65,-2.629,.061,.026,edge,'z');
      rod(x+.37,.709,-2.493,.028,.21,steel,'z');
      for (const y of [1.32,2.14])box(x+.37,y,-2.584,.079,.052,.083,edge);
      rod(x+.37,1.17,-2.506,.014,.12,steel,'z');
      add(new T.TorusGeometry(.059,.01,5,18),x+.37,1.17,-2.44,0xab4733);
      box(x+.37,1.17,-2.442,.115,.016,.017,0xaa4539);
    }
    // Right-hand pivot. The open leaf sits inside the partition, clear of play.
    const w=span-.176;
    const pivot=x+span-.09;
    hinge=new T.Matrix4().makeRotationY([-1.543,0,-.61][i]).setPosition(pivot,0,front);
    box(-w/2,1.08,0,w,1.75,.048,0x28636c,.009);
    const panel=new T.PlaneGeometry(w,1.75);
    const uv=panel.attributes.uv;
    for(let k=0;k<uv.count;k++)uv.setX(k,(i+uv.getX(k))/3);
    add(panel,-w/2,1.08,.0245,null,face);
    box(-w/2,.221,.003,w,.033,.056,edge);
    for(const y of [.399,1.743]){
      box(-.056,y,.03,.117,.102,.016,steel,.005,metal);
      rod(.002,y,.029,.023,.145,steel);
    }
    rod(-w+.128,1.004,.034,.057,.018,dark,'z');
    rod(-w+.128,1.004,.047,.049,.017,steel,'z');
    rod(-w+.128,1.004,.069,.021,.059,dark,'z');
    box(-w+.180,1.004,.105,.167,.032,.041,steel,.012,metal);
    box(-w+.124,1.16,.031,.079,.056,.018,steel,.004,metal);
    box(-w+.124,1.16,.042,.055,.034,.008,i===1?0xe14527:0x6ebc7b);
    hinge=null;
  }
  box(3.445,2.056,front,4.24,.084,.119,steel,.016,metal);
  box(3.445,2.01,front,4.22,.022,.11,dark);
  for(const [mat,parts] of groups){
    const mesh=new T.Mesh(mergeGeometries(parts),mat);
    mesh.receiveShadow=mat!==shadow;
    root.add(mesh);
  }
}
