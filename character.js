import * as THREE from './vendor/three.module.js';
import { GLTFLoader } from './vendor/loaders/GLTFLoader.js';
import { clone } from './vendor/utils/SkeletonUtils.js';
import {addRiderHead} from './rider-head.js';
import {addRiderOutfit} from './rider-outfit.js';
import {mountRider,RIDE_INTRO} from './rider-motion.js?v=hands1';
import {addSliderHead} from './slider-head.js?v=glide3';
import {addSliderOutfit} from './slider-outfit.js?v=glide3';
import {createSliderMotion,sliderClip,sliderSample,SLIDER_INTRO} from './slider-motion.js?v=hands1';
import {wear} from './streetwear.js?v=store1';
import {createArm} from './arm-pose.js';
import {strikePhase, createStrikePose} from './strike-motion.js?v=hands1';
import {createGripStance} from './grip-stance.js?v=hands1';
import {createGripHands} from './grip-hands.js?v=hands1';
import {createClinchPose} from './clinch-pose.js?v=hands1';
import {createSweepPose} from './sweep-pose.js?v=hands1';

// Keep visual body size, movement and hit distances in the same world scale.
export const FIGHTER_HEIGHT = 1.8;
export const FIGHTER_WORLD_UNITS = 125;

function fightClips(prefix) {
  return {
    idle: prefix + 'Idle_Fight', walk: prefix + 'Walk_forward', block: prefix + 'Block_High',
    jump: prefix + 'Jump', jumpKick: prefix + 'Jump_Kick',
    crouch: prefix + 'SitDown', crouchKick: prefix + 'SitDown_Kick',
    hitHigh: prefix + 'Hit_High', hitMid: prefix + 'Hit_Mid',
    knockdown: prefix + 'KnockDown', getup: prefix + 'Getup',
    throw: prefix + 'Zahvat', thrown: prefix + 'Idle_brosok', dodge: prefix + 'Dodge',
    finisher: prefix + 'Uppercut',
    punches: [prefix + 'Jab', prefix + 'Cross', prefix + 'Uppercut'],
    kicks: [prefix + 'Front_Kick', prefix + 'Low_Kick']
  };
}

export const CHARACTER_ROSTER = {
  rookie: {
    name: 'Новичок', clips: fightClips(''), base: 'character1'
  },
  character1: {
    name: 'Оранж', url: './assets/character1.glb',
    clips: {...fightClips(''), intro: 'intro_orange_middlefinger'}
  },
  bomzh: {
    name: 'Бомж', url: './assets/bomzh.glb',
    clips: {...fightClips('Shared_'), walk: 'walk'}
  },
  rider: {
    name: 'Моноколёсник', clips: fightClips(''), base: 'character1'
  },
  slider: {
    name: 'Слайдер', clips: fightClips(''), base: 'character1'
  }
};

// Keep his own shorter stride, with a loose high guard sampled from the start
// of Block_High. Bake this once so each fighter can blend a single action.
function raiseBomzhGuard(clip, block, walking) {
  const guard = new Map(block.tracks.map(track => [track.name, track]));
  const stance = new THREE.Quaternion().fromArray(guard.get('c_traj.quaternion').values);
  const position = new THREE.Vector3(), rotation = new THREE.Quaternion();
  for (const track of clip.tracks) {
    const [bone, property] = track.name.split('.');
    if (!/^(arm_stretch|forearm|hand|thumb|index|middle|ring|pinky)/.test(bone)) continue;
    const source = guard.get(track.name);
    if (!source) continue;
    const sample = source.createInterpolant();
    const side = bone.endsWith('l') ? 1 : -1;
    const size = track.getValueSize();
    for (let i = 0; i < track.times.length; i++) {
      const phase = 2 * Math.PI * track.times[i] / clip.duration;
      const t = .082 + .009 * Math.cos(phase * 2) + side * .007 * Math.sin(phase);
      const values = sample.evaluate(t);
      // The Blender guard is angled, while the walk faces straight ahead.
      // Shoulder and elbow controls are parented directly to the trajectory.
      if (walking && /^(arm_stretch|forearm|forearm_stretch)[lr]$/.test(bone)) {
        if (property === 'position') {
          position.fromArray(values).applyQuaternion(stance);
          position.y += bone.startsWith('arm_') ? .025 : .06;
          position.toArray(values);
        }
        if (property === 'quaternion') rotation.fromArray(values).premultiply(stance).toArray(values);
      }
      track.values.set(values, i * size);
    }
  }
}

// Edge light keeps the silhouettes legible in both the sunset and the night arena.
function lightCostume(material) {
  if (!material.isMeshStandardMaterial || /brovi|glaza|teeth/i.test(material.name)) return;
  material.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
      float rim = pow(1.0 - clamp(abs(dot(normal,normalize(vViewPosition))), 0.0, 1.0), 2.7);
      float cool = smoothstep(.2, .84, dot(normal, vec3(-.82, .52, .0)));
      float warm = smoothstep(.16, .77, dot(normal, vec3(.85, .49, .0)));
      outgoingLight += rim * (vec3(.05, .26, .47)*cool + vec3(.86, .29, .06)*warm);
      #include <opaque_fragment>
    `);
  };
}

const assetCache = new Map();
async function loadAsset(id) {
  const roster = CHARACTER_ROSTER[id];
  if (!roster) throw new Error('Unknown character: ' + id);
  if (roster.base) {
    // Share downloaded geometry and actions, never the active skeleton or costume.
    const asset = await loadAsset(roster.base);
    const {durations, finisherDuration} = CHARACTER_ROSTER[roster.base];
    roster.durations = durations;
    roster.finisherDuration = finisherDuration;
    return asset;
  }
  if (!assetCache.has(id)) {
    const loading = (async () => {
      const embedded = document.getElementById('embedded-' + id);
      const loader = new GLTFLoader();
      const gltf = embedded
        ? await loader.parseAsync(Uint8Array.from(atob(embedded.textContent.trim()), c => c.charCodeAt(0)).buffer, '')
        : await loader.loadAsync(roster.url);
      const packed = document.getElementById('animations-' + id);
      const response = packed ? null : await fetch(THREE.DefaultLoadingManager.resolveURL('./assets/animations/' + id + '-updated.json?v=cinematic1'));
      if (response && !response.ok) throw new Error('Updated animations unavailable: ' + response.status);
      const pack = packed ? JSON.parse(packed.textContent) : await response.json();
      const clips = new Map(gltf.animations.map(clip => [clip.name, clip]));
      for (const data of pack.clips) {
        const clip = THREE.AnimationClip.parse({...data, uuid: data.uuid ?? THREE.MathUtils.generateUUID()});
        clips.set(clip.name, clip);
      }
      gltf.scene.traverse(object => { if (object.isMesh) lightCostume(object.material); });
      const mapping = roster.clips;
      for (const name of Object.values(mapping).flat()) {
        if (!clips.has(name)) throw new Error('Missing ' + id + ' animation: ' + name);
      }
      roster.durations = Object.fromEntries(Object.entries(mapping)
        .filter(([, name]) => typeof name === 'string')
        .map(([key, name]) => [key, clips.get(name).duration]));
      roster.finisherDuration = roster.durations.finisher;
      // Preserve authored travel for the entrance and paired throw.
      const walk = clips.get(mapping.walk);
      for (const track of walk.tracks) {
        if (/^(rootx|root\.x|cpos|c_pos)\.position$/.test(track.name)) {
          for (let n = 3; n < track.values.length; n += 3) {
            track.values[n] = track.values[0]; track.values[n + 2] = track.values[2];
          }
        }
      }
      if (id === 'bomzh') {
        const block = clips.get(mapping.block);
        raiseBomzhGuard(clips.get(mapping.idle), block, false);
        raiseBomzhGuard(walk, block, true);
      }
      return {gltf, clips};
    })();
    assetCache.set(id, loading);
    loading.catch(() => assetCache.delete(id));
  }
  return assetCache.get(id);
}

// Sample each boot in its bind pose. During play the renderer's skin
// weights give us heel/toe contact without scanning the mesh.
function soleSamples(boot) {
  const { position } = boot.geometry.attributes;
  const samples = new Set();
  for (let side = 0; side < 8; side++) {
    const x = Math.cos(side * Math.PI / 4);
    const z = Math.sin(side * Math.PI / 4);
    // Flat sole, tilted sole, and the cuff when rolling through a throw.
    for (const y of [10, 2, -.5]) {
      let lowest = Infinity, vertex = 0;
      for (let i = 0; i < position.count; i++) {
        const height = y * position.getY(i) + x * position.getX(i) + z * position.getZ(i);
        if (height < lowest) { lowest = height; vertex = i; }
      }
      samples.add(vertex);
    }
  }
  return {boot, samples};
}

// The imported rig drives the head and the two halves of each arm from
// independent controls. Move each with the torso in fighter space, so the
// planted feet and the lip anchor stay put relative to their own joints.
function makeSpitPose(root,mesh) {
  const bone = name => mesh.getObjectByName(name);
  const torso = ['c_spine_01x','arm_stretchl','arm_stretchr'];
  const head = 'head_scale_fixx';
  const forearms = ['forearml','forearm_stretchl','forearmr','forearm_stretchr'];
  const joints = [...torso,head,...forearms,'jawbonex'].map(name=>({
    name, node:bone(name), saved:new THREE.Matrix4()
  }));
  const inverse = new THREE.Matrix4(), local = new THREE.Matrix4(), transform = new THREE.Matrix4();
  const hinge = new THREE.Vector3(), origin = new THREE.Vector3(), base = new THREE.Matrix4();
  const {smoothstep} = THREE.MathUtils;
  let modified = false;
  return {
    restore() {
      if (!modified) return;
      for (const {node,saved} of joints) saved.decompose(node.position,node.quaternion,node.scale);
      modified = false;
    },
    update(t) {
      root.updateWorldMatrix(true,true);
      inverse.copy(root.matrixWorld).invert();
      const gather = smoothstep(t,0,.11)-smoothstep(t,.11,.235);
      const inhale = smoothstep(t,.08,.28)-smoothstep(t,.28,.435);
      const jet = smoothstep(t,.29,.45)-smoothstep(t,.84,1.11);
      const cough = smoothstep(t,.87,1.05)-smoothstep(t,1.05,1.28);
      const pulse = jet*Math.sin(t*46);
      const lean = -.13*gather+.4*inhale-.55*jet+.024*pulse+.19*cough;
      hinge.setFromMatrixPosition(bone('spine_01x').matrixWorld).applyMatrix4(inverse);
      base.makeRotationZ(lean);
      base.setPosition(origin.copy(hinge).applyMatrix4(base).negate().add(hinge));
      modified=true;
      // Read the original world transforms until the next skeleton update.
      for (const {node,name,saved} of joints) {
        saved.copy(node.matrix);
        origin.setFromMatrixPosition(node.matrixWorld).applyMatrix4(inverse);
        if (name==='jawbonex') {
          node.position.y-=.012*jet;
          node.rotateX(-.42*jet-.04*pulse);
          continue;
        }
        if (name===head || name.startsWith('forearm')) {
          const angle = name===head ? -.20*inhale+.35*jet-.30*cough : -.7*jet-.34*inhale+.32*cough;
          transform.makeRotationY(name===head ? .56*jet : 0);
          transform.premultiply(local.makeRotationZ(angle));
          hinge.copy(origin).applyMatrix4(transform);
          transform.setPosition(origin.sub(hinge)).premultiply(base);
        } else transform.copy(base);
        local.multiplyMatrices(inverse,node.parent.matrixWorld).invert();
        local.multiply(transform).multiply(inverse).multiply(node.matrixWorld);
        local.decompose(node.position,node.quaternion,node.scale);
      }
      root.updateMatrixWorld(true);
    }
  };
}

// Relax the guard to show both sleeves and the chest print in the fitting room.
function fittingPose(root,mesh) {
  const arms = [-1,1].map(side=>({side,...createArm(mesh,side)}));
  const upper=new THREE.Vector3(), lower=new THREE.Vector3(), inverse=new THREE.Matrix4();
  return {
    restore() { for(const arm of arms)arm.restore(); },
    apply() {
      root.updateWorldMatrix(true,true);
      inverse.copy(root.matrixWorld).invert();
      for(const {side,pose} of arms) {
        upper.set(-.16,-1,.43*side);
        lower.set(side>0 ? .05 : .32,-1,.32*side);
        pose(inverse,1,upper,lower);
      }
    }
  };
}

/** Each slot owns its skeleton and animation mixer, including mirror matches. */
export async function loadCharacters(scene, ids = ['character1', 'bomzh']) {
  const assets = await Promise.all(ids.map(loadAsset));
  return ids.map((id, index) => {
    const {gltf, clips} = assets[index];
    const mapping = CHARACTER_ROSTER[id].clips;
    const root = new THREE.Group(), pivot = new THREE.Group();
    const mesh = clone(gltf.scene);
    pivot.add(mesh); root.add(pivot); scene.add(root);
    const soles = [];
    mesh.traverse(o => {
      if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false; }
      if (o.isSkinnedMesh && /shoes[12]$/.test(o.name)) soles.push(soleSamples(o));
    });
    const mixer = new THREE.AnimationMixer(mesh);
    const actions = new Map([...clips].map(([name, clip]) => [name, mixer.clipAction(clip)]));
    let active = actions.get(mapping.idle);
    active.play();
    mixer.update(0);
    mesh.updateMatrixWorld(true);
    const bounds = new THREE.Box3().setFromObject(mesh, true);
    const center = bounds.getCenter(new THREE.Vector3());
    const scale = FIGHTER_HEIGHT / (bounds.max.y - bounds.min.y);
    mesh.scale.setScalar(scale);
    mesh.position.set(-center.x * scale, -bounds.min.y * scale, -center.z * scale);
    pivot.rotation.y = Math.PI / 2;
    const accessories = id === 'rider' ? [addRiderHead(mesh), addRiderOutfit(mesh)] : [];
    const coat = id === 'slider' ? addSliderOutfit(mesh) : null;
    const hair = id === 'slider' ? addSliderHead(mesh) : null;
    const fitting = id === 'rookie' ? fittingPose(root,mesh) : null;
    let undress = fitting && wear(mesh);
    let worn;
    function setOutfit(outfit={}) {
      if (!fitting) return;
      // The profile mutates in place. Compare a snapshot so opening another
      // menu doesn't rebuild the same skinned gear and shader materials.
      if (worn && ['head','face','top','legs','shoes'].every(slot=>worn[slot]===outfit[slot])) return;
      undress();
      undress=wear(mesh,outfit);
      worn={...outfit};
    }

    const marker = new THREE.Mesh(
      new THREE.RingGeometry(.36, .377, 64),
      new THREE.MeshBasicMaterial({color: index ? '#69d6fc' : '#ffbd36', transparent: true, opacity: .46, depthWrite: false})
    );
    marker.rotation.x = -Math.PI / 2;
    marker.position.y = .023;
    root.add(marker);

    // Soft contact under each boot. Use the same skinned vertices as grounding,
    // so a raised foot loses its shadow without affecting the other foot.
    const shadeGeometry = new THREE.PlaneGeometry(.68,.46);
    for (const sole of soles) {
      const shade = new THREE.Mesh(shadeGeometry,new THREE.ShaderMaterial({
        uniforms:{strength:{value:0}},
        transparent:true,depthWrite:false,
        vertexShader:`
          varying vec2 point;
          void main(){
            point=uv*2.-1.;
            gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
          }`,
        fragmentShader:`
          varying vec2 point;
          uniform float strength;
          void main(){gl_FragColor=vec4(.035,.018,.06,strength*(1.-smoothstep(.08,1.,dot(point,point))));}
        `
      }));
      shade.rotation.x = -Math.PI / 2;
      sole.shade = shade;
      root.add(shade);
    }
    const rider = id === 'rider' ? mountRider(root,pivot,mesh,soles,FIGHTER_WORLD_UNITS) : null;
    const slider = id === 'slider' ? createSliderMotion(root,mesh,soles) : null;
    const spit = id === 'bomzh' ? makeSpitPose(root,mesh) : null;
    const strike = createStrikePose(root,mesh);
    const clinch = createClinchPose(root,mesh);
    const hands = createGripHands(root,mesh);
    const stance = createGripStance(root,mesh);
    const sweep = createSweepPose(root,mesh,soles);
    const spine = mesh.getObjectByName('c_spine_01x');
    const centre = new THREE.Vector3(), target = new THREE.Vector3();
    const turn = new THREE.Quaternion(), angles = new THREE.Euler();
    let carried = false;
    // Pin the waist, not the rig's floor origin. The joints keep the motion
    // of the animated fall, and the parked wheel stays on the ground.
    function carry({x,y,z,roll,yaw,amount}) {
      pivot.updateWorldMatrix(true,true);
      centre.setFromMatrixPosition(spine.matrixWorld);
      pivot.parent.worldToLocal(centre);
      target.set(x,y,z).lerp(centre,1-amount);
      turn.setFromEuler(angles.set(0,yaw,roll*amount,'ZYX'));
      pivot.position.sub(centre).applyQuaternion(turn).add(target);
      pivot.quaternion.premultiply(turn);
      for (const {shade} of soles) shade.material.uniforms.strength.value *= 1-amount;
      pivot.updateMatrixWorld(true);
      carried=true;
    }
    const contact = new THREE.Vector3();
    function groundFeet(allowLift) {
      root.updateMatrixWorld(true);
      let bottom = Infinity;
      for (const sole of soles) {
        const {boot, samples, shade} = sole;
        let x = 0, z = 0;
        sole.min = Infinity;
        for (const vertex of samples) {
          boot.getVertexPosition(vertex, contact);
          sole.min = Math.min(sole.min,contact.y);
          x += contact.x;
          z += contact.z;
        }
        shade.position.set(mesh.position.z + z * scale/samples.size,.02,-mesh.position.x - x * scale/samples.size);
        bottom = Math.min(bottom,sole.min);
      }
      // A hop or fall can lift both feet. Only correct penetration then.
      if (allowLift) bottom = Math.min(bottom, bounds.min.y);
      if (Number.isFinite(bottom)) mesh.position.y = -bottom * scale;
      for (const {min,shade} of soles) {
        shade.visible = root.position.y === 0;
        shade.material.uniforms.strength.value = .48 * (1-THREE.MathUtils.smoothstep((min-bottom)*scale,0,.24));
      }
    }

    let activeAttack = null, activeReaction = -1, kickIndex = -1;
    let lastFighter, lastX, walkPhase = 0;
    let outgoing = [], fadeTime = 0, fadeDuration = 0;

    function selectClip(f, floor, inIntro, dt) {
      if (inIntro) return mapping.intro;
      if (f.throwPose) return mapping[f.throwPose.role];
      if (f.hp <= 0) return mapping.knockdown;
      if (f.getupTime > 0) return mapping.getup;
      if (f.dodgeTime > 0) return mapping.dodge;
      if (f.attack) {
        const attack = f.attack;
        const custom = slider && sliderClip(attack,mapping);
        if (custom) return custom;
        if (attack.type === 'super') {
          if (id==='rookie') return mapping.punches[1];
          return id==='character1' ? mapping.finisher : mapping.idle;
        }
        if (attack.type === 'wheel' || attack.type==='shoulder') return mapping.idle;
        if (attack.type === 'spinKick') return mapping.kicks[0];
        if (attack.type === 'kick') {
          if (activeAttack !== attack) kickIndex = (kickIndex + 1) % mapping.kicks.length;
          return mapping.kicks[kickIndex];
        }
        if (attack.type === 'punch') return mapping.punches[attack.comboIndex ?? 0];
        return mapping[attack.type];
      }
      if (f.block || (f.grab && f.jumpPhase==='ground')) return mapping.block;
      if (f.stun > 0 && !f.hitBlocked) return f.hitType === 'mid' ? mapping.hitMid : mapping.hitHigh;
      if (f.y < floor || f.jumpPhase === 'prepare' || f.jumpPhase === 'land') return mapping.jump;
      if (f.crouching) return mapping.crouch;
      // A frozen frame during pause or hit stop isn't a stop at an arena edge.
      if (!rider && !slider && f.moving && (f.x !== lastX || (dt === 0 && active.getClip().name === mapping.walk))) return mapping.walk;
      return mapping.idle;
    }

    // Keep the current blend when interrupted, including a return to a clip
    // that is still fading out. Total weight stays at one on every frame.
    function transition(next, duration) {
      if (!duration) mixer.stopAllAction();
      outgoing = [...actions.values()]
        .filter(action => action !== next && action.isScheduled())
        .map(action => ({action, weight: action.weight}));
      fadeTime = 0;
      fadeDuration = duration;
      active = next.reset().play();
      active.weight = 1;
    }

    function blend(dt) {
      if (!outgoing.length) return;
      fadeTime += dt;
      const weight = 1 - THREE.MathUtils.smoothstep(fadeTime, 0, fadeDuration);
      active.weight = 1;
      for (const item of outgoing) {
        item.action.weight = weight * item.weight;
        active.weight -= item.action.weight;
        if (!weight) item.action.stop();
      }
      if (!weight) outgoing.length = 0;
    }

    function update(f, dt, floor, introTime = null, distance = Infinity) {
      if (carried) {
        pivot.position.set(0,0,0);
        pivot.rotation.set(0,Math.PI/2,0);
        carried=false;
      }
      hands.restore();
      clinch.restore();
      sweep.restore();
      fitting?.restore();
      rider?.restore();
      slider?.restore();
      spit?.restore();
      stance.restore();
      strike.restore();
      const inIntro = introTime != null && !!mapping.intro;
      const fresh = lastFighter !== f;
      const r=f.recoil;
      const recoilX = r && !f.throwPose ? r.slide*(1-THREE.MathUtils.smoothstep(r.age,0,r.guard ? .075 : .125)) : 0;
      const visualX = f.x + (f.throwPose?.offsetX ?? recoilX);
      root.position.set((visualX - 600) / FIGHTER_WORLD_UNITS, (floor - f.y) / FIGHTER_WORLD_UNITS, 0);
      // Mirror normal combat so neither fighter turns their back to the camera.
      // In a paired clip the receiving rig is rotated 180° in Blender.
      const receiver = f.throwPose?.receiver;
      root.rotation.y = receiver ? Math.PI : 0;
      root.scale.x = root.scale.y * (receiver ? -f.facing : f.facing);
      marker.visible = introTime == null && !f.throwPose && f.hp > 0 && f.y === floor;

      const name = selectClip(f, floor, inIntro, dt);
      const next = actions.get(name);
      const reaction = name === mapping.hitHigh || name === mapping.hitMid;
      const walking = name === mapping.walk;
      const jumping = name === mapping.jump;
      const striking = f.attack && name !== mapping.idle && f.hp > 0 && !f.throwPose && !inIntro;
      if (fresh || next !== active || (striking && activeAttack !== f.attack) || (reaction && activeReaction !== f.reactionId)) {
        let duration = .12;
        if (fresh || inIntro) duration = 0;
        else if (reaction || f.throwPose) duration = f.throwPose?.blend ?? .045;
        else if (striking || jumping || f.block || f.grab) duration = .065;
        transition(next, duration);
        const loop = name === mapping.idle || walking;
        active.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, loop ? Infinity : 1);
        active.clampWhenFinished = !loop;
        active.timeScale = reaction ? 1.35 : id === 'bomzh' && name === mapping.idle ? .78 : 1;
        active.paused = !!(walking || inIntro || f.throwPose || striking || jumping);
        if (name === mapping.crouch && activeAttack?.type === 'crouchKick') active.time = active.getClip().duration * .5;
        if (fresh) walkPhase = 0;
      }

      const duration = active.getClip().duration;
      if (inIntro) active.time = Math.min(duration, introTime);
      else if (f.throwPose) {
        active.paused = true;
        active.time = Math.min(duration, f.throwPose.time);
      }
      else if (f.grab && !jumping) {
        active.paused=true;
        active.time=Math.min(.08,f.grab.t);
      }
      else if (striking) {
        const attack = f.attack;
        const sample = (slider && sliderSample(attack)) ?? strikePhase(attack,name);
        active.time = duration*sample;
      } else if (jumping) {
        active.time = Math.min(duration, f.jumpAnimTime || 0);
      } else if (walking) {
        // Root travel drives both forward and reverse steps, even at arena edges.
        const stride = id === 'bomzh' ? .64 : .84;
        const travel = fresh ? 0 : (f.x - lastX) * f.facing / FIGHTER_WORLD_UNITS;
        walkPhase = THREE.MathUtils.euclideanModulo(walkPhase + travel / (stride * scale * root.scale.y), 1);
        active.time = 1 / 30 + walkPhase * (duration - 1 / 30);
      } else if (name === mapping.block || name === mapping.crouch) {
        active.paused = active.time >= duration * .5;
      }

      blend(dt);
      mixer.update(dt);
      // Keep the intro aligned with its Blender camera.
      if (inIntro) {
        for (const {shade} of soles) shade.visible = false;
        mesh.position.y = -bounds.min.y * scale;
      } else {
        groundFeet(name === mapping.thrown || name === mapping.knockdown ||
          name === mapping.getup || name === mapping.finisher);
      }
      if (!inIntro) strike.update(f,name,distance);
      const grip=f.throwPose?.grip ?? f.grab;
      stance.update(grip);
      rider?.update(f,dt,floor,name,fresh,introTime);
      slider?.update(f,dt,name,fresh,introTime);
      sweep.update(f.throwPose);
      clinch.update(grip);
      hands.update(f.throwPose?.hands ?? grip);
      if (f.throwPose?.carry) carry(f.throwPose.carry);
      if (f.preview) fitting?.apply();
      coat?.update(f,dt,introTime);
      hair?.update(f,dt,introTime);
      if (f.attack?.type==='super' && f.hp>0) spit?.update(f.attack.time);
      lastX = f.x;
      lastFighter = f;
      activeAttack = f.attack;
      activeReaction = f.reactionId;
    }

    function dispose() {
      undress?.();
      rider?.dispose();
      hair?.dispose();
      coat?.dispose();
      for (const release of accessories) release();
      mixer.stopAllAction();
      mixer.uncacheRoot(mesh);
      mesh.traverse(o => { if (o.isSkinnedMesh) o.skeleton.dispose(); });
      marker.geometry.dispose();
      marker.material.dispose();
      shadeGeometry.dispose();
      for (const {shade} of soles) shade.material.dispose();
    }
    return {
      id, root, mesh, head:mesh.getObjectByName('headx'), mixer, actions, update, dispose, setOutfit,
      introDuration: rider ? RIDE_INTRO : slider ? SLIDER_INTRO : clips.get(mapping.intro)?.duration ?? 0,
      get activeClip() { return active.getClip().name; }
    };
  });
}
