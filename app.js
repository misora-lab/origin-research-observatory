'use strict';
const $=s=>document.querySelector(s),$$=s=>Array.from(document.querySelectorAll(s));
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const COLORS={text:'#e8eef5',muted:'#a6afbd',dim:'#55616f',cyan:'#a5dbe8',done:'#addace',gold:'#dbc18c'};
const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
let base, imported=null, days=[], dayIndex=0, selected='R004', mode='city', filter='all', nodeQuery='', anim=0, animationStart=0, canvasHits=[], playback=null, renderEpoch=0, lastState=null;
const canvas=$('#visual'), ctx=canvas.getContext('2d'); let W=0,H=0,DPR=1;
const themeOrder=['R001','R002','R061','R125','R003','R004'];
const modes={city:{title:'Living City',label:'都市',legend:'全体地図：基本ツリー504項目を基準'},origin:{title:'The Origin',label:'知識ネットワーク',legend:'到達済みのツリーと索引Node'},core:{title:'Research Core',label:'司令室',legend:'全登録テーマ基準の完了率・個別の到達工程'}};
const dotDate=d=>d.replaceAll('-','.'), md=d=>d.slice(5).replace('-','/');
function todayJst(){let p=new Intl.DateTimeFormat('en-US',{timeZone:'Asia/Tokyo',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());let get=t=>p.find(x=>x.type===t).value;return get('year')+'-'+get('month')+'-'+get('day')}
function dates(from,to){let a=[],d=new Date(from+'T00:00:00Z'),end=new Date(to+'T00:00:00Z');while(d<=end&&a.length<3660){a.push(d.toISOString().slice(0,10));d.setUTCDate(d.getUTCDate()+1)}return a}
function latestDate(){return imported?.date||base.snapshot}
function day(){return days[dayIndex]}
function isComplete(t){return t.status==='完了'}
function visible(date=day()){
 const history=base.events.filter(e=>e.date<=date);
 const recent=date>=base.snapshot;
 const useImport=imported&&date===imported.date;
 let current=useImport?imported.themes:base.themes;
 let active=current.filter(t=>useImport||history.some(e=>e.id===t.id));
 if(!recent)active=base.themes.filter(t=>history.some(e=>e.id===t.id));
 const ts=active.map(t=>{
   const ev=history.filter(e=>e.id===t.id).at(-1);
   let reach=useImport?t.reach??ev?.reach??null:ev?.reach??null;
   const status=recent?t.status:ev?.status||'記録あり';
   return {...t,status,reach,stage:recent?t.stage:ev?.title||'記録あり',event:ev,docs:recent?t.docs:null,read:recent?t.read:null,limit:recent?t.limit:"過去の記録から再構成。未記録の当時値は非表示。",next:recent?t.next:"",history:history.filter(e=>e.id===t.id),current:recent};
 }).sort((a,b)=>{let aa=themeOrder.indexOf(a.id),bb=themeOrder.indexOf(b.id);return (aa<0?999:aa)-(bb<0?999:bb)||a.id.localeCompare(b.id)});
 const n=base.nodes.filter(n=>n.date<=date);const obl=base.obl.filter(o=>o.date<=date);
 const docs=recent&&ts.every(t=>Number.isFinite(t.docs))?ts.reduce((a,t)=>a+t.docs,0):null;
 const read=recent&&ts.every(t=>Number.isFinite(t.read))?ts.reduce((a,t)=>a+t.read,0):null;
 return {date,themes:ts,history,n,obl,docs,read,complete:ts.filter(isComplete).length,hours:Math.round(obl.reduce((a,o)=>a+o.hours,0)*10)/10,draft:base.draft.date<=date?base.draft:null,planned:recent?(useImport?imported.planned:base.planned):null,imported:!!useImport,recent};
}
function counter(el,val,dec=0){if(!el)return;const token=renderEpoch;let start=performance.now();if(val===null||!Number.isFinite(val)){el.textContent='—';return}const end=Number(val);function f(t){if(token!==renderEpoch)return;let p=reduce?1:Math.min(1,(t-start)/850),e=1-Math.pow(1-p,3),v=end*e;el.textContent=v.toLocaleString('ja-JP',{minimumFractionDigits:dec,maximumFractionDigits:dec});if(p<1)requestAnimationFrame(f)}requestAnimationFrame(f)}
function formatNum(n){return Number.isFinite(n)?n.toLocaleString('ja-JP'):'—'}
function pill(status){return '<span class="status-pill '+(status==='完了'?'done':'')+'">'+esc(status)+'</span>'}
function bar(p,cls=''){return '<div class="bar '+cls+'" style="--value:'+Math.max(0,Math.min(100,p))+'%"><b></b></div>'}
function ensureSelected(s){if(!s.themes.some(t=>t.id===selected))selected=s.history.at(-1)?.id||s.themes.at(-1)?.id||null}
function rebuildDays(){days=dates(base.start,latestDate());dayIndex=days.length-1;$('#timelineSlider').max=String(days.length-1);$('#timelineSlider').value=String(dayIndex);$('#timelineStart').textContent=md(days[0])+' 研究開始';$('#timelineEnd').textContent=md(days.at(-1))+' 現在'}
function changeDate(index,fromPlayback=false){if(!fromPlayback)stopPlayback();dayIndex=Math.max(0,Math.min(days.length-1,index));render(true)}
function stopPlayback(){if(playback!==null){clearInterval(playback);playback=null}$('#playIcon').textContent='▶';$('#playDate').setAttribute('aria-label','研究履歴を再生')}
function startPlayback(){if(playback!==null){stopPlayback();return}if(dayIndex===days.length-1)changeDate(0,true);$('#playIcon').textContent='Ⅱ';$('#playDate').setAttribute('aria-label','履歴再生を停止');playback=setInterval(()=>{if(dayIndex>=days.length-1){stopPlayback();return}changeDate(dayIndex+1,true)},1400)}
function setMode(next){if(!modes[next])return;mode=next;try{localStorage.setItem('origin.view',mode)}catch{}render(true)}
function selectTheme(id,scroll=false){if(!lastState?.themes.some(t=>t.id===id))return;selected=id;render(false);if(scroll)$('#inspector').scrollIntoView({block:'nearest',behavior:reduce?'auto':'smooth'})}
function render(doAnimate=true){
 lastState=visible();ensureSelected(lastState);renderEpoch++;
 const s=lastState, cur=dayIndex===days.length-1;
 $('#headerDate').textContent=dotDate(s.date);$('#headerStatus').textContent=s.imported?'CSV一時表示・自動同期なし':cur?'正本取得スナップショット':'過去の確認済み記録';
 $('#viewTitle').textContent=modes[mode].title;$('#viewKicker').textContent=modes[mode].label;$('#sceneLegend').textContent=modes[mode].legend;
 $$('[data-mode]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.mode===mode)));
 $('#timelineDate').textContent=dotDate(s.date);$('#timelineSlider').value=String(dayIndex);$('#timelineSlider').style.setProperty('--fill',dayIndex/(Math.max(1,days.length-1))*100+'%');$('#prevDate').disabled=dayIndex===0;$('#nextDate').disabled=cur;$('#todayBtn').disabled=cur;$('#timelineNote').textContent=cur?(s.imported?'CSV読込時点':'取得時点の正本'):'日付付き記録から再構成';
 $('#ticks').replaceChildren(...days.map((d,i)=>{let span=document.createElement('span');span.className='tick'+(base.events.some(e=>e.date===d)?' event':'')+(i===dayIndex?' active':'');span.title=d;return span}));
 $('#metricDate').textContent=md(s.date)+'時点'+(s.imported?'（テーマCSV）':'');
 const countEl=$('#sceneCount');if(doAnimate)counter(countEl,s.themes.length);else countEl.textContent=s.themes.length;
 renderInspector(s,doAnimate);renderMetrics(s,doAnimate);renderResearch(s);renderKnowledge(s,doAnimate);renderHistory(s);
 if(doAnimate)animateCanvas();else drawCanvas(1);
}
function renderInspector(s,animate){
 let t=s.themes.find(t=>t.id===selected);
 if(!t){$('#inspector').innerHTML='<span class="label">RESEARCH</span><h2>記録なし</h2><p class="inspect-copy">この日までの研究記録は見つかっていません。</p>';return}
 let reached=t.reach, total=t.totalStages, stats=t.id==='R004'&&s.draft?['草案Node',s.draft.count,'追跡した問い',100]:['資料数（台帳）',t.docs,'全文読了（台帳）',t.read];
 let html='<div class="inspect-top"><span class="label">SELECTED RESEARCH</span>'+pill(t.status)+'</div><div class="inspect-id">'+esc(t.id)+'</div><h2 class="inspect-title">'+esc(t.short||t.name)+'</h2><div class="inspect-progress"><div class="big"><span id="reachCount">'+(animate&&reached!=null?'0':formatNum(reached))+'</span><small>/ '+(total||'—')+'</small></div><span class="meta">到達工程<br>完了率ではない</span></div><div class="step-track" aria-label="研究工程の到達点">'+(total?Array.from({length:total},(_,i)=>'<i class="'+(reached!=null&&i<reached?'reached ':'')+(i===reached-1?'current':'')+'" style="animation-delay:'+i*35+'ms"></i>').join(''):'')+'</div><div class="inspect-stage">'+esc(t.stage)+'</div><div class="inspect-divider"></div><div class="inspect-stat-row">'+[0,2].map((x,i)=>'<div class="mini-stat"><span>'+esc(stats[x])+'</span><strong id="mini'+i+'">'+(animate&&stats[x+1]!=null?'0':formatNum(stats[x+1]))+'</strong></div>').join('')+'</div><div class="inspect-divider"></div><div class="inspect-next"><span class="label">'+(s.recent?'次の関門':'その日の到達記録')+'</span><p class="inspect-copy">'+esc(s.recent?(t.next||'次の一手は正本で確認'):(t.event?.detail||'記録のみ'))+'</p><p class="inspect-limit">'+esc(t.limit)+'</p></div><button class="detail-btn" id="detailBtn" type="button">研究の詳細を見る</button>';
 $('#inspector').innerHTML=html;$('#detailBtn').addEventListener('click',()=>showDetail(t.id));
 if(animate){counter($('#reachCount'),reached);counter($('#mini0'),stats[1]);counter($('#mini1'),stats[3])}
}
function renderMetrics(s,animate){
 let reference=s.planned??base.planned; let pct=reference?s.complete/reference*100:0;
 const vals=[{label:'完了した研究',value:s.complete,unit:'/ '+reference+' 件',desc:'全登録テーマの '+pct.toFixed(1)+'%（台帳上）',p:pct},{label:'着手したテーマ',value:s.themes.length,unit:'件',desc:s.planned!=null?'全登録テーマ '+s.planned+'件のうち':'日付付き記録がある範囲',p:s.planned?s.themes.length/s.planned*100:null},{label:'資料数',value:s.docs,unit:'件',desc:s.docs!=null?'研究テーマ別・合計':'当時の合計は未記録'},{label:'索引Node',value:s.n.length,unit:'件',desc:'索引の更新日が確認できるもの'},{label:'OBL実行時間',value:s.hours,dec:1,unit:'h',desc:s.obl.length+' 日分の記録（未報告除外）',p:null}];
 $('#metrics').innerHTML=vals.map((m,i)=>'<article class="metric"><label>'+m.label+'</label><div class="metric-val"><strong id="metric'+i+'">'+(animate&&m.value!=null?'0':formatNum(m.value))+'</strong><span>'+m.unit+'</span></div><small>'+m.desc+'</small>'+(m.p!=null?bar(m.p):'')+'</article>').join('');
 if(animate)vals.forEach((m,i)=>counter($('#metric'+i),m.value,m.dec||0));
}
function renderResearch(s){
 let ts=s.themes.filter(t=>filter==='all'||(filter==='complete'?isComplete(t):!isComplete(t)));
 $('#researchGrid').innerHTML=ts.length?ts.map(t=>'<button type="button" class="research-card '+(t.id===selected?'selected':'')+'" data-id="'+esc(t.id)+'"><div class="card-row"><span class="card-id">'+esc(t.id)+' / '+esc(t.group||'研究')+'</span>'+pill(t.status)+'</div><h3>'+esc(t.short||t.name)+'</h3><p class="card-stage">'+esc(t.stage)+'</p><div class="card-bottom"><span class="card-reach">'+formatNum(t.reach)+'<small>/ '+(t.totalStages||'—')+' 到達</small></span><span class="card-meta">'+(t.docs!=null?formatNum(t.docs)+' 資料':esc(t.event?.date?md(t.event.date)+' 記録':'資料数未記録'))+'</span></div></button>').join(''):'<div class="empty">この時点に該当する研究はありません。</div>';
 $$('.research-card').forEach(b=>b.addEventListener('click',()=>{selectTheme(b.dataset.id,true)}));
}
function renderKnowledge(s,animate){
 let confirmed=s.n.filter(n=>n.status==='確定').length, conditional=s.n.filter(n=>n.status==='条件付き').length, hypothesis=s.n.filter(n=>n.status==='仮説').length, other=s.n.length-confirmed-conditional-hypothesis;
 let data=[{v:confirmed,c:'#a5d6ca',l:'確定'},{v:conditional,c:'#d7ba84',l:'条件付き'},{v:hypothesis,c:'#848e9f',l:'仮説'},{v:other,c:'#505969',l:'その他'}];
 $('#knowledgeSummary').innerHTML='<span class="label">REGISTERED INDEX</span><div class="knowledge-n"><strong id="knCount">'+(animate?'0':s.n.length)+'</strong><span>索引掲載Node</span></div><div class="node-breakdown">'+data.filter(x=>x.v).map(x=>'<span style="width:'+(x.v/Math.max(1,s.n.length)*100)+'%;background:'+x.c+'"></span>').join('')+'</div><div class="node-split">'+data.filter(x=>x.v||x.l!=='その他').map(x=>'<span>'+x.l+' <b>'+x.v+'</b></span>').join('')+'</div>'+(s.draft?'<div class="node-draft"><span class="label">R004 未登録草案</span><div class="num"><span id="draftCount">'+(animate?'0':s.draft.count)+'</span> 件</div><p>定義確定1 / 条件付き18 / 仮説1。索引の件数に加算していない。</p></div>':'<div class="node-draft"><p>草案の記録はこの時点までに確認されていません。</p></div>');
 if(animate){counter($('#knCount'),s.n.length);if(s.draft)counter($('#draftCount'),s.draft.count)}
 renderNodeList(s);
}
function renderNodeList(s){
 const search=nodeQuery.trim().toLowerCase();
 let nodes=s.n.filter(n=>!search||(n.id+' '+n.title+' '+n.status).toLowerCase().includes(search));
 $('#nodeList').innerHTML=nodes.length?nodes.map(n=>'<a class="node-item" href="'+esc(n.url)+'" target="_blank" rel="noopener noreferrer"><span class="node-text"><span class="node-id">'+esc(n.id)+' / '+esc(n.layer)+'</span><span class="node-title">'+esc(n.title)+'</span></span><span class="node-status '+(n.status==='確定'?'confirmed':n.status==='仮説'?'hypothesis':'')+'">'+esc(n.status)+'</span></a>').join(''):'<div class="empty">'+(search?'一致するNodeは見つかりません。':'この日までに更新日を確認できる索引Nodeはありません。')+'</div>';
}
function renderHistory(s){
 let history=s.history.slice().reverse();$('#historyCount').textContent=history.length+' 件の記録';
 $('#historyList').innerHTML=history.length?history.map(e=>'<button class="history-event" type="button" data-date="'+e.date+'" data-id="'+e.id+'"><span class="event-date">'+dotDate(e.date)+'</span><span class="event-id">'+e.id+'</span><span><h3>'+esc(e.title)+'</h3><p>'+esc(e.detail)+'</p></span>'+pill(e.status)+'</button>').join(''):'<div class="empty">この日までの記録はありません。</div>';
 $$('.history-event').forEach(b=>b.addEventListener('click',()=>{selected=b.dataset.id;changeDate(days.indexOf(b.dataset.date));$('#main').scrollIntoView({behavior:reduce?'auto':'smooth'})}));
}
function showDetail(id){
 let s=lastState,t=s.themes.find(t=>t.id===id);if(!t)return;
 let historic=t.history.map(e=>'<div class="stage-detail"><div class="stage-detail-head"><strong>'+esc(e.title)+'</strong>'+pill(e.status)+'</div><p>'+esc(dotDate(e.date)+'｜'+e.detail)+'</p></div>').join('');
 let latest=s.recent&&t.stages?.length?'<h3>台帳の工程記録</h3>'+t.stages.map(e=>'<div class="stage-detail"><div class="stage-detail-head"><strong>'+esc(e.step+'｜'+e.title)+'</strong>'+pill(e.status)+'</div><p>'+esc(e.summary)+'</p></div>').join(''):'';
 $('#detailContent').innerHTML='<span class="label">'+esc(t.id)+' / '+dotDate(s.date)+'</span><h2>'+esc(t.name)+'</h2>'+pill(t.status)+'<p class="dialog-lead" style="margin-top:12px">'+esc(t.stage)+'</p><div class="notice"><strong>到達点と検証の区別</strong><p>'+esc(t.limit)+'</p></div>'+(!s.recent?'<div class="historical-warning">当時の日付付き記録のみ。現在の台帳値は遡って表示しません。</div>':'')+(s.recent&&t.next?'<h3>次の関門</h3><p>'+esc(t.next)+'</p>':'')+'<h3>日付付きの到達記録</h3>'+(historic||'<p>日付付きの個別記録なし。現在CSVの値のみ。</p>')+latest+'<a class="dialog-source" href="'+esc(t.source||base.links[0].url)+'" target="_blank" rel="noopener noreferrer">研究台帳の該当箇所を確認</a>';
 $('#detailDialog').showModal();
}
function openSources(){if(!base)return;$('#sourceLinks').innerHTML=base.links.map(l=>'<a href="'+esc(l.url)+'" target="_blank" rel="noopener noreferrer">'+esc(l.title)+'<small>Google Sheets</small></a>').join('');$('#sourcesDialog').showModal()}
function parseCSV(text){
 text=text.replace(/^\uFEFF/,'');const rows=[];let row=[],cell='',quoted=false;
 for(let i=0;i<text.length;i++){let c=text[i];if(quoted){if(c==='"'&&text[i+1]==='"'){cell+='"';i++}else if(c==='"')quoted=false;else cell+=c}else if(c==='"'&&cell==='')quoted=true;else if(c===','){row.push(cell);cell=''}else if(c==='\n'){row.push(cell);rows.push(row);row=[];cell=''}else if(c!=='\r')cell+=c}
 if(quoted)throw new Error('CSVの引用符が閉じられていません。');if(cell||row.length){row.push(cell);rows.push(row)}return rows
}
function parsingReach(value){let m=String(value).match(/Step\s*([1-5])/gi);if(m?.length)return{reach:Math.max(...m.map(x=>Number(x.match(/\d/)[0]))),totalStages:5};let n=[...String(value)].filter(x=>'①②③④⑤⑥⑦⑧⑨'.includes(x)).map(x=>'①②③④⑤⑥⑦⑧⑨'.indexOf(x)+1);return n.length?{reach:n[0],totalStages:9}:{reach:null,totalStages:null}}
async function importCSV(file){
 if(!file)return;
 const out=$('#importFeedback');try{
 if(file.size>5*1024*1024)throw new Error('5MB以下の研究テーマCSVを選択してください。');
 let rows=parseCSV(await file.text());let header=rows.findIndex(r=>r.includes('テーマID')&&r.includes('テーマ名')&&r.includes('状態'));if(header<0)throw new Error('「研究テーマ」タブのヘッダーが見つかりません。');
 let h=rows[header],index=k=>h.indexOf(k);for(let k of ['現在地','次の一手','資料数（自動）','全文読了（自動）'])if(index(k)<0)throw new Error(k+'列が見つかりません。');
 let seen=new Set(),valid=rows.slice(header+1).filter(r=>/^R\d{3}$/.test(r[index('テーマID')]));
 if(!valid.length)throw new Error('研究IDが見つかりません。');
 let num=v=>v!==''&&Number.isFinite(Number(v.replaceAll(',','')))?Number(v.replaceAll(',','')):null;
 let themes=valid.flatMap(r=>{
 let id=r[index('テーマID')],status=r[index('状態')];
 if(seen.has(id))throw new Error('研究IDが重複しています。');seen.add(id);
 if(!status||status==='未着手')return[];let old=base.themes.find(t=>t.id===id),current=r[index('現在地')],reach=parsingReach(current);
 if(old&&(current===old.stage||current.includes(old.stage)))reach={reach:base.events.filter(e=>e.id===id).at(-1)?.reach,totalStages:old.totalStages};
 return [{id,name:r[index('テーマ名')],short:old?.short||r[index('テーマ名')],group:old?.group||'ツリー照合未確認',status,stage:current||'現在地未記録',next:r[index('次の一手')],limit:'CSV読み込み時点の現在地。知識索引・工程詳細・過去履歴は元の取得値。',docs:num(r[index('資料数（自動）')]||''),read:num(r[index('全文読了（自動）')]||''),source:old?.source||base.links[0].url,...reach,stages:[]}];
 });
 const date=todayJst();imported={themes,planned:valid.length,date:date<base.snapshot?base.snapshot:date};rebuildDays();render(true);out.textContent='CSVを一時表示しました（'+themes.length+'テーマ）。この値は外部送信・永続保存しません。';$('#resetImport').hidden=false;
 }catch(e){out.textContent='読み込みできません：'+e.message}
 $('#csvFile').value='';
}
function line(x1,y1,x2,y2,color='#3a4a5b',width=1){ctx.strokeStyle=color;ctx.lineWidth=width;ctx.beginPath();ctx.moveTo(x1,y1);ctx.lineTo(x2,y2);ctx.stroke()}
function poly(points,fill,stroke,width=1){ctx.beginPath();points.forEach((p,i)=>i?ctx.lineTo(p[0],p[1]):ctx.moveTo(p[0],p[1]));ctx.closePath();if(fill){ctx.fillStyle=fill;ctx.fill()}if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=width;ctx.stroke()}}
function rr(x,y,w,h,r,fill,stroke){ctx.beginPath();ctx.roundRect(x,y,w,h,r);if(fill){ctx.fillStyle=fill;ctx.fill()}if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=1;ctx.stroke()}}
function txt(value,x,y,size=12,color=COLORS.text,align='center',weight=450){ctx.font=weight+' '+size+'px -apple-system,BlinkMacSystemFont,"Noto Sans JP","Hiragino Kaku Gothic ProN","Yu Gothic",Meiryo,sans-serif';ctx.fillStyle=color;ctx.textAlign=align;ctx.textBaseline='middle';ctx.fillText(value,x,y)}
function color(t){return t.id===selected?COLORS.cyan:isComplete(t)?COLORS.done:COLORS.gold}
function resize(){let r=canvas.getBoundingClientRect();if(r.width<1||r.height<1)return;DPR=Math.min(devicePixelRatio||1,2);W=r.width;H=r.height;canvas.width=Math.round(W*DPR);canvas.height=Math.round(H*DPR);drawCanvas(1)}
function backdrop(){
 ctx.setTransform(DPR,0,0,DPR,0,0);ctx.clearRect(0,0,W,H);
 let g=ctx.createRadialGradient(W*.53,H*.5,0,W*.53,H*.52,Math.max(W,H)*.65);g.addColorStop(0,mode==='city'?'#1a2732':'#141f2b');g.addColorStop(.52,'#0d131b');g.addColorStop(1,'#080b10');ctx.fillStyle=g;ctx.fillRect(0,0,W,H);
 ctx.save();ctx.globalAlpha=.32;for(let x=0;x<W;x+=37)line(x,0,x,H,'#17232f',.55);for(let y=0;y<H;y+=37)line(0,y,W,y,'#17232f',.55);ctx.restore();
}
function drawCanvas(progress=1){
 if(!lastState||!W||!H)return;backdrop();canvasHits=[];
 const ease=1-Math.pow(1-progress,3);if(mode==='city')paintCity(lastState,ease);else if(mode==='origin')paintOrigin(lastState,ease);else paintCore(lastState,ease)
}
function animateCanvas(){if(anim)cancelAnimationFrame(anim);if(reduce){drawCanvas(1);return}animationStart=performance.now();function f(t){let p=Math.min(1,(t-animationStart)/1100);drawCanvas(p);if(p<1)anim=requestAnimationFrame(f);else anim=0}anim=requestAnimationFrame(f)}
function paintCity(s,p){
 // The fixed map represents the scope of the current semantic hierarchy, not future data.
 const total=base.cityScale.items, columns=24, rows=Math.ceil(Math.max(total,s.themes.length)/columns), cell=20;
 const mapW=columns*cell,mapH=rows*cell,mobile=W<500;
 const scale=Math.min((W-28)/((mapW+mapH)*.866),(H-127)/((mapW+mapH)*.35));
 const center=[W*.5,H*(mobile?.48:.55)];
 const iso=(x,y,z=0)=>[center[0]+(x-y)*.866*scale,center[1]+(x+y)*.35*scale-z*scale];
 const mapPoly=coords=>coords.map(v=>iso(...v));
 const minX=-mapW/2,maxX=mapW/2,minY=-mapH/2,maxY=mapH/2;
 const outline=[[minX,minY,0],[maxX,minY,0],[maxX,maxY,0],[minX,maxY,0]];
 // A continuous land surface, without lots, future silhouettes or unstarted themes.
 const ground=mapPoly(outline);
 poly(mapPoly(outline.map(([x,y])=>[x,y,-7])),'#080c11','#23343f',.8);
 poly([ground[1],ground[2],iso(maxX,maxY,-7),iso(maxX,minY,-7)],'#101d26','#23343f',.7);
 poly([ground[2],ground[3],iso(minX,maxY,-7),iso(maxX,maxY,-7)],'#101923','#23343f',.7);
 const land=ctx.createLinearGradient(ground[0][0],ground[0][1],ground[2][0],ground[2][1]);
 land.addColorStop(0,'#111d28');land.addColorStop(.55,'#111b24');land.addColorStop(1,'#0b131c');
 poly(ground,land,'#415362',1);
 // Widely spaced surveying grid only; no empty building slots.
 ctx.save();ctx.globalAlpha=.65;
 for(let x=minX+cell*3;x<maxX;x+=cell*3){let a=iso(x,minY),b=iso(x,maxY);line(...a,...b,'#30404d',.55)}
 for(let y=minY+cell*3;y<maxY;y+=cell*3){let a=iso(minX,y),b=iso(maxX,y);line(...a,...b,'#30404d',.55)}
 ctx.restore();
 // Stable outward-growing cluster. Each visible theme occupies exactly one small footprint.
 // The same fixed map scale is used on historical dates; no zoom-to-fit exaggeration.
 const slots=[];
 for(let x=0;x<columns;x++)for(let y=0;y<rows;y++){
  const rx=x-(columns-1)/2,ry=y-(rows-1)/2;
  slots.push({x:minX+(x+.5)*cell,y:minY+(y+.5)*cell,d:rx*rx+ry*ry,ix:x,iy:y})
 }
 slots.sort((a,b)=>a.d-b.d||a.iy-b.iy||a.ix-b.ix);
 const structures=s.themes.map((t,i)=>({t,...slots[i]})).sort((a,b)=>a.x+a.y-b.x-b.y);
 // The land size reflects 504 structural items; themes and tree nodes are different units.
 const cityCaption='全体地図  '+total+' 項目';
 txt(cityCaption,W*.5,H-53,mobile?11:13,'#9eb0bf','center',550);
 txt('基本ツリーの規模を基準に表示',W*.5,H-36,mobile?10:11,'#768896','center',450);
 if(!structures.length){txt('記録なし',W/2,H/2,15,COLORS.muted);return}
 const focus=structures.find(a=>a.t.id===selected);let focusAnchor=null;
 for(const {t,x,y} of structures){
  const sel=t.id===selected,c=color(t),done=isComplete(t),level=t.reach&&t.totalStages?Math.min(1,t.reach/t.totalStages):.1;
  const h=(done?16:5+8*level)*Math.max(.03,p),hw=6.6,hd=6.2;
  const plate=mapPoly([[x-8.5,y-8.5,.2],[x+8.5,y-8.5,.2],[x+8.5,y+8.5,.2],[x-8.5,y+8.5,.2]]);
  poly(plate,sel?'#395866':'#253743',sel?'#93c4d1':'#536573',.7);
  const front=mapPoly([[x-hw,y+hd,0],[x+hw,y+hd,0],[x+hw,y+hd,h],[x-hw,y+hd,h]]);
  const side=mapPoly([[x+hw,y-hd,0],[x+hw,y+hd,0],[x+hw,y+hd,h],[x+hw,y-hd,h]]);
  const cap=mapPoly([[x-hw,y-hd,h],[x+hw,y-hd,h],[x+hw,y+hd,h],[x-hw,y+hd,h]]);
  ctx.save();if(sel){ctx.shadowColor='#a6e1ef';ctx.shadowBlur=9;}
  if(done){
   poly(front,sel?'#749ba6':'#546d76',c,.65);poly(side,'#2b4652',c,.6);poly(cap,'#a0c7c5',c,.7);
   for(let z=4;z<h;z+=5){let a=iso(x-hw+1,y+hd+.1,z),b=iso(x+hw-1,y+hd+.1,z);line(...a,...b,'#c8eee288',.7)}
  } else {
   // In-progress structures remain foundations and open construction frames, even at last reached step.
   poly(front,'#2e3e46',c,.65);poly(side,'#202b32',c,.6);
   poly(cap,'#27364060',c,.8);
   for(const dx of [-hw,hw])for(const dy of [-hd,hd]){let a=iso(x+dx,y+dy,0),b=iso(x+dx,y+dy,h+3*p);line(...a,...b,c,.8)}
   let a=iso(x-hw,y-hd,h+3*p),b=iso(x+hw,y+hd,h+3*p);line(...a,...b,c,.85);
  }
  ctx.restore();
  const anchor=iso(x,y,h+5*p);
  ctx.save();ctx.shadowColor=c;ctx.shadowBlur=sel?10:5;ctx.fillStyle=c;ctx.beginPath();ctx.arc(anchor[0],anchor[1],sel?2.6:1.6,0,Math.PI*2);ctx.fill();ctx.restore();
  const all=[...front,...side,...cap];const xs=all.map(a=>a[0]),ys=all.map(a=>a[1]);
  canvasHits.push({id:t.id,x:Math.min(...xs)-2,y:Math.min(...ys)-3,w:Math.max(...xs)-Math.min(...xs)+4,h:Math.max(...ys)-Math.min(...ys)+6});
  if(sel)focusAnchor=anchor;
 }
 // Name callout is outside the early small district; the district stays at its real visual scale.
 if(focus&&focusAnchor){
  ctx.save();ctx.globalAlpha=Math.min(1,p*2);
  const text=focus.t.short||focus.t.name;
  ctx.font='550 12px sans-serif';const boxW=Math.min(W-40,Math.max(105,ctx.measureText(text).width+24));
  const bx=Math.max(12,Math.min(W-boxW-12,focusAnchor[0]+(mobile?15:65))), by=Math.max(92,focusAnchor[1]-66);
  const mx=bx+boxW/2, my=by+36;
  line(focusAnchor[0],focusAnchor[1],focusAnchor[0]+12,by+45,'#a0c8d2',.85);
  line(focusAnchor[0]+12,by+45,mx,by+45,'#a0c8d2',.85);line(mx,by+45,mx,my,'#a0c8d2',.85);
  rr(bx,by,boxW,36,5,'#0a111af0','#597b89');
  txt(focus.t.id,mx,by+9,9,COLORS.cyan,'center',600);txt(text,mx,by+24,12,COLORS.text,'center',550);
  canvasHits.push({id:focus.t.id,x:bx,y:by,w:boxW,h:36});ctx.restore();
 }
}
function paintOrigin(s,p){
 let mobile=W<500;const ids=new Set(s.themes.map(t=>t.id));const treeBy=new Map(base.tree.map(t=>[t.id,t]));let tNodes=base.tree.filter(t=>ids.has(t.theme));
 const keep=new Set(['ROOT']);for(const leaf of tNodes){let node=leaf;while(node&&!keep.has(node.id)){keep.add(node.id);node=treeBy.get(node.parent)}}
 const active=base.tree.filter(n=>keep.has(n.id));let root=active.find(n=>n.id==='ROOT');
 if(!s.themes.length){txt('記録なし',W/2,H/2,17,COLORS.muted);return}
 let children=new Map();for(let n of active){if(n.parent&&keep.has(n.parent)){if(!children.has(n.parent))children.set(n.parent,[]);children.get(n.parent).push(n)}}
 let leaves=[];function scan(n){let cs=children.get(n.id)||[];if(!cs.length){leaves.push(n);return}cs.forEach(scan)}if(root)scan(root);
 let detached=active.filter(n=>n.id!=='ROOT'&&!n.parent);let unmapped=s.themes.filter(t=>!active.some(n=>n.theme===t.id));for(let t of unmapped)detached.push({id:t.id,title:t.short,theme:t.id});
 let list=leaves.concat(detached),margin=mobile?30:65,step=(W-margin*2)/Math.max(1,list.length-1),positions=new Map();list.forEach((n,i)=>positions.set(n.id,{x:list.length===1?W/2:margin+i*step,y:0}));
 function getX(n){let known=positions.get(n.id);if(known)return known.x;let cs=children.get(n.id)||[];let x=cs.length?cs.reduce((a,t)=>a+getX(t),0)/cs.length:W/2;positions.set(n.id,{x,y:0});return x}
 getX(root);
 const maxDepth=4;let nodes=[],edges=[];
 function position(n,depth){const cs=children.get(n.id)||[],leaf=!cs.length&&n.id!=='ROOT';const y=leaf?H-94:Math.max(92, H*.21)+depth*((H-180)/maxDepth);const pos=positions.get(n.id)||{x:W/2};pos.y=y;positions.set(n.id,pos);nodes.push({n,pos,leaf});cs.forEach(c=>{position(c,depth+1);edges.push([n,c])})}
 position(root,0);for(let n of detached){let pos=positions.get(n.id)||{x:W/2};pos.y=H-94;nodes.push({n,pos,leaf:true,detached:true})}
 ctx.save();ctx.globalAlpha=p;
 // Layer rings indicate levels without showing future, unstarted leaves.
 for(let k=0;k<3;k++){const y=95+k*60;line(25,y,W-25,y,'#29374577',.65)}
 for(let [a,b] of edges){let pa=positions.get(a.id),pb=positions.get(b.id),y=(pa.y+pb.y)/2;ctx.beginPath();ctx.moveTo(pa.x,pa.y);ctx.bezierCurveTo(pa.x,y,pb.x,y,pb.x,pb.y);ctx.strokeStyle='#7b9bb15c';ctx.lineWidth=1.3;ctx.stroke()}
 for(let {n,pos,leaf,detached} of nodes){
 const t=s.themes.find(x=>x.id===n.theme),c=t?color(t):'#b1c3d3';let radius=leaf?9:n.id==='ROOT'?13:6;
 if(t){ctx.save();ctx.shadowColor=c;ctx.shadowBlur=t.id===selected?20:8}
 ctx.fillStyle=leaf?c:'#233a4b';ctx.strokeStyle=c;ctx.lineWidth=1.4;ctx.beginPath();ctx.arc(pos.x,pos.y,radius,0,Math.PI*2);ctx.fill();ctx.stroke();if(t)ctx.restore();
 if(n.id==='ROOT'){txt('満席',pos.x,pos.y-25,14,'#dfeaf3','center',600)}
 else if(!leaf){let name=n.title||n.id;let max=mobile?7:15;if(name.length>max)name=name.slice(0,max)+'…';txt(name,pos.x,pos.y-15,mobile?9:11,'#bfccd8','center',500)}
 if(leaf&&t){
   let nodeCount=s.n.filter(a=>a.theme===t.id).length,draft=t.id==='R004'&&s.draft?s.draft.count:0, count=nodeCount||draft;
   if(count){for(let i=0;i<count;i++){let a=Math.PI*2*i/count-Math.PI/2,r=18+(i%3)*3;ctx.fillStyle=nodeCount?(i%2?'#d2ba8a':'#a0c6cb'):'#9d8660';ctx.beginPath();ctx.arc(pos.x+Math.cos(a)*r,pos.y+Math.sin(a)*r,1.6,0,Math.PI*2);ctx.fill()}}
   let full=t.short||t.name;if(mobile&&full.length>7)full=full.slice(0,6)+'…';
   txt(t.id,pos.x,pos.y+32,10,c,'center',650);txt(full,pos.x,pos.y+46,mobile?10:12,'#deebf4','center',550);
   if(detached)txt('所属候補',pos.x,pos.y-29,9,'#aab3c1');
   canvasHits.push({id:t.id,x:pos.x-23,y:pos.y-28,w:46,h:85})
 }
 }
 ctx.restore();
}
function paintCore(s,p){
 const mobile=W<500;let cx=mobile?W*.25:W*.285,cy=mobile?H*.47:H*.48,r=Math.min(mobile?W*.19:W*.21,H*.29);
 const reference=s.planned??base.planned; const percent=reference?s.complete/reference:0;
 ctx.save();ctx.globalAlpha=Math.min(1,p*1.7);
 for(let i=0;i<3;i++){ctx.strokeStyle=i===0?'#334453':'#243441';ctx.lineWidth=1;ctx.beginPath();ctx.arc(cx,cy,r+i*8,0,Math.PI*2);ctx.stroke()}
 for(let i=0;i<72;i++){let a=i/72*Math.PI*2-Math.PI/2;let ra=r+18,rb=ra+(i%6===0?7:3);line(cx+Math.cos(a)*ra,cy+Math.sin(a)*ra,cx+Math.cos(a)*rb,cy+Math.sin(a)*rb,i%6===0?'#778c9c':'#3c4e5c',1)}
 ctx.lineCap='round';ctx.lineWidth=8;ctx.strokeStyle='#293643';ctx.beginPath();ctx.arc(cx,cy,r-11,-Math.PI/2,Math.PI*1.5);ctx.stroke();
 if(percent){ctx.strokeStyle=COLORS.done;ctx.shadowColor='#a5d6ca66';ctx.shadowBlur=14;ctx.beginPath();ctx.arc(cx,cy,r-11,-Math.PI/2,-Math.PI/2+Math.PI*2*percent*p);ctx.stroke();ctx.shadowBlur=0}
 txt((s.complete*p).toFixed(0)+' / '+reference,cx,cy-9,mobile?Math.max(17,r*.30):Math.max(25,r*.31),'#e4edf5','center',430);
 txt('全登録テーマの完了',cx,cy+22,mobile?9:12,'#aebcca');
 txt((percent*100*p).toFixed(1)+'%',cx,cy+43,mobile?12:16,COLORS.done,'center',600);
 let x=mobile?W*.49:W*.54,end=W-19,y=mobile?H*.21:H*.20,rowH=Math.min(54,(H-y-44)/Math.max(1,s.themes.length));
 for(let [i,t] of s.themes.entries()){
 let yy=y+i*rowH,c=color(t);let label=t.short||t.name;if(mobile&&label.length>8)label=label.slice(0,7)+'…';
 txt(t.id,x,yy,10,c,'left',600);txt(label,x+mobile*37+(mobile?0:48),yy,mobile?10:13,'#e0e8ef','left',550);
 const ratio=t.reach&&t.totalStages?t.reach/t.totalStages:0;let right=mobile?end-25:end-40;rr(x,yy+13,right-x,5,2.5,'#283845');if(ratio)rr(x,yy+13,Math.max(.5,(right-x)*ratio*p),5,2.5,c);
 txt((t.reach??'—')+'/'+(t.totalStages??'—'),end,yy+15,mobile?10:12,'#b8c5d1','right',500);canvasHits.push({id:t.id,x:x-5,y:yy-13,w:end-x+7,h:rowH-2})
 }
 ctx.restore();
}
function hit(e){let r=canvas.getBoundingClientRect(),x=e.clientX-r.left,y=e.clientY-r.top;return canvasHits.slice().reverse().find(a=>x>=a.x&&x<=a.x+a.w&&y>=a.y&&y<=a.y+a.h)}
canvas.addEventListener('pointermove',e=>{const h=hit(e);canvas.style.cursor=h?'pointer':'default';let tip=$('#tooltip');if(h){const t=lastState.themes.find(t=>t.id===h.id);tip.hidden=false;tip.textContent=t.id+' '+(t.short||t.name);let r=canvas.getBoundingClientRect();tip.style.left=Math.min(W-180,Math.max(6,e.clientX-r.left+12))+'px';tip.style.top=Math.min(H-42,Math.max(5,e.clientY-r.top-35))+'px'}else tip.hidden=true});
canvas.addEventListener('pointerleave',()=>{$('#tooltip').hidden=true});
canvas.addEventListener('click',e=>{let h=hit(e);if(h)selectTheme(h.id)});
$$('[data-mode]').forEach(b=>b.addEventListener('click',()=>setMode(b.dataset.mode)));
$$('[data-filter]').forEach(b=>b.addEventListener('click',()=>{filter=b.dataset.filter;$$('[data-filter]').forEach(a=>a.setAttribute('aria-pressed',String(a===b)));renderResearch(lastState)}));
$('#timelineSlider').addEventListener('input',e=>changeDate(Number(e.target.value)));$('#prevDate').addEventListener('click',()=>changeDate(dayIndex-1));$('#nextDate').addEventListener('click',()=>changeDate(dayIndex+1));$('#todayBtn').addEventListener('click',()=>changeDate(days.length-1));$('#playDate').addEventListener('click',startPlayback);
$('#nodeSearch').addEventListener('input',e=>{nodeQuery=e.target.value;renderNodeList(lastState)});
$('#sourceBtn').addEventListener('click',openSources);$('#footerSources').addEventListener('click',openSources);
$$('.dialog-close').forEach(b=>b.addEventListener('click',()=>b.closest('dialog').close()));$$('dialog').forEach(d=>d.addEventListener('click',e=>{if(e.target===d)d.close()}));
$('#csvFile').addEventListener('change',e=>importCSV(e.target.files[0]));$('#resetImport').addEventListener('click',()=>{imported=null;rebuildDays();render(true);$('#resetImport').hidden=true;$('#importFeedback').textContent='取得時点のデータに戻しました。'});
$$('.nav a').forEach(a=>a.addEventListener('click',()=>{$$('.nav a').forEach(b=>b.classList.remove('nav-active'));a.classList.add('nav-active')}));
new ResizeObserver(resize).observe(canvas);
async function boot(){
 try{let req=await fetch('./data.json',{cache:'no-store'});if(!req.ok)throw new Error('データを取得できません');base=await req.json();if(!base.events||!base.themes)throw new Error('データ形式が不正');try{let old=localStorage.getItem('origin.view');if(modes[old])mode=old}catch{}rebuildDays();resize();render(true);document.body.classList.add('ready');}
 catch(e){$('#inspector').innerHTML='<div class="empty">観測データを読み込めませんでした。再読み込みしてください。</div>';console.error(e)}
}
boot();
