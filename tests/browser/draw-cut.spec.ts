import {test,expect} from '@playwright/test';
import * as THREE from 'three';
import Module from 'manifold-3d';
import {prepareVolume,toSolid} from '../../src/solid-patch';
test.use({viewport:{width:1440,height:900}});
const libPromise=Module().then(lib=>{lib.setup();return lib;});
async function save(page:any){const pending=page.waitForEvent('download');await page.getByRole('button',{name:'Speichern',exact:true}).click();const stream=await(await pending).createReadStream(),chunks:Buffer[]=[];for await(const chunk of stream)chunks.push(chunk);return JSON.parse(Buffer.concat(chunks).toString());}
async function open(page:any){await page.goto('/');await page.locator('.object-row').first().click();await page.getByRole('button',{name:'Ausschnitt zeichnen',exact:true}).click();await expect(page.locator('.draw-cut-tool [role=status]')).toContainText('Bereit.',{timeout:60000});}
async function points(page:any,ndc:number[][],free=false){
  await page.getByRole('button',{name:free?'Freihand':'Punkte setzen',exact:true}).click();await page.getByRole('button',{name:'Werkzeug einklappen',exact:true}).click();
  const rect=(await page.locator('canvas').boundingBox())!,screen=ndc.map(p=>[rect.x+(p[0]+1)*rect.width/2,rect.y+(1-p[1])*rect.height/2]);
  if(free){await page.mouse.move(...screen[0]);await page.mouse.down();for(const p of [...screen.slice(1),screen[0]])await page.mouse.move(...p,{steps:10});await page.mouse.up();}
  else{for(const p of screen)await page.mouse.click(...p);await page.keyboard.press('Enter');}
  await page.getByRole('button',{name:'Werkzeug ausklappen',exact:true}).click();
}
const triangle=[[-.04,-.04],[.04,-.04],[0,.04]];
test('polygon preview cuts a triangle through the body; apply, undo, redo and saved reload preserve geometry',async({page})=>{
  await open(page);await points(page,triangle);await expect(page.locator('.draw-cut-tool [role=status]')).toContainText('Vorschau:',{timeout:60000});
  const original=await save(page);expect(original.objects[0].type).toBe('box');
  await page.screenshot({path:'test-results/drawn-triangle-preview.png'});await page.getByRole('button',{name:'Ausschnitt übernehmen',exact:true}).click();await expect(page.locator('.draw-cut-tool')).toHaveCount(0);
  const changed=await save(page),lib=await libPromise,solid=toSolid(lib,changed.objects[0].geometryData);let volume:number;
  try{expect(solid.status()).toBe('NoError');expect(solid.genus()).toBe(1);volume=solid.volume();expect(volume).toBeLessThan(40*40*12);}finally{solid.delete();}
  await page.keyboard.press('Control+z');expect((await save(page)).objects[0].type).toBe('box');await page.keyboard.press('Control+y');expect((await save(page)).objects[0].geometryData).toEqual(changed.objects[0].geometryData);
  await page.locator('input[type=file]').first().setInputFiles({name:'cut.3dmaker',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(changed))});const loaded=await save(page),verified=toSolid(lib,loaded.objects[0].geometryData);try{expect(verified.volume()).toBeCloseTo(volume!,5);}finally{verified.delete();}
});
test('freehand can cut an edge with part of the contour outside the model and cancel restores the original',async({page})=>{
  await open(page);await points(page,[[.02,-.6],[.6,-.6],[.6,.6],[.02,.6]],true);await expect(page.locator('.draw-cut-tool [role=status]')).toContainText('Vorschau:',{timeout:60000});
  await page.getByRole('button',{name:'Abbrechen',exact:true}).click();await expect(page.locator('.draw-cut-tool')).toHaveCount(0);expect((await save(page)).objects[0].type).toBe('box');
  await page.locator('.object-row').click();await page.getByRole('button',{name:'Ausschnitt zeichnen',exact:true}).click();await expect(page.locator('.draw-cut-tool [role=status]')).toContainText('Bereit.',{timeout:60000});await points(page,[[.02,-.6],[.6,-.6],[.6,.6],[.02,.6]],true);await expect(page.locator('.draw-cut-tool [role=status]')).toContainText('Vorschau:',{timeout:60000});await page.getByRole('button',{name:'Ausschnitt übernehmen',exact:true}).click();
  const lib=await libPromise,project=await save(page),solid=toSolid(lib,project.objects[0].geometryData);try{expect(solid.status()).toBe('NoError');expect(solid.volume()).toBeLessThan(40*40*12);expect(solid.genus()).toBe(0);}finally{solid.delete();}
});
test('invalid contour remains an error and does not change the object; a new contour recovers',async({page})=>{
  await open(page);await points(page,[[-.04,-.04],[.04,.04],[-.04,.04],[.04,-.04]]);await expect(page.locator('.draw-cut-tool [role=status]')).toContainText('selbst');await expect(page.getByRole('button',{name:'Ausschnitt übernehmen',exact:true})).toBeDisabled();
  await points(page,triangle);await expect(page.locator('.draw-cut-tool [role=status]')).toContainText('Vorschau:',{timeout:60000});await page.keyboard.press('Escape');expect((await save(page)).objects[0].type).toBe('box');
});
test('only the selected object is modified and rotation/nonuniform scale remain intact',async({page})=>{
  await page.goto('/');const object={id:'a',name:'A',type:'box',position:[0,0,0],rotation:[20,15,40],scale:[1.2,.8,2],dimensions:[40,40,12],color:'#43b6a8'};
  await page.locator('input[type=file]').first().setInputFiles({name:'selection.3dmaker',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({format:'3dmaker-project',version:2,objects:[object,{...object,id:'b',name:'B',position:[60,0,0]}]}))});await page.locator('.object-row').first().click();await page.getByRole('button',{name:'Ausschnitt zeichnen',exact:true}).click();await expect(page.locator('.draw-cut-tool [role=status]')).toContainText('Bereit.',{timeout:60000});await points(page,triangle);await expect(page.locator('.draw-cut-tool [role=status]')).toContainText('Vorschau:',{timeout:60000});await page.getByRole('button',{name:'Ausschnitt übernehmen',exact:true}).click();
  const data=await save(page);expect(data.objects[0].rotation).toEqual(object.rotation);expect(data.objects[0].scale).toEqual(object.scale);expect(data.objects[1]).toEqual({...object,id:'b',name:'B',position:[60,0,0]});const lib=await libPromise,solid=toSolid(lib,prepareVolume(data.objects[0].geometryData).geometryData);try{expect(solid.status()).toBe('NoError');expect(solid.genus()).toBe(1);}finally{solid.delete();}
});
test('preparation failures stay visible and disable drawing until the model is repaired',async({page})=>{
  const g=new THREE.CylinderGeometry(15,15,30,24,1,true),geometryData={positions:Array.from(g.getAttribute('position').array),indices:Array.from(g.index!.array)};g.dispose();
  await page.goto('/');await page.locator('input[type=file]').first().setInputFiles({name:'open.3dmaker',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({format:'3dmaker-project',version:2,objects:[{id:'open',name:'Open',type:'custom',position:[0,0,0],rotation:[0,0,0],scale:[1,1,1],dimensions:[30,30,30],color:'#43b6a8',geometryData}]}))});await page.locator('.object-row').click();await page.getByRole('button',{name:'Ausschnitt zeichnen',exact:true}).click();
  await expect(page.locator('.draw-cut-tool [role=status]')).toContainText('offene Kontur',{timeout:60000});await expect(page.getByRole('button',{name:'Punkte setzen',exact:true})).toBeDisabled();await expect(page.getByRole('button',{name:'Modell erneut vorbereiten',exact:true})).toBeEnabled();await page.mouse.click(600,400);await expect(page.locator('.draw-cut-tool [role=status]')).toContainText('offene Kontur');await expect(page.getByRole('button',{name:'Ausschnitt übernehmen',exact:true})).toBeDisabled();await page.keyboard.press('Escape');expect((await save(page)).objects[0].geometryData).toEqual(geometryData);
});
test('resizing invalidates an unfinished contour and editing a source invalidates the preview',async({page})=>{
  await open(page);await page.getByRole('button',{name:'Punkte setzen',exact:true}).click();await page.mouse.click(600,400);await page.setViewportSize({width:1400,height:850});await expect(page.locator('.draw-cut-tool [role=status]')).toContainText('Ansicht geändert');await expect(page.getByRole('button',{name:'Kontur schließen',exact:true})).toBeDisabled();
  await points(page,triangle);await expect(page.locator('.draw-cut-tool [role=status]')).toContainText('Vorschau:',{timeout:60000});const rotation=page.locator('.vector-fields').nth(1).locator('input').first();await rotation.fill('20');await rotation.press('Enter');await expect(page.locator('.draw-cut-tool [role=status]')).toContainText('Bereit.',{timeout:60000});await expect(page.getByRole('button',{name:'Ausschnitt übernehmen',exact:true})).toBeDisabled();await page.keyboard.press('Escape');expect((await save(page)).objects[0].type).toBe('box');
});
