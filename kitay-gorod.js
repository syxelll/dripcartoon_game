import * as THREE from './vendor/three.module.js';
import { GLTFLoader } from './vendor/loaders/GLTFLoader.js';
import { resizeBusShelter, addRoadDetails, dressStation } from './kitay-street-details.js?v=night2';

const urls = new Map();
function asset(name) {
  const embedded = document.getElementById('kitay-' + name);
  if (!embedded) return new URL('./assets/kitay-gorod/' + name + '?v=jump16', document.baseURI).href;
  if (!urls.has(name)) {
    const bytes = Uint8Array.from(atob(embedded.textContent.trim()), c => c.charCodeAt(0));
    const type = name.endsWith('.glb') ? 'model/gltf-binary' : 'image/jpeg';
    urls.set(name, URL.createObjectURL(new Blob([bytes], {type})));
  }
  return urls.get(name);
}

// Keep the authored light bake, grading each surface for the blue hour.
const tint = {
  'Baked_Cube': '#324756', // Station cladding
  'Baked_Cube.001': '#adbdd2',
  'Baked_Cube.009': '#ffd6a2',
  'Baked_Cube.010': '#a49a85',
  'Baked_Plane': '#8296a3',
  'Baked_Plane.006': '#8699a4',
  'Baked_Plane.007': '#a8bacc'
};

function convertMaterial(material, mobile) {
  if (material.name === 'BusStop_Glass') {
    // Tinted safety glass avoids a transmission pass for the entire arena.
    return new THREE.MeshStandardMaterial({
      color:'#57829b', roughness:.24, metalness:.18, transparent:true,
      opacity:.31, depthWrite:false, side:THREE.DoubleSide
    });
  }
  const map = material.emissiveMap || material.map;
  if (map) {
    const image = map.image;
    if (mobile && image && Math.max(image.width, image.height) > 2048) {
      const ratio = 2048 / Math.max(image.width, image.height);
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(image.width * ratio);
      canvas.height = Math.round(image.height * ratio);
      canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
      map.image = canvas;
      image.close?.();
      map.needsUpdate = true;
    }
    map.anisotropy = mobile ? 2 : 4;
    map.colorSpace = THREE.SRGBColorSpace;
  }
  if (material.name.startsWith('Albedo_')) {
    return new THREE.MeshStandardMaterial({map, roughness:.92, color:'#b6ada2', side:THREE.DoubleSide});
  }
  return new THREE.MeshBasicMaterial({
    map, color:tint[material.name] ?? (map ? 0xffffff : material.emissive),
    side:THREE.DoubleSide, toneMapped:false, fog:false, transparent:material.transparent,
    alphaTest:material.transparent ? .025 : 0, opacity:material.opacity
  });
}

function addSkyline(root, sky) {
  sky.colorSpace = THREE.SRGBColorSpace;
  sky.wrapS = THREE.MirroredRepeatWrapping;
  sky.repeat.x = 400 / 154;
  sky.offset.x = (1 - sky.repeat.x) / 2;
  const material = new THREE.MeshBasicMaterial({map:sky, toneMapped:false, fog:false});
  material.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <tonemapping_fragment>', `
      float luminance = dot(gl_FragColor.rgb, vec3(.2126, .7152, .0722));
      vec3 windows = mix(vec3(luminance), gl_FragColor.rgb, .55);
      vec3 nightSky = mix(vec3(.018, .046, .075), vec3(.003, .010, .025), smoothstep(.10, .80, vMapUv.y));
      float facade = 1. - smoothstep(.002, .008, luminance);
      nightSky *= 1. - .74 * facade * smoothstep(.08, .36, vMapUv.y);
      gl_FragColor.rgb = nightSky + windows * vec3(.46, .40, .37) * smoothstep(.07, .27, vMapUv.y);
      #include <tonemapping_fragment>`);
  };
  const skyline = new THREE.Mesh(new THREE.PlaneGeometry(400, 76), material);
  skyline.position.set(12, 22, -85);
  root.add(skyline);
}

function lightArena(root, mobile) {
  const ambient = new THREE.HemisphereLight('#a2c6e7', '#706064', 1.08);
  const key = new THREE.DirectionalLight('#ffdfbf', 2.45);
  key.position.set(-4, 6, 5);
  key.target.position.set(0, 0, 0);
  key.castShadow = true;
  const shadowSize = mobile ? 1024 : 2048;
  key.shadow.mapSize.set(shadowSize, shadowSize);
  Object.assign(key.shadow.camera, {left:-7, right:7, top:7, bottom:-7, near:.5, far:24});
  key.shadow.normalBias = .025;
  key.shadow.bias = -.0003;
  key.shadow.radius = 3;
  // Edge light separates silhouettes from the station without lighting the baked scenery twice.
  const rim = new THREE.DirectionalLight('#71dfff', 3.2);
  rim.position.set(3.2, 3.3, -5);
  const entrance = new THREE.PointLight('#ffb55e', 23, 12, 2);
  entrance.position.set(0, 2.05, -7.5);
  root.add(ambient, key, key.target, rim, rim.target, entrance);
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(28, 7), new THREE.ShadowMaterial({opacity:.55}));
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.set(0, .035, 0);
  shadow.receiveShadow = true;
  root.add(shadow);
}

/** Authored metro entrance and street with lightweight atmospheric layers. */
export async function loadKitayGorod({mobile=false, x=13}={}) {
  const [gltf, sky] = await Promise.all([
    new GLTFLoader().loadAsync(asset('metro.glb')),
    new THREE.TextureLoader().loadAsync(asset('skyline-quiet.jpg'))
  ]);
  const root = new THREE.Group();
  root.name = 'KitayGorodArena';
  root.position.x = x;
  const convert = original => {
    const replacement = convertMaterial(original, mobile);
    original.dispose();
    return replacement;
  };
  gltf.scene.traverse(object => {
    if (!object.isMesh) return;
    object.castShadow = false;
    object.receiveShadow = false;
    object.material = Array.isArray(object.material) ? object.material.map(convert) : convert(object.material);
  });
  gltf.scene.scale.setScalar(1.28);
  gltf.scene.position.z = -2.3;
  resizeBusShelter(gltf.scene, root);
  root.add(gltf.scene);
  addSkyline(root, sky);
  addRoadDetails(root);
  const update = dressStation(root, gltf.scene, mobile);
  lightArena(root, mobile);
  return {root, update};
}
