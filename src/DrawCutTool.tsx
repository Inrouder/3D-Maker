import {useEffect,useRef,useState} from 'react';
import * as THREE from 'three';
import type {OrbitControls} from 'three/examples/jsm/controls/OrbitControls.js';
import type {ModelObject} from './model';
import {geometryFor} from './model';
import type {MeshData} from './solid-patch';
import type {ViewCut} from './draw-cut';
type Point=[number,number];
type Props={object:ModelObject;scene:THREE.Scene;camera:THREE.Camera;mesh:THREE.Mesh;controls:OrbitControls;onClose:()=>void;onApply:(data:MeshData,dimensions:number[])=>void};
export default function DrawCutTool({object,scene,camera,mesh,controls,onClose,onApply}:Props){
  const [ready,setReady]=useState(false),[working,setWorking]=useState(true),[error,setError]=useState(false),[attempt,setAttempt]=useState(0),[allowRepair,setAllowRepair]=useState(true),[mode,setMode]=useState<'free'|'points'>('free'),[collapsed,setCollapsed]=useState(false),[draft,setDraft]=useState<Point[]>([]),[message,setMessage]=useState('Modell wird vorbereitet …');
  const [preview,setPreview]=useState<{positions:Float32Array;indices:Uint32Array}|null>(null);
  const workerRef=useRef<Worker|null>(null),requestRef=useRef(0),draftRef=useRef<Point[]>([]),viewRef=useRef<Omit<ViewCut,'contour'>|null>(null),stateRef=useRef({ready,working});stateRef.current={ready,working};
  const applyRef=useRef(onApply);applyRef.current=onApply;
  const clear=()=>{draftRef.current=[];viewRef.current=null;setDraft([]);setPreview(null);requestRef.current++;};
  useEffect(()=>{
    clear();setReady(false);setWorking(true);setError(false);setMessage('Modell wird vorbereitet …');
    let active=true;
    const worker=new Worker(new URL('./draw-cut.worker.ts',import.meta.url),{type:'module'});workerRef.current=worker;
    worker.onmessage=event=>{
      if(!active)return;const data=event.data;if(data.id!==undefined&&data.id!==requestRef.current)return;
      if(data.kind==='ready'){setReady(true);setWorking(false);setMessage(`Bereit. Kontur zeichnen. Lokale Bereinigung: ${data.removedFaces} Flächen, ${data.repairCaps} Fehlstellen, ${data.stitchedEdges} Kanten.`);}
      if(data.kind==='preview'){setPreview({positions:data.positions,indices:data.indices});setWorking(false);setMessage(`Vorschau: ${data.volumeRemoved.toFixed(2)} mm³ werden entfernt. Angezeigt wird der Restkörper. Zum Prüfen rechts ziehen.`);}
      if(data.kind==='apply')applyRef.current(data.geometryData,data.dimensions);
      if(data.kind==='error'){setWorking(false);setPreview(null);setMessage(data.message);if(data.action==='init'){setReady(false);setError(true);}}
    };
    worker.onerror=()=>{if(!active)return;setReady(false);setWorking(false);setError(true);setPreview(null);setMessage('Ausschnitt-Worker konnte nicht ausgeführt werden. Bitte erneut vorbereiten.');};
    const geometry=geometryFor(object);worker.postMessage({action:'init',data:{positions:Array.from(geometry.getAttribute('position').array),indices:geometry.index?Array.from(geometry.index.array):null},allowRepair});geometry.dispose();
    return()=>{active=false;worker.terminate();if(workerRef.current===worker)workerRef.current=null;};
  },[object,allowRepair,attempt]);
  useEffect(()=>{
    if(!preview)return;
    const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.BufferAttribute(preview.positions,3));geometry.setIndex(new THREE.BufferAttribute(preview.indices,1));geometry.computeVertexNormals();
    const material=new THREE.MeshStandardMaterial({color:object.color,roughness:.65,metalness:.05}),result=new THREE.Mesh(geometry,material);
    mesh.updateWorldMatrix(true,false);result.matrix.copy(mesh.matrixWorld);result.matrixAutoUpdate=false;
    const visible=mesh.visible;mesh.visible=false;scene.add(result);
    return()=>{mesh.visible=visible;scene.remove(result);geometry.dispose();material.dispose();};
  },[preview,scene,mesh,object]);
  const calculate=()=>{
    if(!stateRef.current.ready||stateRef.current.working)return;
    if(draftRef.current.length<3||!viewRef.current){setMessage('Bitte mindestens drei Punkte setzen oder eine Fläche umkreisen.');return;}
    stateRef.current.working=true;setWorking(true);setPreview(null);setMessage('Ausschnitt durch den Körper wird berechnet …');
    const rect=controls.domElement!.getBoundingClientRect(),contour=draftRef.current.map(p=>[p[0]/rect.width*2-1,1-p[1]/rect.height*2]);
    workerRef.current?.postMessage({action:'preview',id:++requestRef.current,view:{...viewRef.current,contour}});
    draftRef.current=[];setDraft([]);
  };
  const calculateRef=useRef(calculate);calculateRef.current=calculate;
  useEffect(()=>{
    const canvas=controls.domElement!,right=controls.mouseButtons.RIGHT,tabIndex=canvas.getAttribute('tabindex');canvas.tabIndex=0;controls.mouseButtons.RIGHT=THREE.MOUSE.ROTATE;
    let pointer:number|null=null,free:Point[]|null=null;
    const local=(event:PointerEvent):Point=>{const r=canvas.getBoundingClientRect();return [event.clientX-r.left,event.clientY-r.top];};
    const snapshot=()=>{camera.updateMatrixWorld();mesh.updateWorldMatrix(true,false);viewRef.current={projectionInverse:(camera as THREE.PerspectiveCamera).projectionMatrixInverse.toArray(),cameraWorld:camera.matrixWorld.toArray(),objectWorld:mesh.matrixWorld.toArray()};};
    const down=(event:PointerEvent)=>{
      if(event.button!==0)return;event.preventDefault();event.stopImmediatePropagation();
      if(!stateRef.current.ready||stateRef.current.working)return;
      canvas.focus({preventScroll:true});pointer=event.pointerId;canvas.setPointerCapture(pointer);controls.enabled=false;const damping=controls.enableDamping;controls.enableDamping=false;controls.update();controls.enableDamping=damping;setPreview(null);
      const p=local(event);
      if(mode==='free'){snapshot();free=[p];draftRef.current=free;setDraft([...free]);}
      else{
        if(!draftRef.current.length)snapshot();
        const first=draftRef.current[0];
        if(first&&draftRef.current.length>=3&&Math.hypot(first[0]-p[0],first[1]-p[1])<10){calculateRef.current();return;}
        draftRef.current=[...draftRef.current,p];setDraft([...draftRef.current]);setMessage(`${draftRef.current.length} Punkte. Kontur schließen oder Enter drücken.`);
      }
    };
    const move=(event:PointerEvent)=>{
      if(pointer!==event.pointerId||!free)return;event.preventDefault();event.stopImmediatePropagation();const p=local(event),last=free.at(-1)!;
      if(free.length>=2048){free=null;draftRef.current=[];setDraft([]);setMessage('Kontur zu lang. Bitte kürzer zeichnen oder Punkte setzen.');return;}
      if(Math.hypot(p[0]-last[0],p[1]-last[1])>=2){free.push(p);draftRef.current=free;setDraft([...free]);}
    };
    const finish=(event:PointerEvent)=>{
      if(pointer!==event.pointerId)return;event.preventDefault();event.stopImmediatePropagation();pointer=null;controls.enabled=true;if(canvas.hasPointerCapture(event.pointerId))canvas.releasePointerCapture(event.pointerId);
      if(event.type==='pointercancel'){free=null;draftRef.current=[];setDraft([]);return;}
      if(free){free=null;calculateRef.current();}
    };
    const changed=()=>{if(pointer===null&&draftRef.current.length){draftRef.current=[];viewRef.current=null;setDraft([]);setMessage('Ansicht geändert. Bitte die Kontur in dieser Ansicht neu zeichnen.');}};
    const resized=()=>{if(pointer!==null&&canvas.hasPointerCapture(pointer))canvas.releasePointerCapture(pointer);pointer=null;free=null;controls.enabled=true;changed();};
    const key=(event:KeyboardEvent)=>{if((event.target as HTMLElement)?.closest('input,textarea,select,button'))return;if(event.key==='Enter'){event.preventDefault();calculateRef.current();}if(event.key==='Backspace'&&draftRef.current.length){event.preventDefault();draftRef.current=draftRef.current.slice(0,-1);setDraft([...draftRef.current]);}};
    canvas.addEventListener('pointerdown',down,true);window.addEventListener('pointermove',move,true);window.addEventListener('pointerup',finish,true);window.addEventListener('pointercancel',finish,true);window.addEventListener('keydown',key);controls.addEventListener('change',changed);window.addEventListener('resize',resized);
    return()=>{canvas.removeEventListener('pointerdown',down,true);window.removeEventListener('pointermove',move,true);window.removeEventListener('pointerup',finish,true);window.removeEventListener('pointercancel',finish,true);window.removeEventListener('keydown',key);controls.removeEventListener('change',changed);window.removeEventListener('resize',resized);controls.enabled=true;controls.mouseButtons.RIGHT=right;if(tabIndex===null)canvas.removeAttribute('tabindex');else canvas.setAttribute('tabindex',tabIndex);if(pointer!==null&&canvas.hasPointerCapture(pointer))canvas.releasePointerCapture(pointer);};
  },[camera,mesh,controls,mode,object,attempt,allowRepair]);
  return <><section className="hole-tool draw-cut-tool" aria-label="Gezeichneten Ausschnitt erstellen"><header><strong>Ausschnitt zeichnen</strong><button aria-label={collapsed?'Werkzeug ausklappen':'Werkzeug einklappen'} onClick={()=>setCollapsed(v=>!v)}>{collapsed?'+':'−'}</button><button aria-label="Zeichenwerkzeug schließen" onClick={onClose}>×</button></header><div hidden={collapsed}>
    <p role="status">{message}</p><p>Durch das ausgewählte Objekt, entlang der Blickrichtung beim Zeichnen. Für Ecken darf die Kontur außerhalb des Körpers liegen. Die Endpunkte werden verbunden.</p>
    <div className="hole-mode-buttons"><button aria-pressed={mode==='free'} disabled={working||!ready} onClick={()=>{clear();setMode('free');setMessage('Mit links eine Fläche umkreisen. Loslassen berechnet die Vorschau.');}}>Freihand</button><button aria-pressed={mode==='points'} disabled={working||!ready} onClick={()=>{clear();setMode('points');setMessage('Eckpunkte mit links setzen. Zum Schließen den Startpunkt, Enter oder Kontur schließen wählen.');}}>Punkte setzen</button></div>
    <p>Rechts ziehen: Drehen · Rad: Zoom · Esc: Abbrechen. Nach der Vorschau kannst du den Restkörper von allen Seiten prüfen.</p>
    <label className="solid-repair"><input type="checkbox" checked={allowRepair} disabled={working} onChange={e=>setAllowRepair(e.target.checked)}/> Kleine Meshfehler lokal bereinigen</label>
    {error&&<button disabled={working} onClick={()=>setAttempt(v=>v+1)}>Modell erneut vorbereiten</button>}
    <button disabled={!ready||working||draft.length<3} onClick={calculate}>Kontur schließen</button><button disabled={working||!ready} onClick={()=>{clear();setMessage('Neue Kontur zeichnen. Das Original bleibt bis zum Übernehmen erhalten.');}}>Neu zeichnen</button>
    <button className="primary" disabled={working||!preview} onClick={()=>{setWorking(true);workerRef.current?.postMessage({action:'apply',id:requestRef.current});}}>Ausschnitt übernehmen</button><button onClick={onClose}>Abbrechen</button>
  </div></section>{draft.length>0&&<svg className="hole-lasso draw-cut-lasso"><polyline points={draft.map(p=>p.join(',')).join(' ')}/>{draft.length>=3&&<line x1={draft.at(-1)![0]} y1={draft.at(-1)![1]} x2={draft[0][0]} y2={draft[0][1]} strokeDasharray="5 5"/>}{mode==='points'&&draft.map((p,i)=><circle key={i} cx={p[0]} cy={p[1]} r="4"/>)}</svg>}</>;
}
