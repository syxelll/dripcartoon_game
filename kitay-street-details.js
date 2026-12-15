import * as THREE from './vendor/three.module.js';
/** Reframe the authored shelter independently of the metro and bridge the road to the skyline. */
export function resizeBusShelter(gltf,root){
 const stop=gltf.getObjectByName('Cube006')||gltf.getObjectByName('Cube.006');if(!stop)return;
 gltf.updateMatrixWorld(true);const bounds=new THREE.Box3().setFromObject(stop),anchor=new THREE.Vector3((bounds.min.x+bounds.max.x)/2,bounds.min.y,bounds.max.z),matrix=stop.matrixWorld.clone();
 stop.removeFromParent();matrix.decompose(stop.position,stop.quaternion,stop.scale);stop.position.sub(anchor);
 const shelter=new THREE.Group();shelter.name='BusShelter';shelter.position.set(6.1,.02,-5.8);shelter.scale.set(.65,.54,.30);shelter.add(stop);root.add(shelter);
}
export function addRoadDetails(root){
 const group=new THREE.Group();group.name='RoadTransition';root.add(group);
 const material=(color,roughness=.9,metalness=0)=>new THREE.MeshStandardMaterial({color,roughness,metalness});
 const asphalt=material('#171c22'),concrete=material('#30363c'),rubber=material('#101216'),trim=material('#222831'),steel=material('#63717c',.5,.5),glass=material('#102537',.55,.65);
 function box(parent,size,position,mat){const mesh=new THREE.Mesh(new THREE.BoxGeometry(...size),mat);mesh.position.set(...position);parent.add(mesh);return mesh}
 box(group,[24,.08,65],[-20,-.11,-27],asphalt);
 // A continuous roadside parapet hides the end of the authored paving.
 box(group,[.32,.65,50],[-16,.22,-25],concrete);box(group,[.44,.08,50],[-16,.58,-25],steel);
 box(group,[10,.72,.35],[-12,.26,-43],concrete);

 function car(color,x,z,angle=0){
  const vehicle=new THREE.Group();vehicle.name='Parked_car';vehicle.position.set(x,-.035,z);vehicle.rotation.y=angle;group.add(vehicle);const paint=material(color,.38,.42);
  const footprint=new THREE.Shape();footprint.moveTo(-.8,-2);footprint.lineTo(.8,-2);footprint.quadraticCurveTo(.94,-2,.94,-1.85);footprint.lineTo(.94,1.85);footprint.quadraticCurveTo(.94,2,.8,2);footprint.lineTo(-.8,2);footprint.quadraticCurveTo(-.94,2,-.94,1.85);footprint.lineTo(-.94,-1.85);footprint.quadraticCurveTo(-.94,-2,-.8,-2);
  const bodyGeo=new THREE.ExtrudeGeometry(footprint,{depth:.4,bevelEnabled:true,bevelSize:.045,bevelThickness:.04,bevelSegments:1,steps:1});bodyGeo.rotateX(-Math.PI/2);const body=new THREE.Mesh(bodyGeo,paint);body.position.y=.43;vehicle.add(body);
  const cabinShape=new THREE.Shape();cabinShape.moveTo(-1.05,0);cabinShape.lineTo(-.62,.66);cabinShape.lineTo(.65,.66);cabinShape.lineTo(1.1,0);cabinShape.closePath();
  const cabinGeo=new THREE.ExtrudeGeometry(cabinShape,{depth:1.48,bevelEnabled:false});cabinGeo.rotateY(Math.PI/2);cabinGeo.translate(-.74,0,0);const cabin=new THREE.Mesh(cabinGeo,glass);cabin.position.y=.86;vehicle.add(cabin);
  box(vehicle,[1.53,.09,1.3],[0,1.54,0],paint);box(vehicle,[1.85,.055,3.85],[0,.48,0],trim);
  for(const side of [-1,1]){
   box(vehicle,[.06,.67,.06],[side*.755,1.18,0],paint);
   for(const end of [-1,1]){const a=box(vehicle,[.06,.78,.07],[side*.755,1.15,end*.83],paint);a.rotation.x=-end*.56}
   for(const axle of [-1.3,1.3]){
    const tire=new THREE.Mesh(new THREE.CylinderGeometry(.3,.3,.2,12),rubber);tire.rotation.z=Math.PI/2;tire.position.set(side*.94,.3,axle);vehicle.add(tire);
    const rim=new THREE.Mesh(new THREE.CylinderGeometry(.155,.155,.205,10),steel);rim.rotation.z=Math.PI/2;rim.position.copy(tire.position);vehicle.add(rim);
   }
   box(vehicle,[.16,.12,.28],[side*.94,1.05,.73],paint);
  }
  box(vehicle,[1.8,.17,.15],[0,.58,2.01],trim);box(vehicle,[1.8,.17,.15],[0,.58,-2.01],trim);
  const front=new THREE.MeshBasicMaterial({color:'#ffd197',toneMapped:false}),rear=new THREE.MeshBasicMaterial({color:'#f33d31',toneMapped:false});
  for(const side of [-1,1]){box(vehicle,[.4,.14,.025],[side*.62,.76,2.095],front);box(vehicle,[.39,.14,.025],[side*.62,.76,-2.095],rear)}
  box(vehicle,[.62,.13,.026],[0,.59,2.097],steel);box(vehicle,[.62,.13,.026],[0,.59,-2.097],steel);
  const shadow=new THREE.Mesh(new THREE.PlaneGeometry(2.2,4.5),new THREE.MeshBasicMaterial({color:'#000000',transparent:true,opacity:.35,depthWrite:false}));shadow.rotation.x=-Math.PI/2;shadow.position.y=-.012;vehicle.add(shadow);
 }
 car('#30445f',-10.55,-12,.055);
 car('#742b2a',-10.5,-19.2,Math.PI-.07);
 car('#2b3544',-10.45,-29.4,-.08);
}

function paintedMap(width, height, paint) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  paint(canvas.getContext('2d'), width, height);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function panel(root, width, height, x, y, z, map) {
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(width, height),
    new THREE.MeshBasicMaterial({map, toneMapped:false})
  );
  mesh.position.set(x, y, z);
  root.add(mesh);
  return mesh;
}

function stationName(ctx, width, height) {
  const gradient = ctx.createLinearGradient(0, 0, 0, height);
  gradient.addColorStop(0, '#172330');
  gradient.addColorStop(.75, '#243949');
  gradient.addColorStop(1, '#101f2a');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = '#9dd2df';
  ctx.fillRect(0, height-4, width, 3);

  // The illuminated entrance fascia is the readable landmark at fight distance.
  ctx.fillStyle = '#ff392d';
  ctx.shadowColor = '#ff2919';
  ctx.shadowBlur = 24;
  ctx.beginPath();
  const emblem = [[0,94],[16,94],[46,0],[83,62],[120,0],[150,94],[166,94],[166,110],[106,110],[106,94],[116,94],[107,58],[83,102],[59,58],[50,94],[60,94],[60,110],[0,110]];
  for (const [x,y] of emblem) ctx.lineTo(x+65,y+42);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.textAlign = 'center';
  ctx.font = 'bold 65px sans-serif';
  for (const [x, number, color] of [[337,6,'#ff912a'],[448,7,'#ad66da']]) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x,96,49,0,Math.PI*2);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.fillText(number,x,119);
  }
  ctx.textAlign = 'left';
  ctx.fillStyle = '#edf9fc';
  ctx.font = 'bold 96px sans-serif';
  ctx.fillText('Китай-город', 549, 128, 649);
  ctx.fillStyle = '#68818e';
  ctx.fillRect(1280,32,3,128);
  ctx.fillStyle = '#ffd45e';
  ctx.fillRect(1350,44,114,104);
  ctx.fillStyle = '#182326';
  ctx.font = 'bold 74px sans-serif';
  ctx.fillText('10', 1356, 124);
}

function routeDiagram(ctx, width, height) {
  ctx.fillStyle = '#1b2932';
  ctx.fillRect(0,0,width,height);
  ctx.fillStyle = '#bed1cc';
  ctx.fillRect(12,12,width-24,height-24);
  ctx.fillStyle = '#2c3c4a';
  ctx.fillRect(12,12,width-24,72);
  ctx.fillStyle = '#d5efea';
  ctx.font = 'bold 34px sans-serif';
  ctx.fillText('МОСКВА', 33,60);
  ctx.save();
  ctx.beginPath();
  ctx.rect(22,98,width-44,height-120);
  ctx.clip();
  ctx.translate(width/2,height*.53);
  ctx.strokeStyle='#76b0c9';
  ctx.lineWidth=35;
  ctx.beginPath();
  ctx.moveTo(-265,-18);
  ctx.bezierCurveTo(45,241,-118,-108,256,109);
  ctx.stroke();
  ctx.strokeStyle='#925844';
  ctx.lineWidth=10;
  ctx.beginPath();
  ctx.arc(0,0,114,0,Math.PI*2);
  ctx.stroke();
  for (const [angle, x, color] of [[.78,37,'#cd4437'],[.11,-65,'#6a8944'],[-.63,43,'#9b518d'],[1.35,-52,'#137cb0'],[.56,-8,'#f08225']]) {
    ctx.save();
    ctx.rotate(angle);
    ctx.strokeStyle = color;
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.moveTo(x-40,-350);
    ctx.lineTo(x-40,-156);
    ctx.lineTo(x,-116);
    ctx.lineTo(x,165);
    ctx.lineTo(x+40,205);
    ctx.lineTo(x+40,350);
    ctx.stroke();
    ctx.fillStyle = '#e0eadf';
    for (let y=-110; y<=155; y+=43) {
      ctx.beginPath();
      ctx.arc(x,y,7,0,Math.PI*2);
      ctx.fill();
      ctx.lineWidth = 4;
      ctx.stroke();
    }
    ctx.restore();
  }
  ctx.restore();
}

function cityPoster(ctx, width, height) {
  ctx.fillStyle = '#182637';
  ctx.fillRect(0,0,width,height);
  ctx.fillStyle = '#c74234';
  ctx.fillRect(12,12,width-24,height-24);
  ctx.save();
  ctx.beginPath();
  ctx.rect(12,12,width-24,height-24);
  ctx.clip();
  ctx.fillStyle = '#ebcd9d';
  ctx.beginPath();
  ctx.arc(192,244,142,0,Math.PI*2);
  ctx.fill();
  ctx.fillStyle = '#172432';
  for (const [x,y,w] of [[0,362,97],[84,295,54],[131,340,65],[185,267,92],[269,380,84],[309,338,78]]) {
    ctx.fillRect(x,y,w,600-y);
  }
  ctx.fillRect(193,235,76,45);
  ctx.fillRect(216,184,30,61);
  ctx.fillRect(228,113,6,92);
  ctx.fillStyle = '#e9c79d';
  ctx.textAlign = 'center';
  ctx.font = 'bold 68px sans-serif';
  ctx.fillText('МОСКВА', width/2,522,319);
  ctx.fillStyle = '#c74234';
  for (let i=0; i<6; i++) ctx.fillRect(12,553+i*9,width-24,2);
  ctx.restore();
}

function arrivalBoard(ctx,width,height) {
  ctx.fillStyle = '#141e2a';
  ctx.fillRect(0,0,width,height);
  ctx.fillStyle = '#2c4958';
  ctx.fillRect(8,8,width-16,43);
  ctx.fillStyle = '#bbe6fa';
  ctx.font = 'bold 30px sans-serif';
  ctx.fillText('МЕТРО КИТАЙ-ГОРОД', 38,40);
  ctx.fillStyle = '#fcad4f';
  ctx.font = 'bold 44px monospace';
  ctx.fillText('М7     3 МИН', 36,112,440);
  ctx.fillText('Н1     8 МИН', 36,175,440);
}

function tunnelWall(ctx, width, height) {
  const glow = ctx.createLinearGradient(0,0,0,height);
  glow.addColorStop(0, '#423833');
  glow.addColorStop(.18, '#e39958');
  glow.addColorStop(.58, '#ac6d40');
  glow.addColorStop(1, '#3f3538');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = '#241e2444';
  for (let x=0; x<width; x+=64) ctx.fillRect(x,0,3,height);
  for (let y=0; y<height; y+=32) ctx.fillRect(0,y,width,2);
  ctx.fillStyle = '#232730';
  ctx.fillRect(0,146,width,74);
  ctx.fillStyle = '#f9d79e';
  ctx.font = 'bold 47px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('↓   К ПОЕЗДАМ   ↓', width/2,201);
  ctx.shadowColor = '#ffb65c';
  ctx.shadowBlur = 32;
  ctx.fillStyle = '#ffefc3';
  for (let x=74; x<width; x+=256) ctx.fillRect(x,48,114,10);
}

function streetGlow(root) {
  const map = paintedMap(128, 128, ctx => {
    const halo = ctx.createRadialGradient(64,64,0,64,64,64);
    halo.addColorStop(0, '#fff');
    halo.addColorStop(.14, '#ffffff87');
    halo.addColorStop(.52, '#ffffff22');
    halo.addColorStop(1, '#ffffff00');
    ctx.fillStyle = halo;
    ctx.fillRect(0,0,128,128);
  });
  const lamp = (x,y,z,color,size,opacity) => {
    const material = new THREE.SpriteMaterial({
      map, color, opacity, blending:THREE.AdditiveBlending, transparent:true,
      depthWrite:false, toneMapped:false
    });
    const sprite = new THREE.Sprite(material);
    sprite.position.set(x,y,z);
    sprite.scale.setScalar(size);
    root.add(sprite);
  };
  for (const z of [-14,-32.25]) {
    for (const x of [-8.72,-6.43]) {
      lamp(x,4.24,z+.1,'#ffd7a3',.52,.98);
      lamp(x,4.24,z+.1,'#ffac49',3.65,.36);
    }
  }
  lamp(-2.66,3.37,-7.72,'#ff4028',2.2,.26);
  lamp(5.28,2.52,-5.7,'#61ddff',2.5,.23);
  lamp(-1.75,3.54,-8.22,'#ffb970',2.2,.19);
  lamp(1.75,3.54,-8.22,'#ffb970',2.2,.19);
  lamp(-10, .72,-9.8,'#ffaf50',2.1,.38);
  lamp(-11.25,.72,-9.8,'#ffaf50',2.1,.38);
}

// Break the reflected light into wet, irregular seams on the baked stone paving.
function wetPavement(root, random) {
  const map = paintedMap(1024, 768, (ctx, width, height) => {
    for (const [x, color, radius, length] of [
      [0.07,'#ffad52',72,500], [.345,'#ff311f',37,550], [.39,'#50cfff',25,440],
      [.5,'#ffbd6d',68,673], [.61,'#64dbff',44,555], [.83,'#50e5ff',86,680]
    ]) {
      ctx.save();
      ctx.translate(width*x,0);
      ctx.fillStyle = color;
      for (let i=0; i<2100; i++) {
        const d = random();
        const spread = (random()+random()+random()-1.5) * radius * (1+d);
        ctx.globalAlpha = (.015 + random() ** 3 * .46) * (1-d*.8);
        ctx.fillRect(spread - 11, d*length, 1+random()*25, 1+random()*3);
      }
      ctx.restore();
    }
  });
  const plane = panel(root,16,11,0,.026,-2.16,map);
  plane.rotation.x = -Math.PI/2;
  Object.assign(plane.material,{transparent:true, depthWrite:false, blending:THREE.AdditiveBlending, opacity:.85});
}

function fallingRain(root, count, random) {
  const geometry = new THREE.BufferGeometry();
  const positions = new Float32Array(count * 6);
  for (let i=0; i<positions.length; i+=6) {
    const x = (random()-.5)*18, y = random()*8, z = -random()*13;
    positions.set([x,y,z,x+.018,y+.09+random()*.09,z],i);
  }
  const points = new THREE.BufferAttribute(positions,3).setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('position',points);
  const drizzle = new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({
    color:'#addbfc', transparent:true, depthWrite:false, opacity:.17, blending:THREE.AdditiveBlending
  }));
  root.add(drizzle);
  let lastTime;
  return time => {
    const dy = 6.4 * Math.min(.05, Math.max(0, time - (lastTime ?? time)));
    lastTime = time;
    if (!dy) return;
    for (let i=0; i<positions.length; i+=6) {
      const wrapped = positions[i+1] < dy;
      const delta = wrapped ? 8-dy : -dy;
      positions[i+1] += delta;
      positions[i+4] += delta;
      positions[i] += delta*.135;
      positions[i+3] += delta*.135;
    }
    points.needsUpdate = true;
  };
}

export function dressStation(root, gltf, mobile) {
  // Replace the small baked lettering and the roof emblem clipped by the combat camera.
  for (const name of ['Untitled-1','Plane005','Cylinder','Cube005']) {
    const original = gltf.getObjectByName(name);
    if (original) original.visible = false;
  }
  panel(root,6.67,.76,0,3.375,-7.808,paintedMap(1536,192,stationName));
  const map = paintedMap(384,640,routeDiagram);
  panel(root,1.02,1.7,-2.62,1.86,-7.81,map);
  panel(root,1.02,1.7,2.62,1.86,-7.81,paintedMap(384,640,cityPoster));
  panel(root,1.52,.62,6.12,2.06,-5.94,paintedMap(512,208,arrivalBoard));
  panel(root,5.25,2.3,0,2.47,-15.99,paintedMap(1024,448,tunnelWall));
  streetGlow(root);
  let seed = 103;
  const random = () => (seed = Math.imul(1664525, seed) + 1013904223 >>> 0) / 4294967296;
  wetPavement(root,random);
  return fallingRain(root, mobile ? 220 : 560, random);
}
