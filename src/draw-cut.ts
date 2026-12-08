import * as THREE from 'three';
import type {Manifold,ManifoldToplevel} from 'manifold-3d';
import {fromSolid,toSolid} from './solid-patch';
import type {MeshData} from './solid-patch';
export type ViewCut={contour:number[][];projectionInverse:number[];cameraWorld:number[];objectWorld:number[]};
const cross=(a:number[],b:number[],c:number[])=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
export function cleanContour(input:number[][]){
  if(input.length<3||input.length>2048||!input.every(p=>p.length===2&&p.every(v=>Number.isFinite(v)&&Math.abs(v)<100)))throw new Error('Bitte eine Kontur mit 3 bis 2048 Punkten zeichnen.');
  const points=input.filter((p,i)=>!i||Math.hypot(p[0]-input[i-1][0],p[1]-input[i-1][1])>1e-8).map(p=>[...p]);
  if(points.length>1&&Math.hypot(points[0][0]-points.at(-1)![0],points[0][1]-points.at(-1)![1])<1e-8)points.pop();
  // Earcut may omit collinear vertices; remove them before building sidewalls.
  for(let i=0;i<points.length&&points.length>=3;){const n=points.length,a=points[(i+n-1)%n],b=points[i],c=points[(i+1)%n];
    if(Math.abs(cross(a,b,c))<1e-12&&(b[0]-a[0])*(b[0]-c[0])+(b[1]-a[1])*(b[1]-c[1])<=0){points.splice(i,1);i=0;}else i++;
  }
  if(points.length<3)throw new Error('Die Kontur hat keine Fläche. Bitte einen Bereich umschließen.');
  const on=(a:number[],b:number[],p:number[])=>Math.abs(cross(a,b,p))<1e-10&&p[0]>=Math.min(a[0],b[0])-1e-10&&p[0]<=Math.max(a[0],b[0])+1e-10&&p[1]>=Math.min(a[1],b[1])-1e-10&&p[1]<=Math.max(a[1],b[1])+1e-10;
  for(let i=0;i<points.length;i++)for(let j=i+1;j<points.length;j++){
    if(j===i+1||(i===0&&j===points.length-1))continue;
    const a=points[i],b=points[(i+1)%points.length],c=points[j],d=points[(j+1)%points.length];
    if((cross(a,b,c)*cross(a,b,d)<0&&cross(c,d,a)*cross(c,d,b)<0)||on(a,b,c)||on(a,b,d)||on(c,d,a)||on(c,d,b))throw new Error('Die Kontur überschneidet oder berührt sich selbst. Bitte eine einfache geschlossene Kontur zeichnen.');
  }
  const area=points.reduce((sum,p,i)=>sum+p[0]*points[(i+1)%points.length][1]-points[(i+1)%points.length][0]*p[1],0)/2;
  if(Math.abs(area)<1e-8)throw new Error('Die Kontur ist zu klein. Bitte einen größeren Bereich markieren.');
  if(area<0)points.reverse();return points;
}
export function makeViewCutter(data:MeshData,view:ViewCut):MeshData{
  const points=cleanContour(view.contour);
  for(const a of [view.projectionInverse,view.cameraWorld,view.objectWorld])if(a.length!==16||!a.every(Number.isFinite))throw new Error('Ungültige Schnittansicht.');
  const world=new THREE.Matrix4().fromArray(view.objectWorld),camera=new THREE.Matrix4().fromArray(view.cameraWorld),projectionInverse=new THREE.Matrix4().fromArray(view.projectionInverse);
  if(Math.abs(world.determinant())<1e-12||Math.abs(camera.determinant())<1e-12)throw new Error('Ungültige Objekttransformation.');
  const bounds=new THREE.Box3();for(let i=0;i<data.positions.length;i+=3)bounds.expandByPoint(new THREE.Vector3(data.positions[i],data.positions[i+1],data.positions[i+2]));
  const toCamera=camera.clone().invert().multiply(world);let near=Infinity,far=-Infinity;
  for(let i=0;i<8;i++){const p=new THREE.Vector3(i&1?bounds.max.x:bounds.min.x,i&2?bounds.max.y:bounds.min.y,i&4?bounds.max.z:bounds.min.z).applyMatrix4(toCamera);near=Math.min(near,-p.z);far=Math.max(far,-p.z);}
  if(near<=1e-6||!Number.isFinite(far))throw new Error('Bitte herauszoomen: Der ganze Körper muss vor der Kamera liegen.');
  const padding=Math.max((far-near)*.05,.01);near=Math.max(near*.5,near-padding);far+=padding;
  const toLocal=world.clone().invert().multiply(camera),positions:number[]=[],indices:number[]=[],n=points.length;
  for(const depth of [near,far])for(const point of points){
    const a=new THREE.Vector3(point[0],point[1],-1).applyMatrix4(projectionInverse),b=new THREE.Vector3(point[0],point[1],1).applyMatrix4(projectionInverse),direction=b.clone().sub(a);
    if(Math.abs(direction.z)<1e-12)throw new Error('Blickrichtung ist nicht eindeutig.');
    positions.push(...a.addScaledVector(direction,(-depth-a.z)/direction.z).applyMatrix4(toLocal).toArray());
  }
  const faces=THREE.ShapeUtils.triangulateShape(points.map(p=>new THREE.Vector2(...p as [number,number])),[]);
  if(faces.length!==n-2)throw new Error('Die Kontur konnte nicht vollständig gefüllt werden. Bitte neu zeichnen.');
  for(const triangle of faces){let [a,b,c]=triangle;if(cross(points[a],points[b],points[c])<0)[b,c]=[c,b];indices.push(a,b,c,a+n,c+n,b+n);}
  for(let i=0;i<n;i++){const j=(i+1)%n;indices.push(i,i+n,j+n,i,j+n,j);}
  return {positions,indices};
}
export function subtractViewCut(lib:ManifoldToplevel,base:Manifold,baseData:MeshData,view:ViewCut){
  let cutter:Manifold|undefined,result:Manifold|undefined;
  try{
    cutter=toSolid(lib,makeViewCutter(baseData,view));
    if(cutter.status()!=='NoError')throw new Error('Die Kontur ergibt keinen gültigen Schneidkörper.');
    result=base.subtract(cutter);
    if(result.status()!=='NoError')throw new Error('Ausschnitt konnte nicht als geschlossener Körper berechnet werden.');
    if(result.isEmpty())throw new Error('Die Markierung würde das gesamte Objekt entfernen. Bitte einen kleineren Bereich markieren.');
    const removed=base.volume()-result.volume();
    if(removed<=Math.max(1e-8,base.volume()*1e-9))throw new Error('Die Kontur trifft kein Material. Bitte einen Bereich auf dem Objekt markieren.');
    const geometryData=fromSolid(result),bounds=new THREE.Box3();
    for(let i=0;i<geometryData.positions.length;i+=3)bounds.expandByPoint(new THREE.Vector3(...geometryData.positions.slice(i,i+3) as [number,number,number]));
    return {geometryData,dimensions:bounds.getSize(new THREE.Vector3()).toArray(),volumeRemoved:removed*Math.abs(new THREE.Matrix4().fromArray(view.objectWorld).determinant())};
  }finally{cutter?.delete();result?.delete();}
}
