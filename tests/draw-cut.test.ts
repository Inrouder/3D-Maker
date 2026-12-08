import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import Module from 'manifold-3d';
import {makeViewCutter,subtractViewCut,cleanContour} from '../src/draw-cut.ts';
import type {ViewCut} from '../src/draw-cut.ts';
import {prepareVolume,toSolid} from '../src/solid-patch.ts';
const libPromise=Module().then(lib=>{lib.setup();return lib;});
function fixture(){const g=new THREE.BoxGeometry(10,10,10),data=prepareVolume({positions:Array.from(g.getAttribute('position').array),indices:Array.from(g.index!.array)}).geometryData;g.dispose();return data;}
function view(contour:number[][],objectWorld=new THREE.Matrix4(),perspective=false):ViewCut{
  const camera=perspective?new THREE.PerspectiveCamera(45,1,.1,1000):new THREE.OrthographicCamera(-10,10,10,-10,.1,1000);camera.position.set(0,0,50);camera.lookAt(0,0,0);camera.updateMatrixWorld();return {contour,objectWorld:objectWorld.toArray(),projectionInverse:camera.projectionMatrixInverse.toArray(),cameraWorld:camera.matrixWorld.toArray()};
}
test('triangle cuts entirely through the solid and produces closed caps',async()=>{
  const lib=await libPromise,data=fixture(),base=toSolid(lib,data),before=JSON.stringify(data);
  try{const result=subtractViewCut(lib,base,data,view([[-.2,-.2],[.2,-.2],[0,.2]])),solid=toSolid(lib,result.geometryData);
    try{assert.equal(solid.status(),'NoError');assert.ok(Math.abs(result.volumeRemoved-80)<1e-4);assert.ok(Math.abs(solid.volume()-920)<1e-4);assert.equal(solid.genus(),1);
      const probe=lib.Manifold.cube([.1,.1,30],true),hit=solid.intersect(probe);try{assert.ok(hit.isEmpty());}finally{hit.delete();probe.delete();}
    }finally{solid.delete();}assert.equal(JSON.stringify(data),before);
  }finally{base.delete();}
});
test('corner cuts accept contour points outside the model',async()=>{
  const lib=await libPromise,data=fixture(),base=toSolid(lib,data);
  try{const result=subtractViewCut(lib,base,data,view([[.3,.3],[.8,.3],[.8,.8],[.3,.8]])),solid=toSolid(lib,result.geometryData);try{assert.equal(solid.status(),'NoError');assert.equal(solid.genus(),0);assert.ok(Math.abs(result.volumeRemoved-40)<1e-4);}finally{solid.delete();}}finally{base.delete();}
});
test('concave polygons and collinear pen samples preserve their contour',async()=>{
  const lib=await libPromise,data=fixture(),base=toSolid(lib,data);
  try{const result=subtractViewCut(lib,base,data,view([[-.4,-.4],[0,-.4],[.4,-.4],[.4,0],[0,0],[0,.4],[-.4,.4],[-.4,-.4]]));assert.ok(Math.abs(result.volumeRemoved-480)<1e-3);}finally{base.delete();}
});
test('perspective cuts honor object rotation, nonuniform scaling and world volume',async()=>{
  const lib=await libPromise,data=fixture(),base=toSolid(lib,data),matrix=new THREE.Matrix4().compose(new THREE.Vector3(1,-2,0),new THREE.Quaternion().setFromEuler(new THREE.Euler(.3,.4,.7)),new THREE.Vector3(2,.8,1.3));
  try{const result=subtractViewCut(lib,base,data,view([[-.12,-.12],[.12,-.12],[0,.12]],matrix,true)),solid=toSolid(lib,result.geometryData);try{assert.equal(solid.status(),'NoError');assert.ok(result.volumeRemoved>0);assert.ok(Math.abs((base.volume()-solid.volume())*matrix.determinant()-result.volumeRemoved)<1e-5);assert.equal(solid.genus(),1);}finally{solid.delete();}}finally{base.delete();}
});
test('empty hits, entire-object deletion and crossing contours are rejected',async()=>{
  const lib=await libPromise,data=fixture(),base=toSolid(lib,data);
  try{assert.throws(()=>subtractViewCut(lib,base,data,view([[.7,.7],[.9,.7],[.8,.9]])),/kein Material/);assert.throws(()=>subtractViewCut(lib,base,data,view([[-.9,-.9],[.9,-.9],[.9,.9],[-.9,.9]])),/gesamte Objekt/);assert.throws(()=>cleanContour([[-1,-1],[1,1],[-1,1],[1,-1]]),/selbst/);assert.throws(()=>cleanContour([[0,0],[.1,0],[.2,0]]),/keine Fläche/);}finally{base.delete();}
});
test('camera inside the object is rejected and a cut can leave multiple closed pieces',async()=>{
  const lib=await libPromise,data=fixture(),base=toSolid(lib,data);
  try{const spec=view([[-.1,-.8],[.1,-.8],[.1,.8],[-.1,.8]]),result=subtractViewCut(lib,base,data,spec),solid=toSolid(lib,result.geometryData),pieces=solid.decompose();try{assert.equal(solid.status(),'NoError');assert.equal(pieces.length,2);}finally{pieces.forEach(p=>p.delete());solid.delete();}
    spec.cameraWorld=new THREE.Matrix4().toArray();assert.throws(()=>makeViewCutter(data,spec),/herauszoomen/);
  }finally{base.delete();}
});
