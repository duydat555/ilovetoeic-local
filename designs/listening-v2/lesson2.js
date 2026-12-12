(()=>{
const S=LESSON.sentences,N=S.length;
const $=(s,r=document)=>r.querySelector(s),$$=(s,r=document)=>[...r.querySelectorAll(s)];
const strip=w=>w.replace(/[^a-z’']/gi,'').toLowerCase();
const fmt=t=>{t=Math.max(0,t);return Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0')};
const vocabIdx=(s,w)=>{const x=strip(w);return s.vocab.findIndex(v=>{const t=v[0].toLowerCase().split(' ')[0];return x===t||(t.length>4&&x.startsWith(t.slice(0,-1)))})};
const starts=[];let TOTAL=0;S.forEach(s=>{starts.push(TOTAL);TOTAL+=s.dur+.5});

/* ---------- modes ---------- */
const MODES={
 shadow:{id:'shadow',name:'Shadowing',ic:'mic',stage:'video'},
 dict:{id:'dict',name:'Nghe chép',sub:'Điền từ',ic:'pencil',stage:'video'},
 watch:{id:'watch',name:'Chỉ xem',ic:'eye',stage:'video',cont:true},
 'choose-meaning':{id:'choose-meaning',name:'Chọn nghĩa',ic:'languages',stage:'audio',quiz:true,group:'Nghe & chọn',desc:'Nghe câu rồi chọn câu tiếng Anh khớp với nghĩa tiếng Việt.'},
 'choose-word':{id:'choose-word',name:'Chọn từ',ic:'list-checks',stage:'audio',quiz:true,group:'Nghe & chọn',desc:'Nghe câu rồi chọn từ còn thiếu trong chỗ trống.'},
 check:{id:'check',name:'Nghe check',ic:'check-circle',stage:'audio',quiz:true,group:'Nghe & chọn',desc:'Nghe rồi cho biết câu hiển thị đúng hay sai so với audio.'},
 copy:{id:'copy',name:'Chép cả câu',ic:'keyboard',stage:'audio',group:'Viết',desc:'Nghe và gõ lại cả câu, so sánh từng từ với đáp án.'},
 full:{id:'full',name:'Nghe cả bài',ic:'headphones',stage:'video',cont:true,group:'Nghe liên tục',desc:'Nghe liền mạch toàn bài, chữ chạy theo từng từ.'}
};
const PRIMARY=['shadow','dict','watch'];
const GROUPS=[['Nghe & chọn',['choose-meaning','choose-word','check']],['Viết',['copy']],['Nghe liên tục',['full']]];
const ALIAS={choose:'choose-meaning',meaning:'choose-meaning',word:'choose-word'};
let MODE='shadow';
const mget=()=>{let h=(location.hash.match(/mode=([\w-]+)/)||[])[1]||new URLSearchParams(location.search).get('mode')||'shadow';h=ALIAS[h]||h;return MODES[h]?h:'shadow'};
const M=()=>MODES[MODE];
const st={idx:5,sc:{},speed:1,rep:1,tr:true,phase:'idle',att:{},xp:0,added:new Set(),subMode:'both',tail:0,mask:false,auto:true,loopOne:false,sfx:true,hints:{},ans:{},typed:{}};
const seed=(m,arr)=>{st.sc[m]=Array(N).fill(null);arr.forEach((v,i)=>st.sc[m][i]=v)};
seed('shadow',LESSON.seed);seed('dict',[100,67,100,100]);seed('choose-meaning',[100,100,0,100,100]);seed('choose-word',[100,0,100]);seed('check',[100,100,100,0,100,100,100]);seed('copy',[92,71]);seed('full',[]);seed('watch',[]);
const SC=()=>st.sc[MODE];
const isQuiz=()=>!!M().quiz;
const scored=()=>MODE!=='watch'&&MODE!=='full';
const label=sc=>{if(isQuiz())return sc>=50?['Đúng','ok','']:['Sai','bad','kem'];return sc>=70?['Tốt','ok','']:sc>=50?['Khá','warn','khá']:['Cần luyện','bad','kem']};
const passN=(m=MODE)=>(st.sc[m]||[]).filter(x=>x!=null&&x>=50).length;
const reduce=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;

const sceneSVG=`<svg class="scene" viewBox="0 0 1280 720" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
<rect width="1280" height="720" fill="#141d32"/><rect x="0" y="0" width="1280" height="470" fill="#1b2a4a"/>
<rect x="800" y="70" width="400" height="300" rx="14" fill="#10192e"/><rect x="814" y="84" width="372" height="272" rx="8" fill="#2a4474"/>
<g fill="#1f365f"><rect x="830" y="210" width="50" height="146"/><rect x="890" y="170" width="64" height="186"/><rect x="965" y="230" width="46" height="126"/><rect x="1022" y="150" width="70" height="206"/><rect x="1104" y="220" width="60" height="136"/></g>
<g fill="#ffc72c" opacity=".85"><rect x="900" y="186" width="10" height="10"/><rect x="920" y="214" width="10" height="10"/><rect x="1036" y="168" width="10" height="10"/><rect x="1058" y="210" width="10" height="10"/><rect x="842" y="236" width="10" height="10"/></g>
<rect x="120" y="100" width="470" height="270" rx="14" fill="#f4f6fa"/><g fill="#ffc72c"><rect x="170" y="290" width="46" height="50" rx="6"/><rect x="250" y="250" width="46" height="90" rx="6"/></g><g fill="#1b2a4a"><rect x="330" y="210" width="46" height="130" rx="6"/><rect x="410" y="270" width="46" height="70" rx="6"/></g><rect x="170" y="140" width="220" height="14" rx="7" fill="#c9d2e3"/><rect x="170" y="166" width="140" height="14" rx="7" fill="#dbe1ee"/>
<rect x="0" y="470" width="1280" height="250" fill="#141d32"/><rect x="110" y="500" width="1060" height="30" rx="10" fill="#33476f"/><rect x="190" y="530" width="14" height="190" fill="#0f1729"/><rect x="1076" y="530" width="14" height="190" fill="#0f1729"/>
<g><circle cx="430" cy="380" r="52" fill="#e9b88d"/><path d="M378 376a52 52 0 0 1 104 0c-24-24-70-30-104 0Z" fill="#2c1d12"/><rect x="368" y="438" width="124" height="70" rx="34" fill="#ffc72c"/>
<circle cx="760" cy="392" r="50" fill="#c98f66"/><path d="M710 392a50 50 0 0 1 100 0c-20-14-70-16-100 0Z" fill="#171717"/><rect x="700" y="448" width="120" height="62" rx="32" fill="#4e6fa6"/></g></svg>`;

const PAGE=`
<div class="app" id="app">
<header class="top"><div class="top-in">
 <a class="back" href="library.html" aria-label="Thoát về thư viện">${icon('arrow-left')}<span>Thoát</span></a>
 <div class="ttl"><span class="eyebrow">${LESSON.channel}</span><h1>${LESSON.title}</h1></div>
 <div class="modebar-slot d-only" data-slot="d"></div>
 <div class="stats" id="stats">
  <div class="stat pc num" title="Số câu đã đạt"><span id="s-pass">0</span><small id="s-pass-l">/ ${N} câu</small></div>
  <div class="stat xp num" id="s-xp"><span id="s-xpv">+0</span><small>XP</small></div>
 </div>
 <button class="icon-btn" data-theme-toggle></button>
</div>
<div class="top-in m-only mbar"><div class="modebar-slot" data-slot="m"></div></div>
</header>
<main class="grid">
 <section class="col">
  <div class="video" id="video"><div class="vbadge"><i></i>${LESSON.channel}</div><div class="vtime num" id="vtime">0:00 / ${fmt(TOTAL)}</div>${sceneSVG}
   <button class="vplay" id="vplay" aria-label="Phát video"><span>${icon('play')}</span></button>
   <div class="sub" id="sub"></div>
   <div class="vbar" id="vbar" role="slider" aria-label="Tiến độ video" tabindex="0"><div class="track"><div class="fill" id="vfill"></div>${starts.slice(1).map(t=>`<i class="tick" style="left:${t/TOTAL*100}%"></i>`).join('')}</div></div>
  </div>
  <div class="astrip card" id="astrip" hidden></div>
  <div class="ctrls" id="ctrls"></div>
  <article class="card scard" id="scard"></article>
  <section class="card vcard" id="vcard"></section>
 </section>
 <aside class="card aside" id="aside" aria-label="Danh sách câu">
  <div class="lh"><div class="lh-top"><h2 id="l-title">Danh sách câu</h2><span class="tag ok num" id="l-pass"></span></div><div class="prog"><i id="l-prog"></i></div></div>
  <div class="lbody" id="lbody"></div>
 </aside>
</main>
<footer class="bar"><div class="bar-in">
 <div class="keys" id="keys"></div>
 <div class="nav"><button class="btn" id="prev" aria-label="Câu trước">${icon('chev-l')}</button>
 <button class="count num" id="count" aria-haspopup="dialog"><b id="c-cur">6</b><span>/ ${N}</span>${icon('grid','sm')}</button>
 <button class="btn" id="next" aria-label="Câu tiếp">${icon('chev-r')}</button></div>
</div></footer>
<div class="scrim" id="scrim"></div>
<div class="sheet" id="sheet" role="dialog" aria-modal="true" aria-labelledby="sh-t" aria-hidden="true"><div style="display:flex;justify-content:space-between;align-items:start"><div><h2 id="sh-t">Chọn câu</h2><p class="sub2" id="sh-s"></p></div><button class="icon-btn" id="sh-x" aria-label="Đóng">${icon('x')}</button></div><div class="tiles" id="tiles"></div></div>
<div class="pop" id="setpop" role="menu"><button class="row" role="menuitemcheckbox" aria-checked="true" data-set="auto">Tự chuyển câu khi đạt<span class="switch"></span></button><button class="row" role="menuitemcheckbox" aria-checked="true" data-set="sub">Phụ đề trên video<span class="switch"></span></button><button class="row" role="menuitemcheckbox" aria-checked="false" data-set="blur">Ẩn bản dịch khi chưa đạt<span class="switch"></span></button></div>
<div class="pop pop-vocab" id="vpop" role="dialog"></div>
<div class="pop morepop" id="morepop" role="dialog" aria-label="Luyện thêm" aria-hidden="true"></div>
</div>`;
document.body.insertAdjacentHTML('afterbegin',PAGE);

/* ---------- mode bar ---------- */
function renderModebar(){
 const secondary=!PRIMARY.includes(MODE);
 const html=`<div class="seg modeseg" role="tablist" aria-label="Chế độ chính">${PRIMARY.map(k=>{const m=MODES[k];return `<button role="tab" data-mode="${k}" ${!secondary&&MODE===k?'aria-selected="true"':'aria-selected="false"'}>${icon(m.ic,'sm')}<span>${m.name}</span></button>`}).join('')}</div>
 <button class="btn morebtn" id="morebtn" aria-haspopup="dialog" aria-expanded="false" aria-pressed="${secondary}">${icon(secondary?M().ic:'layers','sm')}<span>${secondary?M().name:'Luyện thêm'}</span>${icon('chev-d','sm')}</button>`;
 $$('.modebar-slot').forEach(s=>s.innerHTML=html);
 $$('.modeseg').forEach(seg=>{const th=seg.querySelector('.thumb');if(th)th.remove();segThumb(seg);const t=seg.querySelector('.thumb');if(t)t.style.opacity=secondary?0:1});
}
function renderMore(){
 const el=$('#morepop');
 el.innerHTML=`<div class="mp-h"><div><b>Luyện thêm</b><small>Cùng một bài, thêm 5 cách luyện khác</small></div><button class="icon-btn mp-x" id="more-x" aria-label="Đóng">${icon('x')}</button></div>`+GROUPS.map(g=>`<div class="mp-g"><span class="eyebrow">${g[0]}</span>${g[1].map(k=>{const m=MODES[k],n=passN(k);return `<button class="mp-i" role="menuitem" data-mode="${k}" aria-current="${MODE===k}"><span class="ic">${icon(m.ic)}</span><span class="tx"><b>${m.name}</b><small>${m.desc}</small></span><span class="pc num">${n}/${N}</span></button>`}).join('')}</div>`).join('');
}
function openMore(){renderMore();const el=$('#morepop'),a=$$('.morebtn').find(b=>b.offsetParent)||$('.morebtn');
 el.style.position='absolute';if(innerWidth>720){const r=a.getBoundingClientRect();el.style.top=(r.bottom+8+scrollY)+'px';el.style.left=Math.max(12,Math.min(r.left+scrollX-120,innerWidth-el.offsetWidth-12))+'px'}
 el.classList.add('open');el.setAttribute('aria-hidden','false');if(innerWidth<=720)$('#scrim').classList.add('open');$$('.morebtn').forEach(b=>b.setAttribute('aria-expanded','true'));st._mf=document.activeElement;setTimeout(()=>($('.mp-i[aria-current=true]')||$('.mp-i')).focus({preventScroll:true}),60)}
function closeMore(restore){const el=$('#morepop');if(!el.classList.contains('open'))return;el.classList.remove('open');el.setAttribute('aria-hidden','true');$$('.morebtn').forEach(b=>b.setAttribute('aria-expanded','false'));if(!$('#sheet').classList.contains('open'))$('#scrim').classList.remove('open');if(restore&&st._mf)st._mf.focus({preventScroll:true})}

/* ---------- shared render ---------- */
function wordsHTML(s,{blanks=false,gap=-1}={}){
 return s.words.map((w,i)=>{
  if(i===gap){const m=w.match(/^([^A-Za-z’']*)(.*?)([^A-Za-z’']*)$/);return `${m[1]}<span class="gapw" id="gap" data-ans="${m[2]}">&nbsp;</span>${m[3]}`}
  if(blanks&&s.blanks.includes(i)){const m=w.match(/^([^A-Za-z’']*)(.*?)([^A-Za-z’']*)$/);const core=m[2];
   return `${m[1]}<input class="blank" data-w="${i}" data-ans="${core}" style="width:${core.length*.62+1.4}em" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="Ô trống ${s.blanks.indexOf(i)+1}">${m[3]}`}
  const v=vocabIdx(s,w);
  return `<span class="w${v>=0&&!isQuiz()?' vocab-w':''}" data-w="${i}" ${v>=0&&!isQuiz()?`data-v="${v}" role="button" tabindex="0"`:''}>${w}</span>`}).join(' ')}
function renderSub(){
 const s=S[st.idx],el=$('#sub');
 if(st.subMode==='off'){el.innerHTML='';return}
 const hideEn=MODE==='full'&&st.mask;
 const en=(st.subMode==='vi')?'':`<span class="en ${hideEn?'masked':''}">${s.words.map((w,i)=>`<span class="w" data-w="${i}">${w}</span>`).join(' ')}</span>`;
 const showVi=MODE==='watch'?st.subMode!=='en':(MODE==='full'?false:st.tr);
 const vi=showVi&&st.subMode!=='vi'?`<div><span class="vi">${s.vi}</span></div>`:'';
 el.innerHTML=en+(st.subMode==='vi'&&MODE==='watch'?`<div><span class="vi" style="font-size:clamp(14px,2vw,19px);color:#fff;font-weight:600">${s.vi}</span></div>`:vi)}
function renderStrip(){
 const bars=Array.from({length:44},(_,i)=>{const h=8+Math.round((.35+.65*Math.abs(Math.sin(i*1.7+st.idx)))*Math.sin(i/43*Math.PI)*26);return `<i style="height:${h}px"></i>`}).join('');
 $('#astrip').innerHTML=`<button class="splay" id="splay" aria-label="Nghe câu (Space)">${icon('play')}</button><div class="swave" id="swave" aria-hidden="true">${bars}</div><span class="stime num" id="stime">0:00</span><div class="grp sspeed">${[.75,1].map(x=>`<button class="chip sm num" data-speed="${x}" aria-pressed="${x===st.speed}">${x}x</button>`).join('')}</div>`;
}
function renderCtrls(){
 const el=$('#ctrls');const speeds=[.5,.75,1,1.25];
 const spd=`<div class="grp">${speeds.map(x=>`<button class="chip sm num" data-speed="${x}" aria-pressed="${x===st.speed}">${x}x</button>`).join('')}</div>`;
 const rep=`<div class="grp"><span class="lbl">${icon('repeat','sm')}Lặp</span>${[1,2,3,5].map(x=>`<button class="chip sm num" data-rep="${x}" aria-pressed="${x===st.rep}">${x}×</button>`).join('')}</div>`;
 const sw=(id,on,ic,t)=>`<button class="tgl" role="switch" aria-checked="${on}" id="${id}">${icon(ic,'sm')}${t}<span class="switch ${on?'on':''}"></span></button>`;
 const set=`<button class="icon-btn" id="setbtn" aria-label="Cài đặt" aria-haspopup="menu">${icon('sliders')}</button>`;
 el.hidden=false;
 if(M().stage==='audio'){el.hidden=true;el.innerHTML='';return}
 if(MODE==='watch')el.innerHTML=`<div class="seg" id="subseg">${[['both','Song ngữ'],['en','English'],['vi','Tiếng Việt'],['off','Tắt']].map(x=>`<button data-sub="${x[0]}" aria-pressed="${x[0]===st.subMode}">${x[1]}</button>`).join('')}</div>${spd}<span class="sp"></span>${set}`;
 else if(MODE==='full')el.innerHTML=`${spd}<button class="chip sm" id="loopone" aria-pressed="${st.loopOne}">${icon('repeat','sm')}Lặp câu này</button><span class="sp"></span>${sw('maskt',st.mask,'eye-off','Che chữ')}${sw('autot',st.auto,'arrow-down','Tự cuộn')}`;
 else el.innerHTML=`<div class="seg" id="scope">${[['one','Từng câu'],['all','Cả bài']].map(x=>`<button data-scope="${x[0]}" aria-pressed="${x[0]===st.scope}">${x[1]}</button>`).join('')}</div>${spd}${rep}<span class="sp"></span>${sw('trtgl',st.tr,'languages','Dịch')}${set}`;
 segAll();
}
const head=(extra='')=>{const sc=SC()[st.idx];return `<div class="scard-h"><span class="eyebrow num">Câu ${st.idx+1}/${N}</span><span class="tag mode">${icon(M().ic,'sm')}${M().name}${M().sub?' · '+M().sub:''}</span>${sc!=null&&scored()?`<span class="tag ${label(sc)[1]} num">${isQuiz()?label(sc)[0]+' lần trước':'Điểm cao nhất '+sc}</span>`:''}<span class="sp"></span>${extra}<span class="tag warn" id="rep-tag" hidden></span></div>`};
const instr=t=>`<p class="instr">${icon('info','sm')}${t}</p>`;
const resBlock=`<div class="result-wrap" id="rwrap"><div><div class="result" id="result"></div></div></div>`;
/* deterministic helpers */
const uniq=a=>[...new Set(a)];
function optsMeaning(i){const o=uniq([i,(i+3)%N,(i+7)%N,(i+10)%N]).slice(0,4);const rot=i%o.length;return o.map((_,k)=>o[(k+rot)%o.length])}
function candWords(i){const s=S[i],ti=s.blanks[0],t=strip(s.words[ti]);const out=[t];for(let k=1;k<N&&out.length<4;k++){const o=S[(i+k*3)%N];const c=o.words.map(strip).find(w=>w.length>=Math.max(5,t.length-2)&&w.length<=t.length+2&&!out.includes(w));if(c)out.push(c)}
 const arr=out.map((w,k)=>w);const rot=(i+1)%arr.length;return arr.map((_,k)=>arr[(k+rot)%arr.length])}
function checkSentence(i){const s=S[i];if(i%2===0)return{text:s.en,alt:-1};const ti=s.blanks[0],orig=strip(s.words[ti]);const o=S[(i+3)%N];const rep=o.words.map(strip).find(w=>w.length>=Math.max(5,orig.length-2)&&w!==orig)||'cooperate';const words=s.words.slice();words[ti]=s.words[ti].replace(/[A-Za-z’']+/,rep);return{text:words.join(' '),alt:ti,orig,rep,words}}
const ltr='ABCD';
function renderCard(){
 const s=S[st.idx],el=$('#scard');el.classList.remove('flip');void el.offsetWidth;el.classList.add('flip');
 const done=st.ans[MODE+st.idx];
 if(MODE==='shadow'){
  el.innerHTML=`${head()}<div class="stext" id="stext">${wordsHTML(s)}</div><p class="svi ${st.tr?'':'off'}" id="svi">${s.vi}</p><div class="actions" id="actions"></div>${resBlock}<p class="extend" id="extend">Câu bị cụt chữ cuối? <button id="extbtn">Nới thêm 0,3 giây</button></p>`;setIdle();
 }else if(MODE==='dict'){
  el.innerHTML=`${head()}<div class="stext" id="stext">${wordsHTML(s,{blanks:true})}</div><p class="svi ${st.tr?'':'off'}" id="svi">${s.vi}</p><div class="actions" id="actions"><button class="btn listen" id="listen">${icon('volume')}Nghe <kbd class="d-only">Space</kbd></button><button class="btn listen" id="hintbtn">${icon('bulb')}Gợi ý</button><button class="btn primary listen" id="check" style="margin-left:auto">${icon('check')}Kiểm tra <kbd class="d-only kbd-on">Ctrl Enter</kbd></button></div>${resBlock}<p class="extend">Nghe câu, gõ các từ còn thiếu vào ô trống. Bấm <b>Gợi ý</b> để hiện thêm chữ cái.</p>`;
  const inp=$$('.blank',el);inp.forEach((b,k)=>{b.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.ctrlKey&&!e.metaKey){e.preventDefault();(inp[k+1]||$('#check')).focus()}});b.addEventListener('input',()=>b.classList.remove('ok','bad'))});
 }else if(MODE==='watch'||MODE==='full'){
  el.innerHTML=`<div class="scard-h"><span class="eyebrow">Đang phát</span><span class="tag mode">${icon(M().ic,'sm')}${M().name}</span><span class="sp"></span><span class="tag num">${fmt(starts[st.idx])}</span></div><div class="stext ${MODE==='full'&&st.mask?'masked':''}" id="stext" style="min-height:0">${wordsHTML(s)}</div>${MODE==='watch'?`<p class="svi" id="svi">${s.vi}</p>`:''}${MODE==='full'?instr('Chữ chạy theo giọng đọc. Bật “Che chữ” để nghe trước, rồi mở chữ ra kiểm tra.'):''}`;
 }else if(MODE==='choose-meaning'){
  const o=optsMeaning(st.idx);
  el.innerHTML=`${head()}${instr('Nghe câu tiếng Anh, rồi chọn câu khớp với nghĩa tiếng Việt dưới đây.')}<div class="vi-prompt"><span class="eyebrow">Nghĩa tiếng Việt</span><p>“${s.vi}”</p></div><div class="opts" id="opts" role="radiogroup" aria-label="Chọn câu tiếng Anh">${o.map((k,j)=>`<button class="opt" role="radio" aria-checked="false" data-opt="${k}" data-j="${j}"><span class="lt">${ltr[j]}</span><span class="tx">${S[k].en}</span><kbd class="d-only">${j+1}</kbd></button>`).join('')}</div><div class="actions"><button class="btn" id="hintbtn">${icon('bulb')}Gợi ý: loại 1 đáp án</button><span class="hint-r" id="hint-r"></span></div>${resBlock}`;
 }else if(MODE==='choose-word'){
  const c=candWords(st.idx),gi=s.blanks[0];
  el.innerHTML=`${head()}${instr('Nghe câu, rồi chọn từ đúng điền vào chỗ trống.')}<div class="stext gapline" id="stext">${wordsHTML(s,{gap:gi})}</div><p class="svi" id="svi">${s.vi}</p><div class="opts words" id="opts" role="radiogroup" aria-label="Chọn từ">${c.map((w,j)=>`<button class="opt wd" role="radio" aria-checked="false" data-opt="${w}" data-j="${j}"><span class="lt">${ltr[j]}</span><span class="tx">${w}</span><kbd class="d-only">${j+1}</kbd></button>`).join('')}</div><div class="actions"><button class="btn" id="hintbtn">${icon('bulb')}Gợi ý: loại 1 từ</button><span class="hint-r" id="hint-r"></span></div>${resBlock}`;
 }else if(MODE==='check'){
  const c=checkSentence(st.idx);
  el.innerHTML=`${head()}${instr('Nghe audio, rồi cho biết câu bên dưới có đúng từng chữ với audio hay không.')}<div class="chk-s" id="stext">${c.alt<0?c.text.split(' ').map((w,i)=>`<span class="w" data-w="${i}">${w}</span>`).join(' '):c.words.map((w,i)=>`<span class="w" data-w="${i}">${w}</span>`).join(' ')}</div><div class="tf" id="tf"><button class="tfb yes" data-tf="1">${icon('check-circle')}<span><b>Đúng</b><small>Khớp với audio</small></span><kbd class="d-only">1</kbd></button><button class="tfb no" data-tf="0">${icon('x-circle')}<span><b>Sai</b><small>Có từ khác audio</small></span><kbd class="d-only">2</kbd></button></div>${resBlock}`;
 }else if(MODE==='copy'){
  el.innerHTML=`${head()}${instr('Nghe câu, rồi gõ lại đầy đủ vào ô bên dưới. Không cần viết hoa hay đúng dấu câu.')}<textarea class="cp-in" id="cp" rows="3" placeholder="Gõ câu bạn nghe được…" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="Câu bạn nghe được"></textarea><div class="cp-hint" id="cp-hint" aria-live="polite"></div><div class="actions"><button class="btn listen" id="listen">${icon('volume')}Nghe lại <kbd class="d-only">Space</kbd></button><button class="btn listen" id="hintbtn">${icon('bulb')}Gợi ý</button><button class="btn primary listen" id="cpcheck" style="margin-left:auto">${icon('check')}Kiểm tra <kbd class="d-only kbd-on">Ctrl Enter</kbd></button></div>${resBlock}`;
  const t=$('#cp');t.value=st.typed[st.idx]||'';t.addEventListener('input',()=>st.typed[st.idx]=t.value);
 }
 renderVocab();
}
function setIdle(){const a=$('#actions');if(!a)return;a.innerHTML=`<button class="btn listen" id="listen">${icon('volume')}Nghe <kbd class="d-only">Space</kbd></button><button class="mic" id="mic" aria-label="Bấm để nói theo (R)">${icon('mic')}</button><p class="hint" id="hint"><b>Nghe câu mẫu, rồi bấm micro và nói theo.</b><br><span class="d-only">Phím <kbd>R</kbd> để bắt đầu / dừng nói.</span></p>`}
function renderVocab(){
 const el=$('#vcard');if(MODE==='watch'||MODE==='full'){el.hidden=true;return}el.hidden=false;
 const s=S[st.idx];const lock=(MODE==='dict'&&st.phase!=='result')||(isQuiz()&&!st.ans[MODE+st.idx])||(MODE==='copy'&&!st.ans[MODE+st.idx]);
 el.innerHTML=`<div class="vh"><h2>Từ vựng nên học<span class="num">· ${s.vocab.length}</span></h2></div>`+(lock?`<div class="vlocked">${icon('eye')} Từ vựng sẽ hiện sau khi bạn trả lời.</div>`:s.vocab.map((v,i)=>{const k=st.idx+'-'+i,on=st.added.has(k);return `<div class="vrow"><div class="t"><b>${v[0]}</b><span class="ipa">${v[1]}</span><span class="pos">${v[2]}.</span><p>${v[3]}</p></div><button class="btn sm ${on?'added':''}" data-add="${k}">${on?icon('check','sm')+'Đã thêm':icon('plus','sm')+'Tạo thẻ'}</button></div>`}).join(''))}
function renderList(){
 const el=$('#lbody'),cont=M().cont,w=MODE==='watch',sc=SC();
 el.innerHTML=S.map((s,i)=>{
  const v=sc[i],done=v!=null,cur=i===st.idx;
  const skel=`<div class="skel" aria-label="Câu chưa mở">${s.words.map(x=>`<i style="width:${Math.max(14,x.length*6.2)}px"></i>`).join('')}</div>`;
  const show=cont||done;
  const pill=(!cont&&done)?`<span class="tg tag ${label(v)[1]} num">${isQuiz()?label(v)[0]:v+' · '+label(v)[0]}</span>`:'';
  const masked=MODE==='full'&&st.mask&&!cur;
  return `<button class="li ${cur?'cur':''} ${done&&!cont?'done':''} ${masked?'masked':''}" data-go="${i}" aria-current="${cur}"><span class="n num">${i+1}</span><span class="tx">${show?`<span class="clamp" style="display:-webkit-box">${s.en}</span>${w?`<span class="vi">${s.vi}</span>`:''}`:skel}</span>${pill}</button>`}).join('');
 const dn=cont?0:passN();
 $('#l-title').textContent=w?'Bản ghi lời':MODE==='full'?'Văn bản bài nghe':'Danh sách câu';
 const tag=$('#l-pass');tag.textContent=cont?fmt(TOTAL):(isQuiz()?`Đúng ${dn}/${N}`:`Đạt ${dn}/${N}`);
 $('#l-prog').style.width=(cont?starts[st.idx]/TOTAL*100:dn/N*100)+'%';
 if(st.auto||!cont){const c=$('.li.cur',el);if(c)c.scrollIntoView({block:'nearest'})}
}
function updateCounters(pop){
 const cont=M().cont;$('#stats').hidden=cont;
 $('#s-pass').textContent=passN();$('#s-pass-l').textContent=(isQuiz()?'/ '+N+' đúng':'/ '+N+' câu');$('#c-cur').textContent=st.idx+1;$('#s-xpv').textContent='+'+st.xp;
 if(pop){const x=$('#s-xp');const p=document.createElement('span');p.className='xp-pop num';p.textContent='+'+pop;x.appendChild(p);setTimeout(()=>p.remove(),1100);x.classList.remove('bump');void x.offsetWidth;x.classList.add('bump')}}
function renderKeys(){
 const K={shadow:[['Space','Nghe / Dừng'],['R','Nói / Dừng nói'],['L','Tự lặp'],['Enter','Câu tiếp'],['‹ ›','Câu trước / sau']],
  dict:[['Space','Nghe lại'],['Ctrl Enter','Kiểm tra'],['Tab','Ô tiếp theo'],['‹ ›','Câu trước / sau']],
  watch:[['Space','Phát / Dừng'],['‹ ›','Câu trước / sau'],['L','Đổi tốc độ']],
  'choose-meaning':[['Space','Nghe lại'],['1 - 4','Chọn đáp án'],['H','Gợi ý'],['Enter','Câu tiếp']],
  'choose-word':[['Space','Nghe lại'],['1 - 4','Chọn từ'],['H','Gợi ý'],['Enter','Câu tiếp']],
  check:[['Space','Nghe lại'],['1','Đúng'],['2','Sai'],['Enter','Câu tiếp']],
  copy:[['Space','Nghe lại'],['Ctrl Enter','Kiểm tra'],['H','Gợi ý'],['‹ ›','Câu trước / sau']],
  full:[['Space','Phát / Dừng'],['M','Che chữ'],['L','Lặp câu này'],['‹ ›','Câu trước / sau']]}[MODE];
 $('#keys').innerHTML=K.map(x=>`<span><kbd>${x[0]}</kbd>${x[1]}</span>`).join('')}

/* ---------- engine ---------- */
let raf=0,timers=[];
const later=(fn,ms)=>{const t=setTimeout(fn,ms);timers.push(t);return t};
function stopAll(){cancelAnimationFrame(raf);timers.forEach(clearTimeout);timers=[];
 $('#video').classList.remove('playing');$('#vplay').setAttribute('aria-label','Phát video');
 const sp=$('#splay');if(sp){sp.innerHTML=icon('play');sp.classList.remove('on')}
 const sc=$('#stext');if(sc)sc.classList.remove('modelplay','listening');
 $$('.sub .w,#stext .w').forEach(e=>e.classList.remove('said','cur'));
 const rt=$('#rep-tag');if(rt)rt.hidden=true;
 if(['model','listening','replay'].includes(st.phase))st.phase=st.phase==='listening'?'idle':st.phase==='replay'?'result':'idle';
 const m=$('#mic');if(m){m.classList.remove('rec');m.innerHTML=icon('mic')}
 const l=$('#listen');if(l)l.innerHTML=`${icon('volume')}${MODE==='copy'?'Nghe lại':'Nghe'} <kbd class="d-only">Space</kbd>`}
function paintTime(t){
 const s=S[st.idx],g=starts[st.idx]+t;
 $('#vfill').style.width=Math.min(100,g/TOTAL*100)+'%';$('#vtime').textContent=fmt(g)+' / '+fmt(TOTAL);
 const sw=$$('#swave i');if(sw.length){const p=Math.min(1,t/s.dur);sw.forEach((b,i)=>b.classList.toggle('on',i/sw.length<p));const stt=$('#stime');if(stt)stt.textContent=fmt(t)}
 if(MODE==='check'||MODE==='choose-meaning'||MODE==='copy'||MODE==='choose-word')return;
 const cs=$$('#stext .w'),ss=$$('.sub .w');
 s.timing.forEach((tm,i)=>{const a=tm.s,b=tm.s+tm.d,cur=t>=a&&t<b,said=t>=b;[cs[i],ss[i]].forEach(e=>{if(!e)return;e.classList.toggle('cur',cur);e.classList.toggle('said',said)})})}
function playModel({loop=1,onEnd}={}){
 stopAll();const wasResult=st.phase==='result';
 if(MODE==='shadow'||MODE==='dict'){$('#stext').classList.add('modelplay');if(MODE==='shadow')$$('#stext .w').forEach(e=>e.classList.remove('ok','bad','sel'))}
 st.phase='model';$('#video').classList.add('playing');$('#vplay').setAttribute('aria-label','Tạm dừng');
 const sp=$('#splay');if(sp){sp.innerHTML=icon('pause');sp.classList.add('on')}
 const l=$('#listen');if(l)l.innerHTML=`${icon('stop')}Dừng <kbd class="d-only">Space</kbd>`;
 const s=S[st.idx];let k=1;const rt=$('#rep-tag');
 const run=()=>{const t0=performance.now();const tick=now=>{const t=(now-t0)/1000*st.speed;paintTime(Math.min(t,s.dur));
   if(t<s.dur)raf=requestAnimationFrame(tick);
   else if(k<loop||(MODE==='full'&&st.loopOne)){k++;rt&&loop>1&&(rt.hidden=false,rt.textContent=`Lặp ${k}/${loop}`);later(()=>{$$('.w').forEach(e=>e.classList.remove('said','cur'));run()},350)}
   else finish()};raf=requestAnimationFrame(tick)};
 if(rt&&loop>1){rt.hidden=false;rt.textContent=`Lặp 1/${loop}`}
 const finish=()=>{
  if(st.scope==='all'||M().cont){if(st.idx<N-1){later(()=>{go(st.idx+1,{keep:true});playModel({loop:M().cont?1:st.rep})},300);return}}
  stopAll();paintTime(0);if(wasResult&&MODE==='shadow')reapplyResult();onEnd&&onEnd()};
 run()}
const togglePlay=()=>{if(st.phase==='model')stopAll();else playModel({loop:M().cont?1:(MODE==='shadow'||MODE==='dict'?st.rep:1)})};
function reapplyResult(){const r=st.last;if(!r)return;$$('#stext .w').forEach((e,i)=>e.classList.add(r.bad.includes(i)?'bad':'ok'));st.phase='result'}

/* shadowing (simulated) */
function badIndices(){const s=S[st.idx],a=st.att[st.idx]||0;return s.words.map((w,i)=>s.badKeys.includes(strip(w))?i:-1).filter(i=>i>=0).slice(a)}
function startRec(){
 stopAll();st.phase='listening';const s=S[st.idx],bad=badIndices();closeResult();
 $('#stext').classList.add('listening');$$('#stext .w').forEach(e=>e.classList.remove('ok','bad','sel','cur','said'));
 const m=$('#mic');m.classList.add('rec');m.innerHTML=icon('stop');
 $('#hint').outerHTML=`<div class="wave" id="wave" aria-label="Đang thu âm">${Array.from({length:28},()=>'<i></i>').join('')}</div>`;
 const bars=$$('#wave i'),cs=$$('#stext .w'),t0=performance.now();
 const tick=now=>{const t=(now-t0)/1000*1.05;bars.forEach((b,i)=>b.style.height=(6+Math.abs(Math.sin(now/130+i*.7))*26*(.4+Math.random()*.6))+'px');
  s.timing.forEach((tm,i)=>{const e=cs[i],cur=t>=tm.s&&t<tm.s+tm.d,dn=t>=tm.s+tm.d;
   if(dn&&!e.classList.contains('ok')&&!e.classList.contains('bad')){e.classList.remove('cur');e.classList.add(bad.includes(i)?'bad':'ok');if(!bad.includes(i)&&!reduce())e.classList.add('popin')}else if(cur&&!dn)e.classList.add('cur')});
  $('#vfill').style.width=Math.min(100,(starts[st.idx]+t)/TOTAL*100)+'%';
  if(t<s.dur+.3)raf=requestAnimationFrame(tick);else showResult(bad)};
 raf=requestAnimationFrame(tick)}
const ringHTML=(score,ringc,txt)=>`<div class="ring ${ringc}"><svg viewBox="0 0 104 104"><circle class="bg" cx="52" cy="52" r="46"/><circle class="fg" cx="52" cy="52" r="46"/></svg><b class="num">${txt??score}</b></div>`;
function award(score){const prev=SC()[st.idx];let gain=0;if(score>=50&&(prev==null||prev<50)){gain=score>=85?15:10;st.xp+=gain}if(prev==null||score>prev)SC()[st.idx]=score;return gain}
function openRes(score){$('#rwrap').classList.add('open');requestAnimationFrame(()=>{const fg=$('#result .fg');fg&&(fg.style.strokeDashoffset=289*(1-score/100))});later(()=>$('#rwrap').scrollIntoView({block:'nearest',behavior:reduce()?'auto':'smooth'}),350)}
function showResult(bad){
 cancelAnimationFrame(raf);st.phase='result';const s=S[st.idx];st.att[st.idx]=(st.att[st.idx]||0)+1;
 const score=Math.max(12,97-bad.length*20-(st.idx*3%5)),[lab,tone,ringc]=label(score);st.last={bad,score};
 $('#stext').classList.remove('listening');$$('#stext .w').forEach(e=>e.classList.remove('cur'));
 const mic=$('#mic');mic.classList.remove('rec');mic.innerHTML=icon('mic');
 $('#actions').innerHTML=`<p class="hint" style="min-width:0">${bad.length?`Bấm vào <b style="color:rgb(var(--color-accent-red))">từ màu đỏ</b> để xem cách sửa.`:'Phát âm rất chuẩn, tiếp tục nào!'}</p>`;
 $('#result').innerHTML=`${ringHTML(score,ringc)}<div class="rinfo"><h3>${lab}<span class="tag ${tone}">${score>=50?'Đã đạt':'Chưa đạt'}</span></h3><p>${bad.length?`${bad.length} từ cần luyện thêm trong ${s.words.length} từ.`:`Cả ${s.words.length} từ đều rõ và đúng âm.`}</p><div class="legend"><span><i style="background:rgb(var(--color-accent-green))"></i>Chuẩn</span><span><i style="background:rgb(var(--color-accent-red))"></i>Cần luyện</span></div></div><div class="detail" id="detail"><div><div class="dbox" id="dbox"></div></div></div><div class="ractions"><button class="btn" id="rmodel">${icon('volume')}Nghe mẫu</button><button class="btn" id="rretry">${icon('redo')}Thử lại <kbd class="d-only">R</kbd></button><button class="btn primary" id="rnext">Câu tiếp ${icon('arrow-r','sm')} <kbd class="d-only kbd-on">Enter</kbd></button></div>`;
 openRes(score);const gain=award(score);renderList();updateCounters(gain);
 if(bad[0]!=null)later(()=>selectBad(bad[0]),900)}
function selectBad(i){const w=S[st.idx].words[i],key=strip(w),d=LESSON.BAD[key];if(!d)return;
 $$('#stext .w').forEach(e=>e.classList.toggle('sel',+e.dataset.w===i));
 $('#dbox').innerHTML=`<div class="ph"><div><em>Từ</em><b style="font-size:17px">${w.replace(/[.,?!]/g,'')}</b></div><div><em>Chuẩn</em><code class="good">${d[0]}</code></div><div><em>Bạn nói</em><code class="wrong">${d[1]}</code></div></div><div class="tip"><small>Mẹo sửa</small>${d[2]}</div>`;$('#detail').classList.add('open')}
function closeResult(){$('#rwrap')&&$('#rwrap').classList.remove('open');$('#detail')&&$('#detail').classList.remove('open');$$('#stext .w').forEach(e=>e.classList.remove('sel'))}

/* dictation */
function checkDict(){const inp=$$('.blank');if(!inp.length)return;let ok=0;
 inp.forEach(b=>{const good=b.value.trim().toLowerCase()===b.dataset.ans.toLowerCase();b.classList.remove('ok','bad');b.classList.add(good?'ok':'bad');ok+=good;b.readOnly=true;if(!good&&!b.nextElementSibling?.classList.contains('ans')){const a=document.createElement('span');a.className='ans';a.textContent=b.dataset.ans;b.after(a)}});
 const score=Math.round(ok/inp.length*100),[lab,tone,ringc]=label(score);stopAll();st.phase='result';
 $('#result').innerHTML=`${ringHTML(score,ringc)}<div class="rinfo"><h3>${lab}<span class="tag ${tone}">${ok}/${inp.length} ô đúng</span></h3><p>${ok===inp.length?'Bạn nghe rất chuẩn!':'Từ đúng hiện ở ô màu xanh bên cạnh các ô sai.'}</p></div><div class="ractions"><button class="btn" id="dlisten">${icon('volume')}Nghe lại</button><button class="btn" id="dretry">${icon('redo')}Làm lại</button><button class="btn primary" id="rnext">Câu tiếp ${icon('arrow-r','sm')}</button></div>`;
 openRes(score);const gain=award(score);renderList();renderVocab();updateCounters(gain)}

/* quiz modes */
function feedback({ok,title,text,extra=''}){
 const sc=ok?100:0;st.ans[MODE+st.idx]=ok?1:2;const gain=award(sc);
 $('#result').innerHTML=`<div class="fb ${ok?'ok':'bad'}"><span class="fi">${icon(ok?'check':'x')}</span><div class="ft"><b>${title}${gain?` <span class="xpc">+${gain} XP</span>`:''}</b><p>${text}</p>${extra}</div></div><div class="ractions"><button class="btn" id="qlisten">${icon('volume')}Nghe lại</button><button class="btn primary" id="rnext">Câu tiếp ${icon('arrow-r','sm')} <kbd class="d-only kbd-on">Enter</kbd></button></div>`;
 $('#rwrap').classList.add('open');later(()=>$('#rwrap').scrollIntoView({block:'nearest',behavior:reduce()?'auto':'smooth'}),300);
 renderList();renderVocab();updateCounters(gain);$('#rnext')&&setTimeout(()=>$('#rnext').focus({preventScroll:true}),350)}
function choose(btn){
 if(st.ans[MODE+st.idx]||btn.classList.contains('out'))return;
 const s=S[st.idx];let ok,right;
 if(MODE==='choose-meaning'){right=String(st.idx);ok=btn.dataset.opt===right}else{right=strip(s.words[s.blanks[0]]);ok=btn.dataset.opt===right}
 $$('.opt').forEach(o=>{o.disabled=true;const isR=o.dataset.opt===right;o.classList.toggle('right',isR);o.classList.toggle('wrong',o===btn&&!ok);if(!isR&&o!==btn)o.classList.add('dim');o.setAttribute('aria-checked',o===btn)});
 if(MODE==='choose-word'){const g=$('#gap');g.textContent=btn.dataset.opt;g.classList.add(ok?'ok':'bad');if(!ok){g.insertAdjacentHTML('afterend',`<span class="ans">${right}</span>`)}}
 feedback(ok?{ok,title:'Chính xác!',text:MODE==='choose-meaning'?'Câu bạn chọn khớp với nghĩa tiếng Việt.':'Bạn đã nghe đúng từ còn thiếu.'}:{ok,title:'Chưa đúng',text:MODE==='choose-meaning'?'Câu đúng được tô xanh. Hãy nghe lại và so sánh với câu bạn chọn.':`Từ đúng là “${right}”. Nghe lại để nhận ra âm của từ này.`})}
function hintQuiz(){const done=st.ans[MODE+st.idx];if(done)return;const right=MODE==='choose-meaning'?String(st.idx):strip(S[st.idx].words[S[st.idx].blanks[0]]);const o=$$('.opt:not(.out)').filter(x=>x.dataset.opt!==right);if(o.length>1){o[0].classList.add('out');o[0].disabled=true;$('#hint-r').textContent='Đã loại 1 đáp án. Còn '+$$('.opt:not(.out)').length+' lựa chọn.'}else $('#hint-r').textContent='Chỉ còn một đáp án sai, hãy tự quyết định nhé.'}
function answerTF(v){
 if(st.ans[MODE+st.idx])return;const c=checkSentence(st.idx),isTrue=c.alt<0,ok=(v===1)===isTrue;
 $$('.tfb').forEach(b=>{b.disabled=true;const bv=b.dataset.tf==='1';b.classList.toggle('right',bv===isTrue);b.classList.toggle('wrong',!ok&&String(v)===b.dataset.tf);if(bv!==isTrue&&String(v)!==b.dataset.tf)b.classList.add('dim')});
 if(!isTrue){const w=$$('#stext .w')[c.alt];w.classList.add('bad','sel');w.insertAdjacentHTML('afterend',`<span class="ans">${c.orig}</span>`)}
 feedback({ok,title:ok?'Chính xác!':'Chưa đúng',text:isTrue?(ok?'Câu hiển thị khớp hoàn toàn với audio.':'Câu này khớp hoàn toàn với audio. Lần sau hãy nghe kỹ hơn trước khi kết luận.'):(ok?`Đúng, audio nói “${c.orig}” chứ không phải “${c.rep}”.`:`Câu này có một từ sai: audio nói “${c.orig}” chứ không phải “${c.rep}”.`)})}

/* copy: word diff */
function diff(target,typed){
 const T=target.map(strip),U=typed.map(strip),n=T.length,m=U.length;
 const L=Array.from({length:n+1},()=>Array(m+1).fill(0));
 for(let i=n-1;i>=0;i--)for(let j=m-1;j>=0;j--)L[i][j]=T[i]===U[j]?L[i+1][j+1]+1:Math.max(L[i+1][j],L[i][j+1]);
 const ops=[];let i=0,j=0;
 while(i<n&&j<m){if(T[i]===U[j]){ops.push(['eq',target[i]]);i++;j++}else if(L[i+1][j]>=L[i][j+1]){ops.push(['del',target[i]]);i++}else{ops.push(['ins',typed[j]]);j++}}
 while(i<n)ops.push(['del',target[i++]]);while(j<m)ops.push(['ins',typed[j++]]);
 const out=[];for(let k=0;k<ops.length;k++){const a=ops[k],b=ops[k+1];
  if(a[0]==='del'&&b&&b[0]==='ins'){out.push(['sub',a[1],b[1]]);k++}else if(a[0]==='ins'&&b&&b[0]==='del'){out.push(['sub',b[1],a[1]]);k++}else out.push(a)}
 return out}
function checkCopy(){
 const s=S[st.idx],raw=$('#cp').value.trim();if(!raw){toast('Hãy gõ câu bạn nghe được trước đã');return}
 const ops=diff(s.words,raw.split(/\s+/)),eq=ops.filter(o=>o[0]==='eq').length,score=Math.round(eq/s.words.length*100);
 const strip2=w=>w.replace(/[.,!?]/g,'');
 const html=ops.map(o=>o[0]==='eq'?`<span class="df eq">${strip2(o[1])}</span>`:o[0]==='sub'?`<span class="df swap"><s>${strip2(o[2])}</s><b>${strip2(o[1])}</b></span>`:o[0]==='del'?`<span class="df miss" title="Bạn thiếu từ này">${strip2(o[1])}</span>`:`<span class="df extra"><s>${strip2(o[1])}</s></span>`).join(' ');
 stopAll();st.phase='result';st.ans[MODE+st.idx]=1;const [lab,tone,ringc]=label(score);$('#cp').readOnly=true;
 const gain=award(score);
 $('#result').innerHTML=`${ringHTML(score,ringc,score+'%')}<div class="rinfo"><h3>${lab}<span class="tag ${tone}">${eq}/${s.words.length} từ đúng</span></h3><p>${score===100?'Chính xác từng từ!':'So sánh bài của bạn với đáp án ở dưới.'}</p><div class="legend"><span><i style="background:rgb(var(--color-accent-green))"></i>Đúng</span><span><i style="background:rgb(var(--color-accent-red))"></i>Sai</span><span><i style="background:rgb(var(--color-brand-primary))"></i>Thiếu</span></div></div><div class="diffbox" style="grid-column:1/-1"><span class="eyebrow">Bài của bạn so với đáp án</span><p class="difft">${html}</p></div><div class="ractions"><button class="btn" id="qlisten">${icon('volume')}Nghe lại</button><button class="btn" id="cpretry">${icon('redo')}Chép lại</button><button class="btn primary" id="rnext">Câu tiếp ${icon('arrow-r','sm')}</button></div>`;
 openRes(score);renderList();renderVocab();updateCounters(gain)}
function hintCopy(){const s=S[st.idx];const k=Math.min(s.words.length,(st.hints[st.idx]||0)+1);st.hints[st.idx]=k;
 $('#cp-hint').innerHTML=icon('bulb','sm')+`<span>${s.words.map((w,i)=>{const c=w.replace(/[.,!?]/g,'');return i<k?`<b>${c}</b>`:c[0]+'·'.repeat(Math.max(1,c.length-1))}).join(' ')}</span>`}

/* navigation + mode switch */
function go(i,{keep=false}={}){i=Math.max(0,Math.min(N-1,i));if(!keep)stopAll();st.idx=i;st.phase=keep?st.phase:'idle';
 renderSub();if(M().stage==='audio')renderStrip();renderCard();renderList();updateCounters();paintTime(0);
 const a=$('#prev'),b=$('#next');a.disabled=i===0;b.disabled=i===N-1;a.style.opacity=i===0?.4:1;b.style.opacity=i===N-1?.4:1}
function setMode(id,{silent}={}){
 if(!MODES[id])return;stopAll();closeMore();closePops();MODE=id;st.phase='idle';
 document.body.dataset.mode=id;$('#app').dataset.stage=M().stage;
 $('#video').hidden=M().stage==='audio';$('#astrip').hidden=M().stage!=='audio';
 $('.grid').classList.toggle('quizmode',M().stage==='audio');
 if(!silent){try{history.replaceState(null,'','#mode='+id)}catch(e){}}
 renderModebar();renderCtrls();renderKeys();$('#s-xp').hidden=false;go(st.idx);hydrateIcons();segAll();
 if(st.idx<0)st.idx=0;
 const f=$('.blank,#cp');if(f&&!silent)setTimeout(()=>f.focus({preventScroll:true}),80)}

/* popovers */
function place(pop,anchor,al='left'){const r=anchor.getBoundingClientRect();pop.style.top=(r.bottom+8+scrollY)+'px';let l=r.left+scrollX;if(al==='right')l=r.right+scrollX-pop.offsetWidth;pop.style.left=Math.max(12,Math.min(l,innerWidth-pop.offsetWidth-12))+'px'}
function openPop(pop,anchor,al){pop.style.position='absolute';place(pop,anchor,al);pop.classList.add('open')}
const closePops=()=>$$('.pop.open:not(.morepop)').forEach(p=>p.classList.remove('open'));
function openSheet(){const t=$('#tiles');t.innerHTML=S.map((s,i)=>{const sc=SC()[i];return `<button class="tile num ${sc!=null?(sc>=70?'ok':'mid'):''} ${i===st.idx?'cur':''}" data-go="${i}" aria-label="Câu ${i+1}">${i+1}</button>`}).join('');
 $('#sh-s').textContent=`Đã đạt ${passN()}/${N} câu ở chế độ ${M().name}. Chọn một câu để luyện.`;$('#scrim').classList.add('open');$('#sheet').classList.add('open');$('#sheet').setAttribute('aria-hidden','false');st._f=document.activeElement;setTimeout(()=>$('.tile.cur')?.focus(),50)}
function closeSheet(){$('#scrim').classList.remove('open');$('#sheet').classList.remove('open');$('#sheet').setAttribute('aria-hidden','true');st._f&&st._f.focus()}

/* ---------- events ---------- */
document.addEventListener('click',e=>{
 const t=e.target,c=s=>t.closest(s);let b;
 if(!c('.pop')&&!c('#setbtn')&&!c('.vocab-w')&&!c('.morebtn'))closePops();
 if(!c('#morepop')&&!c('.morebtn'))closeMore();
 if(b=c('.morebtn')){return $('#morepop').classList.contains('open')?closeMore(true):openMore()}
 if(c('#more-x'))return closeMore(true);
 if(b=c('[data-mode]')){return setMode(b.dataset.mode)}
 if(c('#vplay')||c('#video .sub'))return togglePlay();
 if(c('#splay'))return togglePlay();
 if(b=c('[data-go]')){closeSheet();return go(+b.dataset.go)}
 if(b=c('[data-speed]')){st.speed=+b.dataset.speed;renderCtrls();if(M().stage==='audio')renderStrip();return}
 if(b=c('[data-rep]')){st.rep=+b.dataset.rep;renderCtrls();return}
 if(b=c('[data-scope]')){st.scope=b.dataset.scope;renderCtrls();return}
 if(b=c('[data-sub]')){st.subMode=b.dataset.sub;renderCtrls();renderSub();return}
 if(c('#trtgl')){st.tr=!st.tr;renderCtrls();renderSub();$('#svi')?.classList.toggle('off',!st.tr);return}
 if(c('#maskt')){st.mask=!st.mask;renderCtrls();renderSub();renderCard();renderList();return}
 if(c('#autot')){st.auto=!st.auto;renderCtrls();return}
 if(c('#loopone')){st.loopOne=!st.loopOne;renderCtrls();return}
 if(c('#setbtn')){const p=$('#setpop');p.classList.contains('open')?p.classList.remove('open'):openPop(p,$('#setbtn'),'right');return}
 if(b=c('[data-set]')){const on=b.getAttribute('aria-checked')!=='true';b.setAttribute('aria-checked',on);b.querySelector('.switch').classList.toggle('on',on);if(b.dataset.set==='sub')$('#sub').classList.toggle('hide',!on);return}
 if(b=c('[data-add]')){const k=b.dataset.add;st.added.has(k)?st.added.delete(k):(st.added.add(k),toast('Đã thêm vào bộ thẻ “Từ vựng họp hành”'));renderVocab();return}
 if(b=c('.opt')){return choose(b)}
 if(b=c('[data-tf]')){return answerTF(+b.dataset.tf)}
 if(c('#listen')||c('#qlisten'))return togglePlay();
 if(c('#mic'))return st.phase==='listening'?(stopAll(),toast('Đã dừng, bạn thử nói lại nhé')):startRec();
 if(c('#rmodel'))return playModel();
 if(c('#rretry'))return startRec();
 if(c('#rnext'))return go(st.idx+1);
 if(c('#dretry')){$$('.blank').forEach(x=>{x.readOnly=false;if(x.classList.contains('bad'))x.value='';x.classList.remove('ok','bad')});$$('.ans').forEach(x=>x.remove());closeResult();st.phase='idle';renderVocab();$('.blank')?.focus();return}
 if(c('#cpretry')){delete st.ans['copy'+st.idx];$('#cp').readOnly=false;closeResult();renderVocab();$('#cp').focus();return}
 if(c('#dlisten'))return playModel();
 if(c('#check'))return checkDict();
 if(c('#cpcheck'))return checkCopy();
 if(c('#hintbtn')){if(MODE==='dict'){const inp=$$('.blank').filter(x=>!x.readOnly);const x=inp.find(i=>i.value.length<i.dataset.ans.length)||inp[0];if(x){const k=Math.min(x.dataset.ans.length-1,(+x.dataset.h||0)+1);x.dataset.h=k;x.value=x.dataset.ans.slice(0,k);x.focus()}}else if(MODE==='copy')hintCopy();else hintQuiz();return}
 if(c('#extbtn')){st.tail+=.3;toast('Đã nới thêm 0,3 giây ở cuối câu');return}
 if(c('#prev'))return go(st.idx-1);if(c('#next'))return go(st.idx+1);
 if(c('#count'))return openSheet();
 if(c('#sh-x')||(c('#scrim')&&$('#sheet').classList.contains('open')))return closeSheet();
 if(c('#scrim')){closeMore();return}
 if(c('#stext .w.bad')&&MODE==='shadow'&&st.phase==='result')return selectBad(+t.closest('.w').dataset.w);
 if(b=c('#stext .vocab-w')){const v=S[st.idx].vocab[+b.dataset.v],p=$('#vpop');p.innerHTML=`<b>${v[0]}</b><span class="ipa">${v[1]}</span><span class="pos">${v[2]}.</span><p>${v[3]}</p>`;openPop(p,b);return}
 if(c('#vbar')){const r=$('#vbar').getBoundingClientRect(),g=(e.clientX-r.left)/r.width*TOTAL;let i=0;starts.forEach((s,k)=>{if(g>=s)i=k});go(i)}
});
document.addEventListener('keydown',e=>{
 const typing=e.target.matches&&e.target.matches('input,textarea');
 if(e.key==='Escape'){closeSheet();closePops();closeMore(true);return}
 if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)){if(MODE==='dict'){e.preventDefault();return checkDict()}if(MODE==='copy'){e.preventDefault();return checkCopy()}}
 if(typing)return;
 if(e.target.closest&&e.target.closest('.vocab-w')&&(e.key==='Enter'||e.key===' ')){e.preventDefault();e.target.click();return}
 if(e.target.closest&&e.target.closest('#morepop')){const it=$$('.mp-i');const k=it.indexOf(document.activeElement);if(e.key==='ArrowDown'){e.preventDefault();it[(k+1)%it.length].focus()}if(e.key==='ArrowUp'){e.preventDefault();it[(k-1+it.length)%it.length].focus()}return}
 if(e.target.closest&&e.target.closest('button,a,[role=slider]')&&(e.key===' '||e.key==='Enter')&&!e.target.closest('.vbar'))return;
 if($('#sheet').classList.contains('open'))return;
 const k=e.key;
 if(isQuiz()&&/^[1-4]$/.test(k)){if(MODE==='check'){if(k==='1'||k==='2')answerTF(k==='1'?1:0)}else{const o=$$('.opt')[+k-1];o&&choose(o)}return}
 if(k===' '){e.preventDefault();togglePlay()}
 else if(k==='h'||k==='H'){if(isQuiz()&&MODE!=='check')hintQuiz();else if(MODE==='copy')hintCopy()}
 else if(k==='m'||k==='M'){if(MODE==='full'){st.mask=!st.mask;renderCtrls();renderSub();renderCard();renderList()}}
 else if(k==='r'||k==='R'){if(MODE==='shadow')st.phase==='listening'?stopAll():startRec()}
 else if(k==='l'||k==='L'){if(MODE==='full'){st.loopOne=!st.loopOne;renderCtrls();toast(st.loopOne?'Lặp câu này: bật':'Lặp câu này: tắt')}else if(MODE==='watch'){const s=[.5,.75,1,1.25];st.speed=s[(s.indexOf(st.speed)+1)%4];renderCtrls();toast('Tốc độ '+st.speed+'x')}else if(MODE==='shadow'||MODE==='dict'){const r=[1,2,3,5];st.rep=r[(r.indexOf(st.rep)+1)%4];renderCtrls();toast('Tự lặp '+st.rep+'×')}}
 else if(k==='Enter'){if(!M().cont)go(st.idx+1)}
 else if(k==='ArrowRight')go(st.idx+1);else if(k==='ArrowLeft')go(st.idx-1)});
addEventListener('resize',()=>{closePops();closeMore();segAll();$$('.modeseg').forEach(s=>{const t=s.querySelector('.thumb');if(t)t.style.opacity=PRIMARY.includes(MODE)?1:0})});
addEventListener('hashchange',()=>{const m=mget();if(m!==MODE)setMode(m,{silent:true})});
/* init */
initTheme();
const qp=new URLSearchParams(location.search);if(qp.get('idx'))st.idx=+qp.get('idx');
st.scope='one';
setMode(mget(),{silent:true});
window.__demo={setMode,go,st,choose,answerTF,checkCopy,openMore,openSheet,checkDict,startRec,playModel};
if(qp.get('tour'))setTimeout(()=>startTour(TOURS.lesson,{start:+qp.get('tour')-1}),500);
if(qp.get('more'))setTimeout(openMore,200);
if(qp.get('sheet'))setTimeout(openSheet,200);
})();
