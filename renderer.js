import * as THREE from './vendor/three.module.js';
import {createCombatEffects} from './combat-effects.js?v=rider1';
import {createSuperEffects} from './super-effects.js?v=store1';
import {createShowroom} from './showroom.js?v=hands1';
import {createSliderEffects} from './slider-effects.js?v=glide3';
import {loadKitayGorod} from './kitay-gorod.js?v=cinematic1';
import {createRooftop} from './outdoor/rooftop.js?v=cinematic1';
import {loadSchoolToilet} from './school-toilet.js?v=toilet2';
import {loadCharacters, FIGHTER_WORLD_UNITS} from './character.js?v=hands1';

const contactJoint = {
  Jab:'middle1l', Cross:'middle1r', Uppercut:'middle1l',
  Front_Kick:'toes_01r', Low_Kick:'toes_01l', SitDown_Kick:'toes_01l', Jump_Kick:'toes_01l'
};
const STAGE_X = 13;
const STAGE_Z = .3;
const toWorldX = x => STAGE_X + (x - 600) / FIGHTER_WORLD_UNITS;

async function loadIntroCamera() {
  const response = await fetch(THREE.DefaultLoadingManager.resolveURL('./assets/animations/intro-camera.json?v=cinematic1'));
  if (!response.ok) throw new Error('Intro camera: ' + response.status);
  const {verticalFov, sourceAspect, near, far, clip} = await response.json();
  const camera = new THREE.PerspectiveCamera(verticalFov, sourceAspect, near, far);
  const mount = new THREE.Object3D();
  const subject = new THREE.Vector3();
  const rotation = new THREE.Matrix4();
  const flip = new THREE.Matrix4().makeScale(-1,1,1);
  const mixer = new THREE.AnimationMixer(mount);
  const action = mixer.clipAction(THREE.AnimationClip.parse(clip));
  action.setLoop(THREE.LoopOnce, 1).play();
  action.clampWhenFinished = true;
  return (model, time, aspect) => {
    // The exported lens and the animated pose share the armature's coordinate space.
    action.time = Math.min(time, clip.duration);
    mixer.update(0);
    model.mesh.localToWorld(camera.position.copy(mount.position));
    rotation.makeRotationFromQuaternion(mount.quaternion).premultiply(model.mesh.matrixWorld);
    // Mirror the camera with the orange fighter in the right slot, keeping a right-handed view.
    if (model.root.scale.x < 0) rotation.multiply(flip);
    rotation.extractRotation(rotation);
    camera.quaternion.setFromRotationMatrix(rotation);
    if (camera.aspect !== aspect) {
      camera.aspect = aspect;
      camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(
        Math.tan(THREE.MathUtils.degToRad(verticalFov / 2)) * Math.min(1.65, Math.max(1, sourceAspect / aspect))
      ));
    }
    camera.updateProjectionMatrix();
    if (aspect < 1.1) {
      // Preserve the Blender transform and lens motion, sliding the portrait crop
      // when the final pan opens up the empty half of the widescreen frame.
      camera.updateMatrixWorld();
      model.head.getWorldPosition(subject).project(camera);
      const margin = THREE.MathUtils.clamp(aspect * .55, .17, .6);
      camera.projectionMatrix.elements[8] += subject.x - THREE.MathUtils.clamp(subject.x,-margin,margin);
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    }
    return camera;
  };
}

export function createArena(canvas,initialCharacters,outfit) {
  const mobile = matchMedia('(pointer:coarse)').matches;
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const renderer = new THREE.WebGLRenderer({canvas, antialias:true});
  renderer.setPixelRatio(Math.min(devicePixelRatio, mobile ? 1.25 : 1.5));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  const effects = createCombatEffects(scene, {mobile});
  const superEffects = createSuperEffects(scene);
  const sliderEffects = createSliderEffects(scene);
  const camera = new THREE.PerspectiveCamera(40, 16/9, .06, 160);
  const target = new THREE.Vector3();
  const actorLayer = new THREE.Group();
  actorLayer.position.set(STAGE_X,.015,STAGE_Z);
  scene.add(actorLayer);
  const showroom=createShowroom(scene,STAGE_X,document.querySelector('#turntable'));
  const locations = [
    {id:'rooftop', name:'Крыши Москвы', exposure:1.12, pitch:.13,
      load:()=>createRooftop(STAGE_X,mobile)},
    {id:'kitay-gorod', name:'Китай-город', exposure:1.08, pitch:-.016,
      load:()=>loadKitayGorod({mobile,x:STAGE_X})},
    {id:'toilet', name:'Школьный туалет', exposure:1.05, pitch:.048, maxCameraY:3,
      load:()=>loadSchoolToilet({mobile,x:STAGE_X})}
  ];
  const stages = new Map();
  const contacts = [], limb = new THREE.Vector3();
  let models = [], introCamera, stage, locationInfo;
  let width = 0, height = 0, lastAnimationTime = 0;
  let cameraDistance = 0, focusX = STAGE_X, focusY = 1, shoulder = 0;

  async function setStage(kind) {
    const info = locations.find(entry=>entry.id===kind);
    if (!info) throw new Error('Unknown arena: ' + kind);
    if (!stages.has(kind)) stages.set(kind,await info.load());
    if (stage) scene.remove(stage.root);
    stage = stages.get(kind);
    locationInfo = info;
    scene.add(stage.root);
    actorLayer.position.z = kind==='kitay-gorod' ? .9 : STAGE_Z;
    scene.background = stage.sky ?? new THREE.Color('#101d2e');
    renderer.toneMappingExposure = info.exposure;
    cameraDistance = 0;
    canvas.dataset.environment = 'ready';
    canvas.dataset.stage = kind;
  }

  async function setCharacters(ids) {
    const loaded = await loadCharacters(actorLayer, ids);
    for (const model of models) {
      model.dispose();
      actorLayer.remove(model.root);
    }
    models = loaded;
    models[0].setOutfit(outfit);
    canvas.dataset.character = 'ready';
  }

  const requested = new URLSearchParams(location.search).get('stage');
  const ready = Promise.all([
    setStage(locations.find(stage => stage.id === requested)?.id ?? 'rooftop'),
    setCharacters(initialCharacters),
    showroom.show('rookie',outfit),
    loadIntroCamera().then(value => { introCamera = value; })
  ]);

  function frameFight(fighters,dt,time,shake,floor,menu) {
    const night = locationInfo.id === 'kitay-gorod';
    // A prone rig extends beyond its standing origin. Track the torso on the way down.
    const points = fighters.map(f => {
      if (f.throwPose?.focus != null) return f.throwPose.focus;
      const prone = f.throwPose ? f.throwPose.framing ?? 0 : f.hp <= 0 ? 1 : Math.min(1,f.getupTime*4);
      return f.x - f.facing * 98 * prone;
    });
    const distance = Math.abs(points[0]-points[1]) / FIGHTER_WORLD_UNITS;
    const center = toWorldX((points[0]+points[1])/2);
    const airborne = Math.max(0,(floor-Math.min(fighters[0].y,fighters[1].y))/FIGHTER_WORLD_UNITS);
    const throwing = fighters.every(f=>f.throwPose);
    // Only the paired phase moves the camera. A missed reach stays in the
    // normal fight view. Keep the horizon level as we arc past the hands.
    const actor = throwing ? fighters.find(f=>f.throwPose.grip?.victim===false) : null;
    const grip = actor?.throwPose.hands ?? actor?.throwPose.grip;
    const {smoothstep} = THREE.MathUtils;
    const animated = grip && !reducedMotion.matches;
    const held = grip?.kind==='hold' || grip?.kind==='hook';
    const close = animated && held ? grip.weight : 0;
    // The Blender throw carries both fighters up together, then to the mat.
    // The procedural throws already have a shared lift cue on the victim.
    const forward = grip?.kind==='throw';
    const crest = forward ? smoothstep(grip.t,.12,.55)-smoothstep(grip.t,.67,.91) : 0;
    const overhead = fighters[0].throwPose?.overhead || fighters[1].throwPose?.overhead || .32*crest;
    const arch = animated ? overhead : 0;
    const prone = fighters[0].throwPose?.framing || fighters[1].throwPose?.framing || 0;
    const drop = forward ? smoothstep(grip.t,.69,.93) : prone;
    const landing = animated ? drop*(1-arch)*grip.weight : 0;
    const turn = grip?.kind==='reverse' ? -1 : 1;
    const arc = animated ? actor.facing*(.43*close + turn*.64*arch) : 0;
    const rising = fighters.some(f=>f.attack?.finisher ||
      (f.attack?.type==='super' && f.id!=='bomzh')) ? .22 : 0;
    const portrait = 1-smoothstep(camera.aspect,.6,1);
    const desiredY = (night ? 1.07 : 1.02) + airborne * .59 + rising
      + (.73-.23*portrait)*overhead + .058*close - .08*landing;
    // In portrait, using the full span of a prone body for the initial
    // clinch would cause an abrupt zoom out as soon as the hands connect.
    const spread = grip && !held && grip.kind!=='break' ? smoothstep(grip.t,0,.28) : 0;
    const room = .68 + .36*spread - .075*close + portrait*.44*overhead;
    const fit = (distance*.5 + room) / (Math.tan(THREE.MathUtils.degToRad(camera.fov*.5))*camera.aspect);
    const dolly = .34*close + .26*arch + .18*landing;
    const desiredDistance = Math.max(menu ? 4.65 : 4.23 + overhead*2.12 - dolly,
      fit*1.04, 4.12 + airborne*1.6 + rising*1.65 - dolly);
    // Ease the dolly in, but always frame both fighters on a sudden jump or separation.
    const blend = cameraDistance ? 1-Math.exp(-dt*9) : 1;
    cameraDistance = Math.max(fit, THREE.MathUtils.lerp(cameraDistance,desiredDistance,blend));
    focusX = THREE.MathUtils.lerp(focusX,center,blend);
    if (throwing && camera.aspect < 1) focusX = THREE.MathUtils.clamp(focusX,center-.08,center+.08);
    focusY = THREE.MathUtils.lerp(focusY,desiredY,blend);
    const impulse = reducedMotion.matches ? 0 : shake;
    shoulder = reducedMotion.matches ? 0 : THREE.MathUtils.lerp(shoulder,arc,blend);
    const orbit = menu && !reducedMotion.matches ? .15*Math.sin(time*.55) : shoulder;
    target.set(focusX,focusY,actorLayer.position.z);
    camera.position.set(
      focusX+orbit+Math.sin(time*96)*impulse*.009,
      Math.min(locationInfo.maxCameraY ?? Infinity,
        focusY + cameraDistance*locationInfo.pitch + Math.cos(time*72)*impulse*.004),
      actorLayer.position.z+cameraDistance-impulse*.011
    );
    camera.lookAt(target);
  }

  const rideView = new THREE.PerspectiveCamera(42,1,.04,160);
  function followEntrance(model,t) {
    const {smoothstep} = THREE.MathUtils;
    const scale = model.root.scale.y;
    const sign = Math.sign(model.root.scale.x);
    model.root.getWorldPosition(target);
    let yaw, distance, height, roll;
    if (model.id==='slider') {
      // Follow the drop and recovery in the same shot. Keep both boots and
      // the trailing hand in frame while the camera arcs around the slide.
      const arc = reducedMotion.matches ? 1 : smoothstep(t,.12,2.4);
      const low = reducedMotion.matches ? 0 : smoothstep(t,.68,1.13)*(1-smoothstep(t,1.71,2.27));
      yaw = 1.04-.78*arc;
      distance = (3.18-.98*low)*scale*Math.max(1,.91/camera.aspect);
      target.y += (.95-.36*low)*scale;
      target.x += (.13*(1-arc)-.18*low)*sign*scale;
      height = .17+.21*low;
      roll = .038*sign*low;
    } else {
      const reveal = reducedMotion.matches ? 1 : smoothstep(t,.12,1.52);
      yaw = 1.02-.8*reveal;
      distance = (1.42+2.01*reveal)*scale*Math.max(1,.69/camera.aspect);
      target.y += (.44+.51*reveal)*scale;
      target.x += .09*sign;
      height = .08-.12*reveal;
      roll = .09*sign*(1-reveal);
    }
    rideView.position.set(target.x+sign*Math.sin(yaw)*distance,
      target.y+height,target.z+Math.cos(yaw)*distance);
    rideView.aspect = camera.aspect;
    rideView.updateProjectionMatrix();
    rideView.lookAt(target);
    rideView.rotateZ(roll);
    return rideView;
  }

  function render(fighters,time,shake,floor,introTime,menu,lobby) {
    const w=canvas.clientWidth, h=canvas.clientHeight;
    if (!w || !h) return;
    if (w !== width || h !== height) {
      width=w;
      height=h;
      renderer.setSize(w,h,false);
      camera.aspect=w/h;
      camera.updateProjectionMatrix();
      cameraDistance=0;
    }
    const dt = Math.min(.067, Math.max(0,time-lastAnimationTime));
    lastAnimationTime=time;
    actorLayer.visible=!lobby;
    showroom.stand.visible=!!lobby;
    if (lobby) {
      const view=showroom.frame(w,h,reducedMotion.matches ? 0 : dt,actorLayer.position.z);
      stage.update?.(reducedMotion.matches ? 0 : time,view);
      renderer.render(scene,view);
      return;
    }
    const star = introTime == null ? null : models.find(model => model.introDuration > 0);
    const scale=locationInfo.id==='kitay-gorod' ? .92 : 1;
    const distance=Math.abs(fighters[0].x-fighters[1].x)/(scale*FIGHTER_WORLD_UNITS);
    models.forEach((model,i) => {
      model.root.scale.setScalar(scale);
      model.root.visible = !star || model===star;
      model.update(fighters[i],dt,floor,model===star ? introTime : null,distance);
    });
    // Resolve sparks after sampling both skeletons, on the very frame that
    // stopped the simulation. Keep the flash in front of the defender.
    for (const {position,options} of contacts) {
      const i=options.source, model=models[i], attack=fighters[i].attack;
      if (attack) {
        const name=model.activeClip.replace(/^Shared_/, '');
        const knee=name==='Front_Kick' && attack.type==='kick' && attack.contact?.gap<.72;
        const bone=knee ? 'leg_stretchr' : contactJoint[name];
        if (bone) {
          model.mesh.getObjectByName(bone).getWorldPosition(limb);
          position.x=THREE.MathUtils.clamp(limb.x,position.x-.17,position.x+.17);
          position.y=THREE.MathUtils.clamp(limb.y,.14,models[1-i].root.position.y+1.85*scale);
          position.z=Math.max(position.z,limb.z+.08);
        }
      }
      effects.hit(position,options);
    }
    contacts.length=0;
    frameFight(fighters,dt,time,shake,floor,menu);
    const view = !star ? camera : star.id==='character1' ? introCamera(star,introTime,camera.aspect)
      : followEntrance(star,introTime);
    effects.update(dt,view);
    superEffects.update(models,fighters);
    sliderEffects.update(models,fighters,dt);
    stage.update?.(reducedMotion.matches ? 0 : time,view);
    renderer.render(scene,view);
  }

  return {
    render, ready, setCharacters, setStage, locations, showroom,
    dress(next) {
      outfit=next;
      models[0].setOutfit(outfit);
    },
    get introDuration() { return models.find(model => model.introDuration > 0)?.introDuration ?? 0; },
    resetEffects() { contacts.length=0; effects.reset(); superEffects.reset(); sliderEffects.reset(); cameraDistance=0; },
    hit(x, height, options) {
      const position=new THREE.Vector3(toWorldX(x),height/FIGHTER_WORLD_UNITS,actorLayer.position.z+.17);
      if (options.source==null) effects.hit(position,options);
      else contacts.push({position,options});
    },
    dust(x,direction,strength) {
      effects.dust(new THREE.Vector3(toWorldX(x),actorLayer.position.y+.02,actorLayer.position.z+.12),{direction,strength});
    }
  };
}
