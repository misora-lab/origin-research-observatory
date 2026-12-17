import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {EffectComposer} from 'three/addons/postprocessing/EffectComposer.js';
import {RenderPass} from 'three/addons/postprocessing/RenderPass.js';
import {UnrealBloomPass} from 'three/addons/postprocessing/UnrealBloomPass.js';
import {OutputPass} from 'three/addons/postprocessing/OutputPass.js';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';
import {LIVE_BASE,fetchCSV,mergeLive} from './live.js?v=20261218d';

const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
const WORLDS={
  city:{name:'Living City',tag:'研究が積み上がるほど、都市が育つ'},
  origin:{name:'The Origin',tag:'知識がつながり、ひとつの体系になる'},
  core:{name:'Research Core',tag:'研究全体を、計器で観測する'}
};
const ORDER=['R001','R002','R061','R125','R003','R004'];
const TRUNK_NAME={C:'コスト',P:'単価',F:'枠',A:'認知',S:'選択',R:'継続',X:'横断知識'};
let D=null,T=null,days=[],di=0,world='city',S=null,sel=null,view='all',playT=null,shown={};
try{const w=localStorage.getItem('origin.world');if(WORLDS[w])world=w}catch(e){}

/* ---------- helpers ---------- */
const dot=d=>d.replaceAll('-','.');
const md=d=>Number(d.slice(5,7))+'/'+Number(d.slice(8));
function span(a,b){const r=[];const d=new Date(a+'T00:00:00Z'),e=new Date(b+'T00:00:00Z');while(d<=e&&r.length<4000){r.push(d.toISOString().slice(0,10));d.setUTCDate(d.getUTCDate()+1)}return r}
function hash(s){let h=2166136261;for(const c of String(s)){h^=c.charCodeAt(0);h=Math.imul(h,16777619)}return h>>>0}
function rng(seed){let a=seed>>>0;return()=>{a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
const ease=x=>1-Math.pow(1-Math.max(0,Math.min(1,x)),3);
const isDone=t=>t.status==='完了';
const stepState=s=>/^完了/.test(s)?'c':/進行|条件|仮/.test(s)?'p':'h';

/* ---------- state at a date ---------- */
function stateAt(date){
  const ev=D.events.filter(e=>e.date<=date);
  const cur=date>=D.snapshot;
  const ids=ORDER.filter(id=>ev.some(e=>e.id===id));
  const themes=ids.map(id=>{
    const t=D.themes.find(x=>x.id===id)||{id,name:id,short:id,totalStages:9};
    const last=ev.filter(e=>e.id===id).at(-1);
    const total=t.totalStages||9, reach=Math.min(total,last?.reach||0);
    return {...t,reach,total,status:cur?t.status:(last?.status||'進行中'),p:reach/total,lastTitle:last?.title||''};
  });
  const nodes=D.nodes.filter(n=>n.date<=date), obl=D.obl.filter(o=>o.date<=date);
  const docs=cur?themes.reduce((a,t)=>a+(t.docs||0),0):null, read=cur?themes.reduce((a,t)=>a+(t.read||0),0):null;
  const lit=new Set();
  themes.forEach(t=>{let id=t.knowledgeId;while(id&&T.by[id]){lit.add(id);id=T.by[id].parent}});
  if(themes.length)lit.add('ROOT');
  return {date,cur,themes,nodes,obl,docs,read,lit,hours:obl.reduce((a,o)=>a+o.hours,0),
    complete:themes.filter(isDone).length,reach:themes.reduce((a,t)=>a+t.reach,0),events:ev};
}

function prepTree(raw){
  const by={};raw.items.forEach(([id,parent,kind,name])=>by[id]={id,parent,kind,name,kids:[]});
  Object.values(by).forEach(n=>{if(n.parent&&by[n.parent])by[n.parent].kids.push(n.id)});
  const leaves=Object.values(by).filter(n=>n.kind==='leaf').sort((a,b)=>a.id<b.id?-1:1);
  return {by,leaves,all:Object.values(by),source:raw.source};
}

/* ---------- renderer ---------- */
const host=$('#world');
let renderer,composer,bloom,rpass,envTex;const clock=new THREE.Clock();
const scenes={};
function initGL(){
  renderer=new THREE.WebGLRenderer({antialias:true,powerPreference:'high-performance'});
  renderer.setPixelRatio(Math.min(devicePixelRatio||1,1.75));
  renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.05;
  renderer.outputColorSpace=THREE.SRGBColorSpace;
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;
  host.appendChild(renderer.domElement);
  const pmrem=new THREE.PMREMGenerator(renderer);
  envTex=pmrem.fromScene(new RoomEnvironment(),.04).texture;
  composer=new EffectComposer(renderer);
  rpass=new RenderPass(new THREE.Scene(),new THREE.PerspectiveCamera());
  bloom=new UnrealBloomPass(new THREE.Vector2(512,512),.9,.55,.62);
  composer.addPass(rpass);composer.addPass(bloom);composer.addPass(new OutputPass());
  new ResizeObserver(fit).observe(host);
}
function fit(){if(!renderer)return;const w=host.clientWidth,h=host.clientHeight;if(!w||!h)return;renderer.setSize(w,h,false);composer.setSize(w,h);
  Object.values(scenes).forEach(s=>{s.cam.aspect=w/h;s.cam.fov=w<h?48:34;s.cam.updateProjectionMatrix()})}
function mkScene(bg,fog){
  const scene=new THREE.Scene();scene.background=new THREE.Color(bg);if(fog)scene.fog=new THREE.FogExp2(bg,fog);scene.environment=envTex;
  const cam=new THREE.PerspectiveCamera(34,1,.1,600);
  const ctl=new OrbitControls(cam,renderer.domElement);ctl.enableDamping=true;ctl.dampingFactor=.06;ctl.autoRotate=!reduce;ctl.autoRotateSpeed=.35;ctl.enablePan=false;ctl.enabled=false;
  return {scene,cam,ctl,dyn:new THREE.Group(),labels:[],tween:null,grow:[]};
}
function clearGroup(g){g.traverse(o=>{if(o.geometry)o.geometry.dispose();if(o.material)[].concat(o.material).forEach(m=>{m.map?.dispose();m.emissiveMap?.dispose();m.dispose()})});g.clear()}
const glowMat=(c,i=1)=>new THREE.MeshBasicMaterial({color:new THREE.Color(c).multiplyScalar(i),toneMapped:false});
function radialTex(inner,outer){const c=document.createElement('canvas');c.width=c.height=256;const g=c.getContext('2d');const gr=g.createRadialGradient(128,128,0,128,128,128);gr.addColorStop(0,inner);gr.addColorStop(1,outer);g.fillStyle=gr;g.fillRect(0,0,256,256);const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;return t}
const homeP=s=>{const k=host.clientWidth<host.clientHeight?1.75:1;return s.home[1].clone().add(s.home[0].clone().sub(s.home[1]).multiplyScalar(k))};
function flyTo(s,pos,target,dur=1.6){s.tween={p0:s.cam.position.clone(),t0:s.ctl.target.clone(),p1:pos,t1:target,start:clock.elapsedTime,dur:reduce?0.01:dur}}

/* ===== Living City ===== */
let CITY=null;
function layoutCity(){
  // 7 districts (trunks) around a central plaza; each minor branch is a block of leaf plots
  const P=1.25, GAP=1.5;
  const groups={};T.leaves.forEach(l=>{const k=l.id[0];(groups[k]=groups[k]||[]).push(l)});
  const dist={};
  Object.entries(groups).forEach(([k,ls])=>{
    const blocks={};ls.forEach(l=>(blocks[l.parent]=blocks[l.parent]||[]).push(l));
    const Wd=Math.max(8,Math.sqrt(ls.length*P*P*1.6)*1.15);
    let x=0,z=0,rowH=0;const plots=[],rects=[];
    Object.values(blocks).forEach(b=>{const cols=Math.min(4,b.length),rows=Math.ceil(b.length/cols),bw=cols*P,bh=rows*P;
      if(x>0&&x+bw>Wd){x=0;z+=rowH+GAP;rowH=0}
      b.forEach((l,i)=>plots.push({l,x:x+(i%cols)*P+P/2,z:z+Math.floor(i/cols)*P+P/2}));
      rects.push({x,z,w:bw,h:bh});x+=bw+GAP;rowH=Math.max(rowH,bh)});
    dist[k]={plots,w:Math.max(...rects.map(r=>r.x+r.w)),h:z+rowH};
  });
  const cell=Math.max(...Object.values(dist).map(d=>Math.max(d.w,d.h)))+5;
  const slots={C:[-1,-1],P:[0,-1],F:[1,-1],A:[-1,0],S:[1,0],R:[-1,1],X:[0,1]};
  const plots=[],rects=[];
  Object.entries(dist).forEach(([k,d])=>{const [gx,gz]=slots[k]||[1,1];const ox=gx*cell-d.w/2,oz=gz*cell-d.h/2;
    d.plots.forEach(p=>plots.push({...p,x:p.x+ox,z:p.z+oz,k}));
    rects.push({k,x:ox-1,z:oz-1,w:d.w+2,h:d.h+2});
  });
  return {plots,rects,cell,byLeaf:Object.fromEntries(plots.map(p=>[p.l.id,p]))};
}
function windowTex(floors,cols,seed,ratio){
  const c=document.createElement('canvas');c.width=64;c.height=Math.max(32,floors*32);const g=c.getContext('2d');
  g.fillStyle='#000';g.fillRect(0,0,c.width,c.height);const r=rng(seed);
  for(let f=0;f<floors;f++)for(let i=0;i<cols;i++){const on=r()<ratio;
    g.fillStyle=on?`rgba(255,${226+r()*20|0},${186+r()*30|0},${.75+r()*.25})`:'rgba(60,70,82,.35)';
    const w=64/cols;g.fillRect(i*w+w*.22,f*32+7,w*.56,18)}
  const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;return t;
}
function buildCity(){
  const s=mkScene(0x040506,.003);scenes.city=s;CITY=layoutCity();
  const {scene}=s;
  scene.add(new THREE.HemisphereLight(0x8d9aad,0x020203,.35));
  const moon=new THREE.DirectionalLight(0xd5deea,.9);moon.position.set(-40,70,30);moon.castShadow=true;
  moon.shadow.mapSize.set(2048,2048);const sc=moon.shadow.camera;sc.left=-70;sc.right=70;sc.top=70;sc.bottom=-70;sc.far=200;scene.add(moon);
  const ground=new THREE.Mesh(new THREE.PlaneGeometry(600,600),new THREE.MeshStandardMaterial({color:0x07080a,roughness:.42,metalness:.55,envMapIntensity:.4}));
  ground.rotation.x=-Math.PI/2;ground.receiveShadow=true;scene.add(ground);
  const slabM=new THREE.MeshStandardMaterial({color:0x101318,roughness:.45,metalness:.6,envMapIntensity:.6});
  const edgeM=new THREE.LineBasicMaterial({color:new THREE.Color(0x8fa3b8).multiplyScalar(.55),toneMapped:false});
  CITY.rects.forEach(r=>{const geo=new THREE.BoxGeometry(r.w,.12,r.h);const m=new THREE.Mesh(geo,slabM);m.position.set(r.x+r.w/2,.06,r.z+r.h/2);m.receiveShadow=true;scene.add(m);
    const e=new THREE.LineSegments(new THREE.EdgesGeometry(geo),edgeM);e.position.copy(m.position);scene.add(e)});
  const plotM=new THREE.MeshStandardMaterial({color:0x1e232b,roughness:.3,metalness:.7,envMapIntensity:.9,emissive:0x0b0e12});
  const im=new THREE.InstancedMesh(new THREE.BoxGeometry(1.02,.06,1.02),plotM,CITY.plots.length);
  im.receiveShadow=true;scene.add(im);s.plots=im;
  const plaza=new THREE.Mesh(new THREE.CylinderGeometry(4.2,4.2,.14,64),slabM);plaza.position.y=.07;scene.add(plaza);
  const ring=new THREE.Mesh(new THREE.TorusGeometry(4.2,.03,8,128),glowMat(0xbfcbd8,.9));ring.rotation.x=Math.PI/2;ring.position.y=.16;scene.add(ring);
  const haze=new THREE.Mesh(new THREE.PlaneGeometry(CITY.cell*3.6,CITY.cell*3.6),new THREE.MeshBasicMaterial({map:radialTex('rgba(120,135,155,.16)','rgba(0,0,0,0)'),transparent:true,depthWrite:false}));
  haze.rotation.x=-Math.PI/2;haze.position.y=.2;scene.add(haze);
  scene.add(s.dyn);
  const R=CITY.cell*2.6;s.cam.position.set(R*.5,R*1.25,R*.85);s.ctl.target.set(0,0,0);s.ctl.maxPolarAngle=1.25;s.ctl.minDistance=8;s.ctl.maxDistance=R*4;
  s.home=[s.cam.position.clone(),new THREE.Vector3()];
}
const R002_PLOT={x:2.7,z:2.7,l:{id:'K-R002'}};
const plotOf=t=>t.knowledgeId&&CITY.byLeaf[t.knowledgeId]||R002_PLOT;
function updateCity(){
  const s=scenes.city;clearGroup(s.dyn);s.labels=[];s.grow=[];s.cranes=[];const g=s.dyn;
  const FH=.62;
  const spireH=14;const spire=new THREE.Mesh(new THREE.BoxGeometry(.9,spireH,.9),new THREE.MeshPhysicalMaterial({color:0x10141a,metalness:.95,roughness:.12,envMapIntensity:1.4}));
  spire.position.y=spireH/2;spire.castShadow=true;g.add(spire);
  const tip=new THREE.Mesh(new THREE.SphereGeometry(.22,16,16),glowMat(0xfff3dc,4));tip.position.y=spireH+.5;g.add(tip);
  const beam=new THREE.PointLight(0xfff0d8,40,30,1.6);beam.position.y=spireH+.5;g.add(beam);
  s.labels.push({pos:new THREE.Vector3(0,spireH+1.6,0),html:'広告費0円で満席',cls:'goal'});
  const mtx=new THREE.Matrix4();CITY.plots.forEach((p,i)=>{const used=S.themes.some(t=>t.knowledgeId===p.l.id);mtx.makeTranslation(p.x,used?-1:.15,p.z);s.plots.setMatrixAt(i,mtx)});s.plots.instanceMatrix.needsUpdate=true;
  S.themes.forEach((t,i)=>{
    const p=plotOf(t);const b=new THREE.Group();b.position.set(p.x,.18,p.z);g.add(b);
    const floors=Math.max(1,t.reach),h=floors*FH,done=isDone(t);
    const ratio=done?.9:S.read!=null&&t.docs?Math.max(.25,t.read/t.docs):.45;
    const side=new THREE.MeshPhysicalMaterial({color:0x0b0e13,metalness:.85,roughness:.16,envMapIntensity:1.3,emissive:0xffffff,emissiveMap:windowTex(floors,4,hash(t.id),ratio),emissiveIntensity:done?1.5:1.1,clearcoat:.6});
    const topM=new THREE.MeshPhysicalMaterial({color:0x2a3038,metalness:.9,roughness:.25,envMapIntensity:1});
    const box=new THREE.BoxGeometry(.9,h,.9);
    const body=new THREE.Mesh(box,[side,side,topM,topM,side,side]);body.position.y=h/2;body.castShadow=true;body.receiveShadow=true;
    const tower=new THREE.Group();tower.add(body);
    const edges=new THREE.LineSegments(new THREE.EdgesGeometry(box),new THREE.LineBasicMaterial({color:done?0xe8eef4:0x6f7b88,transparent:true,opacity:done?.7:.45}));edges.position.y=h/2;tower.add(edges);
    b.add(tower);s.grow.push({o:tower,d:i*.12});
    let topY=h;
    if(done){const cap=new THREE.Mesh(new THREE.BoxGeometry(.5,.12,.5),glowMat(0xfff4e2,2.5));cap.position.y=h+.06;tower.add(cap);
      const pl=new THREE.PointLight(0xffefd6,14,9,1.8);pl.position.y=h+.5;b.add(pl);topY=h+.4}
    else{
      const amber=0xe0a45a;const sg=new THREE.Group();sg.position.y=h;
      const sb=new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(.9,FH,.9)),new THREE.LineBasicMaterial({color:new THREE.Color(amber).multiplyScalar(1.6),toneMapped:false}));sb.position.y=FH/2;sg.add(sb);
      const pts=[];for(let k=0;k<=3;k++){const v=-.45+k*.3;pts.push(v,0,-.45,v,FH,-.45, v,0,.45,v,FH,.45, -.45,0,v,-.45,FH,v, .45,0,v,.45,FH,v)}
      const xg=new THREE.BufferGeometry();xg.setAttribute('position',new THREE.Float32BufferAttribute(pts,3));sg.add(new THREE.LineSegments(xg,new THREE.LineBasicMaterial({color:amber,transparent:true,opacity:.5})));
      const steel=new THREE.MeshStandardMaterial({color:0xc99a5a,metalness:.7,roughness:.4,emissive:0x3a2208});
      const mast=new THREE.Mesh(new THREE.BoxGeometry(.07,2.6,.07),steel);mast.position.set(-.3,FH+1.3,-.3);sg.add(mast);
      const jib=new THREE.Group();jib.position.set(-.3,FH+2.55,-.3);const arm=new THREE.Mesh(new THREE.BoxGeometry(2.4,.06,.06),steel);arm.position.x=.8;jib.add(arm);
      const cable=new THREE.Mesh(new THREE.BoxGeometry(.012,1.4,.012),steel);cable.position.set(1.6,-.7,0);jib.add(cable);sg.add(jib);s.cranes.push(jib);
      const wl=new THREE.PointLight(0xffb366,6,4,2);wl.position.y=FH*.6;sg.add(wl);
      tower.add(sg);topY=h+FH+2.6;
    }
    const ns=S.nodes.filter(n=>n.theme===t.id);
    ns.forEach((n,k)=>{const a=k/ns.length*Math.PI*2,rr=.62,lx=Math.cos(a)*rr,lz=Math.sin(a)*rr;const on=n.status==='確定'?3:n.status==='仮説'?.7:1.6;
      const pole=new THREE.Mesh(new THREE.CylinderGeometry(.012,.012,.32,6),new THREE.MeshStandardMaterial({color:0x8a939e,metalness:.9,roughness:.3}));pole.position.set(lx,.16,lz);b.add(pole);
      const bulb=new THREE.Mesh(new THREE.SphereGeometry(.035,8,8),glowMat(0xdfe9f6,on));bulb.position.set(lx,.34,lz);b.add(bulb)});
    s.labels.push({pos:new THREE.Vector3(p.x,topY+.9,p.z),html:'<small>'+t.reach+'/'+t.total+'工程</small><b>'+esc(t.short||t.name)+'</b>',id:t.id});
  });
  S.nodes.filter(n=>n.theme==='ROOT').forEach((n,k)=>{const a=k*.9;const bulb=new THREE.Mesh(new THREE.SphereGeometry(.08,10,10),glowMat(0xfff6e6,3));bulb.position.set(Math.cos(a)*3.6,.5,Math.sin(a)*3.6);g.add(bulb)});
  S.themes.forEach(t=>{const p=plotOf(t);const pts=[new THREE.Vector3(0,.2,0),new THREE.Vector3(p.x,.2,0),new THREE.Vector3(p.x,.2,p.z)];
    g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts),new THREE.LineBasicMaterial({color:new THREE.Color(0xffeccc).multiplyScalar(1.3),toneMapped:false})))});
  CITY.rects.forEach(r=>{const lit=S.themes.some(t=>t.knowledgeId?.[0]===r.k);s.labels.push({pos:new THREE.Vector3(r.x+r.w/2,.3,r.z+r.h+1.4),html:esc(TRUNK_NAME[r.k]||r.k)+(lit?'':'　未着手'),cls:'dim'})});
  s.growStart=clock.elapsedTime;
}
function focusCity(anim=true){const s=scenes.city;
  const th=S.themes.find(t=>t.id===sel);const pts=S.themes.map(plotOf);
  const p=th?plotOf(th):null;
  const c=p?new THREE.Vector3(p.x,2,p.z):pts.length?new THREE.Vector3(pts.reduce((a,q)=>a+q.x,0)/pts.length,2,pts.reduce((a,q)=>a+q.z,0)/pts.length):new THREE.Vector3();
  flyTo(s,c.clone().add(new THREE.Vector3(9,7,11)),c,anim?1.6:.01)}

/* ===== The Origin ===== */
let OGP=null;
function buildOrigin(){
  const s=mkScene(0x030304,0);scenes.origin=s;const {scene}=s;
  const pos={};const L=T.leaves.length;
  T.leaves.forEach((l,i)=>{const y=1-(i+.5)/L*2,r=Math.sqrt(1-y*y),a=i*2.399963;const x=Math.cos(a)*r,z=Math.sin(a)*r;
    const rr=1+.06*Math.sin(a*3+y*5)+.04*Math.cos(y*9);const flat=y<-.4?.75:1;pos[l.id]=new THREE.Vector3(x*9.5*rr,(y*6.4*flat+.8)*rr,z*7.6*rr)});
  const depth={root:0,trunk:.34,major:.56,minor:.78};
  const leafOf=id=>{const n=T.by[id];return n.kind==='leaf'?[id]:n.kids.flatMap(leafOf)};
  T.all.forEach(n=>{if(n.kind==='leaf')return;if(n.kind==='root'){pos[n.id]=new THREE.Vector3(0,.8,0);return}
    const ls=leafOf(n.id);const v=new THREE.Vector3();ls.forEach(l=>v.add(pos[l]));v.divideScalar(ls.length||1);const k=depth[n.kind]??.6;v.set(v.x*k,(v.y-.8)*k+.8,v.z*k);pos[n.id]=v});
  OGP=pos;
  const gp=new Float32Array(T.all.length*3);T.all.forEach((n,i)=>{const p=pos[n.id];gp.set([p.x,p.y,p.z],i*3)});
  const gg=new THREE.BufferGeometry();gg.setAttribute('position',new THREE.BufferAttribute(gp,3));
  const ghost=new THREE.Points(gg,new THREE.PointsMaterial({color:0x9aa6b6,size:.09,transparent:true,opacity:.45,depthWrite:false}));
  const ge=[];T.all.forEach(n=>{if(n.parent&&pos[n.parent]){const a=pos[n.id],b=pos[n.parent];ge.push(a.x,a.y,a.z,b.x,b.y,b.z)}});
  const geg=new THREE.BufferGeometry();geg.setAttribute('position',new THREE.Float32BufferAttribute(ge,3));
  const root=new THREE.Group();root.add(ghost);root.add(s.dyn);scene.add(root);s.root=root;
  const pool=new THREE.Mesh(new THREE.PlaneGeometry(34,34),new THREE.MeshBasicMaterial({map:radialTex('rgba(235,240,246,.22)','rgba(0,0,0,0)'),transparent:true,depthWrite:false}));
  pool.rotation.x=-Math.PI/2;pool.position.y=-6.5;scene.add(pool);
  scene.add(new THREE.AmbientLight(0xffffff,.15));
  const key=new THREE.SpotLight(0xffffff,260,80,.6,.6,1.6);key.position.set(0,26,8);scene.add(key);
  const rim=new THREE.DirectionalLight(0xbfd0ea,.8);rim.position.set(-20,6,-20);scene.add(rim);
  s.cam.position.set(0,6,30);s.ctl.target.set(0,.5,0);s.ctl.minDistance=8;s.ctl.maxDistance=90;s.ctl.autoRotateSpeed=.5;
  s.home=[s.cam.position.clone(),s.ctl.target.clone()];
}
function updateOrigin(){
  const s=scenes.origin;clearGroup(s.dyn);s.labels=[];s.grow=[];const g=s.dyn;const P=OGP;
  const pearl=new THREE.MeshPhysicalMaterial({color:0xf2f4f7,metalness:.15,roughness:.12,clearcoat:1,clearcoatRoughness:.08,envMapIntensity:1.6,emissive:0x0c0f12});
  const pearlDim=new THREE.MeshPhysicalMaterial({color:0x9aa4b0,metalness:.3,roughness:.3,clearcoat:.6,envMapIntensity:1.2});
  const rod=new THREE.MeshStandardMaterial({color:0xd8dee6,metalness:.9,roughness:.22,envMapIntensity:1.4});
  const up=new THREE.Vector3(0,1,0);
  const link=(a,b,r=.035)=>{const d=new THREE.Vector3().subVectors(b,a);if(d.length()<1e-3)return;const m=new THREE.Mesh(new THREE.CylinderGeometry(r,r,d.length(),6),rod);m.position.copy(a).addScaledVector(d,.5);m.quaternion.setFromUnitVectors(up,d.clone().normalize());g.add(m)};
  const ball=(p,r,m)=>{const o=new THREE.Mesh(new THREE.SphereGeometry(r,24,24),m);o.position.copy(p);g.add(o)};
  const sizes={root:.55,trunk:.34,major:.26,minor:.22,leaf:.28};
  S.lit.forEach(id=>{const n=T.by[id];ball(P[id],sizes[n.kind],pearl);if(n.parent&&S.lit.has(n.parent))link(P[id],P[n.parent],n.kind==='trunk'?.06:.04)});
  if(S.lit.size){const glow=new THREE.Sprite(new THREE.SpriteMaterial({map:radialTex('rgba(255,250,240,.9)','rgba(0,0,0,0)'),transparent:true,depthWrite:false,blending:THREE.AdditiveBlending}));
    glow.position.copy(P.ROOT);glow.scale.setScalar(2.6);glow.material.opacity=.6;g.add(glow);s.labels.push({pos:P.ROOT.clone().add(new THREE.Vector3(0,1.1,0)),html:'広告費0円で満席',cls:'goal',obj:s.root})}
  const cand=new THREE.Vector3(2.4,-1.2,3.2);
  const anchor=t=>t.knowledgeId&&P[t.knowledgeId]||cand;
  S.themes.forEach(t=>{if(!t.knowledgeId){ball(cand,.28,pearl);link(cand,P.ROOT,.025)}
    s.labels.push({pos:anchor(t).clone().add(new THREE.Vector3(0,.7,0)),html:'<small>'+esc(t.id)+'　'+t.reach+'/'+t.total+'工程</small><b>'+esc(t.short||t.name)+'</b>',id:t.id,obj:s.root})});
  const kn=S.nodes.map(n=>{const t=S.themes.find(x=>x.id===n.theme);const base=n.theme==='ROOT'||!t?P.ROOT:anchor(t);const r=rng(hash(n.id));
    const dir=base.clone().sub(new THREE.Vector3(0,.8,0));if(dir.lengthSq()<.01)dir.set(r()-.5,r()-.5,r()-.5);dir.normalize();
    const off=new THREE.Vector3(r()-.5,r()-.5,r()-.5).multiplyScalar(2.6).add(dir.multiplyScalar(1.2+r()*.8));
    return {n,p:base.clone().add(off),base}});
  kn.forEach(k=>{ball(k.p,k.n.status==='確定'?.17:.13,k.n.status==='仮説'?pearlDim:pearl);link(k.p,k.base,.018);
    kn.filter(o=>o!==k&&o.n.theme===k.n.theme).map(o=>[o,o.p.distanceTo(k.p)]).sort((a,b)=>a[1]-b[1]).slice(0,2).forEach(([o])=>{if(k.n.id<o.n.id)link(k.p,o.p,.014)})});
  if(S.docs){const arr=[];S.themes.forEach(t=>{const b=anchor(t);const r=rng(hash(t.id+'d'));for(let i=0;i<(t.docs||0);i++){const v=new THREE.Vector3(r()-.5,r()-.5,r()-.5).multiplyScalar(4.5).add(b);arr.push(v.x,v.y,v.z)}});
    const dg=new THREE.BufferGeometry();dg.setAttribute('position',new THREE.Float32BufferAttribute(arr,3));
    g.add(new THREE.Points(dg,new THREE.PointsMaterial({color:0xe6edf5,size:.06,transparent:true,opacity:.7,depthWrite:false})))}
  g.scale.setScalar(.001);s.grow.push({o:g,d:0,all:true});s.growStart=clock.elapsedTime;
}

/* ===== Research Core ===== */
function panelTex(draw,w=1024,h=576){const c=document.createElement('canvas');c.width=w;c.height=h;const g=c.getContext('2d');draw(g,w,h);const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=4;return t}
const F='"Inter Tight","Noto Sans JP",sans-serif';
function buildCore(){
  const s=mkScene(0x05070a,.012);scenes.core=s;const {scene}=s;
  const metal=new THREE.MeshPhysicalMaterial({color:0x1a1f26,metalness:.95,roughness:.22,envMapIntensity:1.1,clearcoat:.4});
  const floor=new THREE.Mesh(new THREE.CircleGeometry(40,96),new THREE.MeshPhysicalMaterial({color:0x080a0d,metalness:.85,roughness:.32,envMapIntensity:.35,clearcoat:.5}));floor.rotation.x=-Math.PI/2;scene.add(floor);
  for(const [r,i] of [[7.4,.7],[9.2,.3],[13,.22]]){const t=new THREE.Mesh(new THREE.TorusGeometry(r,.035,8,180),glowMat(0xe8eef6,i));t.rotation.x=Math.PI/2;t.position.y=.03;scene.add(t)}
  const pod=new THREE.Mesh(new THREE.CylinderGeometry(5.2,5.6,1.1,96),metal);pod.position.y=.55;scene.add(pod);
  const podRim=new THREE.Mesh(new THREE.TorusGeometry(5.25,.05,8,180),glowMat(0xf0f4fa,1.1));podRim.rotation.x=Math.PI/2;podRim.position.y=1.12;scene.add(podRim);
  const podTop=new THREE.Mesh(new THREE.TorusGeometry(3.6,.03,8,160),glowMat(0x8fb9e6,1));podTop.rotation.x=Math.PI/2;podTop.position.y=1.13;scene.add(podTop);
  [[-9,-3],[0,-6],[9,-3]].forEach(([x,z],i)=>{const d=new THREE.Group();d.position.set(x,14,z);const R=i===1?4:3;
    d.add(new THREE.Mesh(new THREE.CylinderGeometry(R,R,.5,64),metal));
    const rr=new THREE.Mesh(new THREE.TorusGeometry(R-.3,.05,8,120),glowMat(0xeaf1f8,1.1));rr.rotation.x=Math.PI/2;rr.position.y=-.27;d.add(rr);
    const hex=new THREE.Mesh(new THREE.TorusGeometry(R*.4,.04,6,6),glowMat(0x8fb9e6,2));hex.rotation.x=Math.PI/2;hex.position.y=-.28;d.add(hex);
    for(let k=0;k<6;k++){const w=new THREE.Mesh(new THREE.CylinderGeometry(.01,.01,12,4),new THREE.MeshBasicMaterial({color:0x2a3038}));const a=k/6*Math.PI*2;w.position.set(Math.cos(a)*2,6,Math.sin(a)*2);d.add(w)}
    scene.add(d)});
  const wallR=20;s.screens=[];
  for(let i=0;i<9;i++){const a=-Math.PI*.82+i*(Math.PI*1.64/8);const pg=new THREE.PlaneGeometry(7.2,4.05);
    const sc=new THREE.Mesh(pg,new THREE.MeshBasicMaterial({color:0xffffff,toneMapped:false}));
    sc.position.set(Math.sin(a)*wallR,7.4,-Math.cos(a)*wallR);sc.lookAt(0,7.4,0);scene.add(sc);s.screens.push(sc);
    const fr=new THREE.LineSegments(new THREE.EdgesGeometry(pg),new THREE.LineBasicMaterial({color:0xdde6f0}));fr.position.copy(sc.position);fr.quaternion.copy(sc.quaternion);scene.add(fr)}
  const wall=new THREE.Mesh(new THREE.CylinderGeometry(wallR+.4,wallR+.4,16,96,1,true),new THREE.MeshStandardMaterial({color:0x0b0e12,metalness:.9,roughness:.4,side:THREE.BackSide}));wall.position.y=8;scene.add(wall);
  for(const y of [1.2,10.2]){const l=new THREE.Mesh(new THREE.TorusGeometry(wallR-.2,.04,6,200),glowMat(0xeef3f8,.6));l.rotation.x=Math.PI/2;l.position.y=y;scene.add(l)}
  scene.add(new THREE.HemisphereLight(0x9fb6d4,0x05070a,.5));
  const key=new THREE.SpotLight(0xdfe8f4,140,60,.7,.5,1.5);key.position.set(0,16,4);key.target.position.set(0,1,0);scene.add(key);scene.add(key.target);
  const holo=new THREE.Group();holo.position.y=3.6;scene.add(holo);holo.add(s.dyn);s.holo=holo;
  s.cam.position.set(0,6.2,23);s.ctl.target.set(0,3.6,0);s.ctl.minDistance=8;s.ctl.maxDistance=44;s.ctl.maxPolarAngle=1.45;s.ctl.autoRotateSpeed=.25;
  s.home=[s.cam.position.clone(),s.ctl.target.clone()];
}
function updateCore(){
  const s=scenes.core;clearGroup(s.dyn);s.labels=[];s.grow=[];const g=s.dyn;
  const items=T.all.slice().sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
  const N=items.length,R=4.6;
  const dim=new THREE.InstancedMesh(new THREE.BoxGeometry(.03,.32,.012),new THREE.MeshBasicMaterial({color:0x3a4654}),N);
  const on=new THREE.InstancedMesh(new THREE.BoxGeometry(.06,.7,.02),glowMat(0xbfe0ff,1.8),N);
  const m=new THREE.Matrix4(),q=new THREE.Quaternion(),e=new THREE.Euler(),one=new THREE.Vector3(1,1,1),zero=new THREE.Vector3(0,0,0),pv=new THREE.Vector3();let k=0;
  items.forEach((it,i)=>{const a=i/N*Math.PI*2;pv.set(Math.sin(a)*R,0,Math.cos(a)*R);e.set(0,a,0);q.setFromEuler(e);
    const lit=S.lit.has(it.id);m.compose(pv,q,lit?zero:one);dim.setMatrixAt(i,m);if(lit){m.compose(pv,q,one);on.setMatrixAt(k++,m)}});
  on.count=k;g.add(dim);g.add(on);
  const firstOf={};items.forEach((it,i)=>{const t=it.id[0];if(it.kind!=='root'&&!(t in firstOf))firstOf[t]=i});
  Object.entries(firstOf).forEach(([t,i])=>{const a=(i+14)/N*Math.PI*2;s.labels.push({pos:new THREE.Vector3(Math.sin(a)*(R+.8),.25,Math.cos(a)*(R+.8)),html:esc(TRUNK_NAME[t]||t),cls:'dim',obj:s.holo})});
  S.themes.forEach((t,i)=>{const r=3.5-i*.34,y=-.9+i*.02,done=isDone(t);
    const track=new THREE.Mesh(new THREE.TorusGeometry(r,.02,6,160),new THREE.MeshBasicMaterial({color:0x26303a}));track.rotation.x=Math.PI/2;track.position.y=y;g.add(track);
    const arc=new THREE.Mesh(new THREE.TorusGeometry(r,.05,8,160,Math.max(.001,Math.PI*2*t.p)),glowMat(done?0xf2f6fa:0x8fb9e6,done?1.8:1.6));arc.rotation.x=Math.PI/2;arc.position.y=y;g.add(arc);
    const a=Math.PI*2*t.p;s.labels.push({pos:new THREE.Vector3(r*Math.cos(a),y,r*Math.sin(a)),html:'<b>'+esc(t.short||t.name)+'</b><small>'+t.reach+'/'+t.total+'工程</small>',id:t.id,obj:s.holo})});
  const cnt=S.lit.size;
  if(!s.readout){s.readout=new THREE.Mesh(new THREE.PlaneGeometry(4.2,2.3),new THREE.MeshBasicMaterial({transparent:true,toneMapped:false,depthWrite:false}));s.readout.position.set(0,4.5,0);s.scene.add(s.readout)}
  const last=S.events.at(-1);
  const scr=[
    ['研究全体',String(S.themes.length),'/ '+D.planned+' 登録テーマに着手','完了 '+S.complete],
    ['論文・一次資料',S.docs==null?'—':String(S.docs),S.docs==null?'当時は未記録':'精読 '+S.read,''],
    ['知識Node',String(S.nodes.length),'索引に登録済み',D.draft?'草案 '+D.draft.count+'（別集計）':''],
    ['研究時間',S.hours.toFixed(1)+'h',S.obl.length+' 日分のOBL記録',''],
    ['観測日',dot(S.date),'研究開始 '+dot(D.start),''],
    ['到達工程の合計',String(S.reach),'着手した研究の工程',''],
    ['ツリー基本階層',String(N),'根・幹・枝・葉','うち葉 '+T.leaves.length],
    ['最新の記録',last?last.id:'—',last?last.title.slice(0,20):'',''],
    ['完了した研究',String(S.complete),'台帳上の完了',''],
  ];
  s.scr=scr;s.cnt=cnt;drawCore(s,1);
  g.scale.set(1,.001,1);s.grow.push({o:g,d:0,all3:true});s.growStart=clock.elapsedTime;
}

/* Core panels: drawn into reused canvases so the numbers can roll like instruments (p = 0..1) */
function paint(mesh,w,h,draw){let u=mesh.userData;if(!u.c){u.c=document.createElement('canvas');u.c.width=w;u.c.height=h;const t=new THREE.CanvasTexture(u.c);t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=4;mesh.material.map?.dispose();mesh.material.map=t;mesh.material.needsUpdate=true}
  const g=u.c.getContext('2d');g.clearRect(0,0,w,h);g.textAlign='left';draw(g,w,h);mesh.material.map.needsUpdate=true}
const roll=(str,p,scr)=>{const m=String(str).match(/^(\d+(?:\.\d+)?)(h?)$/);if(!m||p>=1)return str;
  if(scr)return m[1].replace(/\d/g,()=>Math.floor(Math.random()*10))+m[2];const dec=(m[1].split('.')[1]||'').length;return (Number(m[1])*ease(p)).toFixed(dec)+m[2]};
function drawCore(s,p,scr){const N=T.all.length;
  paint(s.readout,1024,560,(c,w,h)=>{c.textAlign='center';c.fillStyle='rgba(170,185,200,1)';c.font='500 44px '+F;c.fillText('光った研究項目',w/2,80);
    c.fillStyle='#f4f7fa';c.font='300 230px '+F;c.fillText(roll(String(s.cnt),p,scr),w/2,320);c.fillStyle='rgba(170,185,200,1)';c.font='400 52px '+F;c.fillText('/ '+N+' 項目',w/2,410);
    c.font='400 34px '+F;c.fillStyle='rgba(130,145,160,1)';c.fillText('着手した研究 '+S.themes.length+' と、その上位の枝・幹・根',w/2,490)});
  s.screens.forEach((sc,i)=>{const d=s.scr[i];paint(sc,1024,576,(c,w,h)=>{
    const gr=c.createLinearGradient(0,0,w,h);gr.addColorStop(0,'#0e2a48');gr.addColorStop(1,'#07131f');c.fillStyle=gr;c.fillRect(0,0,w,h);
    c.strokeStyle='rgba(143,185,230,.16)';c.lineWidth=1;for(let x=0;x<w;x+=48){c.beginPath();c.moveTo(x,0);c.lineTo(x,h);c.stroke()}for(let y=0;y<h;y+=48){c.beginPath();c.moveTo(0,y);c.lineTo(w,y);c.stroke()}
    c.fillStyle='rgba(190,215,240,.9)';c.font='500 40px '+F;c.fillText(d[0],48,84);
    c.fillStyle=scr&&p<1?'#bfe0ff':'#eef5fc';c.font='300 '+(d[1].length>7?130:190)+'px '+F;c.fillText(roll(d[1],p,scr),44,320);
    if(p<1){c.fillStyle='rgba(143,185,230,.5)';c.fillRect(48,350,(w-96)*ease(p),3)}
    c.fillStyle='rgba(170,200,230,.9)';c.font='400 40px '+F;c.fillText(d[2],48,420);c.fillText(d[3],48,480);
    c.strokeStyle='rgba(200,225,250,.7)';c.lineWidth=3;c.strokeRect(10,10,w-20,h-20)})});
}
let coreAnim=0;
function animateCore(){const s=scenes.core;if(!renderer||!s?.scr||reduce)return;const id=++coreAnim,t0=performance.now(),SCR=500,DUR=1600;let last=0;
  const f=t=>{if(id!==coreAnim)return;if(t-last<45){requestAnimationFrame(f);return}last=t;const e=t-t0;
    if(e<SCR)drawCore(s,0,true);else{const p=Math.min(1,(e-SCR)/DUR);drawCore(s,p,false);if(p>=1)return}requestAnimationFrame(f)};
  requestAnimationFrame(f)}

/* ---------- labels ---------- */
const lbl=$('#labels');let lblEls=[];
function mountLabels(){const s=scenes[world];if(!s)return;lbl.innerHTML=s.labels.map((l,i)=>'<div class="lb '+(l.cls||'')+(l.id&&l.id===sel?' sel':'')+'"'+(l.id?' data-id="'+esc(l.id)+'"':'')+'>'+l.html+'</div>').join('');
  lblEls=[...lbl.children];lblEls.forEach(el=>{if(el.dataset.id)el.onclick=()=>pick(el.dataset.id)})}
const v3=new THREE.Vector3();
function placeLabels(){const s=scenes[world];const w=host.clientWidth,h=host.clientHeight;
  s.labels.forEach((l,i)=>{const el=lblEls[i];if(!el)return;v3.copy(l.pos);if(l.obj)v3.applyMatrix4(l.obj.matrixWorld);v3.project(s.cam);
    if(v3.z>1||Math.abs(v3.x)>1.2||Math.abs(v3.y)>1.2){el.style.display='none';return}el.style.display='';el.style.transform=`translate(${(v3.x*.5+.5)*w}px,${(-v3.y*.5+.5)*h}px) translate(-50%,-100%)`})}

/* ---------- loop ---------- */
function tick(){
  const s=scenes[world];const t=clock.getElapsedTime();
  if(s.tween){const k=ease((t-s.tween.start)/s.tween.dur);s.cam.position.lerpVectors(s.tween.p0,s.tween.p1,k);s.ctl.target.lerpVectors(s.tween.t0,s.tween.t1,k);if(k>=1)s.tween=null}
  const gt=reduce?99:t-(s.growStart||0);
  s.grow.forEach(o=>{const k=Math.max(.001,ease((gt-o.d)/1.4));if(o.all)o.o.scale.setScalar(k);else if(o.all3)o.o.scale.set(1,k,1);else o.o.scale.y=k});
  if(world==='city'&&!reduce)(s.cranes||[]).forEach((j,i)=>j.rotation.y=Math.sin(t*.25+i)*1.2);
  if(world==='core'){if(!reduce)s.holo.rotation.y=t*.05;s.readout.lookAt(s.cam.position)}
  s.ctl.update();s.scene.updateMatrixWorld();
  rpass.scene=s.scene;rpass.camera=s.cam;composer.render();
  placeLabels();
  requestAnimationFrame(tick);
}

/* ---------- HUD ---------- */
const fmt=(v,dec)=>v.toLocaleString('ja-JP',{minimumFractionDigits:dec,maximumFractionDigits:dec});
function count(el,to,dec=0,o={}){
  const k=el.dataset.k;
  if(to==null){el.textContent='—';shown[k]=null;return}
  const from=o.from??shown[k]??0;shown[k]=to;
  if(reduce){el.textContent=fmt(to,dec);return}
  const dur=o.dur||900,t0=performance.now()+(o.delay||0),scr=o.scramble||0,w=fmt(to,dec).length;
  const f=t=>{if(shown[k]!==to)return;
    if(t<t0){requestAnimationFrame(f);return}
    const e=t-t0;
    // parameter boot: digits flicker first, then roll up to the real value
    if(e<scr){el.textContent=Array.from({length:w},(_,i)=>fmt(to,dec)[i].match(/\d/)?Math.floor(Math.random()*10):fmt(to,dec)[i]).join('');el.classList.add('scr');requestAnimationFrame(f);return}
    el.classList.remove('scr');
    const p=ease((e-scr)/dur);el.textContent=fmt(from+(to-from)*p,dec);
    if(p<1)requestAnimationFrame(f);else if(o.done)o.done()};
  requestAnimationFrame(f);
}
/* real ratios only: no denominator -> no fill */
function ratios(){
  const tot=S.themes.reduce((a,t)=>a+t.total,0);
  return {started:S.themes.length/T.leaves.length,complete:S.themes.length?S.complete/S.themes.length:0,
    reach:tot?S.reach/tot:0,docs:S.docs?S.read/S.docs:null,nodes:null,hours:null};
}
function gauges(intro){
  const r=ratios();
  $$('.m').forEach((m,i)=>{const b=m.querySelector('b'),k=b.dataset.k;
    let g=m.querySelector('.g');if(!g){m.insertAdjacentHTML('beforeend','<s class="g" aria-hidden="true"><u></u></s><em class="up" aria-hidden="true"></em>');g=m.querySelector('.g')}
    const u=g.firstChild,v=r[k];g.classList.toggle('free',v==null);
    if(intro&&!reduce){u.style.transition='none';u.style.width='0%';u.offsetWidth;u.style.transition='';u.style.transitionDelay=(i*140+520)+'ms'}else u.style.transitionDelay='0ms';
    u.style.width=v==null?'0%':Math.max(v>0?2:0,v*100).toFixed(1)+'%';
    const tip={started:'ツリーの葉416のうち',complete:'着手した研究のうち',reach:'着手した研究の全工程のうち',docs:'資料のうち精読'}[k];
    g.title=v==null?'':tip+' '+(v*100).toFixed(1)+'%'});
}
function deltas(intro){
  const ups=$$('.m .up');ups.forEach(u=>{u.textContent='';u.classList.remove('on')});
  if(!S.cur)return;
  const di0=days.indexOf(S.date);if(di0<1)return;
  const P=stateAt(days[di0-1]);
  const d={started:S.themes.length-P.themes.length,reach:S.reach-P.reach,nodes:S.nodes.length-P.nodes.length,hours:+(S.hours-P.hours).toFixed(1)};
  $$('.m').forEach((m,i)=>{const k=m.querySelector('b').dataset.k,v=d[k],u=m.querySelector('.up');
    if(!(v>0))return;u.textContent='▲ '+(k==='hours'?v.toFixed(1):v);u.title='前日の記録から';
    setTimeout(()=>u.classList.add('on'),intro&&!reduce?i*140+1500:0)});
}
/* on every open (after the loading screen) and on world switch: run the instruments like a status screen */
function intro(){
  if(!S)return;
  const vals={started:S.themes.length,complete:S.complete,reach:S.reach,docs:S.docs,nodes:S.nodes.length,hours:S.hours};
  const vis=$$('.m b').filter(el=>el.offsetParent);
  $$('.m b').forEach((el,i)=>count(el,vals[el.dataset.k],Number(el.dataset.dec||0),{from:0,delay:i*140,scramble:520,dur:1500,done:()=>{if(vis.includes(el))sfx.lock(i)}}));
  if(sfx.ok()&&!reduce){sfx.chord(0);for(let t=0;t<.62;t+=.055)sfx.tick(t);sfx.rise(.52,1.5);
    const n=$$('.m .up').filter(u=>u.textContent).length;for(let j=0;j<n;j++)sfx.up(1.6+j*.18)}
  gauges(true);deltas(true);if(world==='core')animateCore();
  const st=$('#focus .steps');if(st&&!reduce)[...st.children].forEach((x,i)=>{x.style.animation='none';x.offsetWidth;x.style.animation='';x.style.animationDelay=(900+i*90)+'ms';x.classList.add('pop')});
}
function hud(){
  const vals={started:S.themes.length,complete:S.complete,reach:S.reach,docs:S.docs,nodes:S.nodes.length,hours:S.hours};
  $$('.m b').forEach(el=>count(el,vals[el.dataset.k],Number(el.dataset.dec||0)));gauges(false);deltas(false);
  $('#startedSub').textContent='/ '+T.leaves.length+' 葉';
  $('#reachSub').textContent='工程';
  $('#docsSub').textContent=S.docs==null?'当時は未記録':'精読 '+S.read+' 件';
  $('#hoursSub').textContent=S.obl.length+' 日分';
  $('#day').textContent=dot(S.date);
  const first=stateAt(D.start);
  $('#delta').textContent=S.date===D.start?'研究を始めた日の景色です。':'研究開始日から　研究 +'+(S.themes.length-first.themes.length)+'　工程 +'+(S.reach-first.reach)+'　知識Node +'+(S.nodes.length-first.nodes.length)+'　研究時間 +'+(S.hours-first.hours).toFixed(1)+'h';
  focus();
}
function focus(){
  const th=S.themes.find(x=>x.id===sel);
  if(!th){$('#focus').innerHTML='';return}
  $('#focus').innerHTML='<div class="id"><span>'+esc(th.id)+(th.knowledgeId?'　'+esc(th.knowledgeId):'　ツリー所属は未確定')+'</span><span class="pill'+(isDone(th)?' done':'')+'">'+esc(th.status)+'</span></div>'+
    '<h3>'+esc(th.name)+'</h3><div class="steps">'+Array.from({length:th.total},(_,i)=>'<i class="'+(i<th.reach?'on':'')+'"></i>').join('')+'</div>'+
    '<p>'+(S.cur?esc(th.stage):esc(th.lastTitle))+'</p>'+(S.cur&&th.next?'<p class="nx"><span>次の関門</span>'+esc(th.next)+'</p>':'');
}

/* ---------- lower sections (latest record) ---------- */
function sections(){
  const L=stateAt(D.snapshot);
  $('#themes').innerHTML=L.themes.map(t=>{
    const st=(t.stages||[]).slice(0,t.total);
    const cells=Array.from({length:t.total},(_,i)=>{const s=st[i];return '<i class="'+(s?stepState(s.status):'h')+'" title="'+esc(s?s.step+' '+s.title+'：'+s.status:'記録なし')+'"></i>'}).join('');
    return '<button class="theme'+(t.id===sel?' sel':'')+'" data-id="'+esc(t.id)+'"><div class="id"><span>'+esc(t.id)+'　'+esc(t.group||'')+'</span><span class="pill'+(isDone(t)?' done':'')+'">'+esc(t.status)+'</span></div>'+
      '<h3>'+esc(t.name)+'</h3><div class="st">'+esc(t.stage)+'</div><div class="bars">'+cells+'</div>'+
      '<div class="nums"><span><b>'+t.reach+'</b>/ '+t.total+' 工程</span><span><b>'+(t.docs??'—')+'</b>資料</span><span><b>'+(t.read??'—')+'</b>精読</span></div>'+
      (t.next?'<div class="nx">'+esc(t.next)+'</div>':'')+'</button>'}).join('');
  if(!$('.legend'))$('#themes').insertAdjacentHTML('afterend','<div class="legend"><span><i style="background:linear-gradient(#e7ebef,#9ea7b1)"></i>完了</span><span><i style="background:repeating-linear-gradient(135deg,rgba(200,208,216,.42) 0 4px,rgba(200,208,216,.12) 4px 8px)"></i>進行中・条件付き・仮</span><span><i style="background:rgba(200,208,216,.16)"></i>保留・記録なし</span></div>');
  $$('.theme').forEach(b=>b.onclick=()=>{pick(b.dataset.id);$('#stage').scrollIntoView({behavior:reduce?'auto':'smooth'})});
  nodes();
  const byDay={};D.events.forEach(e=>(byDay[e.date]=byDay[e.date]||[]).push(e));
  $('#log').innerHTML=Object.keys(byDay).sort().reverse().map(d=>'<li><time>'+esc(dot(d))+'</time><div class="ev">'+byDay[d].map(e=>{const t=D.themes.find(x=>x.id===e.id);
    return '<div class="e"><span>'+esc(e.id)+'</span><b>'+esc((t?.short||'')+'｜'+e.title)+'</b><span class="pill">'+esc(e.status)+'</span><small>'+esc(e.detail)+'</small></div>'}).join('')+'</div></li>').join('');
  $('#links').innerHTML=D.links.map(l=>'<a href="'+esc(l.url)+'" target="_blank" rel="noopener noreferrer">'+esc(l.title)+'<small>Google Sheets</small></a>').join('');
  $('#cityItems').textContent=T.all.length;
  $('#nodeNote').textContent='索引に登録された知識Node '+D.nodes.length+' 件。'+(D.draft?D.draft.id+' の草案 '+D.draft.count+' 件（定義確定'+D.draft.confirmed+'・条件付き'+D.draft.conditional+'・仮説'+D.draft.hypothesis+'）は未登録のため別集計です。':'');
}
function nodes(){
  const q=$('#q').value.trim().toLowerCase();
  const list=D.nodes.filter(n=>!q||[n.id,n.title,n.layer,n.status,n.theme].join(' ').toLowerCase().includes(q));
  $('#nodes').innerHTML=list.length?list.map(n=>{const t=D.themes.find(x=>x.id===n.theme);
    return '<a class="node" href="'+esc(n.url||'#')+'" target="_blank" rel="noopener noreferrer"><div class="id"><span>'+esc(n.id)+'</span><span>'+esc(n.layer)+'・'+esc(n.status)+'</span></div><b>'+esc(n.title)+'</b><div class="id"><span>'+esc(t?t.short:'全体の原理')+'</span><span>'+esc(dot(n.date))+'</span></div></a>'}).join(''):'<div class="empty">一致するNodeはありません。</div>';
}

/* ---------- interaction ---------- */
function rebuild(){if(!renderer)return;({city:updateCity,origin:updateOrigin,core:updateCore})[world]();mountLabels()}
function setDay(i,keep){if(!keep)stop();di=Math.max(0,Math.min(days.length-1,i));$('#slider').value=di;S=stateAt(days[di]);
  if(!S.themes.some(t=>t.id===sel))sel=S.events.at(-1)?.id||S.themes.at(-1)?.id||null;
  hud();rebuild();
  $('#prev').disabled=di===0;$('#next').disabled=di===days.length-1}
function pick(id){sel=id;focus();$$('.theme').forEach(b=>b.classList.toggle('sel',b.dataset.id===id));lblEls.forEach(el=>el.classList.toggle('sel',el.dataset.id===id));
  if(world==='city'&&renderer)setView('near')}
function setView(v){view=v;$('#vAll').setAttribute('aria-pressed',String(v==='all'));$('#vNear').setAttribute('aria-pressed',String(v==='near'));if(!renderer)return;
  const s=scenes[world];if(v==='all')flyTo(s,homeP(s),s.home[1].clone());else if(world==='city')focusCity();else{const k=world==='origin'?.55:.72;flyTo(s,s.home[1].clone().add(homeP(s).sub(s.home[1]).multiplyScalar(k)),s.home[1].clone())}}
function setWorld(w,anim=true){if(!WORLDS[w])return;
  const go=()=>{world=w;document.documentElement.dataset.world=w;$('#wName').textContent=WORLDS[w].name;$('#wTag').textContent=WORLDS[w].tag;
    $$('.worlds button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.w===w)));try{localStorage.setItem('origin.world',w)}catch(e){}
    if(renderer){Object.values(scenes).forEach(s=>s.ctl.enabled=false);const s=scenes[w];s.ctl.enabled=true;bloom.strength=w==='origin'?.5:w==='core'?.45:.9;bloom.threshold=w==='city'?.62:.78;s.cam.position.copy(homeP(s));s.ctl.target.copy(s.home[1]);s.tween=null}
    if(S)rebuild();view='all';$('#vAll').setAttribute('aria-pressed','true');$('#vNear').setAttribute('aria-pressed','false')};
  if(!anim||reduce){go();return}
  const st=$('#stage');sfx.whoosh();st.classList.add('out');setTimeout(()=>{go();st.classList.remove('out');intro()},380)}
function stop(){if(playT){clearInterval(playT);playT=null;$('#play').textContent='▶';$('#play').setAttribute('aria-label','研究開始日から再生')}}
function play(){if(playT){stop();return}if(di>=days.length-1)setDay(0,true);$('#play').textContent='❚❚';$('#play').setAttribute('aria-label','再生を止める');
  playT=setInterval(()=>{if(di>=days.length-1){stop();return}setDay(di+1,true)},2200)}

$$('.worlds button').forEach(b=>b.onclick=()=>{if(b.dataset.w!==world)setWorld(b.dataset.w)});
$('#slider').oninput=e=>setDay(Number(e.target.value));
$('#prev').onclick=()=>setDay(di-1);$('#next').onclick=()=>setDay(di+1);
$('#first').onclick=()=>setDay(0);$('#now').onclick=()=>setDay(days.length-1);
$('#play').onclick=play;$('#q').oninput=nodes;
$('#vAll').onclick=()=>setView('all');$('#vNear').onclick=()=>setView('near');
addEventListener('keydown',e=>{if(e.target.closest('input'))return;if(e.key==='ArrowLeft')setDay(di-1);if(e.key==='ArrowRight')setDay(di+1);if(['1','2','3'].includes(e.key))setWorld(['city','origin','core'][e.key-1])});
addEventListener('claude:export',e=>e.detail?.setRows?.('#nodes',D?D.nodes.map(n=>({ID:n.id,タイトル:n.title,層:n.layer,状態:n.status,登録日:n.date,テーマ:n.theme,リンク:n.url})):[]));


/* ---------- sound: synthesized instrument tones (no files). Browsers only allow audio after a tap. ---------- */
const sfx={ctx:null,master:null,
  get on(){try{return localStorage.getItem('origin.sound')!=='off'}catch(e){return true}},
  set on(v){try{localStorage.setItem('origin.sound',v?'on':'off')}catch(e){}if(this.master)this.master.gain.value=v?.22:0;$('#snd')?.setAttribute('aria-pressed',String(v))},
  unlock(){if(!this.ctx){const C=window.AudioContext||window.webkitAudioContext;if(!C)return;this.ctx=new C();this.master=this.ctx.createGain();this.master.gain.value=this.on?.22:0;
      const comp=this.ctx.createDynamicsCompressor();this.master.connect(comp);comp.connect(this.ctx.destination)}
    if(this.ctx.state==='suspended')this.ctx.resume()},
  ok(){return !!this.ctx&&this.ctx.state==='running'&&this.on},
  tone(f,t,dur,type='sine',vol=.3,f2){if(!this.ok())return;const c=this.ctx,o=c.createOscillator(),g=c.createGain(),at=c.currentTime+t;
    o.type=type;o.frequency.setValueAtTime(f,at);if(f2)o.frequency.exponentialRampToValueAtTime(f2,at+dur);
    g.gain.setValueAtTime(0,at);g.gain.linearRampToValueAtTime(vol,at+.008);g.gain.exponentialRampToValueAtTime(.0001,at+dur);o.connect(g);g.connect(this.master);o.start(at);o.stop(at+dur+.05)},
  tick(t=0){this.tone(1800+Math.random()*1400,t,.03,'square',.05)},
  rise(t,dur){this.tone(180,t,dur,'triangle',.07,720)},
  lock(i,t=0){const base=[523.25,587.33,659.25,783.99,880,987.77][i%6];this.tone(base*2,t,.35,'sine',.12);this.tone(base*3,t+.01,.25,'sine',.04)},
  up(t=0){this.tone(990,t,.12,'sine',.1);this.tone(1485,t+.09,.22,'sine',.09)},
  chord(t=0){[523.25,659.25,783.99,1046.5].forEach((f,i)=>this.tone(f,t+i*.06,1.4,'sine',.06))},
  whoosh(){if(!this.ok())return;const c=this.ctx,n=Math.floor(c.sampleRate*.6),b=c.createBuffer(1,n,c.sampleRate),d=b.getChannelData(0);for(let i=0;i<n;i++)d[i]=(Math.random()*2-1)*(1-i/n);
    const s=c.createBufferSource(),f=c.createBiquadFilter(),g=c.createGain();s.buffer=b;f.type='bandpass';f.Q.value=1.2;f.frequency.setValueAtTime(300,c.currentTime);f.frequency.exponentialRampToValueAtTime(2400,c.currentTime+.5);
    g.gain.value=.25;s.connect(f);f.connect(g);g.connect(this.master);s.start()}
};
$('#snd').onclick=()=>{sfx.unlock();sfx.on=!sfx.on;if(sfx.on)setTimeout(()=>sfx.up(),60)};
sfx.on=sfx.on;

/* ---------- boot: real progress per source, world-specific loading screen ---------- */
const boot={el:$('#boot'),t0:performance.now(),
  set(k,state,txt){const li=this.el?.querySelector('[data-s="'+k+'"]');if(!li)return;li.className=state;if(txt!=null)li.querySelector('em').textContent=txt;
    const all=[...this.el.querySelectorAll('.boot-steps li')],n=all.filter(x=>/ok|miss/.test(x.className)).length;
    this.el.style.setProperty('--p',(n/all.length).toFixed(3));this.el.querySelector('.boot-num').textContent=n+' / '+all.length;
    const vis=[...this.el.querySelectorAll('.bv [data-i]')];vis.forEach(v=>v.classList.toggle('on',Number(v.dataset.i)<Math.round(n/all.length*vis.length)))},
  enter(){this.el.classList.add('gone');intro();setTimeout(()=>this.el.remove(),reduce?0:900)},
  done(){if(!this.el){intro();return}const wait=Math.max(0,(reduce?0:900)-(performance.now()-this.t0));
    setTimeout(()=>{
      // sound on: wait for one tap (the browser's rule), styled as the observatory's start switch
      if(sfx.on&&!sfx.ok()){const go=this.el.querySelector('.boot-go');go.hidden=false;this.el.classList.add('ready');$('#goSnd').focus({preventScroll:true});
        $('#goSnd').onclick=()=>{sfx.unlock();setTimeout(()=>this.enter(),40)};$('#goMute').onclick=()=>{sfx.on=false;this.enter()};return}
      this.enter()},wait)}};
const SRC=[['themes','研究台帳'],['nodes','知識倉庫'],['obl','OBL記録']];
async function load(){
  boot.set('base','run','読み込み中');
  const [data,tree]=await Promise.all([fetch('data.json',{cache:'no-store'}).then(r=>r.json()),fetch('tree.json').then(r=>r.json())]);
  D=data;T=prepTree(tree);boot.set('base','ok','504項目');
  const live={};let got=0;
  await Promise.all(SRC.map(async([k,label])=>{
    if(!LIVE_BASE){boot.set(k,'miss','未接続');return}
    boot.set(k,'run','取得中');
    try{live[k]=await fetchCSV(k);got++;boot.set(k,'ok',live[k].length+' 件')}
    catch(e){console.warn(label,e);boot.set(k,'miss','未取得')}}));
  if(got)mergeLive(D,T,ORDER,TRUNK_NAME,live);
  const stamp=new Date(Date.now()+9*3600e3).toISOString().slice(11,16);
  D.live=got===SRC.length?'all':got?'part':'none';
  $('#asof').textContent=dot(D.snapshot)+(got?' '+stamp:'');
  $('#asofLbl').textContent=got===SRC.length?'ライブ取得':got?'一部ライブ':'保存データ';
  $('.asof').title=got?'研究台帳・知識倉庫・OBL記録の公開用シートを開いた時点で読み込みました（シート側の反映は最大5分ほど遅れます）':'シートを読めなかったため、保存済みのデータ（'+dot(data.snapshot)+'時点）を表示しています';
  $('.asof').dataset.mode=D.live;
  boot.set('world','run','構築中');
  days=span(D.start,D.snapshot);
  $('#slider').max=days.length-1;$('#goal').textContent=D.goal.replace(/。$/,'');
  $('#tlStart').textContent=md(D.start)+' 研究開始';$('#tlEnd').textContent=md(D.snapshot)+' 最新の記録'+(got===SRC.length?'（ライブ '+stamp+'）':got?'（一部ライブ）':'（保存データ）');
  try{initGL();buildCity();buildOrigin();buildCore();fit()}catch(err){console.error(err);renderer=null;$('#glmsg').hidden=false;$('#glmsg').textContent='この端末では3D表示を開けませんでした。下の一覧で研究の記録を見られます。'}
  sections();setWorld(world,false);setDay(days.length-1);
  if(renderer){renderer.compile?.(scenes[world].scene,scenes[world].cam);requestAnimationFrame(tick)}
  boot.set('world','ok',renderer?'完了':'一覧のみ');boot.done();
}
load().catch(err=>{console.error(err);boot.set('base','miss','読めません');$('#wTag').textContent='データを読み込めませんでした';
  const b=$('#boot');if(b){b.querySelector('.boot-note').textContent='データを読み込めませんでした。ページを再読み込みしてください。';b.classList.add('err')}});
