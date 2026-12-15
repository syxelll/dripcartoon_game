import * as THREE from './vendor/three.module.js';
import {RoundedBoxGeometry} from './vendor/geometries/RoundedBoxGeometry.js';

// Cut the new fabric panels in the original bind pose. Subsequent skinning then
// moves the seams with the fabric, keeping the baked wrinkles and normal maps.
const panels = {
  hoodie: `
    float arm = x + (y-600.)*.63;
    bool sleeve = arm>111. && x>67.;
    float t = y - x * .58;
    vec3 plum = vec3(.097,.013,.124);
    vec3 lime = vec3(.86,.78,.004);
    vec3 fabric = lime;
    if (y > 690. - x*.49 || (sleeve && arm > 127.)) fabric=plum;
    if (sleeve && arm>143. && t>490. && t<587.) fabric=lime;
    if (sleeve && t<404.) fabric=plum*.54;
    if (sleeve && t>408. && t<415.) fabric=lime;
    if (!sleeve && y < 543.) fabric = plum*.65;
    if (x<2.8 && p.z>-25.) fabric=vec3(.023,.011,.036);
    diffuseColor.rgb=fabric*clamp(.24 + 1.48*diffuseColor.r, .18,1.22);
  `,
  shoes: `
    float height = y - .09*p.z;
    vec3 upper = vec3(.82,.71,.58);
    vec3 lime = vec3(.78,.76,.006);
    vec3 plum = vec3(.07,.025,.085);
    vec3 sole = vec3(.53,.37,.31);
    if (y<53.) upper=sole;
    if (height>95. && height<125.) upper=lime;
    if (height>126. && height<132. || y>154.) upper=plum;
    if (y<18. && p.z<55.) upper=plum;
    if (p.z < -78. && y > 45.) upper=lime;
    if (p.z > 130. && y>72.) upper=vec3(.83,.74,.62);
    float mid = x - 86. - .22*p.z;
    if (y>75. && p.z>40. && p.z<118. && abs(mid)<44.) upper=vec3(.37,.23,.22);
    if (abs(mid)>54. && p.z>25. && p.z<105. && y>65.+.15*p.z && y<75.+.24*p.z) upper=plum;
    if (y<11. || (y<53. && p.z<162. && mod(p.z+.23*y,34.)<3.)) upper*=.46;
    diffuseColor.rgb=upper*clamp(.22 + 1.5*diffuseColor.r,.18,1.28);
  `,
  shtani: `
    vec3 cloth = vec3(.078,.034,.105);
    if (x>105. && y>245.) cloth *= .72;
    if (y<190.) cloth *= .48;
    diffuseColor.rgb=cloth*clamp(.24+sqrt(max(diffuseColor.r,0.))*6.,.25,1.3);
  `,
  chel: `
    // Continue the trousers underneath the waistband when the knees tuck.
    if (x<120. && y<546.) diffuseColor.rgb=vec3(.039,.015,.057);
    float v = y - .62*(x-170.);
    if (x>133. && v<478. && v>390.+1.8*max(0.,p.z) && p.z < 16.) {
      vec3 glove = v>454. ? vec3(.033,.016,.045) : vec3(.046,.026,.057);
      if (abs(v-468.)<3.2) glove=vec3(.46,.43,.01);
      diffuseColor.rgb=glove*(.58+.9*diffuseColor.r);
    }
  `
};

function cutPanels(part, type) {
  const base = part.material;
  const fabric = base.clone();
  fabric.customProgramCacheKey = () => 'rider-outfit-' + type;
  fabric.onBeforeCompile = (shader, renderer) => {
    base.onBeforeCompile(shader, renderer);
    shader.vertexShader = 'varying vec3 garment;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\n garment=position*1000.;'
    );
    shader.fragmentShader = 'varying vec3 garment;\n' + shader.fragmentShader.replace(
      '#include <map_fragment>', `
        #include <map_fragment>
        {
          vec3 p=garment;
          float x=abs(p.x), y=p.y;
          ${panels[type]}
        }`
    );
  };
  part.material = fabric;
  return () => { part.material = base; fabric.dispose(); };
}

// Build the pockets, sling and zipper as a single extra skinned mesh in the
// same millimetre coordinates. The sling flexes with the spine while the bag
// and pockets each keep their shape on their supporting bone.
function accessories(jacket) {
  const vertices = [], normals = [], colors = [], indices = [], weights = [];
  const bones = new Map(jacket.skeleton.bones.map((b,i)=>[b.name,i]));
  const black = '#211829', plum = '#432a51', leather = '#36223e', edge = '#5c3a61';
  const neon = '#e7ea17', metal = '#b2a5ab';
  function append(geom, color, bone, matrix) {
    geom.applyMatrix4(matrix);
    const {position, normal} = geom.attributes;
    const c = new THREE.Color(color);
    for (let i=0; i<(geom.index?.count ?? position.count); i++) {
      const j = geom.index ? geom.index.getX(i) : i;
      const x=position.getX(j), y=position.getY(j), z=position.getZ(j);
      vertices.push(x*.001,y*.001,z*.001);
      normals.push(normal.getX(j),normal.getY(j),normal.getZ(j));
      colors.push(c.r,c.g,c.b);
      if (bone) {
        indices.push(bones.get(bone),0,0,0);
        weights.push(1,0,0,0);
      } else {
        const lower = y < 622;
        const t = THREE.MathUtils.smoothstep(y,lower ? 577 : 622,lower ? 622 : 679);
        indices.push(bones.get(lower?'spine_01x':'spine_02x'),bones.get(lower?'spine_02x':'spine_03x'),0,0);
        weights.push(1-t,t,0,0);
      }
    }
    geom.dispose();
  }

  function panel(x,y,z, yaw, roll, bone) {
    const frame = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(0,yaw,roll)).setPosition(x,y,z);
    return (color,u,v,w,width,height,depth,radius=0) => {
      const geom = radius ? new RoundedBoxGeometry(width,height,depth,1,radius) : new THREE.BoxGeometry(width,height,depth);
      append(geom.translate(u,v,w),color,bone,frame);
    };
  }

  const bag = panel(-48,588,26,-.53,.1,'spine_01x');
  bag(black,0,0,0,98,61,40,9);
  bag(leather,0,-1,6,95,58,34,8);
  bag(edge,0,10,23,80,3,2);
  bag(black,0,8,23,81,3,2);
  bag(black,-9,-9,24,53,28,8,4);
  bag(leather,-9,-8,26,50,24,8,3);
  bag(metal,-32,7,26,6,6,3,1);
  bag(neon,-32,0,28,4,13,3,1);
  bag(neon,29,-7,23,5,12,2);
  bag(black,48,3,1,18,24,22,4);

  for (const sign of [-1,1]) {
    const foot = sign<0 ? 'footr' : 'footl';
    // The tongue slopes forward and the oversized toe caps splay outward.
    for (const [z,y] of [[47,150],[67,137],[87,125],[106,113]]) {
      const lace = new RoundedBoxGeometry(80,9,13,1,3);
      const frame = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(.52,sign*.205,.035,'YXZ'));
      frame.setPosition(sign*(86+z*.22),y,z);
      append(new THREE.BoxGeometry(84,17,26).translate(0,-12,0),'#ac816c',foot,frame);
      append(lace,'#ffe7c6',foot,frame);
      for (const side of [-1,1]) {
        append(new THREE.BoxGeometry(9,24,15).translate(side*37,-6,0),z<66?neon:leather,foot,frame);
      }
    }

    const pocket = panel(sign*102,391,-36,sign*1.27,sign*.09,sign<0?'thigh_stretchr':'thigh_stretchl');
    pocket(black,0,0,0,74,71,22,6);
    pocket(plum,0,0,3,71,69,21,5);
    pocket(leather,0,23,10,77,24,16,5);
    pocket(edge,0,13,17,68,2,2);
    pocket(black,0,12,18,12,29,4,2);
    pocket(metal,0,7,21,6,5,2);
    pocket(neon,sign*25,23,18,11,4,2);
  }

  // Flat woven webbing follows the windbreaker over the left shoulder.
  function ribbon(points) {
    const path = new THREE.CatmullRomCurve3(points.map(point=>new THREE.Vector3(...point)));
    const shape = new THREE.PlaneGeometry(21,1,1,32);
    const pos = shape.attributes.position;
    for (let i=0;i<pos.count;i++) {
      const t = .5-pos.getY(i);
      const side = path.getTangent(t).cross(new THREE.Vector3(0,0,1));
      side.z = .28;
      const p = path.getPoint(t).addScaledVector(side.normalize(),pos.getX(i));
      pos.setXYZ(i,p.x,p.y,p.z);
    }
    shape.computeVertexNormals();
    append(shape,black,null,new THREE.Matrix4());
  }
  ribbon([[-58,578,22],[-13,605,38],[20,636,27],[44,680,10],[45,706,-4],
    [45,712,-48],[42,703,-107],[20,663,-120],[-36,613,-125],[-86,590,-82],[-83,583,-16],[-62,582,18]]);
  const buckle = panel(14,628,32,.25,.68,'spine_02x');
  buckle(black,0,0,0,24,26,9,3);
  buckle(edge,0,0,6,14,24,3,2);
  const zip = panel(0,683,16,0,0,'spine_03x');
  zip(metal,0,0,0,9,11,6,2);
  zip(black,0,-8,5,7,15,4,2);
  zip(neon,0,-13,7,6,6,2);

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
  geom.setAttribute('normal',new THREE.Float32BufferAttribute(normals,3));
  geom.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  geom.setAttribute('skinIndex',new THREE.Uint16BufferAttribute(indices,4));
  geom.setAttribute('skinWeight',new THREE.Float32BufferAttribute(weights,4));
  const fabric = new THREE.MeshStandardMaterial({vertexColors:true,roughness:.72,side:THREE.DoubleSide});
  const gear = new THREE.SkinnedMesh(geom,fabric);
  gear.name='RiderSlingAndCargo';
  gear.frustumCulled = false;
  gear.castShadow = gear.receiveShadow = true;
  gear.bind(jacket.skeleton,jacket.bindMatrix);
  jacket.add(gear);
  return () => {
    gear.removeFromParent();
    geom.dispose();
    fabric.dispose();
  };
}

export function addRiderOutfit(mesh) {
  const cleanup = ['hoodie','shtani','shoes1','shoes2','chel'].map(name=>
    cutPanels(mesh.getObjectByName(name),name.replace(/[12]$/,'')));
  cleanup.push(accessories(mesh.getObjectByName('hoodie')));
  return () => cleanup.forEach(dispose=>dispose());
}
