(()=>{
const MODE=document.body.dataset.mode; // shadow | dict | watch
const S=LESSON.sentences,N=S.length;
const $=(s,r=document)=>r.querySelector(s),$$=(s,r=document)=>[...r.querySelectorAll(s)];
const strip=w=>w.replace(/[^a-z’']/gi,'').toLowerCase();
const st={idx:5,scores:Array(N).fill(null),scope:'one',speed:1,rep:1,tr:true,phase:'idle',att:{},xp:0,added:new Set(),sfx:true,subMode:'both',playing:false,tail:0,badSet:[]};
LESSON.seed.forEach((v,i)=>st.scores[i]=v);
const starts=[];let TOTAL=0;S.forEach(s=>{starts.push(TOTAL);TOTAL+=s.dur+.5});
const fmt=t=>{t=Math.max(0,t);return Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0')};
const label=sc=>sc>=70?['Tốt','ok','']:sc>=50?['Khá','warn','khá']:['Cần luyện','bad','kem'];
const vocabIdx=(s,w)=>{const x=strip(w);return s.vocab.findIndex(v=>{const t=v[0].toLowerCase().split(' ')[0];return x===t||(t.length>4&&x.startsWith(t.slice(0,-1)))})};

const modes=[['shadow','Shadowing','mic','lesson-shadowing.html'],['dict','Nghe chép','pencil','lesson-dictation.html'],['watch','Chỉ xem','eye','lesson-watch.html']];
const sceneSVG=`<svg class="scene" viewBox="0 0 1280 720" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
<rect width="1280" height="720" fill="#141d32"/><rect x="0" y="0" width="1280" height="470" fill="#1b2a4a"/>
<rect x="800" y="70" width="400" height="300" rx="14" fill="#10192e"/><rect x="814" y="84" width="372" height="272" rx="8" fill="#2a4474"/>
<g fill="#1f365f"><rect x="830" y="210" width="50" height="146"/><rect x="890" y="170" width="64" height="186"/><rect x="965" y="230" width="46" height="126"/><rect x="1022" y="150" width="70" height="206"/><rect x="1104" y="220" width="60" height="136"/></g>
<g fill="#ffc72c" opacity=".85"><rect x="900" y="186" width="10" height="10"/><rect x="920" y="214" width="10" height="10"/><rect x="1036" y="168" width="10" height="10"/><rect x="1058" y="210" width="10" height="10"/><rect x="842" y="236" width="10" height="10"/></g>
<rect x="120" y="100" width="470" height="270" rx="14" fill="#f4f6fa"/><g fill="#ffc72c"><rect x="170" y="290" width="46" height="50" rx="6"/><rect x="250" y="250" width="46" height="90" rx="6"/></g><g fill="#1b2a4a"><rect x="330" y="210" width="46" height="130" rx="6"/><rect x="410" y="270" width="46" height="70" rx="6"/></g><rect x="170" y="140" width="220" height="14" rx="7" fill="#c9d2e3"/><rect x="170" y="166" width="140" height="14" rx="7" fill="#dbe1ee"/>
<rect x="0" y="470" width="1280" height="250" fill="#141d32"/><rect x="110" y="500" width="1060" height="30" rx="10" fill="#33476f"/><rect x="190" y="530" width="14" height="190" fill="#0f1729"/><rect x="1076" y="530" width="14" height="190" fill="#0f1729"/>
<g class="ppl"><g class="p1"><circle cx="430" cy="380" r="52" fill="#e9b88d"/><path d="M378 376a52 52 0 0 1 104 0c-24-24-70-30-104 0Z" fill="#2c1d12"/><rect x="368" y="438" width="124" height="70" rx="34" fill="#ffc72c"/></g>
<g class="p2"><circle cx="760" cy="392" r="50" fill="#c98f66"/><path d="M710 392a50 50 0 0 1 100 0c-20-14-70-16-100 0Z" fill="#171717"/><rect x="700" y="448" width="120" height="62" rx="32" fill="#4e6fa6"/></g></g>
<rect x="540" y="486" width="120" height="14" rx="5" fill="#0f1729"/><rect x="560" y="470" width="80" height="18" rx="4" fill="#243a63"/></svg>`;

const PAGE=`
<div class="app" id="app">
<header class="top"><div class="top-in">
 <a class="back" href="library.html" aria-label="Thoát về thư viện">${icon('arrow-left')}<span>Thoát</span></a>
 <div class="ttl"><span class="eyebrow">${LESSON.channel}</span><h1>${LESSON.title}</h1></div>
 <div class="seg d-only modebar" role="tablist" aria-label="Chế độ học">${modes.map(m=>`<a href="${m[3]}" ${m[0]===MODE?'aria-current="page"':''}>${icon(m[2],'sm')}${m[1]}</a>`).join('')}</div>
 <div class="stats" ${MODE==='watch'?'hidden':''}>
  <div class="stat pc num" title="Số câu đã đạt"><span id="s-pass">0</span><small>/ ${N} câu</small></div>
  <div class="stat xp num" id="s-xp"><span id="s-xpv">+0</span><small>XP</small></div>
  <button class="icon-btn stat sfx" id="sfx" aria-pressed="true" aria-label="Hiệu ứng âm thanh" style="width:36px;padding:0;justify-content:center">${icon('volume','sm')}</button>
 </div>
 <button class="icon-btn" data-theme-toggle></button>
</div>
<div class="top-in m-only" style="height:auto;padding-bottom:10px;padding-top:0"><div class="seg modebar" style="width:100%" role="tablist" aria-label="Chế độ học">${modes.map(m=>`<a href="${m[3]}" ${m[0]===MODE?'aria-current="page"':''}>${icon(m[2],'sm')}${m[1]}</a>`).join('')}</div></div>
</header>
<main class="grid">
 <section class="col">
  <div class="video" id="video"><div class="vbadge"><i></i>${LESSON.channel}</div><div class="vtime num" id="vtime">0:00 / ${fmt(TOTAL)}</div>${sceneSVG}
   <button class="vplay" id="vplay" aria-label="Phát video"><span>${icon('play')}</span></button>
   <div class="sub" id="sub"></div>
   <div class="vbar" id="vbar" role="slider" aria-label="Tiến độ video" tabindex="0"><div class="track"><div class="fill" id="vfill"></div>${starts.slice(1).map(t=>`<i class="tick" style="left:${t/TOTAL*100}%"></i>`).join('')}</div></div>
  </div>
  <div class="ctrls" id="ctrls"></div>
  <article class="card scard" id="scard"></article>
  <section class="card vcard" id="vcard"></section>
 </section>
 <aside class="card aside" id="aside" aria-label="Danh sách câu">
  <div class="lh"><div class="lh-top"><h2>${MODE==='watch'?'Bản ghi lời':'Danh sách câu'}</h2><span class="tag ok num" id="l-pass"></span></div><div class="prog"><i id="l-prog"></i></div></div>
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
<div class="sheet" id="sheet" role="dialog" aria-modal="true" aria-labelledby="sh-t"><div style="display:flex;justify-content:space-between;align-items:start"><div><h2 id="sh-t">Chọn câu</h2><p class="sub2" id="sh-s"></p></div><button class="icon-btn" id="sh-x" aria-label="Đóng">${icon('x')}</button></div><div class="tiles" id="tiles"></div></div>
<div class="pop" id="setpop" role="menu"><button class="row" role="menuitemcheckbox" aria-checked="true" data-set="auto">Tự chuyển câu khi đạt<span class="switch"></span></button><button class="row" role="menuitemcheckbox" aria-checked="true" data-set="sub">Phụ đề trên video<span class="switch"></span></button><button class="row" role="menuitemcheckbox" aria-checked="false" data-set="blur">Ẩn bản dịch khi chưa đạt<span class="switch"></span></button></div>
<div class="pop pop-vocab" id="vpop" role="dialog"></div>
</div>`;
document.body.insertAdjacentHTML('afterbegin',PAGE);

/* ---------- render pieces ---------- */
function wordsHTML(s,{blanks=false}={}){
  return s.words.map((w,i)=>{
    if(blanks&&s.blanks.includes(i)){const m=w.match(/^([^A-Za-z’']*)(.*?)([^A-Za-z’']*)$/);const core=m[2];
      return `${m[1]}<input class="blank" data-w="${i}" data-ans="${core}" style="width:${core.length*.62+1.4}em" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="Ô trống ${s.blanks.indexOf(i)+1}">${m[3]}`}
    const v=vocabIdx(s,w);
    return `<span class="w${v>=0?' vocab-w':''}" data-w="${i}" ${v>=0?`data-v="${v}" role="button" tabindex="0"`:''}>${w}</span>`}).join(' ');
}
function renderSub(){
  const s=S[st.idx],el=$('#sub');
  if(st.subMode==='off'||!st.subOn&&MODE!=='watch'&&false){el.innerHTML='';return}
  const en=(st.subMode==='vi')?'':`<span class="en">${s.words.map((w,i)=>`<span class="w" data-w="${i}">${w}</span>`).join(' ')}</span>`;
  const vi=(st.subMode==='en'||(MODE!=='watch'&&!st.tr)||(st.subMode==='vi'&&false))?'':`<div><span class="vi">${s.vi}</span></div>`;
  el.innerHTML=en+(st.subMode==='vi'?`<div><span class="vi" style="font-size:clamp(14px,2vw,19px);color:#fff;font-weight:600">${s.vi}</span></div>`:vi);
}
function renderCtrls(){
  const el=$('#ctrls');
  const speeds=[.5,.75,1,1.25];
  const spd=`<div class="grp">${speeds.map(x=>`<button class="chip sm num" data-speed="${x}" aria-pressed="${x===st.speed}">${x}x</button>`).join('')}</div>`;
  const rep=`<div class="grp"><span class="lbl" title="Tự lặp">${icon('repeat','sm')}Lặp</span>${[1,2,3,5].map(x=>`<button class="chip sm num" data-rep="${x}" aria-pressed="${x===st.rep}">${x}×</button>`).join('')}</div>`;
  const tr=`<button class="tgl" role="switch" aria-checked="${st.tr}" id="trtgl">${icon('languages','sm')}Dịch<span class="switch ${st.tr?'on':''}"></span></button>`;
  const set=`<button class="icon-btn" id="setbtn" aria-label="Cài đặt" aria-haspopup="menu">${icon('sliders')}</button>`;
  if(MODE==='watch')
    el.innerHTML=`<div class="seg" id="subseg">${[['both','Song ngữ'],['en','English'],['vi','Tiếng Việt'],['off','Tắt']].map(x=>`<button data-sub="${x[0]}" aria-pressed="${x[0]===st.subMode}">${x[1]}</button>`).join('')}</div>${spd}<span class="sp"></span>${set}`;
  else
    el.innerHTML=`<div class="seg" id="scope">${[['one','Từng câu'],['all','Cả bài']].map(x=>`<button data-scope="${x[0]}" aria-pressed="${x[0]===st.scope}">${x[1]}</button>`).join('')}</div>${spd}${rep}<span class="sp"></span>${tr}${set}`;
  segAll();
}
function renderCard(){
  const s=S[st.idx],el=$('#scard');
  const sc=st.scores[st.idx];
  if(MODE==='shadow'){
  el.innerHTML=`<div class="scard-h"><span class="eyebrow num">Câu ${st.idx+1}/${N}</span>${sc!=null?`<span class="tag ${label(sc)[1]} num">Điểm cao nhất ${sc}</span>`:''}<span class="sp"></span><span class="tag warn" id="rep-tag" hidden></span></div>
  <div class="stext" id="stext">${wordsHTML(s)}</div>
  <p class="svi ${st.tr?'':'off'}" id="svi">${s.vi}</p>
  <div class="actions" id="actions"></div>
  <div class="result-wrap" id="rwrap"><div><div class="result" id="result"></div></div></div>
  <p class="extend" id="extend">Câu bị cụt chữ cuối? <button id="extbtn">Nới thêm 0,3 giây</button></p>`;
  setIdle();
  } else if(MODE==='dict'){
  el.innerHTML=`<div class="scard-h"><span class="eyebrow num">Câu ${st.idx+1}/${N}</span>${sc!=null?`<span class="tag ${label(sc)[1]} num">Điểm cao nhất ${sc}</span>`:''}<span class="sp"></span><span class="tag warn" id="rep-tag" hidden></span></div>
  <div class="stext" id="stext">${wordsHTML(s,{blanks:true})}</div>
  <p class="svi ${st.tr?'':'off'}" id="svi">${s.vi}</p>
  <div class="actions" id="actions"><button class="btn listen" id="listen">${icon('volume')}Nghe <kbd class="d-only">Space</kbd></button><button class="btn listen" id="hintbtn">${icon('bulb')}Gợi ý</button><button class="btn primary listen" id="check" style="margin-left:auto">${icon('check')}Kiểm tra <kbd class="d-only" style="background:rgb(255 255 255/.4);border-color:transparent;color:inherit">Ctrl Enter</kbd></button></div>
  <div class="result-wrap" id="rwrap"><div><div class="result" id="result"></div></div></div>
  <p class="extend">Nghe câu, gõ các từ còn thiếu vào ô trống. Bấm <b>Gợi ý</b> để hiện thêm chữ cái.</p>`;
  const inp=$$('.blank',el);inp.forEach((b,k)=>{b.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.ctrlKey&&!e.metaKey){e.preventDefault();(inp[k+1]||$('#check')).focus()}});b.addEventListener('input',()=>{b.classList.remove('ok','bad')})});
  setTimeout(()=>inp[0]&&inp[0].focus({preventScroll:true}),60);
  } else {
  el.innerHTML=`<div class="scard-h"><span class="eyebrow">Đang phát</span><span class="sp"></span><span class="tag num">${fmt(starts[st.idx])}</span></div>
  <div class="stext" id="stext" style="min-height:0">${wordsHTML(s)}</div><p class="svi" id="svi">${s.vi}</p>`;
  }
  renderVocab();
}
function setIdle(){
  const a=$('#actions');if(!a)return;
  a.innerHTML=`<button class="btn listen" id="listen">${icon('volume')}Nghe <kbd class="d-only">Space</kbd></button><button class="mic" id="mic" aria-label="Bấm để nói theo (R)">${icon('mic')}</button><p class="hint" id="hint"><b>Nghe câu mẫu, rồi bấm micro và nói theo.</b><br><span class="d-only">Phím <kbd>R</kbd> để bắt đầu / dừng nói.</span></p>`;
}
function renderVocab(){
  const s=S[st.idx],el=$('#vcard');
  const lock=MODE==='dict'&&st.phase!=='result';
  el.innerHTML=`<div class="vh"><h2>Từ vựng nên học<span class="num">· ${s.vocab.length}</span></h2></div>`+(lock?`<div class="vlocked">${icon('eye')} Từ vựng sẽ hiện sau khi bạn bấm Kiểm tra.</div>`:
   s.vocab.map((v,i)=>{const k=st.idx+'-'+i,on=st.added.has(k);return `<div class="vrow"><div class="t"><b>${v[0]}</b><span class="ipa">${v[1]}</span><span class="pos">${v[2]}.</span><p>${v[3]}</p></div><button class="btn sm ${on?'added':''}" data-add="${k}">${on?icon('check','sm')+'Đã thêm':icon('plus','sm')+'Tạo thẻ'}</button></div>`}).join(''));
}
function renderList(){
  const el=$('#lbody'),w=MODE==='watch';
  el.innerHTML=S.map((s,i)=>{
    const sc=st.scores[i],done=sc!=null,cur=i===st.idx;
    const skel=`<div class="skel" aria-label="Câu chưa mở">${s.words.map(x=>`<i style="width:${Math.max(14,x.length*6.2)}px"></i>`).join('')}</div>`;
    const showText=w||done;
    const pill=(!w&&done)?`<span class="tg tag ${label(sc)[1]} num">${sc} · ${label(sc)[0]}</span>`:'';
    return `<button class="li ${cur?'cur':''} ${done?'done':''}" data-go="${i}" aria-current="${cur}"><span class="n num">${w?'':i+1}${w?`<span style="font-size:11px">${i+1}</span>`:''}</span>${w?`<span class="ts num" style="display:none"></span>`:''}<span class="tx">${showText?`<span class="clamp" style="display:-webkit-box">${s.en}</span>${w?`<span class="vi">${s.vi}</span>`:''}`:skel}</span>${pill}</button>`}).join('');
  const done=st.scores.filter(x=>x!=null&&x>=50).length;
  $('#l-pass').textContent=w?fmt(TOTAL):`Đạt ${done}/${N}`;
  $('#l-prog').style.width=(w?(starts[st.idx]/TOTAL*100):done/N*100)+'%';
  const c=$('.li.cur',el);if(c)c.scrollIntoView({block:'nearest'});
}
function updateCounters(pop){
  const done=st.scores.filter(x=>x!=null&&x>=50).length;
  $('#s-pass').textContent=done;$('#c-cur').textContent=st.idx+1;$('#s-xpv').textContent='+'+st.xp;
  if(pop){const x=$('#s-xp');const p=document.createElement('span');p.className='xp-pop num';p.textContent='+'+pop;x.appendChild(p);setTimeout(()=>p.remove(),1100);x.classList.remove('bump');void x.offsetWidth;x.classList.add('bump')}
}
function renderKeys(){
  const k=MODE==='shadow'?[['Space','Nghe / Dừng'],['R','Nói / Dừng nói'],['L','Tự lặp'],['Enter','Câu tiếp'],['‹ ›','Câu trước / sau']]:MODE==='dict'?[['Space','Nghe lại'],['Ctrl Enter','Kiểm tra'],['Tab','Ô tiếp theo'],['‹ ›','Câu trước / sau']]:[['Space','Phát / Dừng'],['‹ ›','Câu trước / sau'],['L','Đổi tốc độ']];
  $('#keys').innerHTML=k.map(x=>`<span><kbd>${x[0]}</kbd>${x[1]}</span>`).join('');
}

/* ---------- engine ---------- */
let raf=0,timers=[];
const later=(fn,ms)=>{const t=setTimeout(fn,ms);timers.push(t);return t};
function stopAll(silent){cancelAnimationFrame(raf);timers.forEach(clearTimeout);timers=[];
  st.playing=false;$('#video').classList.remove('playing');$('#vplay').setAttribute('aria-label','Phát video');
  const sc=$('#stext');if(sc)sc.classList.remove('modelplay','listening');
  $$('.sub .w').forEach(e=>e.classList.remove('said','cur'));
  $$('#stext .w').forEach(e=>{e.classList.remove('said','cur')});
  const rt=$('#rep-tag');if(rt)rt.hidden=true;
  if(st.phase==='model'||st.phase==='listening'||st.phase==='replay'){st.phase=st.phase==='listening'?'idle':st.phase==='replay'?'result':'idle'}
  const m=$('#mic');if(m){m.classList.remove('rec');m.innerHTML=icon('mic');}
  const l=$('#listen');if(l)l.innerHTML=`${icon('volume')}Nghe <kbd class="d-only">Space</kbd>`;
}
function paintTime(t){ // t: seconds inside sentence (model time)
  const s=S[st.idx];const g=starts[st.idx]+t;
  $('#vfill').style.width=Math.min(100,g/TOTAL*100)+'%';$('#vtime').textContent=fmt(g)+' / '+fmt(TOTAL);
  const cs=$$('#stext .w'),ss=$$('.sub .w');
  s.timing.forEach((tm,i)=>{const a=tm.s,b=tm.s+tm.d;const cur=t>=a&&t<b,said=t>=b;
    [cs[i],ss[i]].forEach(e=>{if(!e)return;e.classList.toggle('cur',cur);e.classList.toggle('said',said)})});
}
function playModel({loop=1,onEnd}={}){
  stopAll();const wasResult=st.phase==='result';
  if(MODE==='shadow'||MODE==='dict'){const sc=$('#stext');sc.classList.add('modelplay');if(MODE==='shadow')$$('#stext .w').forEach(e=>e.classList.remove('ok','bad','sel'));}
  st.phase='model';st.playing=true;$('#video').classList.add('playing');$('#vplay').setAttribute('aria-label','Tạm dừng');
  const l=$('#listen');if(l)l.innerHTML=`${icon('stop')}Dừng <kbd class="d-only">Space</kbd>`;
  const s=S[st.idx];let k=1;const rt=$('#rep-tag');
  const run=()=>{const t0=performance.now();const tick=now=>{
      const t=(now-t0)/1000*st.speed;paintTime(Math.min(t,s.dur));
      if(t<s.dur){raf=requestAnimationFrame(tick)}
      else if(k<loop){k++;rt&&(rt.hidden=false,rt.textContent=`Lặp ${k}/${loop}`);later(()=>{$$('.w').forEach(e=>e.classList.remove('said','cur'));run()},350)}
      else{finishModel()}};raf=requestAnimationFrame(tick)};
  if(rt&&loop>1){rt.hidden=false;rt.textContent=`Lặp 1/${loop}`}
  const finishModel=()=>{
    if(st.scope==='all'||MODE==='watch'){if(st.idx<N-1){later(()=>{go(st.idx+1,{keep:true});playModel({loop:MODE==='watch'?1:st.rep})},300);return}}
    stopAll();paintTime(0);const sc=$('#stext');if(wasResult&&MODE==='shadow')reapplyResult();onEnd&&onEnd()};
  run();
}
function togglePlay(){ if(st.phase==='model')stopAll();else playModel({loop:MODE==='watch'?1:st.rep}) }
function reapplyResult(){const r=st.last;if(!r)return;$$('#stext .w').forEach((e,i)=>{if(r.bad.includes(i))e.classList.add('bad');else e.classList.add('ok')});st.phase='result'}

/* shadowing recording simulation */
function badIndices(){
  const s=S[st.idx],a=st.att[st.idx]||0;
  const all=s.words.map((w,i)=>s.badKeys.includes(strip(w))?i:-1).filter(i=>i>=0);
  return all.slice(a);
}
function startRec(){
  stopAll();st.phase='listening';
  const s=S[st.idx],bad=badIndices();
  closeResult(true);
  const sc=$('#stext');sc.classList.add('listening');
  $$('#stext .w').forEach(e=>e.classList.remove('ok','bad','sel','cur','said'));
  const m=$('#mic');m.classList.add('rec');m.innerHTML=icon('stop');m.setAttribute('aria-label','Dừng nói (R)');
  const a=$('#actions');$('#hint').outerHTML=`<div class="wave" id="wave" aria-label="Đang thu âm">${Array.from({length:28},()=>'<i></i>').join('')}</div>`;
  const bars=$$('#wave i');const cs=$$('#stext .w');
  const t0=performance.now();let wi=-1;const total=(s.dur+st.tail)/1.0;
  const tick=now=>{
    const t=(now-t0)/1000*1.05;
    bars.forEach((b,i)=>{const h=6+Math.abs(Math.sin(now/130+i*.7))*26*(.4+Math.random()*.6);b.style.height=h+'px'});
    s.timing.forEach((tm,i)=>{
      const e=cs[i];const cur=t>=tm.s&&t<tm.s+tm.d,done=t>=tm.s+tm.d;
      if(done&&!e.classList.contains('ok')&&!e.classList.contains('bad')){e.classList.remove('cur');e.classList.add(bad.includes(i)?'bad':'ok');if(!bad.includes(i)&&!reduceMotion()){e.classList.add('popin')}}
      else if(cur&&!done)e.classList.add('cur');
    });
    $('#vfill').style.width=Math.min(100,(starts[st.idx]+t)/TOTAL*100)+'%';
    if(t<s.dur+.3)raf=requestAnimationFrame(tick);else{showResult(bad)}
  };
  raf=requestAnimationFrame(tick);
}
function showResult(bad){
  cancelAnimationFrame(raf);st.phase='result';
  const s=S[st.idx];const a=st.att[st.idx]||0;st.att[st.idx]=a+1;
  const score=Math.max(12,97-bad.length*20-(st.idx*3%5));
  const [lab,tone,ringc]=label(score);
  st.last={bad,score};
  $('#stext').classList.remove('listening');
  $$('#stext .w').forEach(e=>e.classList.remove('cur'));
  const mic=$('#mic');mic.classList.remove('rec');mic.innerHTML=icon('mic');
  $('#actions').innerHTML=`<p class="hint" style="min-width:0">${bad.length?`Bấm vào <b style="color:rgb(var(--color-accent-red))">từ màu đỏ</b> để xem cách sửa.`:'Phát âm rất chuẩn, tiếp tục nào!'}</p>`;
  const first=bad[0];
  $('#result').innerHTML=`<div class="ring ${ringc}"><svg viewBox="0 0 104 104"><circle class="bg" cx="52" cy="52" r="46"/><circle class="fg" cx="52" cy="52" r="46"/></svg><b class="num" id="rnum">0</b></div>
   <div class="rinfo"><h3>${lab}<span class="tag ${tone}">${score>=50?'Đã đạt':'Chưa đạt'}</span></h3><p>${bad.length?`${bad.length} từ cần luyện thêm trong ${s.words.length} từ.`:`Cả ${s.words.length} từ đều rõ và đúng âm.`}</p><div class="legend"><span><i style="background:rgb(var(--color-accent-green))"></i>Chuẩn</span><span><i style="background:rgb(var(--color-accent-red))"></i>Cần luyện</span></div></div>
   <div class="detail" id="detail"><div><div class="dbox" id="dbox"></div></div></div>
   <div class="ractions"><button class="btn" id="rplay">${icon('headphones')}Nghe lại giọng mình</button><button class="btn" id="rmodel">${icon('volume')}Nghe mẫu</button><button class="btn" id="rretry">${icon('redo')}Thử lại <kbd class="d-only">R</kbd></button><button class="btn primary" id="rnext">Câu tiếp ${icon('arrow-r','sm')} <kbd class="d-only" style="background:rgb(255 255 255/.4);border-color:transparent;color:inherit">Enter</kbd></button></div>`;
  $('#rwrap').classList.add('open');
  requestAnimationFrame(()=>{const fg=$('#result .fg');fg.style.strokeDashoffset=289*(1-score/100)});
  const num=$('#rnum');const t0=performance.now();const up=n=>{const p=Math.min(1,(n-t0)/900);num.textContent=Math.round(score*(1-Math.pow(1-p,3)));if(p<1)requestAnimationFrame(up)};requestAnimationFrame(up);
  later(()=>$('#rwrap').scrollIntoView({block:'nearest',behavior:reduceMotion()?'auto':'smooth'}),350);
  // pass
  const prev=st.scores[st.idx];let gain=0;
  if(score>=50&&(prev==null||prev<50)){gain=score>=85?15:10;st.xp+=gain}
  if(prev==null||score>prev)st.scores[st.idx]=score;
  renderList();updateCounters(gain);
  if(gain&&$$('.li')[st.idx])$$('.li')[st.idx].classList.add('reveal');
  if(first!=null)later(()=>selectBad(first),900);
}
function selectBad(i){
  const w=S[st.idx].words[i],key=strip(w);const d=LESSON.BAD[key];if(!d)return;
  $$('#stext .w').forEach(e=>e.classList.toggle('sel',+e.dataset.w===i));
  $('#dbox').innerHTML=`<div class="ph"><div><em>Từ</em><b style="font-size:17px">${w.replace(/[.,?!]/g,'')}</b></div><div><em>Chuẩn</em><code class="good">${d[0]}</code></div><div><em>Bạn nói</em><code class="wrong">${d[1]}</code></div></div><div class="tip"><small>Mẹo sửa</small>${d[2]}</div><button class="btn sm" id="wmodel">${icon('volume','sm')}Nghe từ này</button>`;
  $('#detail').classList.add('open');
  $('#wmodel').onclick=()=>{toast('Đang phát từ “'+key+'” (mô phỏng)')};
}
function closeResult(quick){$('#rwrap')&&$('#rwrap').classList.remove('open');$('#detail')&&$('#detail').classList.remove('open');$$('#stext .w').forEach(e=>e.classList.remove('sel'))}
function replayUser(){
  if(st.phase==='model'||st.phase==='listening'){stopAll()}
  st.phase='replay';const cs=$$('#stext .w');const s=S[st.idx];const b=$('#rplay');b.innerHTML=`${icon('stop')}Đang phát…`;
  const t0=performance.now();const tick=now=>{const t=(now-t0)/1000*1.15;s.timing.forEach((tm,i)=>cs[i].style.outline=(t>=tm.s&&t<tm.s+tm.d)?'2px solid rgb(var(--color-brand-primary))':'');
    if(t<s.dur)raf=requestAnimationFrame(tick);else{cs.forEach(e=>e.style.outline='');st.phase='result';b.innerHTML=`${icon('headphones')}Nghe lại giọng mình`}};raf=requestAnimationFrame(tick);
}

/* dictation */
function checkDict(){
  const inp=$$('.blank');if(!inp.length)return;let ok=0;
  inp.forEach(b=>{const good=b.value.trim().toLowerCase()===b.dataset.ans.toLowerCase();b.classList.remove('ok','bad');b.classList.add(good?'ok':'bad');ok+=good?1:0;b.readOnly=true;
    if(!good&&!b.nextElementSibling?.classList.contains('ans')){const a=document.createElement('span');a.className='ans';a.textContent=b.dataset.ans;b.after(a)}});
  const score=Math.round(ok/inp.length*100),[lab,tone,ringc]=label(score);
  stopAll();st.phase='result';
  $('#result').innerHTML=`<div class="ring ${ringc}"><svg viewBox="0 0 104 104"><circle class="bg" cx="52" cy="52" r="46"/><circle class="fg" cx="52" cy="52" r="46"/></svg><b class="num">${score}</b></div><div class="rinfo"><h3>${lab}<span class="tag ${tone}">${ok}/${inp.length} ô đúng</span></h3><p>${ok===inp.length?'Bạn nghe rất chuẩn!':'Từ đúng hiện ở ô màu xanh bên cạnh các ô sai.'}</p></div><div class="ractions"><button class="btn" id="dlisten">${icon('volume')}Nghe lại</button><button class="btn" id="dretry">${icon('redo')}Làm lại</button><button class="btn primary" id="rnext">Câu tiếp ${icon('arrow-r','sm')}</button></div>`;
  $('#rwrap').classList.add('open');requestAnimationFrame(()=>$('#result .fg').style.strokeDashoffset=289*(1-score/100));
  const prev=st.scores[st.idx];let gain=0;if(score>=50&&(prev==null||prev<50)){gain=score>=85?15:10;st.xp+=gain}if(prev==null||score>prev)st.scores[st.idx]=score;
  renderList();renderVocab();updateCounters(gain);later(()=>$('#rwrap').scrollIntoView({block:'nearest',behavior:'smooth'}),300);
}

/* navigation */
function go(i,{keep=false}={}){
  i=Math.max(0,Math.min(N-1,i));if(!keep)stopAll();st.idx=i;st.phase=keep?st.phase:'idle';
  renderSub();renderCard();renderList();updateCounters();paintTime(0);
  const a=$('#prev'),b=$('#next');a.disabled=i===0;b.disabled=i===N-1;a.style.opacity=i===0?.4:1;b.style.opacity=i===N-1?.4:1;
}

/* popovers */
function place(pop,anchor,align='left'){const r=anchor.getBoundingClientRect();pop.style.top=(r.bottom+8+scrollY)+'px';let l=r.left+scrollX;if(align==='right')l=r.right+scrollX-pop.offsetWidth;pop.style.left=Math.max(12,Math.min(l,innerWidth-pop.offsetWidth-12))+'px'}
function openPop(pop,anchor,al){pop.style.position='absolute';place(pop,anchor,al);pop.classList.add('open');pop._a=anchor}
const closePops=()=>$$('.pop.open').forEach(p=>p.classList.remove('open'));
function openSheet(){const t=$('#tiles');t.innerHTML=S.map((s,i)=>{const sc=st.scores[i];return `<button class="tile num ${sc!=null?(sc>=70?'ok':'mid'):''} ${i===st.idx?'cur':''}" data-go="${i}" aria-label="Câu ${i+1}">${i+1}</button>`}).join('');
  $('#sh-s').textContent=`Đã đạt ${st.scores.filter(x=>x!=null&&x>=50).length}/${N} câu. Chọn một câu để luyện.`;
  $('#scrim').classList.add('open');$('#sheet').classList.add('open');st._f=document.activeElement;setTimeout(()=>$('.tile.cur')?.focus(),50)}
function closeSheet(){$('#scrim').classList.remove('open');$('#sheet').classList.remove('open');st._f&&st._f.focus()}

/* ---------- events ---------- */
document.addEventListener('click',e=>{
  const t=e.target;const c=s=>t.closest(s);
  if(!c('.pop')&&!c('#setbtn')&&!c('.vocab-w'))closePops();
  if(c('#vplay')||c('#video .sub'))return togglePlay();
  let b;
  if(b=c('[data-go]')){closeSheet();return go(+b.dataset.go)}
  if(b=c('[data-speed]')){st.speed=+b.dataset.speed;renderCtrls();return}
  if(b=c('[data-rep]')){st.rep=+b.dataset.rep;renderCtrls();return}
  if(b=c('[data-scope]')){st.scope=b.dataset.scope;renderCtrls();return}
  if(b=c('[data-sub]')){st.subMode=b.dataset.sub;renderCtrls();renderSub();return}
  if(c('#trtgl')){st.tr=!st.tr;renderCtrls();renderSub();$('#svi')?.classList.toggle('off',!st.tr);return}
  if(c('#setbtn')){const p=$('#setpop');p.classList.contains('open')?p.classList.remove('open'):openPop(p,$('#setbtn'),'right');return}
  if(b=c('[data-set]')){const on=b.getAttribute('aria-checked')!=='true';b.setAttribute('aria-checked',on);b.querySelector('.switch').classList.toggle('on',on);if(b.dataset.set==='sub')$('#sub').classList.toggle('hide',!on);return}
  if(b=c('[data-add]')){const k=b.dataset.add;st.added.has(k)?st.added.delete(k):(st.added.add(k),toast('Đã thêm vào bộ thẻ “Từ vựng họp hành”'));renderVocab();return}
  if(c('#listen'))return togglePlay();
  if(c('#mic'))return st.phase==='listening'?(stopAll(),toast('Đã dừng, bạn thử nói lại nhé')):startRec();
  if(c('#rmodel'))return playModel();
  if(c('#rplay'))return replayUser();
  if(c('#rretry'))return startRec();
  if(c('#rnext'))return go(st.idx+1);
  if(c('#dretry')){$$('.blank').forEach(x=>{x.readOnly=false;if(x.classList.contains('bad'))x.value='';x.classList.remove('ok','bad')});$$('.ans').forEach(x=>x.remove());closeResult();st.phase='idle';renderVocab();$('.blank')?.focus();return}
  if(c('#dlisten'))return playModel();
  if(c('#check'))return checkDict();
  if(c('#hintbtn')){const inp=$$('.blank').filter(x=>!x.readOnly);const x=inp.find(i=>i.value.length<i.dataset.ans.length)||inp[0];if(x){const k=Math.min(x.dataset.ans.length-1,(+x.dataset.h||0)+1);x.dataset.h=k;x.value=x.dataset.ans.slice(0,k);x.focus()}return}
  if(c('#extbtn')){st.tail+=.3;toast('Đã nới thêm 0,3 giây ở cuối câu (tổng +'+st.tail.toFixed(1).replace('.',',')+'s)');return}
  if(c('#sfx')){const o=t.closest('#sfx');const on=o.getAttribute('aria-pressed')!=='true';o.setAttribute('aria-pressed',on);o.innerHTML=icon(on?'volume':'volume-off','sm');return}
  if(c('#prev'))return go(st.idx-1);if(c('#next'))return go(st.idx+1);
  if(c('#count'))return openSheet();
  if(c('#scrim')||c('#sh-x'))return closeSheet();
  if(b=c('#stext .w.bad')&&c('.result')===null&&st.phase==='result'){return selectBad(+t.closest('.w').dataset.w)}
  if(b=c('#stext .vocab-w')){const s=S[st.idx],v=s.vocab[+b.dataset.v];const p=$('#vpop');p.innerHTML=`<b>${v[0]}</b><span class="ipa">${v[1]}</span><span class="pos">${v[2]}.</span><p>${v[3]}</p>`;openPop(p,b);return}
  if(c('#vbar')){const r=$('#vbar').getBoundingClientRect(),g=(e.clientX-r.left)/r.width*TOTAL;let i=0;starts.forEach((s,k)=>{if(g>=s)i=k});go(i);return}
});
document.addEventListener('keydown',e=>{
  const typing=e.target.matches&&e.target.matches('input,textarea');
  if(e.key==='Escape'){closeSheet();closePops();return}
  if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)&&MODE==='dict'){e.preventDefault();return checkDict()}
  if(typing)return;
  if(e.target.closest&&e.target.closest('.vocab-w')&&(e.key==='Enter'||e.key===' ')){e.preventDefault();e.target.click();return}
  if(e.target.closest&&e.target.closest('button,a,[role=slider]')&&(e.key===' '||e.key==='Enter')&&!e.target.closest('.vbar'))return;
  if($('#sheet').classList.contains('open'))return;
  const k=e.key;
  if(k===' '){e.preventDefault();togglePlay()}
  else if(k==='r'||k==='R'){if(MODE==='shadow'){st.phase==='listening'?(stopAll()):startRec()}}
  else if(k==='l'||k==='L'){if(MODE==='watch'){const s=[.5,.75,1,1.25];st.speed=s[(s.indexOf(st.speed)+1)%4]}else{const r=[1,2,3,5];st.rep=r[(r.indexOf(st.rep)+1)%4]}renderCtrls();toast(MODE==='watch'?'Tốc độ '+st.speed+'x':'Tự lặp '+st.rep+'×')}
  else if(k==='Enter'){if(MODE!=='watch')go(st.idx+1)}
  else if(k==='ArrowRight')go(st.idx+1);else if(k==='ArrowLeft')go(st.idx-1);
});
document.addEventListener('mouseover',e=>{});
addEventListener('resize',()=>closePops());
/* init */
initTheme();renderCtrls();renderKeys();go(st.idx);hydrateIcons();segAll();
const q=new URLSearchParams(location.search);
window.__demo={startRec,playModel,go,st,checkDict,openSheet,selectBad};
if(q.get('sheet'))setTimeout(openSheet,100);
})();
