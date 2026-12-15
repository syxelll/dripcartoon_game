import * as THREE from './vendor/three.module.js';
import {RoundedBoxGeometry} from './vendor/geometries/RoundedBoxGeometry.js';
import {mergeGeometries} from './vendor/utils/BufferGeometryUtils.js';

const RADIUS = .28;
const TAU = Math.PI * 2;
const rubber = 0x19151f, graphite = 0x312c3f, plum = 0x47374f;
const lime = 0xf3ee19, edge = 0xb9c311, steel = 0x928d9d;

// Bake the colour into each part. Only the rubber and motor rotate, and the
// lights use an unlit material so their colour survives the changing scenery.
function batch() {
  const parts = [];
  function add(shape, color, x=0, y=0, z=0, angle=0) {
    const geometry = shape.index ? shape.toNonIndexed() : shape;
    geometry.rotateZ(angle).translate(x,y,z);
    const tint = new THREE.Color(color);
    const count = geometry.attributes.position.count;
    const values = new Float32Array(count*3);
    for (let i=0; i<count; i++) tint.toArray(values,3*i);
    geometry.setAttribute('color',new THREE.BufferAttribute(values,3));
    parts.push(geometry);
  }
  function box(color,x,y,z,w,h,d,r=0,angle=0) {
    const shape = r ? new RoundedBoxGeometry(w,h,d,1,r) : new THREE.BoxGeometry(w,h,d);
    add(shape,color,x,y,z,angle);
  }
  function plate(color,points,z,depth,bevel) {
    const outline = new THREE.Shape(points.map(([x,y])=>new THREE.Vector2(x,y)));
    const shape = new THREE.ExtrudeGeometry(outline,{
      depth,bevelSize:bevel,bevelThickness:bevel,bevelSegments:1
    });
    add(shape,color,0,0,z-depth/2);
  }
  function build(name,material) {
    const mesh = new THREE.Mesh(mergeGeometries(parts),material);
    mesh.name = name;
    mesh.castShadow = mesh.receiveShadow = !material.isMeshBasicMaterial;
    for (const part of parts) part.dispose();
    parts.length = 0;
    return mesh;
  }
  return {add,box,plate,build};
}

function createRotor() {
  const rotor = batch();
  const profile = [
    [.169,-.056],[.189,-.068],[.224,-.077],[.245,-.073],[.259,-.060],
    [.269,-.036],[.273,0],[.269,.036],[.259,.060],[.245,.073],
    [.224,.077],[.189,.068],[.169,.056]
  ].map(([r,z])=>new THREE.Vector2(r,z));
  rotor.add(new THREE.LatheGeometry(profile,56).rotateX(Math.PI/2),rubber);

  // Swept chevrons wrap the round tyre section. Sink the edges into the
  // carcass, keeping the outer faces tangent to the road at the rolling radius.
  const positions = [], indices = [];
  const pitch = TAU/28;
  for (const side of [-1,1]) {
    for (let i=0; i<28; i++) {
      const first = positions.length/3;
      for (const [z,r,sweep] of [[0,RADIUS,0],[.034,.276,.071],[.06,.266,.12],[.073,.245,.15]]) {
        for (const [offset,height] of [[0,-.013],[.016,0],[pitch-.049,0],[pitch-.032,-.013]]) {
          const a = i*pitch - sweep + offset;
          positions.push((r+height)*Math.sin(a),(r+height)*Math.cos(a),side*z);
        }
      }
      for (let row=0; row<3; row++) {
        for (let col=0; col<3; col++) {
          const p = first + 4*row + col;
          if (side > 0) indices.push(p,p+4,p+1, p+4,p+5,p+1);
          else indices.push(p,p+1,p+4, p+4,p+1,p+5);
        }
      }
    }
  }
  const tread = new THREE.BufferGeometry();
  tread.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  tread.setAttribute('uv',new THREE.BufferAttribute(new Float32Array(2*positions.length/3),2));
  tread.setIndex(indices);
  tread.computeVertexNormals();
  rotor.add(tread,0x332c38);

  rotor.add(new THREE.CylinderGeometry(.179,.179,.127,40).rotateX(Math.PI/2),graphite);
  for (const s of [-1,1]) {
    rotor.add(new THREE.TorusGeometry(.174,.009,6,40),0x766780,0,0,s*.064);
    rotor.add(new THREE.TorusGeometry(.184,.0038,4,48),edge,0,0,s*.068);
    for (let i=0; i<10; i++) {
      const a = i * TAU / 10;
      const x = .129*Math.cos(a), y = .129*Math.sin(a);
      rotor.box(i===0 || i===5 ? lime : 0x534659, x,y,s*.067,.065,.016,.006,0,a+.36);
    }
    // Paired paint marks on the sidewalls make the spin readable in profile.
    for (let i=0; i<3; i++) {
      for (const offset of [0,.084]) {
        const a = i * TAU / 3 + offset;
        rotor.box(offset ? steel : edge,.219*Math.cos(a),.219*Math.sin(a),s*.076,.024,.01,.004,0,a+.35);
      }
    }
  }
  return rotor.build('Motor and tyre',new THREE.MeshStandardMaterial({
    vertexColors:true,metalness:.1,roughness:.72
  }));
}

function headlampHalo() {
  const size = 32;
  const pixels = new Uint8Array(size*size*4).fill(255);
  for (let i=0; i<size*size; i++) {
    const x = (i%size+.5)*2/size-1, y = (Math.floor(i/size)+.5)*2/size-1;
    pixels[i*4+3] = 255 * Math.max(0,1-Math.hypot(x,y))**2;
  }
  const map = new THREE.DataTexture(pixels,size,size);
  map.magFilter = map.minFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({
    map,color:0xdbccff,transparent:true,opacity:.48,toneMapped:false,
    depthWrite:false,blending:THREE.AdditiveBlending
  }));
  halo.position.set(.341,.445,0);
  halo.scale.set(.29,.194,1);
  return halo;
}

/** Metres, facing +X. Origin at the tyre contact, axle parallel to Z.
 * The two footplates are centred at (0, .145, ±.20) on their top surfaces.
 */
export function createMonowheel() {
  const root = new THREE.Group();
  root.name = 'Monowheel';
  const rotor = createRotor();
  rotor.position.y = RADIUS;
  const frame = batch(), lamps = batch();
  // Battery casing over the wheel, headlamp and rear fender.
  frame.plate(graphite,[
    [-.302,.316],[-.278,.448],[-.171,.568],[-.114,.587],[.119,.587],
    [.226,.532],[.279,.444],[.244,.438],[.174,.512],[.089,.553],
    [-.096,.553],[-.205,.485],[-.264,.373],[-.274,.309]
  ],0,.161,.008);
  frame.box(rubber,0,.597,0,.234,.037,.166,.012);
  frame.box(plum,.16,.565,0,.096,.033,.146,.008,-.46);
  frame.box(lime,.259,.487,0,.089,.147,.194,.015,-.56);
  frame.box(graphite,.293,.447,0,.047,.094,.179,.01,-.17);
  frame.box(steel,.314,.446,0,.014,.06,.142,.006,-.17);
  lamps.box(0xfff6ff,.322,.445,0,.008,.044,.127,.003,-.17);
  frame.box(lime,-.264,.448,0,.063,.133,.188,.014,.53);
  frame.box(rubber,-.297,.41,0,.038,.073,.178,.009,.29);
  lamps.box(0xff2449,-.316,.407,0,.006,.034,.122,.002,.29);

  for (const s of [-1,1]) {
    // Moulded leg pad, armour inset, top crash bar and two signal bars.
    frame.plate(graphite,[
      [-.092,.144],[-.13,.263],[-.253,.392],[-.24,.461],[-.127,.564],
      [.112,.564],[.261,.445],[.25,.394],[.137,.262],[.093,.144]
    ],s*.09,.021,.009);
    frame.plate(plum,[
      [-.08,.27],[-.187,.415],[-.13,.519],[.121,.519],[.196,.421],[.082,.27]
    ],s*.106,.013,.006);
    frame.plate(lime,[
      [-.274,.427],[-.27,.476],[-.156,.583],[.136,.583],
      [.265,.52],[.294,.456],[.257,.409],[.228,.477],[.116,.537],
      [-.149,.537],[-.215,.46],[-.246,.4]
    ],s*.105,.02,.005);
    for (const x of [-.238,.251]) {
      frame.add(new THREE.CylinderGeometry(.009,.009,.005,6).rotateX(Math.PI/2),graphite,x,.477,s*.121);
    }
    for (let j=0; j<2; j++) lamps.box(0xe4ff54,.128+j*.025,.414,s*.12,.012,.05,.004,0,.61);
    frame.plate(graphite,[
      [-.071,.304],[-.141,.406],[-.093,.486],[.095,.486],[.075,.439],[.102,.378],[.063,.304]
    ],s*.12,.004,.003);
    for (let j=0; j<4; j++) {
      frame.box(rubber,-.09+j*.03,.426,s*.126,.014,.055,.005,0,-.52);
    }
    for (const x of [-.058,.058]) {
      frame.add(new THREE.CylinderGeometry(.006,.006,.003,6).rotateX(Math.PI/2),steel,x,.329,s*.126);
    }
    frame.box(graphite,0,.171,s*.115,.158,.092,.03,.008);
    // Folding brackets, rubber traction strips and a yellow bumper under each shoe.
    frame.add(new THREE.CylinderGeometry(.022,.022,.215,10).rotateZ(Math.PI/2),steel,0,.121,s*.123);
    frame.box(rubber,0,.11,s*.192,.349,.029,.153,.009);
    frame.box(lime,0,.128,s*.20,.37,.025,.17,.007);
    frame.box(graphite,0,.14,s*.20,.348,.007,.151,.002);
    for (let i=-4; i<=4; i++) frame.box(rubber,.037*i,.143,s*.20,.016,.004,.144);
    for (const x of [-.143,.143]) frame.box(graphite,x,.128,s*.285,.011,.011,.003,0,.785);
  }
  const casing = frame.build('Fenders and folding footplates',new THREE.MeshStandardMaterial({
    vertexColors:true,metalness:.18,roughness:.51
  }));
  const leds = lamps.build('Running lights',new THREE.MeshBasicMaterial({vertexColors:true,toneMapped:false}));
  const halo = headlampHalo();
  root.add(rotor,casing,leds,halo);

  function spin(angle) {
    rotor.rotation.z = -angle;
  }
  function dispose() {
    halo.material.map.dispose();
    halo.material.dispose();
    for (const mesh of [rotor,casing,leds]) {
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
  }
  return {root,spin,dispose};
}
