import * as THREE from '../vendor/three.module.js';
import { mergeGeometries } from '../vendor/utils/BufferGeometryUtils.js';

function haloMap() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, '#fff');
  g.addColorStop(.15, '#ffffff80');
  g.addColorStop(.45, '#ffffff28');
  g.addColorStop(1, '#ffffff00');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(canvas);
}

// An old painted training circle and staggered expansion joints in the roof deck.
function deckMaterial(map) {
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(5, 3);
  map.anisotropy = 4;
  const deck = new THREE.MeshStandardMaterial({
    map, color: 0xaaaac0, roughness: .64, bumpMap: map, bumpScale: .024
  });
  deck.onBeforeCompile = shader => {
    shader.vertexShader = 'varying vec2 deckPoint;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\n deckPoint=position.xy;'
    );
    shader.fragmentShader = 'varying vec2 deckPoint;\n' + shader.fragmentShader.replace(
      '#include <map_fragment>', `
        #include <map_fragment>
        vec2 p = deckPoint;
        p.y -= 1.3;
        float grain = texture2D(map, vMapUv * 2.6).r;
        float worn = smoothstep(.024, .17, grain);
        float dist = length(p);
        float width = max(fwidth(dist),.003);
        float line = 1.-smoothstep(.033, .033+width, abs(dist-2.27));
        line += .6*(1.-smoothstep(.009,.009+width,abs(dist-2.38)));
        float strips = step(2.8,abs(p.x)) * (1.-smoothstep(.021,.021+width,abs(abs(p.y)-1.75)));
        float hash = mod(floor((p.y+.02)/1.38),2.);
        vec2 joint = abs(fract(vec2(p.x/2.75+hash*.5+.5, (p.y+.02)/1.38))-.5);
        vec2 seam = smoothstep(vec2(.493,.492),vec2(.5),joint);
        diffuseColor.rgb *= 1.-.6*max(seam.x,seam.y);
        diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.71,.49,.25),min(1.,line+strips)*worn*.61);
        float sun = exp(-abs(p.x-.85+.22*p.y)*.86);
        diffuseColor.rgb += vec3(.16,.047,.012)*sun*(.35+grain*3.);
      `
    );
  };
  return deck;
}

export async function createRooftop(x, mobile) {
  const loader = new THREE.TextureLoader();
  const [sky, ground, metal] = await Promise.all(['moscow-dusk.png', 'asphalt-painted.jpg', 'metal-painted.jpg']
    .map(file => loader.loadAsync('./assets/outdoor/' + file)));
  for (const texture of [sky, ground, metal]) texture.colorSpace = THREE.SRGBColorSpace;
  sky.wrapS = THREE.MirroredRepeatWrapping;
  const root = new THREE.Group();
  root.position.x = x;
  root.name = 'Крыши Москвы';
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(26, 15), deckMaterial(ground));
  floor.position.set(0, 0, 1.6);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  root.add(floor);

  const sun = new THREE.DirectionalLight('#ffb575', 4.1);
  sun.position.set(4.5, 5.2, -8);
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(mobile ? 1024 : 2048);
  Object.assign(sun.shadow.camera, {left:-9, right:9, bottom:-6, top:6, near:.5, far:27});
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.bias = -.00035;
  sun.shadow.normalBias = .008;
  const key = new THREE.DirectionalLight('#ffe4d4', 2.4);
  key.position.set(-5, 6, 8);
  const fill = new THREE.HemisphereLight('#bacdff', '#8b7192', 1.88);
  root.add(sun, sun.target, key, key.target, fill);

  const dark = new THREE.MeshStandardMaterial({ color: '#222634', roughness: .75 });
  const steel = new THREE.MeshStandardMaterial({ color: '#707787', roughness: .48, metalness: .35 });
  const casing = new THREE.MeshStandardMaterial({ color: '#989db4', map: metal, roughness: .68 });
  const black = new THREE.MeshStandardMaterial({ color: '#0d1222', roughness: .8 });
  const yellow = new THREE.MeshStandardMaterial({ color: '#e69233' });
  const lamp = new THREE.MeshBasicMaterial({ color: '#fff2b0', toneMapped: false });
  const glow = new THREE.SpriteMaterial({
    map: haloMap(), color: '#ff9043', transparent: true, depthWrite: false,
    blending: THREE.AdditiveBlending, opacity: .8, toneMapped: false
  });
  // Batch static metalwork by material, including the many small grille slats.
  const batches = new Map();
  function part(geometry, material, px, py, pz) {
    geometry.translate(px, py, pz);
    if (!batches.has(material)) batches.set(material, []);
    batches.get(material).push(geometry);
  }
  function box(material, px, py, pz, w, h, d) {
    part(new THREE.BoxGeometry(w,h,d), material, px,py,pz);
  }
  function pipe(material, from, to, radius) {
    const a = new THREE.Vector3(...from), b = new THREE.Vector3(...to);
    const axis = b.clone().sub(a);
    const tube = new THREE.CylinderGeometry(radius, radius, axis.length(), 8);
    tube.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),axis.normalize()));
    part(tube, material, ...a.lerp(b,.5).toArray());
  }
  function bulb(px,py,pz,size) {
    part(new THREE.SphereGeometry(size,8,6),lamp,px,py,pz);
    const bloom = new THREE.Sprite(glow);
    bloom.scale.setScalar(size * 17);
    bloom.position.set(px,py,pz+.03);
    root.add(bloom);
  }

  // Guard rails on three sides, including the edges visible from the intro camera.
  for (const side of [-1, 1]) {
    const px = 11.25 * side;
    box(dark,px,.13,.6,.38,.26,10.5);
    box(steel,px,.26,.6,.42,.04,10.5);
    for (let i=0; i<=5; i++) box(dark,px,.79,-4.62+2.08*i,.058,1.08,.058);
    for (const y of [.65,1.3]) pipe(dark,[px,y,-4.75],[px,y,5.85],y===1.3?.033:.018);
  }
  box(dark, 0,.13,-4.75,26,.26,.38);
  box(steel,0,.26,-4.75,26,.04,.42);
  for (let i=-6; i<=6; i++) {
    const px = i*2.08;
    box(dark, px,.79,-4.75,.058,1.08,.058);
    box(steel,px,.33,-4.75,.11,.12,.11);
  }
  for (const y of [.65,1.3]) pipe(dark,[-13,y,-4.75],[13,y,-4.75],y===1.3?.028:.015);

  const fans = [];
  function ventilation(px, pz, h) {
    const y = h / 2 + .12;
    for (const side of [-1,1]) box(dark,px+side*.61,.07,pz,.14,.14,1.05);
    box(casing, px,y,pz,1.58,h,.89);
    box(steel, px,h+.12,pz,1.65,.065,.96);
    box(black,px-.28,y,pz+.452,.89,.86,.021);
    const rotor = new THREE.Group();
    rotor.position.set(px-.28,y,pz+.48);
    const blade = new THREE.BoxGeometry(.78,.09,.024);
    for (let j=0; j<4; j++) {
      const vane = new THREE.Mesh(blade,steel);
      vane.rotation.z = j*Math.PI/4;
      rotor.add(vane);
    }
    fans.push(rotor);
    root.add(rotor);
    for (const r of [.11,.24,.34,.405]) part(new THREE.TorusGeometry(r,.012,5,32),dark,px-.28,y,pz+.506);
    for (let j=0;j<12;j++) box(dark,px+.46,y-.32+j*.058,pz+.466,.39,.027,.039);
    box(yellow,px+.44,y+.38,pz+.46,.22,.076,.02);
    for (const dz of [0,.28]) pipe(steel,[px,.36,pz+dz],[Math.sign(px)*11,.36,pz+dz],.085);
  }
  ventilation(-4.72,-2.61,1.24);
  ventilation(5.3,-3.15,1.05);

  const vents = [];
  for (const [px, height] of [[-5.62,2.4],[-5.21,2.05],[4.32,1.52],[7.1,2.2]]) {
    const pz = -3.72;
    pipe(steel,[px,0,pz],[px,height,pz],.155);
    for (const y of [.25,height-.37,height-.04]) part(new THREE.CylinderGeometry(.18,.18,.065,14),dark,px,y,pz);
    vents.push([px,height,pz]);
  }
  const steam = [];
  const mist = new THREE.SpriteMaterial({
    color: '#ffd1b4', map: glow.map, transparent: true, depthWrite:false, opacity:.15
  });
  for (const [px,y,pz] of vents) {
    for (let i=0; i<(mobile?4:7); i++) {
      const puff = new THREE.Sprite(mist.clone());
      root.add(puff);
      steam.push({puff,px,y,pz,phase:i/(mobile?4:7)});
    }
  }

  // An old utility mast, TV aerials and two catenary runs along the parapet.
  for (const side of [-1,1]) {
    const px = side*5.96;
    pipe(dark,[px,0,-4.35],[px,5.6,-4.35],.065);
    for (const y of [2.78,3.55,4.76]) {
      box(steel,px,y,-4.35,.17,.08,.17);
      box(dark,px,y+.08,-4.35,.87,.055,.06);
    }
    const pole = side * 7.24;
    pipe(steel,[pole,0,-4],[pole,4.78,-4],.037);
    for (let i=0;i<5;i++) box(dark,pole,4.72-i*.24,-4,1.42-.16*i,.023,.025);
    for (const dz of [-.38,.38]) pipe(dark,[pole-1.6*side,0,-3.8+dz],[pole,3.9,-4],.011);
  }
  function wire(start, end, sag, lights) {
    const [x0,y0,z0] = start, [x1,y1,z1] = end;
    const point = t => new THREE.Vector3(
      x0+(x1-x0)*t, y0+(y1-y0)*t-sag*4*t*(1-t), z0+(z1-z0)*t
    );
    const path = new THREE.CatmullRomCurve3(Array.from({length:13},(_,i)=>point(i/12)));
    part(new THREE.TubeGeometry(path,24,.013,5),black,0,0,0);
    for (let i=1;i<=lights;i++) {
      const p=point(i/(lights+1));
      box(dark,p.x,p.y-.055,p.z,.042,.11,.042);
      bulb(p.x,p.y-.132,p.z,.047);
    }
  }
  wire([-5.96,4.76,-4.35],[5.96,3.58,-4.35],.78,mobile?9:15);
  for (const side of [-1,1]) {
    wire([side*5.96,3.56,-4.35],[side*7.24,4.72,-4],.79,4);
    wire([side*5.96,2.82,-4.35],[side*10,3.33,-3.8],1.1,0);
  }
  for (const [material, geometries] of batches) {
    const batch = new THREE.Mesh(mergeGeometries(geometries),material);
    batch.castShadow = batch.receiveShadow = material !== lamp;
    root.add(batch);
    geometries.forEach(geometry => geometry.dispose());
  }

  // A small flock behind the aerials. Two sections per wing allow the tips
  // to trail the shoulder through each beat before the birds glide.
  const flock = new THREE.Group();
  const birdShape = new THREE.BufferGeometry();
  birdShape.setAttribute('position',new THREE.Float32BufferAttribute([
    -.16,0,0, .02,.042,0, .13,0,0, .01,-.034,0, -.18,-.04,0,
    .035,.005,0, -.06,.005,0, .032,.13,.15, -.055,.11,.15, -.07,.25,.32,
    .035,.005,0, -.06,.005,0, .032,.13,-.15, -.055,.11,-.15, -.07,.25,-.32
  ],3));
  birdShape.setIndex([0,1,2,0,2,3,0,3,4,5,6,7,7,6,8,7,8,9,10,11,12,12,11,13,12,13,14]);
  const silhouette = new THREE.MeshBasicMaterial({color:'#3c2739',side:THREE.DoubleSide,toneMapped:false});
  for (let i=0;i<6;i++) {
    const bird = new THREE.Mesh(birdShape.clone(),silhouette);
    const row = Math.ceil(i/2), side = i%2 ? 1 : -1;
    bird.position.set(-row*.75+i*.035,side*row*.19,side*row*.54);
    flock.add(bird);
  }
  root.add(flock);
  const direction = new THREE.Vector3();
  function update(time, camera) {
    // The matte is distant: only a small fraction of a dolly reaches the skyline.
    const ratio = sky.image.width / sky.image.height;
    const width = Math.min(.965,camera.aspect * 1.095 / ratio);
    const height = width * ratio / camera.aspect;
    camera.getWorldDirection(direction);
    const shift = Math.max(0, 1.07 - camera.aspect) * .139;
    sky.repeat.set(width,height);
    sky.offset.set((1-width)*.5 + shift + (camera.position.x-x)*.005 + direction.x*.11,
      .585 - height * (.72 - .045 * direction.y));
    const flight = ((time+8)%30)/30;
    flock.position.set(flight*61-30, 2.2 + Math.sin(flight*6.28)*.45, -20);
    flock.children.forEach((bird,i) => {
      const beat = time*13.5 + i*2.1;
      const glide = THREE.MathUtils.smoothstep(Math.sin(time*2.2+i*.25),-.75,.1);
      const wing = .025 + glide * .12 * Math.sin(beat);
      const tip = wing + glide * .15 * Math.sin(beat-.72);
      const positions = bird.geometry.attributes.position;
      for (const base of [7,12]) {
        positions.setY(base,wing);
        positions.setY(base+1,wing-.014);
        positions.setY(base+2,tip);
      }
      positions.needsUpdate = true;
      bird.rotation.y = .6 + .14*Math.sin(time+i);
      bird.rotation.z = .12*Math.sin(time*.85+i*.75);
    });
    for (const fan of fans) fan.rotation.z = time * 2.35;
    for (const {puff,px,y,pz,phase} of steam) {
      const age = (phase + time*.27) % 1;
      puff.position.set(px+age*age*1.6+Math.sin(age*7+time)*.14,y+age*2.3,pz);
      puff.scale.setScalar(.42+age*1.95);
      puff.material.opacity = .22*Math.sin(age*Math.PI)*(1-age);
    }
  }
  return {root, sky, update};
}
