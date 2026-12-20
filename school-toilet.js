import * as T from './vendor/three.module.js';
import {GLTFLoader} from './vendor/loaders/GLTFLoader.js';

const asset = name => './assets/school/' + name + '?v=toilet2';

// In the Blender export the fighting line faces the long wall. Distances are in
// metres before scaling the entire room to the fighters.
const width = 10.72;
const rear = -3.123;
const litDepth = 7.103;

function makeFloor(map,normalMap,roughnessMap,lighting,mobile) {
  map.colorSpace = lighting.colorSpace = T.SRGBColorSpace;
  for (const tile of [map,normalMap,roughnessMap]) {
    tile.wrapS = tile.wrapT = T.RepeatWrapping;
    tile.anisotropy = mobile ? 2 : 4;
  }

  // Extend the near end for the portrait camera when the players move apart.
  const depth = 53;
  const geo = new T.PlaneGeometry(width,depth,1,32);
  geo.rotateX(-Math.PI/2);
  geo.translate(0,0,rear+depth/2);
  const {position,uv} = geo.attributes;
  const colors = [];
  for (let i=0;i<position.count;i++) {
    const x = position.getX(i), z = position.getZ(i);
    // Match the scale, rotation and origin of the source Puddles Broken Tiles UVs.
    uv.setXY(i,(2.98-z)*.75,(2.31-x)*.75);
    const shade = T.MathUtils.smoothstep(z,1.6,12);
    colors.push(1-.96*shade,1-.93*shade,1-.88*shade);
  }
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));

  const mat = new T.MeshStandardMaterial({
    map, normalMap, roughnessMap, roughness:.96, normalScale:new T.Vector2(.38,.38),
    vertexColors:true
  });
  // Keep the Cycles contact shadows under the props and let the real-time
  // lights and fighter shadows respond to the surface normal and puddles.
  mat.onBeforeCompile = shader => {
    shader.uniforms.floorLight = {value:lighting};
    shader.vertexShader = 'varying vec2 lightUV;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>',`#include <begin_vertex>
      lightUV = vec2(.5 + position.x / ${width},1. - (position.z - (${rear})) / ${litDepth});`);
    shader.fragmentShader = 'varying vec2 lightUV;\nuniform sampler2D floorLight;\n' + shader.fragmentShader.replace(
      '#include <opaque_fragment>',`
      float edge = smoothstep(.78,1.,lightUV.y);
      vec3 illumination = texture2D(floorLight,lightUV).rgb;
      outgoingLight *= mix(.83,.39,edge) * illumination;
      #include <opaque_fragment>`);
  };
  const floor = new T.Mesh(geo,mat);
  floor.receiveShadow = true;
  return floor;
}

function lightFighters(root,mobile) {
  const ambient = new T.HemisphereLight(0xe2f8ff,0x8c9181,1.47);
  const key = new T.DirectionalLight(0xffedda,2.45);
  key.position.set(-3.6,6.3,4.4);
  key.castShadow = true;
  key.shadow.mapSize.setScalar(mobile ? 1024 : 2048);
  Object.assign(key.shadow.camera,{left:-7,right:7,top:5,bottom:-5,near:.1,far:22});
  key.shadow.normalBias = .012;
  key.shadow.bias = -.00025;
  key.shadow.camera.updateProjectionMatrix();
  const rim = new T.DirectionalLight(0xa5e4ff,2.8);
  rim.position.set(2.2,3.2,-4.2);
  const windowLight = new T.PointLight(0xffe2ad,11,6.5);
  windowLight.position.set(-4.25,2.12,-2.32);
  root.add(ambient,key,key.target,rim,rim.target,windowLight);
}

export async function loadSchoolToilet({x,mobile}) {
  const loader = new T.TextureLoader();
  const [{scene:room},color,normal,roughness,light] = await Promise.all([
    new GLTFLoader().loadAsync(asset('room.glb')),
    ...['floor-color.jpg','floor-normal.jpg','floor-roughness.jpg','lighting.jpg']
      .map(name => loader.loadAsync(asset(name)))
  ]);
  // The static meshes already contain the lighting and AgX transform from Blender.
  room.traverse(obj => {
    if (!obj.isMesh) return;
    obj.material.toneMapped = false;
    if (obj.material.map) obj.material.map.anisotropy = mobile ? 2 : 4;
  });
  room.add(makeFloor(color,normal,roughness,light,mobile));
  room.scale.setScalar(1.08);
  const root = new T.Group();
  root.name = 'Школьный туалет';
  root.position.x = x;
  root.add(room);
  lightFighters(root,mobile);
  return {root};
}
