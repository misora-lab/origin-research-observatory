/* Live data: reads the published minimal sheet (ORIGIN サイト連携). Falls back to data.json. */
// Published-to-web base URL (…/spreadsheets/d/e/2PACX-…/pub). Empty = snapshot only.
export const LIVE_BASE='https://docs.google.com/spreadsheets/d/e/2PACX-1vQjVF57Tz_G1JsP3x4o3-N_JH4iT1Mgzfx-2Crvkx7CURreqeBd2BNQs5q-OPJBhLAyyEVVbu9HJjSJ/pub';
export const LIVE_GIDS={themes:0,nodes:101,obl:102};

export function csvUrl(key){
  const base=LIVE_BASE.replace(/\/pub(html)?(\?.*)?$/,'/pub');
  return base+'?gid='+LIVE_GIDS[key]+'&single=true&output=csv&t='+Date.now();
}
export function parseCSV(text){
  const rows=[];let row=[],f='',q=false;
  for(let i=0;i<text.length;i++){const c=text[i];
    if(q){if(c==='"'){if(text[i+1]==='"'){f+='"';i++}else q=false}else f+=c}
    else if(c==='"')q=true;else if(c===','){row.push(f);f=''}
    else if(c==='\n'||c==='\r'){if(c==='\r'&&text[i+1]==='\n')i++;row.push(f);rows.push(row);row=[];f=''}
    else f+=c}
  if(f!==''||row.length){row.push(f);rows.push(row)}
  const head=(rows.shift()||[]).map(h=>h.trim());
  return rows.filter(r=>r.some(v=>v.trim()!=='')).map(r=>Object.fromEntries(head.map((h,i)=>[h,(r[i]??'').trim()])));
}
export async function fetchCSV(key,ms=9000){
  if(!LIVE_BASE)throw new Error('not-configured');
  const ac=new AbortController(),t=setTimeout(()=>ac.abort(),ms);
  try{const r=await fetch(csvUrl(key),{signal:ac.signal,cache:'no-store'});
    if(!r.ok)throw new Error('HTTP '+r.status);
    const txt=await r.text();if(/^\s*</.test(txt))throw new Error('not-csv');
    const rows=parseCSV(txt);if(rows.some(x=>Object.values(x).some(v=>/^#(REF|VALUE|N\/A|ERROR)/.test(v))))throw new Error('sheet-error');
    return rows}
  finally{clearTimeout(t)}
}
const CIRC='①②③④⑤⑥⑦⑧⑨';
// The latest stage = the last line that names a stage (①〜⑨ or Step N); use the first stage mark in it.
function stageLine(cur){
  const lines=String(cur||'').split(/\n/).map(l=>l.replace(/【[^】]*】/g,'').trim()).filter(l=>/[①-⑨]|Step\s*\d/i.test(l));
  const l=lines.at(-1)||'';const i=l.search(/[①-⑨]|Step\s*\d/i);return i<0?'':l.slice(i);
}
export function parseReach(cur){
  const s=stageLine(cur);const m=s.match(/^[①-⑨]/);if(m)return {reach:CIRC.indexOf(m[0])+1,total:9};
  const st=s.match(/^Step\s*(\d+)/i);if(st)return {reach:Number(st[1]),total:5};
  return null;
}
export const stageText=cur=>stageLine(cur)||String(cur||'');
const first=(s,n)=>{s=String(s||'').split(/[。／\n]/)[0].trim();return s.length>n?s.slice(0,n-1)+'…':s};
const num=v=>v===''||v==null||isNaN(Number(v))?null:Number(v);
export function jstToday(){return new Date(Date.now()+9*3600e3).toISOString().slice(0,10)}

/* Merge live rows into the snapshot D (mutates). Returns a summary of what changed. */
export function mergeLive(D,T,order,trunkName,live){
  const today=jstToday(),date=today>D.snapshot?today:D.snapshot,changed=[];
  if(live.themes){
    const pl=live.themes.find(r=>r.planned)?.planned;if(num(pl))D.planned=num(pl);
    for(const r of live.themes){if(!/^R\d+/.test(r.id)||!r.status)continue;
      let t=D.themes.find(x=>x.id===r.id);const pr=parseReach(r.current);
      const last=D.events.filter(e=>e.id===r.id).at(-1);
      if(!t){let id=r.knowledgeId,g=null;while(id&&T.by[id]){if(T.by[id].kind==='trunk')g=trunkName[id]||T.by[id].name;id=T.by[id].parent}
        t={id:r.id,name:r.name,short:r.name.replace(/（.*$/,''),group:g||'所属候補',totalStages:pr?.total||9,stages:[]};D.themes.push(t);order.push(r.id)}
      const total=t.totalStages||pr?.total||9,reach=pr?Math.min(total,pr.reach):(last?.reach||0);
      const moved=!last||reach!==last.reach||(r.status==='完了')!==(t.status==='完了');
      Object.assign(t,{name:r.name||t.name,knowledgeId:r.knowledgeId||t.knowledgeId||null,status:r.status,docs:num(r.docs),read:num(r.read),
        next:first(r.next,64)||t.next});
      if(moved||!t.stage)t.stage=first(stageText(r.current),40);
      if(moved){D.events.push({date,id:r.id,title:first(stageText(r.current),40),detail:'研究台帳の現在地より',status:r.status,reach,live:true});changed.push(r.id)}
    }
    D.events.sort((a,b)=>a.date<b.date?-1:a.date>b.date?1:0);
  }
  if(live.nodes){
    const old=Object.fromEntries(D.nodes.map(n=>[n.id,n]));const idx=D.links.find(l=>/Node/.test(l.title))?.url||'';
    D.nodes=live.nodes.filter(r=>/^KN-/.test(r.id)).map(r=>{const o=old[r.id]||{};const m=r.id.match(/^KN-(R\d+)/);
      return {id:r.id,title:r.title,layer:r.layer,status:r.status,date:/^\d{4}-\d\d-\d\d$/.test(r.updated)?r.updated:(o.date||date),
        theme:m?m[1]:'ROOT',url:o.url||idx,verification:o.verification||''}});
    if(D.draft&&D.nodes.some(n=>n.theme===D.draft.id))D.draft=null;
  }
  if(live.obl){
    D.obl=live.obl.filter(r=>/^\d{4}-\d\d-\d\d$/.test(r.date)&&num(r.hours)!=null).map(r=>({date:r.date,hours:num(r.hours)}));
  }
  D.snapshot=date;D.sourceMode='live';
  return changed;
}
