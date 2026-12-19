import * as T from './vendor/three.module.js';
import {mergeGeometries} from './vendor/utils/BufferGeometryUtils.js';
import {addBasins} from './school-basins.js';
import {addCubicles} from './school-cubicles.js';

function texture(w,h,paint) {
  const canvas=document.createElement('canvas');
  canvas.width=w; canvas.height=h;
  paint(canvas.getContext('2d'),w,h);
  const map=new T.CanvasTexture(canvas);
  map.colorSpace=T.SRGBColorSpace;
  map.anisotropy=4;
  return map;
}

// The same grout, chipped glaze and discoloured tiles on every visit.
function tileMap(floor) {
  let seed=23;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  return texture(768,768,(c,w,h)=>{
    c.fillStyle=floor?'#212538':'#324748';
    c.fillRect(0,0,w,h);
    for(let y=0;y<h;y+=96)for(let x=0;x<w;x+=96){
      const odd=(x/96+y/96)%2;
      const hue=(floor?199:171)+rand()*8;
      const sat=floor?14:22;
      const light=(floor?odd?42:34:61)+rand()*8;
      const g=c.createLinearGradient(0,y,0,y+96);
      g.addColorStop(0,'hsl('+hue+','+sat+'%,'+(light+5)+'%)');
      g.addColorStop(1,'hsl('+hue+','+sat+'%,'+light+'%)');
      c.fillStyle=g;c.fillRect(x+1,y+1,94,94);
      c.fillStyle='#deffff64';c.fillRect(x+2,y+1,92,1.8);c.fillRect(x+1,y+2,1.5,92);
      c.fillStyle='#0c222c85';c.fillRect(x+1,y+93,94,2);c.fillRect(x+93,y+2,2,92);
      if(rand()<.21){
        c.beginPath();c.moveTo(x,y);c.lineTo(x+16,y);c.lineTo(x+12,y+4);
        c.lineTo(x+6,y+6);c.lineTo(x,y+12);
        c.fillStyle='#26353b9c';c.fill();
      }
    }
    for(let i=0;i<12500;i++){
      c.fillStyle=rand()<.5?'#eff5c523':'#0a183324';
      c.fillRect(rand()*w,rand()*h,rand()*3,rand()*2);
    }
  });
}

// Portrait framing can put the camera far behind the fighting line.
const roomDepth=51.2;
const backWallZ=-2.65;
const roomCenterZ=backWallZ+roomDepth/2;

function floorMaterial() {
  const map=tileMap(true);
  map.wrapS=map.wrapT=T.RepeatWrapping;
  map.repeat.set(7,roomDepth/3.2);
  const mat=new T.MeshStandardMaterial({map,roughness:.55,bumpMap:map,bumpScale:.012});
  // Project the panes from the high back window. The wet glaze also picks up a
  // broken reflection whose length changes as the camera drops in the intro.
  mat.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec2 tilePos;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>','#include <begin_vertex>\n tilePos = position.xy;');
    shader.fragmentShader='varying vec2 tilePos;\n'+shader.fragmentShader.replace(
      '#include <map_fragment>',`
      #include <map_fragment>
      float grain=texture2D(map, vMapUv*3.).r;
      float depth=${(roomDepth/2).toFixed(2)}-tilePos.y;
      float across=tilePos.x-.58*depth+.19;
      vec2 sun=vec2(across,depth-3.68);
      float mask=(1.-smoothstep(1.,1.17,abs(sun.x)))*(1.-smoothstep(1.4,1.65,abs(sun.y)));
      mask*=smoothstep(.012,.095,abs(abs(sun.x)-.36))*smoothstep(.01,.12,abs(sun.y-.53));
      diffuseColor.rgb*=.38+.62*smoothstep(0.,1.8,depth);
      diffuseColor.rgb+=vec3(.46,.244,.07)*mask*(.78+grain);
      float streak=exp(-abs(tilePos.x+.08+grain*.29)*1.95);
      diffuseColor.rgb+=vec3(.65,.34,.19)*streak*(.08+grain*2.)*smoothstep(0.,1.4,depth);
      float edge=1.-smoothstep(-.12,.05,tilePos.x);
      diffuseColor.rgb+=vec3(.03,.15,.16)*edge*exp(-abs(tilePos.x+3.45)*.73)*grain*3.;
      diffuseColor.rgb*=mix(vec3(1.),vec3(.045,.09,.18),smoothstep(4.,18.,depth));
      `);
  };
  return mat;
}

function windowMap() {
  return texture(864,640,(c,w,h)=>{
    const sky=c.createLinearGradient(0,0,0,h);
    sky.addColorStop(0,'#74cbd9');sky.addColorStop(.36,'#ffe2a3');sky.addColorStop(.76,'#ff9465');sky.addColorStop(1,'#995571');
    c.fillStyle=sky;c.fillRect(0,0,w,h);
    c.fillStyle='#fffad2';c.beginPath();c.arc(281,327,73,0,Math.PI*2);c.fill();
    for(let j=0;j<2;j++){
      for(let i=0;i<13;i++){
        const x=74*i-30,top=400+100*j+63*Math.sin(i*26+5*j);
        c.fillStyle=j?'#454566':'#b87c7c';c.fillRect(x,top,78,h-top);
        c.fillRect(x+38,top-19,24,25);
        if(i%3===0){
          c.fillRect(x+27,top-64,3,66);
          for(let k=0;k<3;k++)c.fillRect(x+13,top-62+k*9,32,3);
        }
        for(let l=top+14;l<h;l+=23)for(let k=0;k<4;k++){
          c.fillStyle=Math.cos(l+k)>.75?'#ffe59588':'#513d5b55';
          c.fillRect(x+7+k*17,l,9,12);
        }
      }
    }
    const bloom=c.createRadialGradient(288,320,22,288,320,410);
    bloom.addColorStop(0,'#fffbd6ff'); bloom.addColorStop(.62,'#ffcd7988');bloom.addColorStop(1,'#ffdbc200');
    c.fillStyle=bloom;c.fillRect(0,0,w,h);
    for(let i=0;i<1700;i++){
      c.fillStyle=i%2?'#fff9ef48':'#30204620';
      c.fillRect((i*119.7)%w,(i*97.56)%h,i%3+1,i%19===0?32:2);
    }
  });
}

function room(root) {
  const batches=new Map();
  const paint=(color,roughness=.72)=>new T.MeshStandardMaterial({color,roughness});
  const plaster=paint(0xb9c7b6), trim=paint(0x27596a), dark=paint(0x203245),white=paint(0xe6dbc6);
  const enamel=paint(0xa9b6aa,.47), metal=paint(0x758185,.34);
  const strip=new T.MeshBasicMaterial({color:0xc5ffff,toneMapped:false});
  function item(geo,mat,x,y,z,rz=0) {
    geo.rotateZ(rz);geo.translate(x,y,z);
    if(!batches.has(mat))batches.set(mat,[]);
    batches.get(mat).push(geo);
  }
  function box(x,y,z,w,h,d,mat,rz=0) {
    item(new T.BoxGeometry(w,h,d),mat,x,y,z,rz);
  }
  function pipe(x,y,z,r,h,mat,rz=0) {
    item(new T.CylinderGeometry(r,r,h,12),mat,x,y,z,rz);
  }
  const deck=new T.Mesh(new T.PlaneGeometry(22.4,roomDepth),floorMaterial());
  deck.rotation.x=-Math.PI/2;
  deck.position.z=roomCenterZ;
  deck.receiveShadow=true;
  root.add(deck);
  const tile=tileMap(false);
  tile.wrapS=tile.wrapT=T.RepeatWrapping;tile.repeat.set(6,1);
  const wall=new T.MeshStandardMaterial({map:tile,roughness:.53,bumpMap:tile,bumpScale:.015});
  box(0,1,-2.69,12,2,.08,wall);
  box(0,2.78,-2.705,12,1.56,.1,plaster);
  box(0,.07,-2.613,12,.14,.075,trim);
  box(0,1.94,-2.633,12,.125,.045,trim);
  box(0,1.824,-2.63,12,.055,.045,white);
  const ceiling=texture(32,512,(c,w,h)=>{
    const fade=c.createLinearGradient(0,h,0,0);
    fade.addColorStop(0,'#c4d3be');fade.addColorStop(.28,'#405168');fade.addColorStop(1,'#1a2c40');
    c.fillStyle=fade;c.fillRect(0,0,w,h);
  });
  box(0,3.49,roomCenterZ,12,.12,roomDepth,new T.MeshStandardMaterial({map:ceiling}));
  const sideMap=tile.clone();sideMap.repeat.x=roomDepth/2;
  const sideTile=new T.MeshStandardMaterial({map:sideMap,roughness:.48});
  for(const side of [-1,1]){
    box(side*6,1,roomCenterZ,.1,2,roomDepth,sideTile);
    box(side*6,2.8,roomCenterZ,.1,1.6,roomDepth,plaster);
    box(side*5.93,1.94,roomCenterZ,.055,.125,roomDepth,trim);
    box(side*5.91,.07,roomCenterZ,.09,.14,roomDepth,trim);
    for(let i=0;i<2;i++){
      const x=side*(5.65+.16*i);
      pipe(x,1.72,-2.45,.038,3.46,enamel);
      for(const y of [.18,.9,2.65])pipe(x,y,-2.45,.055,.09,metal);
    }
    const x=side*3.5;
    box(x,3.12,-1.86,2.52,.105,.31,dark);
    for(const z of [-1.77,-1.94])pipe(x,3.044,z,.033,2.4,strip,Math.PI/2);
    for(const offset of [-.87,.87])box(x+offset,3.32,-1.86,.02,.37,.02,metal);
    // Vent grille and exposed conduit under the ceiling.
    box(side*4.9,2.67,-2.58,.62,.36,.085,white);
    for(let i=0;i<7;i++)box(side*4.9,2.54+i*.044,-2.527,.55,.025,.035,trim);
  }
  for(const y of [3.21,3.32])pipe(0,y,-2.47,.041,12,metal,Math.PI/2);
  const glass=new T.MeshBasicMaterial({map:windowMap(),toneMapped:false});
  box(0,1.97,-2.57,2.22,1.68,.028,glass);
  for(const x of [-1.12,-.37,.37,1.12])box(x,1.97,-2.5,.057,1.8,.126,white);
  for(const y of [1.11,2.39,2.84])box(0,y,-2.49,2.3,.066,.14,white);
  box(0,1.057,-2.42,2.55,.092,.44,white);
  for(const y of [.28,.81])pipe(0,y,-2.39,.046,1.95,enamel,Math.PI/2);
  for(let i=0;i<15;i++){
    const x=(i-7)*.107;
    box(x,.54,-2.38,.086,.68,.151,enamel);
    for(const y of [.26,.80])box(x,y,-2.369,.093,.112,.197,white);
  }
  pipe(-.956,.45,-2.39,.025,.73,enamel);
  pipe(.956,.45,-2.39,.025,.73,enamel);
  // A few scraps well outside the fighting line.
  for(let i=0;i<21;i++){
    const g=new T.PlaneGeometry(.097+.08*Math.sin(8*i),.083);
    g.rotateX(-1.55);g.rotateY(i*3.72);
    item(g,white,5.52*Math.sin(i*1.89),.008,-1.16+.65*Math.cos(i*7.12));
  }
  for(const [mat,parts] of batches){
    const mesh=new T.Mesh(mergeGeometries(parts),mat);
    mesh.receiveShadow=true;
    root.add(mesh);
    parts.forEach(p=>p.dispose());
  }
}

function lighting(root,mobile) {
  const ambient=new T.HemisphereLight(0xd1efff,0x957685,1.43);
  const key=new T.DirectionalLight(0xffebcd,2.33);
  key.position.set(-3.4,5.6,4.9);
  key.castShadow=true;
  key.shadow.mapSize.setScalar(mobile?1024:2048);
  Object.assign(key.shadow.camera,{left:-7,right:7,top:5,bottom:-5,near:.12,far:20});
  key.shadow.normalBias=.011;
  key.shadow.bias=-.00026;
  key.shadow.camera.updateProjectionMatrix();
  const back=new T.DirectionalLight(0xffa568,3.6);
  back.position.set(-2.3,2.6,-4.8);
  const glow=new T.PointLight(0xffba73,8.5,4.8);
  glow.position.set(-.17,1.95,-1.98);
  root.add(ambient,key,key.target,back,back.target,glow);
  return glow;
}

export async function loadSchoolToilet({x,mobile}) {
  const root=new T.Group();
  root.position.x=x;
  root.name='Школьный туалет';
  room(root);
  addBasins(root);
  addCubicles(root);
  const glow=lighting(root,mobile);
  return {root,update(t){glow.intensity=8.5+.17*Math.sin(t*1.55);}};
}
