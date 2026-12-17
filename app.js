{
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
const cv=$('#world'), g=cv.getContext('2d');
const WORLDS={
  city:{name:'Living City',tag:'研究が積み上がるほど、都市が育つ'},
  origin:{name:'The Origin',tag:'知識がつながり、ひとつの体系になる'},
  core:{name:'Research Core',tag:'研究全体を、計器で観測する'}
};
const ORDER=['R001','R002','R061','R125','R003','R004'];
let D=null, days=[], di=0, world='city', S=null, sel=null, anchors=[];
let W=0,H=0,dpr=1, grow=1, growAt=0, yaw=0.6, drag=null, playT=null, shown={};
try{const w=localStorage.getItem('origin.world');if(WORLDS[w])world=w}catch(e){}

/* ---------- helpers ---------- */
const dot=d=>d.replaceAll('-','.');
const md=d=>Number(d.slice(5,7))+'/'+Number(d.slice(8));
function span(a,b){const r=[];const d=new Date(a+'T00:00:00Z'),e=new Date(b+'T00:00:00Z');while(d<=e&&r.length<4000){r.push(d.toISOString().slice(0,10));d.setUTCDate(d.getUTCDate()+1)}return r}
function hash(s){let h=2166136261;for(const c of String(s)){h^=c.charCodeAt(0);h=Math.imul(h,16777619)}return h>>>0}
function rng(seed){let a=seed>>>0;return()=>{a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
const ease=x=>1-Math.pow(1-Math.max(0,Math.min(1,x)),3);
const stag=(i,n)=>ease(grow*1.6-(n>1?i/(n-1):0)*.6);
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
  const nodes=D.nodes.filter(n=>n.date<=date);
  const obl=D.obl.filter(o=>o.date<=date);
  const docs=cur?themes.reduce((a,t)=>a+(t.docs||0),0):null;
  const read=cur?themes.reduce((a,t)=>a+(t.read||0),0):null;
  return {date,cur,themes,nodes,obl,docs,read,hours:obl.reduce((a,o)=>a+o.hours,0),
    complete:themes.filter(isDone).length,reach:themes.reduce((a,t)=>a+t.reach,0),total:themes.reduce((a,t)=>a+t.total,0),events:ev};
}

/* ---------- canvas ---------- */
function resize(){const r=cv.getBoundingClientRect();dpr=Math.min(devicePixelRatio||1,2);W=r.width;H=r.height;cv.width=Math.round(W*dpr);cv.height=Math.round(H*dpr)}
function poly(pts,fill,stroke,lw=1){g.beginPath();pts.forEach((p,i)=>i?g.lineTo(p[0],p[1]):g.moveTo(p[0],p[1]));g.closePath();if(fill){g.fillStyle=fill;g.fill()}if(stroke){g.strokeStyle=stroke;g.lineWidth=lw;g.stroke()}}
function seg(a,b,c,w=1){g.strokeStyle=c;g.lineWidth=w;g.beginPath();g.moveTo(a[0],a[1]);g.lineTo(b[0],b[1]);g.stroke()}
function text(s,x,y,size,c,al='center',wt=400){g.font=wt+' '+size+'px "Inter Tight","Noto Sans JP",sans-serif';g.fillStyle=c;g.textAlign=al;g.textBaseline='middle';g.fillText(s,x,y)}
function glow(x,y,r,c,a){const gr=g.createRadialGradient(x,y,0,x,y,r);gr.addColorStop(0,c.replace('A',a));gr.addColorStop(1,c.replace('A',0));g.fillStyle=gr;g.fillRect(x-r,y-r,r*2,r*2)}
const safeTop=()=>W<600?150:W<900?170:110, safeBot=()=>W<600?340:W<900?240:140;

/* ===== Living City ===== */
const DIST={R001:[-7,-4],R004:[-3,-8],R061:[-8,4],R125:[6,-5],R003:[7,3],R002:[0,7],ROOT:[0,0]};
function city(t){
  const C=24,R=21,X0=-C/2,Y0=-R/2, sp=C+R;
  const top=safeTop(),bot=safeBot();
  const s=Math.min(W*.96/(sp*.866),(H-top-bot)/(sp*.5+9));
  const cx=W/2, cy=top+(H-top-bot)*.62;
  const iso=(x,y,z=0)=>[cx+(x-y)*.866*s, cy+(x+y)*.5*s-z*s];
  // ground slab
  const c4=[iso(X0,Y0),iso(X0+C,Y0),iso(X0+C,Y0+R),iso(X0,Y0+R)];
  const th=.7*s;
  poly([c4[1],c4[2],[c4[2][0],c4[2][1]+th],[c4[1][0],c4[1][1]+th]],'#0b0d10');
  poly([c4[3],c4[2],[c4[2][0],c4[2][1]+th],[c4[3][0],c4[3][1]+th]],'#08090b');
  const lg=g.createLinearGradient(c4[0][0],c4[0][1],c4[2][0],c4[2][1]);lg.addColorStop(0,'#15181d');lg.addColorStop(1,'#0b0d10');
  poly(c4,lg,'rgba(220,228,236,.22)');
  g.lineWidth=1;
  for(let i=1;i<C;i++)seg(iso(X0+i,Y0),iso(X0+i,Y0+R),'rgba(220,228,236,.045)');
  for(let j=1;j<R;j++)seg(iso(X0,Y0+j),iso(X0+C,Y0+j),'rgba(220,228,236,.045)');
  text(D.cityScale.items+' 区画　セマンティックツリー基本階層',c4[2][0],c4[2][1]+th+18,12,'rgba(160,168,178,.9)');
  if(!S.themes.length)return;
  // roads (tree links from the goal)
  const rp=ease(grow*1.4);
  for(const th2 of S.themes){
    const [dx,dy]=DIST[th2.id]||[0,0];
    const a=iso(.5,.5,.02),m=iso(dx+.8,.5,.02),b=iso(dx+.8,dy+.8,.02);
    const lenA=Math.abs(dx),lenB=Math.abs(dy),tot=lenA+lenB||1,k=rp*tot;
    const pA=k<lenA?[a[0]+(m[0]-a[0])*k/lenA,a[1]+(m[1]-a[1])*k/lenA]:m;
    const pB=k>lenA?[m[0]+(b[0]-m[0])*Math.min(1,(k-lenA)/(lenB||1)),m[1]+(b[1]-m[1])*Math.min(1,(k-lenA)/(lenB||1))]:m;
    for(const [w,al] of [[6,.06],[2,.35]]){g.strokeStyle='rgba(244,234,214,'+al+')';g.lineWidth=w;g.beginPath();g.moveTo(a[0],a[1]);g.lineTo(pA[0],pA[1]);if(k>lenA)g.lineTo(pB[0],pB[1]);g.stroke()}
  }
  // collect buildings
  const B=[];
  B.push({x:-.1,y:-.1,w:1.2,d:1.2,h:7.5*ease(grow*1.3),k:'goal'});
  const nodeBy={};S.nodes.forEach(n=>{(nodeBy[n.theme]=nodeBy[n.theme]||[]).push(n)});
  const ring=[];for(let r=2;r<=5;r++)for(let i=-r;i<=r;i++)for(const [a,b] of [[i,-r],[i,r],[-r,i],[r,i]])if(!ring.some(p=>p[0]===a&&p[1]===b))ring.push([a,b]);
  ring.sort((p,q)=>Math.hypot(...p)-Math.hypot(...q));
  const placeNodes=(list,cx0,cy0,id)=>list.forEach((n,i)=>{const [ox,oy]=ring[i%ring.length];const r=rng(hash(n.id));
    B.push({x:cx0+ox*.9+.15,y:cy0+oy*.9+.15,w:.62,d:.62,h:(.7+r()*1.8)*stag(i,list.length),k:'node',st:n.status,th:id})});
  S.themes.forEach((t,i)=>{const [x,y]=DIST[t.id]||[0,0];
    B.push({x,y,w:1.7,d:1.7,h:t.reach*.95*stag(i,S.themes.length),k:'tower',t,i});
    placeNodes(nodeBy[t.id]||[],x+.4,y+.4,t.id)});
  placeNodes(nodeBy.ROOT||[],.1,.1,'ROOT');
  B.sort((a,b)=>(a.x+a.y+a.w)-(b.x+b.y+b.w));
  anchors=[];
  const now=t/1000;
  for(const b of B){
    if(b.h<.02)continue;
    const p=(x,y,z)=>iso(x,y,z);
    const {x,y,w,d,h}=b;
    const R=[p(x+w,y,0),p(x+w,y+d,0),p(x+w,y+d,h),p(x+w,y,h)], L=[p(x,y+d,0),p(x+w,y+d,0),p(x+w,y+d,h),p(x,y+d,h)], T=[p(x,y,h),p(x+w,y,h),p(x+w,y+d,h),p(x,y+d,h)];
    if(b.k==='node'&&b.st==='仮説'){[R,L,T].forEach(f=>poly(f,null,'rgba(200,208,216,.4)',.8));continue}
    const lit=b.k==='goal'||(b.k==='tower'&&isDone(b.t))||(b.k==='node'&&b.st==='確定');
    const selT=b.k==='tower'&&b.t.id===sel;
    poly(R,lit?'#20252c':'#171a1f',null);
    poly(L,lit?'#2b3139':'#1d2127',null);
    poly(T,lit?'#cfd6de':'#3a414a','rgba(240,244,248,.5)',.6);
    // windows
    if(b.k!=='goal'){
      const floors=Math.max(1,Math.round(h/.95*(b.k==='node'?2:1)));
      const ratio=S.read!=null&&b.k==='tower'&&b.t.docs?b.t.read/b.t.docs:.4;
      for(let f=0;f<floors;f++)for(let c=0;c<3;c++){
        const z=(f+.5)/floors*h, u=(c+.5)/3;
        const on=b.k==='tower'?(lit||rng(hash(b.t.id+f+'-'+c))()<Math.max(.15,ratio)):lit;
        const col=on?'rgba(244,236,220,.85)':'rgba(140,150,160,.18)';
        const a=p(x+w,y+u*d,z), q=p(x+u*w,y+d,z);
        g.fillStyle=col;g.fillRect(a[0]-1.2,a[1]-1,2.4,2);g.fillRect(q[0]-1.2,q[1]-1,2.4,2);
      }
    }
    if(b.k==='tower'){
      const tp=p(x+w/2,y+d/2,h);
      if(!isDone(b.t)&&grow>.9){ // scaffold floor + crane
        const hh=.95, S2=[[x,y],[x+w,y],[x+w,y+d],[x,y+d]];
        g.strokeStyle='rgba(222,214,196,.55)';g.lineWidth=.8;
        S2.forEach(([a,c])=>seg(p(a,c,h),p(a,c,h+hh),'rgba(222,214,196,.55)',.8));
        poly(S2.map(([a,c])=>p(a,c,h+hh)),null,'rgba(222,214,196,.55)',.8);
        const m0=p(x+.2,y+.2,h+hh),m1=p(x+.2,y+.2,h+hh+2.2),j=p(x+.2+2.2*Math.cos(now*.25),y+.2-2.2*Math.sin(now*.25)*.6,h+hh+2.1);
        seg(m0,m1,'rgba(222,214,196,.7)',1.2);seg(m1,j,'rgba(222,214,196,.7)',1);
        seg(j,[j[0],j[1]+s*1.2],'rgba(222,214,196,.35)',.6);
      }else if(isDone(b.t)){glow(tp[0],tp[1],s*3,'rgba(244,236,220,A)',.35)}
      const lab=p(x+w/2,y+d/2,h+(isDone(b.t)?1.2:3.6));
      const name=b.t.short||b.t.name;
      g.font='500 13px "Noto Sans JP",sans-serif';const tw=g.measureText(name).width+22;
      poly([[lab[0]-tw/2,lab[1]-24],[lab[0]+tw/2,lab[1]-24],[lab[0]+tw/2,lab[1]+12],[lab[0]-tw/2,lab[1]+12]],selT?'rgba(30,34,40,.95)':'rgba(10,12,14,.78)',selT?'rgba(244,234,214,.9)':'rgba(220,228,236,.25)');
      text(b.t.id+'  '+b.t.reach+'/'+b.t.total,lab[0],lab[1]-13,11,'rgba(160,168,178,1)');
      text(name,lab[0],lab[1]+2,13,'#eef1f4','center',500);
      anchors.push({id:b.t.id,x:lab[0],y:lab[1]-6,r:Math.max(40,tw/2)});
      anchors.push({id:b.t.id,x:tp[0],y:tp[1]+h*s*.4,r:30});
    }
    if(b.k==='goal'){const tp=p(x+w/2,y+d/2,h);glow(tp[0],tp[1],s*4,'rgba(255,248,232,A)',.55);
      seg(tp,p(x+w/2,y+d/2,h+1.6),'rgba(255,255,255,.8)',1.2);
      text(D.goal.replace(/。$/,''),tp[0],tp[1]-s*2.4,12,'rgba(244,236,220,.95)','center',500)}
  }
}

/* ===== The Origin ===== */
let G=null;
function buildGraph(){
  const byId={};D.tree.forEach(n=>byId[n.id]={...n,kids:[]});
  D.tree.forEach(n=>{if(n.parent&&byId[n.parent])byId[n.parent].kids.push(n.id)});
  const leaves=D.tree.filter(n=>n.theme);
  const dirs={};const N=leaves.length;
  leaves.forEach((l,i)=>{const yv=1-(i+.5)/N*2,r=Math.sqrt(1-yv*yv),a=i*2.39996;dirs[l.id]=[Math.cos(a)*r,yv*.8,Math.sin(a)*r]});
  const depth={根:0,幹:.32,太い枝:.5,細い枝:.66,葉:.84,追加候補:.84};
  const P={};
  const leafOf=id=>{const n=byId[id];return n.theme?[id]:n.kids.flatMap(leafOf)};
  D.tree.forEach(n=>{if(n.type==='根'){P[n.id]=[0,0,0];return}
    const ls=leafOf(n.id);let v=[0,0,0];ls.forEach(l=>{const d=dirs[l];if(d){v[0]+=d[0];v[1]+=d[1];v[2]+=d[2]}});
    const L=Math.hypot(...v)||1,r=depth[n.type]??.6;P[n.id]=[v[0]/L*r,v[1]/L*r,v[2]/L*r]});
  const kn=D.nodes.map((n,i)=>{const leaf=leaves.find(l=>l.theme===n.theme);const r=rng(hash(n.id));
    if(!leaf)return{...n,pos:[(r()-.5)*.3,(r()-.5)*.3,(r()-.5)*.3],parent:'ROOT'};
    const d=dirs[leaf.id];let v=[d[0]+(r()-.5)*.9,d[1]+(r()-.5)*.9,d[2]+(r()-.5)*.9];const L=Math.hypot(...v),rr=.92+r()*.2;
    return{...n,pos:v.map(x=>x/L*rr),parent:leaf.id}});
  kn.forEach(a=>{a.near=kn.filter(b=>b!==a&&b.parent===a.parent).map(b=>[b,Math.hypot(...a.pos.map((x,i)=>x-b.pos[i]))]).sort((p,q)=>p[1]-q[1]).slice(0,2).map(x=>x[0].id)});
  const dust=[];D.themes.forEach(t=>{const leaf=leaves.find(l=>l.theme===t.id);const d=leaf?dirs[leaf.id]:[0,0,0];const r=rng(hash(t.id+'dust'));
    for(let i=0;i<(t.docs||0);i++){let v=[d[0]+(r()-.5)*1.6,d[1]+(r()-.5)*1.4,d[2]+(r()-.5)*1.6];const L=Math.hypot(...v)||1,rr=.55+r()*.6;dust.push({p:v.map(x=>x/L*rr),th:t.id,read:i<(t.read||0)})}});
  G={byId,P,kn,dust,leaves};
}
function origin(t){
  if(!G)buildGraph();
  const top=safeTop(),bot=safeBot();
  const cx=W/2,cy=top+(H-top-bot)*.52,R=Math.min(W*.36,(H-top-bot)*.44);
  if(!reduce&&!drag)yaw+=.0018;
  const cy2=Math.cos(yaw),sy=Math.sin(yaw),tilt=.32,ct=Math.cos(tilt),st=Math.sin(tilt);
  const proj=v=>{let [x,y,z]=[v[0]*1.28,v[1]*.95,v[2]*1.05];let X=x*cy2-z*sy,Z=x*sy+z*cy2;let Y=y*ct-Z*st;Z=y*st+Z*ct;const f=2.8/(2.8+Z);return[cx+X*R*f,cy-Y*R*f,Z,f]};
  // floor light
  const fl=g.createRadialGradient(cx,cy+R*1.05,0,cx,cy+R*1.05,R*1.1);fl.addColorStop(0,'rgba(220,226,234,.16)');fl.addColorStop(1,'rgba(220,226,234,0)');
  g.save();g.translate(cx,cy+R*1.05);g.scale(1,.22);g.translate(-cx,-(cy+R*1.05));g.fillStyle=fl;g.fillRect(cx-R*1.2,cy+R*1.05-R*1.2,R*2.4,R*2.4);g.restore();
  if(!S.themes.length)return;
  const live=new Set(S.themes.map(x=>x.id));
  const vis=new Set();
  G.leaves.forEach(l=>{if(live.has(l.theme)){let id=l.id;while(id&&G.byId[id]){vis.add(id);id=G.byId[id].parent}}});
  vis.add('ROOT');
  const knVis=G.kn.filter(n=>S.nodes.some(m=>m.id===n.id));
  const a=ease(grow*1.3);
  // dust (documents) only when the count is known
  if(S.docs!=null)for(const d of G.dust){if(!live.has(d.th))continue;const q=proj(d.p.map(x=>x*(.4+.6*a)));g.fillStyle=d.read?'rgba(236,240,246,'+(.5*q[3])+')':'rgba(180,190,200,'+(.22*q[3])+')';g.fillRect(q[0],q[1],d.read?1.6:1.1,d.read?1.6:1.1)}
  // edges
  const E=[];
  vis.forEach(id=>{const n=G.byId[id];if(n.parent&&vis.has(n.parent))E.push([G.P[id],G.P[n.parent],.55]);if(n.type==='追加候補')E.push([G.P[id],G.P.ROOT,.25])});
  knVis.forEach(n=>{E.push([n.pos,G.P[n.parent]||[0,0,0],.3]);n.near.forEach(o=>{const m=knVis.find(x=>x.id===o);if(m&&n.id<m.id)E.push([n.pos,m.pos,.2])})});
  for(const [p1,p2,al] of E){const A=proj(p1),B=proj(p2.map((x,i)=>p1[i]+(x-p1[i])*1));const k=a;
    seg(A,[A[0]+(B[0]-A[0])*k,A[1]+(B[1]-A[1])*k],'rgba(214,222,232,'+(al*(A[3]+B[3])/2.2)+')',.8)}
  // points
  const pts=[];
  vis.forEach(id=>{const n=G.byId[id];pts.push({q:proj(G.P[id].map(x=>x*a)),n,tree:true})});
  knVis.forEach((n,i)=>pts.push({q:proj(n.pos.map(x=>x*a)),n,i}));
  pts.sort((p,q)=>q.q[2]-p.q[2]);
  anchors=[];
  for(const o of pts){const [x,y,,f]=o.q;
    if(o.tree){const ty=o.n.type, r=(ty==='根'?7:ty==='葉'||ty==='追加候補'?5:3.6)*f;
      glow(x,y,r*(ty==='根'?9:5),'rgba(240,244,250,A)',ty==='根'?.45:.22);
      g.beginPath();g.arc(x,y,r,0,7);g.fillStyle='#f4f7fa';g.fill();
      if(o.n.theme){const th=S.themes.find(z=>z.id===o.n.theme);const on=o.n.theme===sel;
        if(on){g.beginPath();g.arc(x,y,r+7,0,7);g.strokeStyle='rgba(223,232,246,.9)';g.lineWidth=1;g.stroke()}
        text(th?.short||o.n.title,x+r+10,y-1,13,on?'#ffffff':'rgba(220,228,236,.9)','left',500);
        text((th?th.reach+'/'+th.total+' 工程':''),x+r+10,y+15,11,'rgba(150,160,170,.9)','left');
        anchors.push({id:o.n.theme,x,y,r:34})}
      if(ty==='根')text(D.goal.replace(/。$/,''),x,y-22,13,'rgba(244,247,250,.95)','center',500);
    }else{const r=(o.n.status==='確定'?3.2:2.6)*f*stag(o.i,knVis.length);
      g.beginPath();g.arc(x,y,Math.max(.1,r),0,7);
      if(o.n.status==='仮説'){g.strokeStyle='rgba(230,236,242,.8)';g.lineWidth=.9;g.stroke()}else{g.fillStyle=o.n.status==='確定'?'#ffffff':'rgba(214,222,232,.85)';g.fill()}}
  }
  text('ドラッグで回転',W/2,top-12,12,'rgba(124,133,144,.9)');
}

/* ===== Research Core ===== */
function core(t){
  const top=safeTop(),bot=safeBot();
  const cx=W/2,cy=top+(H-top-bot)*.5,R=Math.min(W<600?W*.26:W*.3,(H-top-bot)*.4);
  const now=t/1000, a=ease(grow*1.2), acc='rgba(143,185,230,';
  // podium
  for(const [k,al] of [[1.25,.5],[1.4,.18]]){g.save();g.translate(cx,cy+R*1.18);g.scale(1,.16);g.beginPath();g.arc(0,0,R*k,0,7);g.restore();g.strokeStyle='rgba(235,240,246,'+al+')';g.lineWidth=1.4;g.stroke()}
  // ticks
  for(let i=0;i<180;i++){const an=i/180*Math.PI*2-Math.PI/2,l=i%15?4:10;const r0=R*1.12;
    seg([cx+Math.cos(an)*r0,cy+Math.sin(an)*r0],[cx+Math.cos(an)*(r0+l),cy+Math.sin(an)*(r0+l)],'rgba(200,210,222,'+(i%15?.18:.45)+')',1)}
  // sweep
  if(g.createConicGradient){const sa=reduce?0:now*.6;const cg=g.createConicGradient(sa,cx,cy);cg.addColorStop(0,acc+'0)');cg.addColorStop(.9,acc+'0)');cg.addColorStop(1,acc+'.22)');
    g.beginPath();g.moveTo(cx,cy);g.arc(cx,cy,R*1.1,0,7);g.fillStyle=cg;g.fill()}
  const ring=(r,w,from,len,col)=>{g.beginPath();g.arc(cx,cy,r,from,from+Math.max(0,len));g.strokeStyle=col;g.lineWidth=w;g.lineCap='butt';g.stroke()};
  anchors=[];
  const n=S.themes.length;
  if(n){const sg=Math.PI*2/n,gap=.05;
    S.themes.forEach((th,i)=>{const f0=-Math.PI/2+i*sg+gap;const L=sg-gap*2;
      ring(R,14,f0,L,'rgba(200,210,222,.08)');
      const on=th.id===sel;
      ring(R,14,f0,L*th.p*stag(i,n),isDone(th)?'#eef2f6':acc+(on?1:.75)+')');
      const mid=f0+L/2,lx=cx+Math.cos(mid)*(R*1.32),ly=cy+Math.sin(mid)*(R*1.32);
      const al=Math.cos(mid)>.25?'left':Math.cos(mid)<-.25?'right':'center';
      text(th.short||th.name,lx,ly-8,13,on?'#ffffff':'rgba(220,228,236,.92)',al,500);
      text(th.id+'  '+th.reach+'/'+th.total,lx,ly+9,11,'rgba(150,160,170,.95)',al);
      anchors.push({id:th.id,x:lx,y:ly,r:46});anchors.push({id:th.id,x:cx+Math.cos(mid)*R,y:cy+Math.sin(mid)*R,r:24});
    })}
  // middle ring: read share of documents
  ring(R*.78,3,-Math.PI/2,Math.PI*2,'rgba(200,210,222,.08)');
  if(S.docs)ring(R*.78,3,-Math.PI/2,Math.PI*2*(S.read/S.docs)*a,'rgba(238,242,246,.8)');
  // inner ring: completed vs all registered themes
  ring(R*.7,2,-Math.PI/2,Math.PI*2,'rgba(200,210,222,.08)');
  if(D.planned)ring(R*.7,2,-Math.PI/2,Math.PI*2*(S.complete/D.planned)*a,acc+'1)');
  // centre readout: cumulative stages reached (only grows as research advances)
  text('積み上げた工程',cx,cy-R*.36,13,'rgba(160,170,182,1)');
  text(String(Math.round(S.reach*a)),cx,cy-R*.08,Math.max(34,R*.34),'#f2f5f8','center',300);
  text('着手した '+S.themes.length+' 研究の到達工程の合計',cx,cy+R*.2,Math.min(12,R*.1),'rgba(170,180,192,1)');
  text('精読 '+(S.docs?S.read+'/'+S.docs:'—')+'　・　完了 '+S.complete+'/'+D.planned+' テーマ',cx,cy+R*.36,Math.min(11,R*.09),'rgba(130,140,152,1)');
}

/* ---------- loop ---------- */
function frame(t){
  if(S&&W){grow=reduce?1:Math.min(1,(t-growAt)/1700);
    g.setTransform(dpr,0,0,dpr,0,0);g.clearRect(0,0,W,H);
    try{(world==='city'?city:world==='origin'?origin:core)(t)}catch(e){console.error(e)}}
  requestAnimationFrame(frame);
}

/* ---------- HUD ---------- */
function count(el,to,dec=0){
  if(to==null){el.textContent='—';shown[el.dataset.k]=null;return}
  const from=shown[el.dataset.k]??0;shown[el.dataset.k]=to;
  if(reduce){el.textContent=to.toFixed(dec);return}
  const t0=performance.now();
  const f=t=>{const p=ease((t-t0)/900);el.textContent=(from+(to-from)*p).toLocaleString('ja-JP',{minimumFractionDigits:dec,maximumFractionDigits:dec});if(p<1&&shown[el.dataset.k]===to)requestAnimationFrame(f)};
  requestAnimationFrame(f);
}
function hud(){
  const vals={started:S.themes.length,complete:S.complete,reach:S.reach,docs:S.docs,nodes:S.nodes.length,hours:S.hours};
  $$('.m b').forEach(el=>count(el,vals[el.dataset.k],Number(el.dataset.dec||0)));
  $('#startedSub').textContent='/ '+D.planned+' 件';
  $('#reachSub').textContent='/ '+S.total+' 工程';
  $('#docsSub').textContent=S.docs==null?'当時は未記録':'精読 '+S.read+' 件';
  $('#hoursSub').textContent=S.obl.length+' 日分';
  $('#day').textContent=dot(S.date);
  const first=stateAt(D.start);
  const dT=S.themes.length-first.themes.length,dN=S.nodes.length-first.nodes.length,dH=S.hours-first.hours,dR=S.reach-first.reach;
  $('#delta').textContent=S.date===D.start?'研究を始めた日の景色です。':'研究開始日から　研究 +'+dT+'　工程 +'+dR+'　知識Node +'+dN+'　研究時間 +'+dH.toFixed(1)+'h';
  focus();
}
function focus(){
  const th=S.themes.find(x=>x.id===sel);
  if(!th){$('#focus').innerHTML='';return}
  $('#focus').innerHTML='<div class="id"><span>'+esc(th.id)+(th.knowledgeId?'　'+esc(th.knowledgeId):'')+'</span><span class="pill'+(isDone(th)?' done':'')+'">'+esc(th.status)+'</span></div>'+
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
      (t.next?'<div class="nx">'+esc(t.next)+'</div>':'')+'</button>'}).join('')+
    '';
  $('#research .sec-head').insertAdjacentHTML('afterend','');
  if(!$('.legend'))$('#themes').insertAdjacentHTML('afterend','<div class="legend"><span><i style="background:linear-gradient(#e7ebef,#9ea7b1)"></i>完了</span><span><i style="background:repeating-linear-gradient(135deg,rgba(200,208,216,.42) 0 4px,rgba(200,208,216,.12) 4px 8px)"></i>進行中・条件付き・仮</span><span><i style="background:rgba(200,208,216,.16)"></i>保留・記録なし</span></div>');
  $$('.theme').forEach(b=>b.onclick=()=>{pick(b.dataset.id);$('#stage').scrollIntoView({behavior:reduce?'auto':'smooth'})});
  nodes();
  const byDay={};D.events.forEach(e=>(byDay[e.date]=byDay[e.date]||[]).push(e));
  $('#log').innerHTML=Object.keys(byDay).sort().reverse().map(d=>'<li><time>'+esc(dot(d))+'</time><div class="ev">'+byDay[d].map(e=>{const t=D.themes.find(x=>x.id===e.id);
    return '<div class="e"><span>'+esc(e.id)+'</span><b>'+esc((t?.short||'')+'｜'+e.title)+'</b><span class="pill">'+esc(e.status)+'</span><small>'+esc(e.detail)+'</small></div>'}).join('')+'</div></li>').join('');
  $('#links').innerHTML=D.links.map(l=>'<a href="'+esc(l.url)+'" target="_blank" rel="noopener noreferrer">'+esc(l.title)+'<small>Google Sheets</small></a>').join('');
  $('#cityItems').textContent=D.cityScale.items;
  $('#nodeNote').textContent='索引に登録された知識Node '+D.nodes.length+' 件。'+(D.draft?D.draft.id+' の草案 '+D.draft.count+' 件（定義確定'+D.draft.confirmed+'・条件付き'+D.draft.conditional+'・仮説'+D.draft.hypothesis+'）は未登録のため別集計です。':'');
}
function nodes(){
  const q=$('#q').value.trim().toLowerCase();
  const list=D.nodes.filter(n=>!q||[n.id,n.title,n.layer,n.status,n.theme].join(' ').toLowerCase().includes(q));
  $('#nodes').innerHTML=list.length?list.map(n=>{const t=D.themes.find(x=>x.id===n.theme);
    return '<a class="node" href="'+esc(n.url||'#')+'" target="_blank" rel="noopener noreferrer"><div class="id"><span>'+esc(n.id)+'</span><span>'+esc(n.layer)+'・'+esc(n.status)+'</span></div><b>'+esc(n.title)+'</b><div class="id"><span>'+esc(t?t.short:'全体の原理')+'</span><span>'+esc(dot(n.date))+'</span></div></a>'}).join(''):'<div class="empty">一致するNodeはありません。</div>';
}

/* ---------- interaction ---------- */
function setDay(i,keep){if(!keep)stop();di=Math.max(0,Math.min(days.length-1,i));$('#slider').value=di;S=stateAt(days[di]);
  if(!S.themes.some(t=>t.id===sel))sel=S.events.at(-1)?.id||S.themes.at(-1)?.id||null;
  growAt=performance.now();hud();
  $('#prev').disabled=di===0;$('#next').disabled=di===days.length-1}
function pick(id){sel=id;focus();$$('.theme').forEach(b=>b.classList.toggle('sel',b.dataset.id===id))}
function setWorld(w,anim=true){if(!WORLDS[w])return;
  const go=()=>{world=w;document.documentElement.dataset.world=w;$('#wName').textContent=WORLDS[w].name;$('#wTag').textContent=WORLDS[w].tag;
    $$('.worlds button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.w===w)));try{localStorage.setItem('origin.world',w)}catch(e){}growAt=performance.now()};
  if(!anim||reduce){go();return}
  const st=$('#stage');st.classList.add('out');setTimeout(()=>{go();st.classList.remove('out')},360)}
function stop(){if(playT){clearInterval(playT);playT=null;$('#play').textContent='▶';$('#play').setAttribute('aria-label','研究開始日から再生')}}
function play(){if(playT){stop();return}if(di>=days.length-1)setDay(0,true);$('#play').textContent='❚❚';$('#play').setAttribute('aria-label','再生を止める');
  playT=setInterval(()=>{if(di>=days.length-1){stop();return}setDay(di+1,true)},1500)}

$$('.worlds button').forEach(b=>b.onclick=()=>{if(b.dataset.w!==world)setWorld(b.dataset.w)});
$('#slider').oninput=e=>setDay(Number(e.target.value));
$('#prev').onclick=()=>setDay(di-1);$('#next').onclick=()=>setDay(di+1);
$('#first').onclick=()=>setDay(0);$('#now').onclick=()=>setDay(days.length-1);
$('#play').onclick=play;
$('#q').oninput=nodes;
addEventListener('keydown',e=>{if(e.target.closest('input'))return;if(e.key==='ArrowLeft')setDay(di-1);if(e.key==='ArrowRight')setDay(di+1);if(['1','2','3'].includes(e.key))setWorld(['city','origin','core'][e.key-1])});
const hit=(x,y)=>{let best=null,bd=1e9;for(const a of anchors){const d=Math.hypot(a.x-x,a.y-y);if(d<a.r&&d<bd){bd=d;best=a}}return best};
cv.addEventListener('pointerdown',e=>{const r=cv.getBoundingClientRect();drag={x:e.clientX,y:e.clientY,yaw,moved:false,px:e.clientX-r.left,py:e.clientY-r.top}});
addEventListener('pointermove',e=>{if(drag){const dx=e.clientX-drag.x;if(Math.abs(dx)>4)drag.moved=true;if(world==='origin'&&drag.moved)yaw=drag.yaw+dx*.008}
  else if(e.target===cv){const r=cv.getBoundingClientRect();cv.style.cursor=hit(e.clientX-r.left,e.clientY-r.top)?'pointer':world==='origin'?'grab':'default'}});
addEventListener('pointerup',()=>{if(drag&&!drag.moved){const a=hit(drag.px,drag.py);if(a)pick(a.id)}drag=null});
const ro=new ResizeObserver(resize);ro.observe(cv);
addEventListener('claude:export',e=>e.detail?.setRows?.('#nodes',D?D.nodes.map(n=>({ID:n.id,タイトル:n.title,層:n.layer,状態:n.status,登録日:n.date,テーマ:n.theme,リンク:n.url})):[]));

fetch('data.json').then(r=>r.json()).then(data=>{
  D=data;days=span(D.start,D.snapshot);
  $('#slider').max=days.length-1;$('#asof').textContent=dot(D.snapshot);$('#goal').textContent=D.goal.replace(/。$/,'');
  $('#tlStart').textContent=md(D.start)+' 研究開始';$('#tlEnd').textContent=md(D.snapshot)+' 最新の記録';
  setWorld(world,false);setDay(days.length-1);sections();resize();requestAnimationFrame(frame);
}).catch(err=>{console.error(err);$('#wTag').textContent='データを読み込めませんでした（data.json）'});
}
