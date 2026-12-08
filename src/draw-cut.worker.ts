import Module from 'manifold-3d';
import type {Manifold,ManifoldToplevel} from 'manifold-3d';
import wasmUrl from 'manifold-3d/manifold.wasm?url&inline';
import {prepareVolume,toSolid} from './solid-patch';
import {subtractViewCut} from './draw-cut';
let lib:ManifoldToplevel,base:Manifold|undefined,data:ReturnType<typeof prepareVolume>['geometryData'],result:ReturnType<typeof subtractViewCut>|undefined;
self.onmessage=async event=>{
  const {action,id}=event.data;
  try{
    if(action==='init'){
      lib=await Module({locateFile:()=>wasmUrl});lib.setup();
      const prepared=prepareVolume(event.data.data,event.data.allowRepair);data=prepared.geometryData;
      base?.delete();base=toSolid(lib,data);
      if(base.status()!=='NoError'||base.isEmpty()||base.volume()<=0)throw new Error('Das Modell ist kein geschlossenes Volumen. Bitte Mesh reparieren oder offene Ränder schließen.');
      self.postMessage({kind:'ready',removedFaces:prepared.removedFaces,repairCaps:prepared.repairCaps,stitchedEdges:prepared.stitchedEdges});
    }else if(action==='preview'){
      result=undefined;if(!base)throw new Error('Modell ist noch nicht vorbereitet.');
      result=subtractViewCut(lib,base,data,event.data.view);
      const positions=Float32Array.from(result.geometryData.positions),indices=Uint32Array.from(result.geometryData.indices!);
      self.postMessage({kind:'preview',id,positions,indices,volumeRemoved:result.volumeRemoved},{transfer:[positions.buffer,indices.buffer]});
    }else if(action==='apply'){
      if(!result)throw new Error('Bitte zuerst eine gültige Vorschau berechnen.');
      self.postMessage({kind:'apply',id,...result});
    }
  }catch(error){self.postMessage({kind:'error',action,id,message:error instanceof Error?error.message:'Ausschnitt fehlgeschlagen.'});}
};
