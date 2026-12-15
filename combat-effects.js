import * as THREE from './vendor/three.module.js';

// Paint the soft parts once. All impact sizes below are in arena world units.
function paintedTexture(draw) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  draw(canvas.getContext('2d'));
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function drawFlare(ctx, tint) {
  const glow = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
  glow.addColorStop(0, '#fff');
  glow.addColorStop(.09, '#fffffff5');
  glow.addColorStop(.24, tint + 'ae');
  glow.addColorStop(.55, tint + '34');
  glow.addColorStop(1, tint + '00');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 256, 256);
  ctx.save();
  ctx.translate(128, 128);
  ctx.globalCompositeOperation = 'lighter';
  ctx.scale(1, .045);
  ctx.drawImage(ctx.canvas, -128, -128);
  ctx.restore();
}

function drawSweep(ctx, blocked) {
  // The leading edge is convex on impact and curls back towards a guarded fist.
  ctx.translate(128, 128);
  ctx.scale(blocked ? -1 : 1, 1);
  ctx.shadowColor = blocked ? '#00c7ff' : '#ff7920';
  ctx.shadowBlur = 9;
  ctx.fillStyle = blocked ? '#c2faff' : '#fff4bd';
  ctx.beginPath();
  ctx.moveTo(-26, -112);
  ctx.bezierCurveTo(95, -82, 102, 52, -12, 113);
  ctx.bezierCurveTo(78, 46, 80, -70, -26, -112);
  ctx.fill();
  ctx.fillStyle = blocked ? '#62d8ff' : '#ffae34';
  ctx.beginPath();
  ctx.moveTo(20, -107);
  ctx.quadraticCurveTo(100, -58, 76, 24);
  ctx.quadraticCurveTo(92, -56, 20, -107);
  ctx.fill();
  if (blocked) {
    ctx.beginPath();
    ctx.moveTo(50, -62);
    ctx.quadraticCurveTo(77, 5, 13, 69);
    ctx.quadraticCurveTo(60, 12, 50, -62);
    ctx.fill();
  }
}

function drawDust(ctx) {
  // Overlapping wisps keep the silhouette irregular as it expands.
  for (let i = 0; i < 38; i++) {
    const x = 45 + (i * 73) % 161;
    const y = 93 + (i * 37) % 96 + Math.abs(x - 128) * .28;
    const radius = 19 + (i * 13) % 27;
    const puff = ctx.createRadialGradient(x, y, 0, x, y, radius);
    puff.addColorStop(0, '#ffffff93');
    puff.addColorStop(.55, '#ffffff50');
    puff.addColorStop(1, '#ffffff00');
    ctx.fillStyle = puff;
    ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  }
  ctx.fillStyle = '#fff9';
  for (let i = 0; i < 28; i++) {
    ctx.beginPath();
    ctx.arc(15 + (i * 73) % 224, 29 + (i * 41) % 126, 1 + i % 4, 0, Math.PI * 2);
    ctx.fill();
  }
}

const surface = { transparent: true, depthWrite: false, fog: false, toneMapped: false };
const colors = {
  hit: new THREE.Color('#ff9c32'),
  guard: new THREE.Color('#38ccff'),
  wheel: new THREE.Color('#eaff29'),
  heavy: new THREE.Color('#ff5322'),
  hot: new THREE.Color('#fffbe5')
};

// One dynamic triangle batch for all the tapered trails of a single hit.
function createSpray(count) {
  const positions = new THREE.BufferAttribute(new Float32Array(count * 9), 3);
  const rgba = new THREE.BufferAttribute(new Float32Array(count * 12), 4);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', positions.setUsage(THREE.DynamicDrawUsage));
  geometry.setAttribute('color', rgba.setUsage(THREE.DynamicDrawUsage));
  const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({
    ...surface, depthTest: false, vertexColors: true, side: THREE.DoubleSide
  }));
  mesh.material.forceSinglePass = true;
  mesh.frustumCulled = false;
  const sparks = Array.from({length: count}, () => ({}));

  function emit(color, blocked, random) {
    sparks.forEach((spark, i) => {
      // Most sparks carry forward along the strike; guards deflect them back.
      const spread = ((i + random()) / count - .5) * (blocked ? 3.1 : 2.65);
      const angle = spread + (i % 5 === 0 ? Math.PI : 0);
      spark.dx = Math.cos(angle) * (blocked ? -1 : 1);
      spark.dy = Math.sin(angle);
      spark.reach = (.32 + random() * .68) * (blocked ? .63 : 1);
      spark.width = .007 + random() * .012;
      spark.length = i % 3 === 0 ? .045 : .095 + random() * .18;
      spark.life = .53 + random() * .47;
      const tip = i % 3 === 0 ? color : colors.hot;
      rgba.setXYZW(i * 3, color.r, color.g, color.b, .12);
      rgba.setXYZW(i * 3 + 1, tip.r, tip.g, tip.b, 1);
      rgba.setXYZW(i * 3 + 2, tip.r, tip.g, tip.b, 1);
    });
    rgba.needsUpdate = true;
  }

  function advance(t) {
    let index = 0;
    for (const spark of sparks) {
      const age = Math.min(t / spark.life, 1);
      const fade = 1 - age;
      const distance = spark.reach * (.28 + .72 * (1 - fade * fade));
      const x = spark.dx * distance;
      const y = spark.dy * distance - age * age * .28;
      const length = Math.min(distance, spark.length * fade);
      const w = spark.width * fade;
      positions.setXYZ(index++, x - spark.dx * length, y - spark.dy * length + age * length * .5, 0);
      positions.setXYZ(index++, x - spark.dy * w, y + spark.dx * w, 0);
      positions.setXYZ(index++, x + spark.dy * w, y - spark.dx * w, 0);
    }
    positions.needsUpdate = true;
    mesh.material.opacity = 1 - t * t;
  }
  return {mesh, emit, advance};
}

export function createCombatEffects(scene, {mobile = false} = {}) {
  const plane = new THREE.PlaneGeometry(1, 1);
  const warmGlow = paintedTexture(ctx => drawFlare(ctx, '#ff7820'));
  const coolGlow = paintedTexture(ctx => drawFlare(ctx, '#25beff'));
  const wheelGlow = paintedTexture(ctx => drawFlare(ctx, '#eaff29'));
  const impactMap = paintedTexture(ctx => drawSweep(ctx, false));
  const guardMap = paintedTexture(ctx => drawSweep(ctx, true));
  const dustMap = paintedTexture(drawDust);
  const light = mobile ? null : new THREE.PointLight(0xffffff, 0, 1.65);
  if (light) scene.add(light);

  const bursts = Array.from({length: 4}, () => {
    const root = new THREE.Group();
    root.visible = false;
    root.renderOrder = 20;
    const glow = new THREE.Mesh(plane, new THREE.MeshBasicMaterial({
      ...surface, map: warmGlow, depthTest: false, blending: THREE.AdditiveBlending
    }));
    const sweep = new THREE.Mesh(plane, new THREE.MeshBasicMaterial({
      ...surface, map: impactMap, depthTest: false
    }));
    const spray = createSpray(mobile ? 13 : 23);
    root.add(sweep, spray.mesh, glow);
    scene.add(root);
    return {root, glow, sweep, spray};
  });
  const clouds = Array.from({length: mobile ? 6 : 10}, () => {
    const mesh = new THREE.Mesh(plane, new THREE.MeshBasicMaterial({
      ...surface, map: dustMap, color: '#ddc9ad'
    }));
    mesh.visible = false;
    scene.add(mesh);
    return {mesh, origin: new THREE.Vector3()};
  });

  let nextBurst = 0, nextCloud = 0, seed = 1;
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }

  function hit(position, {blocked = false, finisher = false, kick = false, wheel = false, direction = 1} = {}) {
    const burst = bursts[nextBurst++ % bursts.length];
    const {root, glow, sweep, spray} = burst;
    const color = blocked ? colors.guard : wheel ? colors.wheel : finisher ? colors.heavy : colors.hit;
    burst.age = 0;
    burst.duration = blocked ? .25 : finisher ? .44 : .33;
    burst.power = blocked ? .85 : finisher ? 1.35 : kick ? 1.1 : .95;
    burst.angle = blocked ? 0 : finisher ? .78 : kick ? .27 : random() * .34 - .1;
    root.position.copy(position);
    root.visible = true;
    root.scale.set(direction < 0 ? -burst.power : burst.power, burst.power, 1);
    sweep.material.map = blocked ? guardMap : impactMap;
    glow.material.map = blocked ? coolGlow : wheel ? wheelGlow : warmGlow;
    burst.color = color;
    spray.emit(color, blocked, random);
  }

  function dust(position, {direction = 0, strength = 1} = {}) {
    const count = direction ? 1 : 2;
    for (let i = 0; i < count; i++) {
      const cloud = clouds[nextCloud++ % clouds.length];
      cloud.origin.copy(position);
      cloud.age = 0;
      cloud.strength = strength;
      cloud.duration = .25 + .22 * strength;
      cloud.side = direction ? -Math.sign(direction) : i ? 1 : -1;
      cloud.spread = (.37 + random() * .26) * strength;
      cloud.mesh.visible = true;
    }
  }

  function update(dt, camera) {
    if (light) light.intensity = 0;
    for (const burst of bursts) {
      const {root, glow, sweep, spray} = burst;
      if (!root.visible) continue;
      burst.age += dt;
      const t = burst.age / burst.duration;
      if (t >= 1) {
        root.visible = false;
        continue;
      }
      root.quaternion.copy(camera.quaternion);
      root.rotateZ(burst.angle * Math.sign(root.scale.x));
      const flash = Math.max(0, 1 - t * 2.5) ** 2;
      glow.visible = flash > 0;
      glow.scale.set(1.05 + t, .74 + t, 1);
      glow.material.opacity = Math.min(1, flash * 1.65);
      const ripple = Math.min(1, t * 1.85);
      sweep.visible = ripple < 1;
      sweep.scale.setScalar(.42 + .66 * (1 - (1 - ripple) ** 2));
      sweep.material.opacity = 1 - ripple;
      spray.advance(t);
      const intensity = flash * burst.power * .85;
      if (light && intensity > light.intensity) {
        light.color.copy(burst.color);
        light.position.copy(root.position);
        light.position.z += .45;
        light.intensity = intensity;
      }
    }
    for (const cloud of clouds) {
      const {mesh, origin, side, strength} = cloud;
      if (!mesh.visible) continue;
      cloud.age += dt;
      const t = cloud.age / cloud.duration;
      if (t >= 1) {
        mesh.visible = false;
        continue;
      }
      const spread = cloud.spread * (1 - (1 - t) ** 3);
      mesh.position.set(origin.x + side * (.10 + spread), origin.y + (.035 + .11 * t) * strength, origin.z);
      mesh.quaternion.copy(camera.quaternion);
      mesh.scale.set(side * (.42 + .53 * t) * strength, (.18 + .4 * t) * strength, 1);
      mesh.material.opacity = .64 * strength * Math.min(1, t * 9) * (1 - t);
    }
  }

  function reset() {
    for (const burst of bursts) burst.root.visible = false;
    for (const cloud of clouds) cloud.mesh.visible = false;
    if (light) light.intensity = 0;
    nextBurst = nextCloud = 0;
    seed = 1;
  }
  return {hit, dust, update, reset};
}
