const $=s=>document.querySelector(s);
const E=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pct=(n,d=2)=>n==null?'—':(n*100).toFixed(d)+'%';
const num=n=>n==null?'—':Number(n).toLocaleString('en-US');
const two=n=>String(n).padStart(2,'0');
const clock=t=>{const d=new Date(t*1000);return `${two(d.getMonth()+1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}`};
const span=s=>s<90?Math.round(s)+' 秒':s<5400?Math.round(s/60)+' 分钟':s<172800?(s/3600).toFixed(1)+' 小时':(s/86400).toFixed(1)+' 天';
const statusText={accepted:'自检通过',quarantined:'待人工检查',error:'处理失败'};
const cleaningText={running:'清洗运行中',waiting_for_download:'等待下载',breaker_backoff:'上游异常，退避等待',completed:'全部完成',stopped_by_control:'已手动停止',stopped_space:'磁盘保护停止',failed:'清洗进程失败',blocked_space:'磁盘空间不足'};
const errorText={schema:'模型输出不符合要求（补丁无法应用或格式错误）',terminal:'上游拒绝请求',transient:'超时或连接中断（会自动重试）',unknown:'未分类'};
const verdictText={correct:'正确',wrong:'错误',superseded:'已被原文推翻',approximate:'合理近似',unsupported:'无依据'};
const COLOR={accepted:'var(--good)',quarantined:'var(--warnc)',error:'var(--crit)',filtered:'#6b7a92'};
const BINS=['<1%','1–2%','2–5%','5–10%','10–20%','20–50%','≥50%'];
let P,rows=[],current=decodeURIComponent(location.hash.slice(1)),shownKey=null,detailCache={};

/* ---------- tooltip ---------- */
const tip=$('#tip');
function showTip(e,html){tip.innerHTML=html;tip.hidden=false;const w=tip.offsetWidth,h=tip.offsetHeight;tip.style.left=Math.min(innerWidth-w-8,e.clientX+14)+'px';tip.style.top=Math.max(8,e.clientY-h-12)+'px'}
function hideTip(){tip.hidden=true}

/* ---------- dashboard ---------- */
function dashboard(){
  const age=Date.now()/1000-P.generated_at,c=P.cleaning,D=P.datasets,sum=k=>D.reduce((a,d)=>a+(d[k]||0),0);
  $('#fresh').textContent=`数据更新于 ${clock(P.generated_at)}`+(age>1800?` · 已 ${span(age)}未更新`:'');
  const total=sum('total'),down=sum('downloaded'),done=sum('done'),acc=sum('accepted'),qua=sum('quarantined'),err=sum('error'),fil=sum('content_filter');
  const live=c.status==='running'&&c.supervisor_alive,downloading=P.download_status==='running'&&D.some(d=>d.download_running);
  $('#state').innerHTML=
    `<span class="pill ${live||c.status==='completed'?'ok':c.status&&c.status.match(/fail|stopped|blocked/)?'bad':'warn'}">${live?'● ':''}${E(cleaningText[c.status]||c.status||'未知')}${c.status==='running'&&!c.supervisor_alive?'（监控进程未响应）':''}</span>`+
    (c.dataset?`<span class="pill">当前 ${E(c.dataset)} / ${E(c.part)}${c.retry_errors?' · 重试瞬时失败':''}</span>`:'')+
    (c.control?`<span class="pill">并发 ${c.control.concurrency} · 限速 ${c.control.rpm} RPM</span>`:'')+
    (c.release?`<span class="pill">版本 ${E(c.release)}</span>`:'')+
    `<span class="pill ${downloading?'ok':''}">下载 ${downloading?'进行中':'已结束'}</span>`+
    (c.free_bytes?`<span class="pill ${c.disk_safe?'':'bad'}">工作盘剩余 ${(c.free_bytes/2**40).toFixed(2)} TiB</span>`:'');
  const r=P.accepted_ratio,tile=(k,v,s)=>`<div class="tile"><div class="k">${k}</div><div class="v">${v}</div><div class="s">${s||'&nbsp;'}</div></div>`;
  $('#tiles').innerHTML=
    tile('已下载题目',`${num(down)}<small> / ${num(total)}</small>`,total?pct(down/total,1)+' 已落盘':'')+
    tile('已完成清洗',`${num(done)}<small> / ${num(total)}</small>`,total?`${pct(done/total,2)} · 已排入批次 ${num(sum('assigned'))} 题`:'')+
    tile('自检通过',num(acc),done?`占已完成 ${pct(acc/done,1)}`:'尚无完成样本')+
    tile('待人工检查',num(qua),done?`占已完成 ${pct(qua/done,1)}`:'')+
    tile('处理失败',num(err+fil),done?`占已完成 ${pct((err+fil)/done,1)}${fil?` · 内容过滤 ${num(fil)} 题`:''}`:'')+
    tile('通过样本改动率中位数',pct(r.median),r.n?`90% 的样本不超过 ${pct(r.p90)} · 最高 ${pct(r.max)}`:'');
  const seg=(n,t,color)=>n?`<i style="width:${n/t*100}%;background:${color}"></i>`:'',T=total||1;
  $('#bars').innerHTML=`<div class="bar"><div class="head"><span>原始数据下载（4 个数据集合计）</span><span>${num(down)} / ${num(total)} 题</span></div><div class="track">${seg(down,T,'var(--series)')}</div></div>
    <div class="bar"><div class="head"><span>清洗进度（4 个数据集合计）</span><span>${num(done)} / ${num(total)} 题 · ${pct(done/T,2)}</span></div><div class="track">${seg(acc,T,COLOR.accepted)}${seg(qua,T,COLOR.quarantined)}${seg(err,T,COLOR.error)}${seg(fil,T,COLOR.filtered)}</div>
    <div class="keys"><span><b style="background:var(--good)"></b>✓ 自检通过</span><span><b style="background:var(--warnc)"></b>△ 待人工检查</span><span><b style="background:var(--crit)"></b>✕ 处理失败</span><span><b style="background:#6b7a92"></b>内容过滤</span></div></div>`;
  timeline(total,done);hist();
  $('#datasets').innerHTML=`<div class="tablewrap"><table><tr><th>数据集</th><th>题数</th><th>已下载</th><th>已清洗</th><th>通过</th><th>待检</th><th>失败</th><th>通过率</th><th>批次</th></tr>${D.map(d=>{const fin=d.parts.filter(p=>p.finished).length;return `<tr><td><b>${E(d.name)}</b><small>${E(d.label)}</small></td><td>${num(d.total)}</td><td>${num(d.downloaded)}</td><td>${num(d.done)}</td><td>${num(d.accepted)}</td><td>${num(d.quarantined)}</td><td>${num(d.error+d.content_filter)}</td><td>${d.done?pct(d.accepted/d.done,1):'—'}</td><td>${d.parts.length?`${fin} / ${d.parts.length} 完成`:'未开始'}</td></tr>`}).join('')}</table></div><p class="more">各数据集轮流清洗，每批是已下载题目的快照；一批跑完后会对瞬时失败的题目再重试一轮。</p>`;
  const kinds=Object.entries(P.errors).sort((a,b)=>b[1]-a[1]);
  $('#errors').innerHTML=(kinds.length||fil)?`<div class="tablewrap"><table><tr><th>原因</th><th>题数</th><th>占已完成</th></tr>${kinds.map(([k,n])=>`<tr><td>${E(errorText[k]||k)}</td><td>${num(n)}</td><td>${pct(n/done,1)}</td></tr>`).join('')}${fil?`<tr><td>上游内容过滤（不展示）</td><td>${num(fil)}</td><td>${pct(fil/done,1)}</td></tr>`:''}</table></div>`:'<p class="empty">暂无失败样本。</p>';
}

function timeline(total,done){
  const el=$('#timeline'),T=P.timeline,hour=P.done_last_hour,ten=P.done_last_10min;
  let note=T.length?`近 1 小时完成 ${num(hour)} 题 · 近 10 分钟 ${num(ten)} 题`:'尚无完成样本';
  if(hour>=20&&total>done){const window=Math.min(3600,P.generated_at-(P.started_at||0)),rate=hour/window;note+=` · 按近 1 小时速度全部完成还需约 ${span((total-done)/rate)}（粗略外推）`}
  $('#rate').textContent=note;
  if(T.length<2){el.innerHTML='<div class="none">尚无完成样本</div>';return}
  const W=el.clientWidth||600,H=el.clientHeight||230,m={l:52,r:14,t:10,b:26},x0=T[0][0],x1=T[T.length-1][0],yMax=nice(T[T.length-1][1]);
  const X=t=>m.l+(t-x0)/Math.max(1,x1-x0)*(W-m.l-m.r),Y=v=>H-m.b-v/yMax*(H-m.t-m.b);
  const path=T.map((p,i)=>(i?'L':'M')+X(p[0]).toFixed(1)+','+Y(p[1]).toFixed(1)).join('');
  let g='';for(let i=0;i<=4;i++){const v=yMax*i/4;g+=`<line class="${i?'grid':'axis'}" x1="${m.l}" x2="${W-m.r}" y1="${Y(v)}" y2="${Y(v)}"/><text x="${m.l-6}" y="${Y(v)+4}" text-anchor="end">${num(v)}</text>`}
  for(let i=0;i<=4;i++){const t=x0+(x1-x0)*i/4;g+=`<text x="${X(t)}" y="${H-6}" text-anchor="${i===0?'start':i===4?'end':'middle'}">${clock(t)}</text>`}
  el.innerHTML=`<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="累计完成题数随时间变化">${g}<path d="${path}" fill="none" stroke="var(--series)" stroke-width="2" stroke-linejoin="round"/><line id="cross" class="axis" y1="${m.t}" y2="${H-m.b}" visibility="hidden"/><circle id="dot" r="4" fill="var(--series)" stroke="#111b2c" stroke-width="2" visibility="hidden"/><rect x="${m.l}" y="${m.t}" width="${W-m.l-m.r}" height="${H-m.t-m.b}" fill="transparent" id="hit"/></svg>`;
  const hit=el.querySelector('#hit'),cross=el.querySelector('#cross'),dot=el.querySelector('#dot');
  hit.onmousemove=e=>{const b=el.querySelector('svg').getBoundingClientRect(),px=(e.clientX-b.left)/b.width*W,t=x0+(px-m.l)/(W-m.l-m.r)*(x1-x0);
    let k=0;while(k<T.length-1&&T[k+1][0]<=t)k++;const p=T[k];
    cross.setAttribute('x1',X(p[0]));cross.setAttribute('x2',X(p[0]));cross.setAttribute('visibility','visible');dot.setAttribute('cx',X(p[0]));dot.setAttribute('cy',Y(p[1]));dot.setAttribute('visibility','visible');
    showTip(e,`${clock(p[0])}<br><b>${num(p[1])}</b> 题已完成`)};
  hit.onmouseleave=()=>{hideTip();cross.setAttribute('visibility','hidden');dot.setAttribute('visibility','hidden')};
}
function nice(n){for(let e=0;e<8;e++)for(const s of [4,8,20])if(s*10**e>=n)return s*10**e;return n}

function hist(){
  const el=$('#hist'),counts=P.hist,n=P.with_ratio;
  if(!n){el.innerHTML='<div class="none">尚无已生成修订的样本</div>';return}
  const W=el.clientWidth||600,H=el.clientHeight||230,m={l:52,r:14,t:18,b:26},yMax=nice(Math.max(...counts)),bw=(W-m.l-m.r)/BINS.length,Y=v=>H-m.b-v/yMax*(H-m.t-m.b);
  let g='';for(let i=0;i<=4;i++){const v=yMax*i/4;g+=`<line class="${i?'grid':'axis'}" x1="${m.l}" x2="${W-m.r}" y1="${Y(v)}" y2="${Y(v)}"/><text x="${m.l-6}" y="${Y(v)+4}" text-anchor="end">${num(v)}</text>`}
  BINS.forEach((b,i)=>{const x=m.l+i*bw+bw*.18,w=bw*.64,y=Y(counts[i]),h=H-m.b-y,r=Math.min(4,h);
    g+=`<text x="${m.l+i*bw+bw/2}" y="${H-6}" text-anchor="middle">${b}</text>`;
    if(counts[i])g+=`<path d="M${x},${H-m.b}V${y+r}q0,${-r} ${r},${-r}H${x+w-r}q${r},0 ${r},${r}V${H-m.b}Z" fill="var(--series)"/><text x="${x+w/2}" y="${y-5}" text-anchor="middle">${num(counts[i])}</text>`;
    g+=`<rect data-i="${i}" x="${m.l+i*bw}" y="${m.t}" width="${bw}" height="${H-m.t-m.b}" fill="transparent"/>`});
  el.innerHTML=`<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="改动率分布">${g}</svg>`;
  el.querySelectorAll('rect[data-i]').forEach(r=>{r.onmousemove=e=>{const i=+r.dataset.i;showTip(e,`改动率 ${BINS[i]}<br><b>${num(counts[i])}</b> 题 · ${pct(counts[i]/n,1)}`)};r.onmouseleave=hideTip});
}

/* ---------- sample viewer: one dataset list at a time, one sample fetched per click ---------- */
const PAGE=20,CODE={a:'accepted',q:'quarantined',e:'error'};
let LIST=[],PARTS=[],listFor=null,page=0;
async function loadList(name){
  if(listFor===name)return;
  $('#samples').innerHTML='<p class="more">正在加载列表…</p>';
  try{const r=await fetch('lists/'+encodeURIComponent(name)+'.json?t='+Math.floor(Date.now()/600000));if(!r.ok)throw Error('HTTP '+r.status);
    const j=await r.json();PARTS=j.parts;LIST=j.rows.map(x=>({key:name+'/'+x[0],id:x[0],status:CODE[x[1]],ratio:x[2],part:x[3]}));listFor=name;
    const used=new Set(LIST.map(r=>r.part));$('#part').innerHTML='<option value="">全部批次</option>'+PARTS.map((p,i)=>used.has(i)?`<option value="${i}">${E(p.name)} · ${E(p.release||'')} · ${clock(p.from)} 至 ${clock(p.to)}</option>`:'').join('')}
  catch(e){LIST=[];PARTS=[];listFor=null;$('#samples').innerHTML=`<p class="more">列表加载失败：${E(e.message)}</p>`}
}
async function filter(reset){
  const name=$('#dataset').value;if(!name){$('#samples').innerHTML='<p class="more">暂无样本</p>';$('#detail').innerHTML='<p class="empty">还没有完成清洗的样本。</p>';$('#shown').textContent='';return}
  await loadList(name);
  const q=$('#search').value.trim().toLowerCase(),st=$('#status').value,pt=$('#part').value,ratio=Number($('#ratio').value)/100,order=$('#order').value;
  $('#ratioLabel').textContent=Number($('#ratio').value)+'%';
  rows=LIST.filter(r=>(!q||r.id.toLowerCase().includes(q))&&(!st||r.status===st)&&(pt===''||r.part===+pt)&&(r.ratio!=null?r.ratio<=ratio:ratio===1));
  if(order!=='time')rows.sort((a,b)=>(order==='high'?-1:1)*((a.ratio??(order==='high'?-1:9))-(b.ratio??(order==='high'?-1:9))));
  $('#shown').textContent=`${E(name)}：${num(rows.length)} / ${num(LIST.length)} 题符合筛选（抽样展示）`;
  if(!rows.length){$('#samples').innerHTML='<p class="more">没有符合条件的样本</p>';$('#detail').innerHTML='<p class="empty">请调整筛选条件。</p>';shownKey=null;return}
  let at=rows.findIndex(r=>r.key===current);
  if(at<0||reset===true){at=0;current=rows[0].key}
  page=Math.floor(at/PAGE);list();if(shownKey!==current)open(current);
}
function list(){
  const pages=Math.ceil(rows.length/PAGE),slice=rows.slice(page*PAGE,page*PAGE+PAGE);
  $('#samples').innerHTML=`<div class="pager"><button id="prevPage" ${page?'':'disabled'} aria-label="上一页">‹</button><span>${page+1} / ${pages} 页</span><button id="nextPage" ${page<pages-1?'':'disabled'} aria-label="下一页">›</button></div>`+
    slice.map(r=>`<button class="sample ${current===r.key?'active':''}" data-key="${E(r.key)}"><b class="${r.status==='accepted'?'':r.status==='quarantined'?'q':'e'}">${r.ratio!=null?pct(r.ratio)+' 改动':'未生成修订'}</b>${statusText[r.status]}<small>${E(PARTS[r.part]?.name||'')} · ${E(PARTS[r.part]?.release||'')}</small><small>${E(r.id)}</small></button>`).join('');
  $('#prevPage').onclick=()=>{page--;list()};$('#nextPage').onclick=()=>{page++;list()};
  $('#samples').querySelectorAll('button.sample').forEach(b=>b.onclick=()=>go(b.dataset.key));
}
function go(key){current=key;history.replaceState(null,'','#'+current);page=Math.floor(Math.max(0,rows.findIndex(r=>r.key===key))/PAGE);list();open(current)}
function step(d){const at=rows.findIndex(r=>r.key===current),next=rows[at+d];if(next)go(next.key)}
async function open(key){
  shownKey=key;
  if(!detailCache[key]){$('#detail').innerHTML='<p class="empty">正在加载…</p>';
    try{const r=await fetch('samples/'+key.split('/').map(encodeURIComponent).join('/')+'.json');if(!r.ok)throw Error('HTTP '+r.status);const d=await r.json();
      if(d.has_candidate){d.original.reasoning_content=d.diff.map(x=>x.old).join('');d.cleaned.reasoning_content=d.diff.map(x=>x.new).join('')}
      detailCache={[key]:d}}
    catch(e){if(shownKey===key)$('#detail').innerHTML=`<p class="empty">加载失败：${E(e.message)}</p>`;return}}
  if(shownKey===key)render(detailCache[key]);
}
function score(s){if(s?.coordinate_match!=null)return s.coordinate_match?'坐标等价':'坐标不符';return s?.iou!=null?'IoU '+s.iou.toFixed(4):s?.point_in_box!=null?(s.point_in_box?'点命中':'点未命中'):'无几何评分'}
function traces(r){
  if(!r.has_candidate){$('#before').textContent=r.original.reasoning_content;$('#after').textContent=r.error||'未生成修订';return}
  const diff=$('#diff').checked;
  $('#before').innerHTML=diff?r.diff.map(d=>d.tag==='equal'?E(d.old):`<del>${E(d.old)}</del>`).join(''):E(r.original.reasoning_content);
  $('#after').innerHTML=diff?r.diff.map(d=>d.tag==='equal'?E(d.new):`<ins>${E(d.new)}</ins>`).join(''):E(r.cleaned.reasoning_content);
}
function render(r){
  const m=r.metrics,audit=r.claim_audit||[],issues=r.self_assessment?.issues||[];
  const at=rows.findIndex(x=>x.key===current);
  $('#detail').innerHTML=`<div class="nav"><button id="prevSample" ${at>0?'':'disabled'}>‹ 上一题</button><span>${at+1} / ${rows.length}</span><button id="nextSample" ${at<rows.length-1?'':'disabled'}>下一题 ›</button></div><div class="id">${E(r.dataset)} · ${E(r.id)} · ${E(r.part)} · ${E(r.release||'')}${r.finished_at?' · 完成于 '+clock(r.finished_at):''} · ${E(r.kind||'')}</div><p class="question">${E(r.question)}</p>
  <div class="resultrow"><div class="box"><h3>GT 结果 · ${E(r.gt.form)}</h3><pre>${E(r.gt.answer)}</pre></div><div class="box"><h3>原始输出 · ${score(r.before_location)}</h3><pre>${E(r.original.content||'（空）')}</pre></div><div class="box"><h3>修订输出 · ${r.has_candidate?score(r.after_location):'—'}</h3><pre>${E(r.has_candidate?(r.cleaned.content||'（空）'):'未生成修订')}</pre></div></div>
  <div class="checks"><span class="chip">${E(r.editor_model)}</span><span class="chip">${E(r.version||'')}</span><span class="chip ${r.status==='accepted'?'ok':'warn'}">${statusText[r.status]}</span><span class="chip">thinking 改动 ${pct(m?.thinking.normalized)}</span><span class="chip">输出改动 ${pct(m?.answer.normalized)}</span><span class="chip">合计 ${pct(m?.combined.normalized)}</span><span class="chip">输入${r.checks?.immutable?'未修改':'未验证'}</span><span class="chip">输出与 GT ${r.checks?.answer_matches_gt?'坐标等价':'未通过 / 未验证'}</span>${r.rounds>1?`<span class="chip">${r.rounds} 轮（含修复）</span>`:''}</div>
  <div class="compare-scroll"><div class="compare"><div class="imagecontrols"><label style="color:#58d5b5"><input id="gt" type="checkbox" checked>GT</label><label style="color:#ffb074"><input id="originalBox" type="checkbox">原预测</label><label style="color:#b69aff"><input id="cleanBox" type="checkbox" checked>修订</label><label><input id="zoom" type="checkbox">放大</label></div><h2>原始 thinking</h2><h2>修订 thinking</h2>
  <div class="viewport"><div class="imagewrap">${r.images[0]?`<img id="image" decoding="async" src="${E(r.images[0].path)}" alt="原始输入文档">`:''}<svg id="overlay" viewBox="0 0 1000 1000" preserveAspectRatio="none"></svg></div></div><pre id="before" class="trace" tabindex="0" aria-label="原始思维链"></pre><pre id="after" class="trace" tabindex="0" aria-label="修订思维链"></pre></div></div>
  <div class="legend"><span>红色：删除 / 替换前</span><span>绿色：新增 / 替换后</span></div>
  <details class="review" ${r.status!=='accepted'?'open':''}><summary>编辑与自检记录 · ${r.patches.length} 处局部修改${audit.length?` · 核对 ${audit.length} 条表述`:''}</summary><p>${E(r.summary||r.error||'')}</p>
  ${r.self_assessment?`<p>模型自检：${r.self_assessment.pass?'通过':'需要关注'}（无独立复核模型）</p>`:''}${issues.length?`<ul>${issues.map(x=>`<li class="warn">${E(typeof x==='string'?x:JSON.stringify(x))}</li>`).join('')}</ul>`:''}
  ${r.patches.length?`<h4 class="sub">局部修改</h4><ul>${r.patches.map(p=>`<li class="patch"><b>${E(p.category)}</b> · ${E(p.reason)}<pre class="o">${E(p.old)}</pre><pre class="n">${E(p.new)}</pre></li>`).join('')}</ul>`:''}
  ${audit.length?`<h4 class="sub">逐条核对的表述</h4><div class="tablewrap tall"><table><tr><th>原文片段</th><th>判断</th><th>处理</th></tr>${audit.map(c=>`<tr><td class="mono">${E(c.quote)}</td><td>${E(verdictText[c.verdict]||c.verdict)}</td><td>${E(c.fix==='edited'?'已修改':c.fix==='none'?'保留':c.fix)}</td></tr>`).join('')}</table></div>`:''}</details>`;
  traces(r);let syncing=false;$('#prevSample').onclick=()=>step(-1);$('#nextSample').onclick=()=>step(1);
  for(const [a,b]of [['before','after'],['after','before']])$('#'+a).onscroll=()=>{if(syncing||!$('#sync').checked)return;syncing=true;const src=$('#'+a),dst=$('#'+b),den=src.scrollHeight-src.clientHeight;dst.scrollTop=den>0?src.scrollTop/den*(dst.scrollHeight-dst.clientHeight):0;requestAnimationFrame(()=>syncing=false)};
  const img=$('#image');
  function draw(){if(r.images[0])$('.imagewrap').style.setProperty('--ratio',r.images[0].width/r.images[0].height);let s='';
    const box=(b,color)=>`<rect x="${b[0]*1000}" y="${b[1]*1000}" width="${Math.max(0,b[2]-b[0])*1000}" height="${Math.max(0,b[3]-b[1])*1000}" fill="${color}" fill-opacity=".08" stroke="${color}" stroke-width="2" vector-effect="non-scaling-stroke"/>`;
    if($('#gt').checked)for(const b of r.gt.boxes||[])s+=box(b.box.map(v=>v/1000),'#19bc9b');
    for(const [id,g,color]of [['originalBox',r.before_geometry,'#ff901f'],['cleanBox',r.after_geometry,'#9856ff']])if($('#'+id).checked&&g){if(g.box)s+=box(g.box,color);if(g.point)s+=`<circle cx="${g.point[0]*1000}" cy="${g.point[1]*1000}" r="5" fill="${color}"/>`}
    $('#overlay').innerHTML=s}
  if(img){img.onload=draw;if(img.complete)draw()}else draw();
  for(const id of ['gt','originalBox','cleanBox'])$('#'+id).onchange=draw;
  $('#zoom').onchange=e=>$('.imagewrap').classList.toggle('zoom',e.target.checked);
}

/* ---------- loading ---------- */
async function load(first){
  try{const r=await fetch('progress.json?t='+Math.floor(Date.now()/30000),{cache:'no-store'});if(!r.ok)throw Error('HTTP '+r.status);P=await r.json();dashboard();
    const sel=$('#dataset'),have=P.datasets.filter(d=>d.published);
    if(sel.options.length!==have.length){const keep=sel.value||current.split('/')[0];sel.innerHTML=have.map(d=>`<option value="${E(d.name)}">${E(d.name)}（${d.published} 题）</option>`).join('');if(have.find(d=>d.name===keep))sel.value=keep;if(!first)listFor=null}
    if(first||!listFor)filter()}
  catch(e){if(!P){$('#fresh').textContent='加载失败：'+e.message;$('#detail').innerHTML=`<p class="empty">加载失败：${E(e.message)}</p>`}}
}
for(const id of ['search','status','part','ratio','order'])$('#'+id).oninput=()=>filter(true);
$('#dataset').onchange=()=>filter(true);
$('#diff').onchange=()=>{if(shownKey&&detailCache[shownKey]&&$('#before'))traces(detailCache[shownKey])};
addEventListener('resize',()=>{if(P){const s=k=>P.datasets.reduce((a,d)=>a+(d[k]||0),0);timeline(s('total'),s('done'));hist()}});
load(true);setInterval(load,60000);
