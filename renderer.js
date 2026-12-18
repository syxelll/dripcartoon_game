import * as THREE from './vendor/three.module.js';
import {createCombatEffects} from './combat-effects.js?v=rider1';
import {createSuperEffects} from './super-effects.js?v=slider1';
import {createSliderEffects} from './slider-effects.js';
import {loadKitayGorod} from './kitay-gorod.js?v=cinematic1';
import {createRooftop} from './outdoor/rooftop.js?v=cinematic1';
import {OUTDOOR_LOOK} from './outdoor/look-preset.js?v=cinematic1';
import {loadCharacters, FIGHTER_WORLD_UNITS} from './character.js?v=slider1';
import {loadOutdoorTemplates, createOutdoorWorld, createReferenceLook, OUTDOOR_LOCATIONS} from './outdoor/environment.js?v=cinematic1';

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

export function createArena(canvas,initialCharacters) {
  const mobile = matchMedia('(pointer:coarse)').matches;
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const renderer = new THREE.WebGLRenderer({canvas, antialias:true});
  renderer.setPixelRatio(Math.min(devicePixelRatio, mobile ? 1.25 : 1.5));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  const bounce = new THREE.DirectionalLight('#d8ecff',1.5);
  bounce.position.set(-4,3,8);
  scene.add(bounce);
  const effects = createCombatEffects(scene, {mobile});
  const superEffects = createSuperEffects(scene);
  const sliderEffects = createSliderEffects(scene);
  const camera = new THREE.PerspectiveCamera(40, 16/9, .06, 160);
  const target = new THREE.Vector3();
  const actorLayer = new THREE.Group();
  actorLayer.position.set(STAGE_X,.015,STAGE_Z);
  scene.add(actorLayer);
  const locations = [
    {id:'rooftop', name:'Крыши Москвы'},
    {id:'kitay-gorod', name:'Китай-город · ночь'},
    ...OUTDOOR_LOCATIONS
  ];
  let models = [], introCamera, stageKind;
  let rooftop, world, look, kitay, daylightBackground, daylightFog;
  let width = 0, height = 0, lastAnimationTime = 0;
  let cameraDistance = 0, focusX = STAGE_X, focusY = 1;

  async function setStage(kind) {
    if (!locations.some(stage => stage.id === kind)) throw new Error('Unknown arena: ' + kind);
    const night = kind === 'kitay-gorod';
    const onRoof = kind === 'rooftop';
    const outdoors = !night && !onRoof;
    if (night && !kitay) {
      kitay = await loadKitayGorod({mobile,x:STAGE_X});
      scene.add(kitay.root);
    }
    if (onRoof && !rooftop) {
      rooftop = await createRooftop(STAGE_X,mobile);
      scene.add(rooftop.root);
    }
    if (outdoors && !world) {
      const templates = await loadOutdoorTemplates({assetBase:'./assets/outdoor/'});
      look = createReferenceLook(scene,renderer,templates,{shadowSize:mobile?1024:2048,samples:mobile?0:2});
      look.post.enabled = !mobile;
      look.resize(canvas.clientWidth,canvas.clientHeight);
      daylightBackground = scene.background;
      daylightFog = scene.fog;
      world = createOutdoorWorld(templates, {
        radius:0, sectionForIndex:()=>stageKind, foreground:false, fire:false, wind:true, lowQuality:mobile
      });
      scene.add(world.root);
    }
    stageKind = kind;
    bounce.visible = outdoors;
    if (rooftop) rooftop.root.visible = onRoof;
    if (kitay) kitay.root.visible = night;
    if (world) {
      world.root.visible = look.sun.visible = look.ambient.visible = outdoors;
      if (outdoors) world.update({x:STAGE_X,camera});
    }
    actorLayer.position.z = night ? .9 : STAGE_Z;
    scene.background = onRoof ? rooftop.sky : night ? new THREE.Color('#101d2e') : daylightBackground;
    scene.fog = outdoors ? daylightFog : null;
    renderer.toneMappingExposure = onRoof ? 1.12 : night ? 1.08 : OUTDOOR_LOOK.settings.exposure;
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
    canvas.dataset.character = 'ready';
  }

  const requested = new URLSearchParams(location.search).get('stage');
  const ready = Promise.all([
    setStage(locations.find(stage => stage.id === requested)?.id ?? 'rooftop'),
    setCharacters(initialCharacters),
    loadIntroCamera().then(value => { introCamera = value; })
  ]);

  function frameFight(fighters,dt,time,shake,floor,menu) {
    const night = stageKind === 'kitay-gorod';
    // A prone rig extends beyond its standing origin. Track the torso on the way down.
    const points = fighters.map(f => {
      const prone = f.throwPose ? f.throwPose.framing ?? 0 : f.hp <= 0 ? 1 : Math.min(1,f.getupTime*4);
      return f.x - f.facing * 98 * prone;
    });
    const distance = Math.abs(points[0]-points[1]) / FIGHTER_WORLD_UNITS;
    const center = toWorldX((points[0]+points[1])/2);
    const airborne = Math.max(0,(floor-Math.min(fighters[0].y,fighters[1].y))/FIGHTER_WORLD_UNITS);
    const throwing = !!fighters[0].throwPose;
    const rising = fighters.some(f=>f.attack?.finisher ||
      (f.attack?.type==='super' && f.id!=='bomzh')) ? .22 : 0;
    const desiredY = (night ? 1.07 : 1.02) + airborne * .59 + rising;
    const room = throwing ? 1.04 : .68;
    const fit = (distance*.5 + room) / (Math.tan(THREE.MathUtils.degToRad(camera.fov*.5))*camera.aspect);
    const desiredDistance = Math.max(menu ? 4.65 : 4.23, fit*1.04, 4.12 + airborne*1.6 + rising*1.65);
    // Ease the dolly in, but always frame both fighters on a sudden jump or separation.
    const blend = cameraDistance ? 1-Math.exp(-dt*9) : 1;
    cameraDistance = Math.max(fit, THREE.MathUtils.lerp(cameraDistance,desiredDistance,blend));
    focusX = THREE.MathUtils.lerp(focusX,center,blend);
    if (throwing && camera.aspect < 1) focusX = THREE.MathUtils.clamp(focusX,center-.08,center+.08);
    focusY = THREE.MathUtils.lerp(focusY,desiredY,blend);
    const impulse = reducedMotion.matches ? 0 : shake;
    const orbit = menu && !reducedMotion.matches ? .15*Math.sin(time*.55) : 0;
    target.set(focusX,focusY,actorLayer.position.z);
    camera.position.set(
      focusX+orbit+Math.sin(time*96)*impulse*.009,
      focusY + cameraDistance*(night ? -.016 : .13) + Math.cos(time*72)*impulse*.004,
      actorLayer.position.z+cameraDistance-impulse*.011
    );
    camera.lookAt(target);
  }

  const rideView = new THREE.PerspectiveCamera(42,1,.04,160);
  function followEntrance(model,t) {
    // Reveal the headphones or the wheel before pulling back to the full silhouette.
    const slider = model.id==='slider';
    const reveal = reducedMotion.matches ? 1 : THREE.MathUtils.smoothstep(t,slider ? .49 : .12,1.52);
    const scale = model.root.scale.y;
    const sign = Math.sign(model.root.scale.x);
    const yaw = slider ? .64-.46*reveal : 1.02 - .8*reveal;
    const distance = (1.42+2.01*reveal)*scale*Math.max(1,.69/camera.aspect);
    model.root.getWorldPosition(target);
    target.y += (slider ? 1.43-.48*reveal : .44+.51*reveal)*scale;
    target.x += .09*sign;
    rideView.position.set(target.x+sign*Math.sin(yaw)*distance,
      target.y+.08-.12*reveal,target.z+Math.cos(yaw)*distance);
    rideView.aspect = camera.aspect;
    rideView.updateProjectionMatrix();
    rideView.lookAt(target);
    rideView.rotateZ(.09*sign*(1-reveal));
    return rideView;
  }

  function render(fighters,time,shake,floor,introTime,menu) {
    const w=canvas.clientWidth, h=canvas.clientHeight;
    if (!w || !h) return;
    if (w !== width || h !== height) {
      width=w;
      height=h;
      renderer.setSize(w,h,false);
      camera.aspect=w/h;
      camera.updateProjectionMatrix();
      cameraDistance=0;
      look?.resize(w,h);
    }
    const dt = Math.min(.067, Math.max(0,time-lastAnimationTime));
    lastAnimationTime=time;
    const star = introTime == null ? null : models.find(model => model.introDuration > 0);
    models.forEach((model,i) => {
      model.root.scale.setScalar(stageKind==='kitay-gorod' ? .92 : 1);
      model.root.visible = !star || model===star;
      model.update(fighters[i],dt,floor,model===star ? introTime : null);
    });
    frameFight(fighters,dt,time,shake,floor,menu);
    const view = !star ? camera : star.id==='character1' ? introCamera(star,introTime,camera.aspect)
      : followEntrance(star,introTime);
    effects.update(dt,view);
    superEffects.update(models,fighters);
    sliderEffects.update(models,fighters,dt);
    if (stageKind === 'rooftop') {
      rooftop.update(reducedMotion.matches ? 0 : time,view);
      renderer.render(scene,view);
    } else if (stageKind === 'kitay-gorod') {
      kitay.update?.(time);
      renderer.render(scene,view);
    } else {
      look.follow(focusX);
      world.update({x:focusX,time,dt,camera:view});
      if (star) {
        target.setFromMatrixPosition(star.root.matrixWorld);
        target.y += 1;
      }
      look.render(view,target,dt);
    }
  }

  return {
    render, ready, setCharacters, setStage, locations,
    get introDuration() { return models.find(model => model.introDuration > 0)?.introDuration ?? 0; },
    resetEffects() { effects.reset(); superEffects.reset(); sliderEffects.reset(); cameraDistance=0; },
    hit(x, height, options) {
      effects.hit(new THREE.Vector3(toWorldX(x),height/FIGHTER_WORLD_UNITS,actorLayer.position.z+.17),options);
    },
    dust(x,direction,strength) {
      effects.dust(new THREE.Vector3(toWorldX(x),actorLayer.position.y+.02,actorLayer.position.z+.12),{direction,strength});
    }
  };
}
