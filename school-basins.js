import * as T from './vendor/three.module.js';
import {RoundedBoxGeometry} from './vendor/geometries/RoundedBoxGeometry.js';

// A single atlas for the aged mirrors, opposite windows, tape and stickers.
function mirrorAtlas(){
  const c=document.createElement('canvas'), w=320,h=400;
  c.width=3*w;c.height=h;
  const p=c.getContext('2d');
  let seed=371;
  const rnd=()=>((seed=seed*16807%2147483647)/2147483647);
  const line=(a,b,d,e,width,color)=>{
    p.beginPath();p.moveTo(a,b);p.lineTo(d,e);p.lineWidth=width;p.strokeStyle=color;p.stroke();
  };
  for(let i=0;i<3;i++){
    p.save();p.translate(i*w,0);p.beginPath();p.rect(0,0,w,h);p.clip();
    const g=p.createLinearGradient(15,h,w,0);
    g.addColorStop(0,'#345064');g.addColorStop(.63,'#749aab');g.addColorStop(1,'#d3decd');
    p.fillStyle=g;p.fillRect(0,0,w,h);
    p.fillStyle='#26496066';p.fillRect(0,230,w,170);
    for(let x=5;x<w;x+=60)line(x,230,x,h,2,'#b0dfe51b');
    for(let y=230;y<h;y+=60)line(0,y,w,y,2,'#b0dfe51b');
    const left=270-i*121;
    p.fillStyle='#22415766';p.fillRect(left-10,0,170,204);
    const sun=p.createLinearGradient(0,0,0,190);
    sun.addColorStop(0,'#bbe1e5');sun.addColorStop(1,'#ffbe79');
    p.fillStyle=sun;
    for(let j=0;j<2;j++){p.fillRect(left+j*78,0,72,44);p.fillRect(left+j*78,50,72,142);}
    line(56,h,346,0,50,'#ddfffb32');line(112,h,402,0,12,'#eaffff44');
    for(let n=0;n<940;n++){
      const x=rnd()*w,y=rnd()*h;
      p.fillStyle=n%3?'#f4fedd41':'#152e434b';
      const size=Math.min(x,y,w-x,h-y)<8?rnd()*9:rnd()*2;
      p.fillRect(x,y,size,size);
    }
    if(i===1){
      // A chipped corner with a branched silver hairline.
      for(const [x,y] of [[124,277],[67,193],[35,400],[194,307],[320,205]])
        line(73,319,x,y,1.6,'#e5ffffa8');
      line(0,387,73,319,3,'#21384d');line(0,390,73,322,2,'#bbedec');
      line(73,319,184,43,1.5,'#ffffffad');
      line(126,182,251,121,1,'#23395296');
    }else{
      p.translate(i===0?64:255,i===0?73:326);p.rotate(i===0?-.21:.32);
      p.fillStyle='#20294077';p.fillRect(-37,-31,77,77);
      p.fillStyle=i===0?'#ffe07f':'#ffb592';p.fillRect(-38,-37,76,76);
      p.fillStyle='#ede6d4bc';p.fillRect(-25,-46,50,18);
      p.strokeStyle='#26314b';p.lineWidth=4;
      p.beginPath();p.arc(0,3,26,0,Math.PI*2);p.stroke();
      for(const x of [-10,10]){line(x-5,-8,x+5,2,4,'#26314b');line(x-5,2,x+5,-8,4,'#26314b');}
      p.beginPath();p.arc(0,3,16,.25,Math.PI-.25);p.stroke();
    }
    p.restore();
  }
  const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;map.anisotropy=2;
  return map;
}

// Bowl profiles run from the underside, over the rolled lip and into the drain.
function ceramic(){
  const rings=[[.04,.04,.63],[.21,.15,.65],[.33,.205,.709],[.412,.258,.824],
    [.43,.27,.836],[.43,.27,.878],[.422,.266,.892],[.37,.224,.894],[.356,.215,.879],
    [.336,.187,.772],[.27,.15,.73],[.145,.093,.70],[.041,.041,.695]];
  const geo=new T.BufferGeometry(),points=[],indices=[],sides=36;
  const curve=t=>Math.sign(t)*Math.pow(Math.abs(t),.67);
  rings.forEach(([rx,rz,y],r)=>{
    for(let i=0;i<sides;i++){
      const a=2*Math.PI*i/sides;
      points.push(rx*curve(Math.cos(a)),y,rz*curve(Math.sin(a)));
      const j=r*sides+i,k=r*sides+(i+1)%sides;
      if(r)indices.push(j-sides,j,k-sides,j,k,k-sides);
    }
  });
  geo.setAttribute('position',new T.Float32BufferAttribute(points,3));
  geo.setIndex(indices);geo.computeVertexNormals();return geo;
}

export function addBasins(root){
  const group=new T.Group();
  group.position.set(-3.325,0,-2.65);root.add(group);
  const body=[],glass=[],shadow=[];
  const steel=0x90afb6,dark=0x2f474e,white=0xf5ede0;
  // Batch the static geometry by surface instead of creating a draw call per fitting.
  function part(geo,x,y,z,color,batch=body){
    const g=geo.index?geo.toNonIndexed():geo;
    g.translate(x,y,z);
    const tint=new T.Color(color),pos=g.attributes.position;
    for(let i=0;i<pos.count;i++){
      const shade=.72+.28*T.MathUtils.smoothstep(pos.getZ(i),0,.27);
      batch.push(pos.getX(i),pos.getY(i),pos.getZ(i));
      if(batch===body)batch.push(g.attributes.normal.getX(i),g.attributes.normal.getY(i),
        g.attributes.normal.getZ(i),tint.r*shade,tint.g*shade,tint.b*shade);
      else batch.push(g.attributes.uv.getX(i),g.attributes.uv.getY(i));
    }
    g.dispose();if(geo!==g)geo.dispose();
  }
  const box=(x,y,z,w,h,d,color,r)=>part(r?new RoundedBoxGeometry(w,h,d,1,r):new T.BoxGeometry(w,h,d),x,y,z,color);
  const disk=(x,y,z,r,h,color,face=false)=>part(new T.CylinderGeometry(r,r,h,16).rotateX(face?Math.PI/2:0),x,y,z,color);
  const pipe=(pts,r,color)=>part(new T.TubeGeometry(new T.CatmullRomCurve3(pts.map(v=>new T.Vector3(...v))),4*pts.length,r,8),0,0,0,color);
  const ao=(x,y,z,w,h,floor=false)=>part(new T.PlaneGeometry(w,h).rotateX(floor?-Math.PI/2:0),x,y,z,0,shadow);
  for(const y of [.245,.45]){
    const radius=y<.4?.04:.019;
    part(new T.CylinderGeometry(radius,radius,3.54,12).rotateZ(Math.PI/2),0,y,.063,y<.4?dark:steel);
    for(const side of [-1,1]){
      const x=side*1.77;
      disk(x,y,.055,radius+.007,.105,y<.4?dark:steel,true);
      disk(x,y,.014,radius+.025,.021,dark,true);
    }
  }
  for(let i=0;i<3;i++){
    const x=(i-1)*1.19;
    ao(x,.005,.26,1.62,1.15,true);ao(x,.77,.009,1.52,.84);ao(x,1.62,.011,1.49,1.62);
    box(x,1.64,.044,.837,1.019,.07,dark,.035);
    box(x,1.64,.079,.806,.997,.016,steel);
    const pane=new T.PlaneGeometry(.769,.96);
    const uv=pane.attributes.uv;
    for(let j=0;j<uv.count;j++)uv.setX(j,(uv.getX(j)+i)/3);
    part(pane,x,1.64,.089,0,glass);
    for(const edge of [-1,1]){
      disk(x+edge*.4,1.647,.082,.014,.018,dark,true);
      box(x+edge*.28,.662,.072,.047,.29,.114,dark);
      box(x+edge*.28,.759,.205,.047,.057,.29,steel);
    }
    pipe([[x,.659,.408],[x,.302,.408],[x,.249,.374],[x,.245,.305],[x,.245,.064]],.036,0x86918e);
    for(const y of [.587,.482,.369])disk(x,y,.408,.048,.029,dark);
    disk(x,.534,.408,.052,.081,steel);
    pipe([[x,.868,.1],[x,.458,.1],[x,.45,.065]],.018,steel);
    disk(x,.513,.112,.046,.077,dark,true);
    box(x,.514,.166,.128,.034,.033,i===1?0xf07f54:0x418fc0,.012);
    part(ceramic(),x,0,.408,white);
    box(x,.839,.121,.868,.11,.236,white,.034);
    disk(x,.68,.408,.056,.038,steel);
    disk(x,.699,.408,.033,.006,dark);
    disk(x,.902,.131,.058,.032,dark);
    pipe([[x,.896,.131],[x,1.016,.131],[x,1.063,.175],[x,1.067,.285],[x,1.049,.335],[x,1.005,.342]],.025,steel);
    disk(x,1.002,.342,.032,.033,dark);
    for(const j of [-1,1]){
      const tap=x+.132*j;
      disk(tap,.921,.131,.031,.079,steel);
      disk(tap,.963,.131,.044,.032,0x49616b);
      disk(tap,.983,.131,.024,.013,j===1?0x57bbd6:0xe25342);
    }
    if(i!==1)box(x+.288,.919,.118,.129,.05,.091,i===0?0xff9e79:0x9dcccf,.023);
  }
  for(const x of [-.595,.595]){
    box(x,1.305,.086,.179,.292,.153,white,.029);
    box(x,1.306,.166,.085,.166,.012,0x478491,.012);
    box(x,1.169,.164,.138,.055,.059,steel,.013);
    disk(x,1.127,.131,.024,.061,dark);
  }
  function mesh(data,material){
    const geo=new T.BufferGeometry(),solid=data===body;
    const buf=new T.InterleavedBuffer(new Float32Array(data),solid?9:5);
    geo.setAttribute('position',new T.InterleavedBufferAttribute(buf,3,0));
    geo.setAttribute(solid?'normal':'uv',new T.InterleavedBufferAttribute(buf,solid?3:2,3));
    if(solid)geo.setAttribute('color',new T.InterleavedBufferAttribute(buf,3,6));
    const m=new T.Mesh(geo,material);group.add(m);
    m.castShadow=m.receiveShadow=solid;
  }
  const canvas=document.createElement('canvas');canvas.width=canvas.height=64;
  const ctx=canvas.getContext('2d'),fade=ctx.createRadialGradient(32,32,0,32,32,32);
  fade.addColorStop(0,'#0d1235a8');fade.addColorStop(.5,'#0d143977');fade.addColorStop(1,'#0c173400');
  ctx.fillStyle=fade;ctx.fillRect(0,0,64,64);
  mesh(body,new T.MeshStandardMaterial({vertexColors:true,roughness:.34,metalness:.12}));
  mesh(glass,new T.MeshBasicMaterial({map:mirrorAtlas(),toneMapped:false}));
  mesh(shadow,new T.MeshBasicMaterial({map:new T.CanvasTexture(canvas),transparent:true,depthWrite:false}));
}
