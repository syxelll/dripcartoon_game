import {readFileSync} from 'node:fs';
import {Scene} from '../vendor/three.module.js';
import {loadCharacters, CHARACTER_ROSTER} from '../character.js';

// Feed the production loader the shipped animation and mesh data. Textures
// are only needed by the renderer, so the skeleton tests can run in Node.
export async function motionRigs(t,ids) {
  const data={};
  for (const id of new Set(ids.map(id=>CHARACTER_ROSTER[id].base ?? id))) {
    data['embedded-'+id]=readFileSync(new URL('../assets/'+id+'.glb',import.meta.url),'base64');
    data['animations-'+id]=readFileSync(new URL('../assets/animations/'+id+'-updated.json',import.meta.url),'utf8');
  }
  globalThis.document={getElementById:id=>({textContent:data[id]})};
  globalThis.self=globalThis;
  globalThis.createImageBitmap=async()=>({width:1,height:1});
  t.after(()=>{
    delete globalThis.document;
    delete globalThis.self;
    delete globalThis.createImageBitmap;
  });
  const models=await loadCharacters(new Scene(),ids);
  t.after(()=>models.forEach(m=>m.dispose()));
  return models;
}
