import * as T from './vendor/three.module.js';

const {smoothstep, damp, clamp} = T.MathUtils;

// Work on the Slider instance only. Orange shares the source skeleton and
// buffers, and the two may face each other in the same match.
function styleFace(mesh) {
  const skin = mesh.getObjectByName('chel');
  const brows = mesh.getObjectByName('brovi');
  const shape = skin.geometry, browShape = brows.geometry, browMaterial = brows.material;
  skin.geometry = shape.clone();
  const p = skin.geometry.attributes.position;
  for (let i=0; i<p.count; i++) {
    const x=p.getX(i), y=p.getY(i), z=p.getZ(i);
    if (y<.755) continue;
    const ear=smoothstep(Math.abs(x),.056,.083);
    const jaw=1-smoothstep(y,.769,.816);
    const nose=smoothstep(z,.043,.058)*smoothstep(y,.801,.816)*(1-smoothstep(y,.82,.84));
    p.setXYZ(i,x*(1-.17*ear-.14*jaw),y+(.811-y)*.32*ear,z-.008*nose);
  }
  brows.geometry=browShape.clone();
  const b=brows.geometry.attributes.position;
  for(let i=0;i<b.count;i++) b.setY(i,.842+(b.getY(i)-.845)*.62);
  brows.material=new T.MeshStandardMaterial({color:0x131019,roughness:.76});

  // Paint follows the skinned face, including the jaw, in bind coordinates.
  // The coat supplies a private skin material for each instance.
  const mat=skin.material, before=mat.onBeforeCompile, cacheKey=mat.customProgramCacheKey;
  mat.customProgramCacheKey=()=> 'slider-makeup';
  mat.onBeforeCompile=(shader,renderer)=>{
    before(shader,renderer);
    shader.vertexShader='varying vec3 facePoint;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\n facePoint=position*1000.;');
    shader.fragmentShader='varying vec3 facePoint;\n'+shader.fragmentShader.replace(
      '#include <color_fragment>',`
      #include <color_fragment>
      if(facePoint.y>727.){
        float x=abs(facePoint.x), y=facePoint.y;
        vec3 kohl=vec3(.006,.003,.009);
        float porcelain=clamp(.29+.75*diffuseColor.r,.36,.88);
        vec3 paint=vec3(1.,.975,1.04)*porcelain;
        if(facePoint.z>2.) {
          float eyeHeight=y-827.-.12*(x-32.);
          float orbit=length(vec2((x-31.)/24.,eyeHeight/14.));
          paint=mix(paint,vec3(.092,.064,.108),1.-smoothstep(.72,1.43,orbit));
          paint=mix(paint,kohl,1.-smoothstep(.77,1.03,orbit));
          float wing=abs(eyeHeight-.24*(x-41.)-2.);
          if(x>36. && x<60.) paint=mix(paint,kohl,1.-smoothstep(.2,1.2,wing/(.3*(60.-x))));
          float mouth=y-788.5-.006*x*x;
          float lip=abs(mouth+.6*cos(.42*x));
          float edge=4.5*(1.-smoothstep(6.,24.,x));
          if(x<24.) paint=mix(paint,vec3(.021,.005,.018),1.-smoothstep(edge-.5,edge+.55,lip));
        }
        diffuseColor.rgb=mix(diffuseColor.rgb,paint,smoothstep(727.,741.,y));
      }`);
  };
  return ()=>{
    mat.onBeforeCompile=before;
    mat.customProgramCacheKey=cacheKey;
    skin.geometry.dispose(); skin.geometry=shape;
    brows.geometry.dispose(); brows.geometry=browShape;
    brows.material.dispose(); brows.material=browMaterial;
  };
}

// Tapered, flattened locks. Each cross section has a broad highlight along
// the part and a darker edge where it overlaps its neighbour.
function buildHair() {
  const positions=[], colors=[], indices=[];
  const point=(x,y,z)=>new T.Vector3(x,y,z);
  const black=0x11101a, raven=0x1c1b28, silk=0x232130;
  const pearl=0xdfdad4, ash=0xa6a4af;
  function lock(points,side,radius,thickness,hex,axis,tip=hex) {
    const curve=new T.CatmullRomCurve3(points.map(([x,y,z])=>point(x*side,y,z)));
    const steps=points.length*3, count=8;
    const ref=point(axis[0]*side,axis[1],axis[2]);
    const start=positions.length/3;
    for(let i=0;i<=steps;i++){
      const t=i/steps, c=curve.getPoint(t), tangent=curve.getTangent(t);
      const up=tangent.clone().cross(ref).normalize();
      const across=up.clone().cross(tangent).normalize();
      const r=(.56+.44*smoothstep(t,0,.17))*(1-.98*smoothstep(t,.66,1));
      const color=new T.Color(hex).lerp(new T.Color(tip),smoothstep(t,.45,.98));
      for(let j=0;j<count;j++){
        const a=2*Math.PI*j/count;
        const v=c.clone().addScaledVector(across,Math.cos(a)*r*radius)
          .addScaledVector(up,Math.sin(a)*r*thickness);
        positions.push(v.x,v.y,v.z);
        const shine=.55+.55*Math.abs(Math.sin(a));
        colors.push(color.r*shine,color.g*shine,color.b*shine);
        if(i===steps)continue;
        const p=start+i*count+j, q=start+i*count+(j+1)%count;
        indices.push(p,q,p+count,q,q+count,p+count);
      }
    }
  }
  // A continuous sheet from the central part to the temples keeps the
  // hairline smooth when seen side-on in the fighting camera.
  const rows=[
    [[0,853,52],[24,863,48],[47,855,35],[62,835,19],[66,806,-3],[63,779,-32]],
    [[0,882,50],[25,887,47],[50,872,34],[66,846,13],[74,809,-10],[71,771,-45]],
    [[0,907,31],[27,908,30],[52,892,22],[68,863,4],[77,818,-18],[74,763,-66]],
    [[0,921,-6],[27,922,-4],[52,911,-6],[70,882,-16],[82,826,-33],[73,752,-83]],
    [[0,922,-42],[28,921,-42],[55,909,-41],[74,883,-46],[84,827,-60],[73,741,-103]],
    [[0,904,-90],[27,906,-84],[54,891,-81],[72,859,-80],[81,811,-88],[70,721,-132]],
    [[0,869,-119],[26,864,-117],[49,857,-111],[69,834,-110],[79,781,-119],[76,687,-148]],
    [[0,790,-146],[23,785,-144],[46,776,-138],[64,757,-133],[74,737,-142],[74,663,-163]],
    [[0,718,-173],[24,715,-173],[44,711,-170],[61,705,-168],[74,692,-168],[71,639,-179]],
    [[0,647,-198],[15,632,-198],[44,662,-191],[51,628,-194],[80,655,-186],[82,621,-190]]
  ].map(row=>new T.CatmullRomCurve3(row.map(p=>point(...p))));
  for(const s of [-1,1]){
    const start=positions.length/3, stacks=32, stripes=40;
    for(let j=0;j<=stripes;j++){
      const u=j/stripes;
      const path=new T.CatmullRomCurve3(rows.map(row=>row.getPoint(u)));
      const streak=.65+.33*Math.sin(2.67*j)+.09*Math.cos(1.21*j);
      for(let i=0;i<=stacks;i++){
        const t=i/stacks, v=path.getPoint(t);
        const ridge=Math.cos(1.9*j+t*3.2)*.63;
        v.x+=(ridge+.7)*u;v.y+=ridge*(1-u);v.z-=ridge*t;
        positions.push(s*v.x,v.y,v.z);
        const c=new T.Color(0x17151f).multiplyScalar(streak+.32);
        if (!j) c.multiplyScalar(.33);
        c.lerp(new T.Color(0x706d79),smoothstep(t,.73,1)*streak*.56);
        colors.push(c.r,c.g,c.b);
        if(i<stacks && j<stripes) {
          const l=start+j*(stacks+1)+i, r=l+stacks+1;
          if(s>0)indices.push(l,r,l+1,r,r+1,l+1);
          else indices.push(l,l+1,r,r,l+1,r+1);
        }
      }
    }

    // Light underlayer shows beneath the dark hair when the ends swing out.
    for(let i=0;i<5;i++) {
      const x=11+12*i;
      lock([[x,855,-67],[x,811,-97],[x+5,770,-126+5*i],
        [x+10,721,-152+5*i],[x+24,664,-162+3*i],[x+16,607+8*i,-173+4*i]],
        s,19,12,i%2?ash:pearl,[1,0,.07*i],pearl);
    }
    lock([[23,880,45],[56,859,29],[74,824,-5],[83,796,-39],[78,761,-96],[92,720,-151],[96,673,-176]],
      s,7,5,black,[.4,1,.4],raven);
    lock([[64,821,8],[70,806,-4],[72,788,-34],[71,755,-64],[65,734,-104],
      [75,672,-139],[60,619,-157]],s,11,8,ash,[1,0,.4],pearl);
    lock([[12,875,45],[42,895,32],[72,875,-1],[83,853,-51],[85,791,-105],[96,723,-153]],
      s,2,1.5,silk,[1,.25,.4]);
    lock([[57,841,19],[68,822,6],[73,801,-16],[76,779,-46],[80,760,-89],
      [89,708,-119],[104,666,-123]],s,8,5,ash,[1,.2,.6],pearl);
    lock([[10,869,48],[38,870,42],[65,840,18],[73,811,4],[70,773,-35]],
      s,5,4,black,[.4,1,.1]);
    lock([[36,899,39],[65,875,11],[82,855,-31],[78,824,-92],[95,802,-138]],
      s,3.3,3,raven,[0,1,.2]);
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(positions,3).setUsage(T.DynamicDrawUsage));
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const hair=new T.Mesh(geo,new T.MeshStandardMaterial({
    vertexColors:true,roughness:.56,metalness:.08,side:T.DoubleSide
  }));
  hair.castShadow=hair.receiveShadow=true;
  hair.frustumCulled=false;
  return hair;
}

export function addSliderHead(mesh) {
  const head=mesh.getObjectByName('headx');
  const {skeleton}=mesh.getObjectByName('chel');
  const mount=new T.Group();
  mount.name='SliderHead';
  mount.applyMatrix4(skeleton.boneInverses[skeleton.bones.indexOf(head)]);
  mount.scale.multiplyScalar(.001);
  head.add(mount);
  const original=['hair','hairchel'].map(name=>mesh.getObjectByName(name));
  const visibility=original.map(o=>o.visible);
  original.forEach(o=>{o.visible=false;});
  const restore=styleFace(mesh);
  const hair=buildHair();
  mount.add(hair);
  const pos=hair.geometry.attributes.position;
  const rest=pos.array.slice();
  const normals=hair.geometry.attributes.normal;
  const initialNormals=normals.array.slice();
  let lift=0,clock=0;
  function update(f,dt,intro) {
    if (!dt) return;
    const attack=f.attack;
    const drift=intro!=null ? .32+.68*smoothstep(intro,.3,.96)*(1-smoothstep(intro,1.23,1.91))
      : attack?.type==='slide' ? 1-smoothstep(attack.time,.31,.62)
      : clamp((f.speed??0)*f.facing/320,-.26,.86);
    lift=damp(lift,drift,9,dt);
    clock+=dt;
    const sway=Math.sin(clock*3.9)*5;
    for(let i=0;i<rest.length;i+=3) {
      const y=rest[i+1];
      if(y>810)continue;
      const t=smoothstep(y,585,810), a=(1-t)*(.05+lift*.94);
      const sn=Math.sin(a), cs=Math.cos(a);
      const dy=y-810, dz=rest[i+2]+95;
      pos.setXYZ(i/3,rest[i]+(1-t)*sway,810+dy*cs-dz*sn,-95+dy*sn+dz*cs);
      const ny=initialNormals[i+1],nz=initialNormals[i+2];
      normals.setXYZ(i/3,initialNormals[i],ny*cs-nz*sn,ny*sn+nz*cs);
    }
    pos.needsUpdate=normals.needsUpdate=true;
  }
  function dispose(){
    restore();
    mount.removeFromParent();
    hair.geometry.dispose(); hair.material.dispose();
    original.forEach((o,i)=>{o.visible=visibility[i];});
  }
  return {update,dispose};
}
