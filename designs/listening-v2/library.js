(()=>{
const $=(s,r=document)=>r.querySelector(s),$$=(s,r=document)=>[...r.querySelectorAll(s)];
/* ---------- fake data ---------- */
const MODES=[
 {k:'sh',key:'shadow',name:'Shadowing',short:'Shadowing',icon:'mic',desc:'Nghe rồi nói lại, nhận điểm phát âm từng từ.',pv:'sh'},
 {k:'di',key:'dict',name:'Nghe chép',short:'Nghe chép',icon:'pencil',desc:'Nghe và điền các từ còn thiếu trong câu.',pv:'di'},
 {k:'ch',key:'choose-meaning',name:'Nghe & chọn đáp án',short:'Chọn đáp án',icon:'list-checks',desc:'Nghe xong chọn nghĩa, chọn từ hoặc đúng/sai.',pv:'ch'},
 {k:'cp',key:'copy',name:'Chép chính tả',short:'Chép chính tả',icon:'keyboard',desc:'Nghe và gõ lại cả câu, thấy ngay chỗ sai.',pv:'cp'},
 {k:'fu',key:'full',name:'Nghe cả bài',short:'Nghe cả bài',icon:'headphones',desc:'Nghe liền mạch, chữ chạy theo từng từ.',pv:'fu'}
];
const PARTS=[
 {n:1,name:'Mô tả tranh',desc:'Nhìn ảnh, chọn câu mô tả đúng nhất.',cnt:24,lv:3,rec:'ch'},
 {n:2,name:'Hỏi & Đáp',desc:'Nghe một câu hỏi, chọn câu trả lời phù hợp.',cnt:100,lv:1,rec:'sh'},
 {n:3,name:'Đoạn hội thoại',desc:'Nghe cuộc trò chuyện giữa hai hoặc ba người.',cnt:122,lv:2,rec:'di'},
 {n:4,name:'Bài nói ngắn',desc:'Nghe thông báo, quảng cáo, bài phát biểu ngắn.',cnt:73,lv:2,rec:'fu'}
];
const LV=['','Dễ','Vừa','Khó'];
const L=[];let uid=0;
const studio=[
 ['Sadie Sink Thinks Eleven Died in the Stranger Things 5 Finale','The Tonight Show','video',112,'9:40',2,0,[42,20,10,0,0],4,1],
 ['Họp nhóm hàng tuần: lên lịch và báo cáo','Office English','video',14,'1:23',2,1,[100,60,30,0,40],0,0],
 ['How to Negotiate Your Salary Without Feeling Awkward','Business English Pod','podcast',86,'12:05',3,2,[20,0,0,0,0],6,5],
 ['Airport Check-in: Everything You Need to Say','Travel Basics','video',54,'6:30',1,3,[0,0,0,0,0],0,0],
 ['Tips for a Great Job Interview','Career Talk','podcast',73,'10:12',2,1,[100,100,100,100,100],0,0],
 ['Customer Complaints: Calm and Professional','Office English','video',66,'8:44',3,0,[55,30,0,0,0],3,3],
 ['Morning Routine and Small Talk','Daily Talk','podcast',48,'5:20',1,2,[0,0,0,0,0],0,0],
 ['A Quarterly Results Presentation, Step by Step','Biz Present','video',92,'11:08',3,3,[10,0,0,0,0],0,0]
];
studio.forEach((s,i)=>L.push({id:uid++,kind:s[2],title:s[0],sub:s[1],n:s[3],dur:s[4],lv:s[5],sc:s[6],p:s[7],wrong:s[8],ago:s[9],order:100-i,studio:true}));
const prog=(t,p)=>{
 if(t===1)return [[100,100,80,60,100],[100,70,40,0,30],[40,30,0,0,0],[0,0,0,0,0]][p-1];
 if(t===2)return [[60,20,0,0,0],[100,100,100,100,100],[0,0,0,0,0],[25,0,0,0,0]][p-1];
 if(t===3&&p===2)return [15,0,0,0,0];
 return [0,0,0,0,0]};
const wr={'1-1':[5,4],'1-2':[8,2],'1-3':[3,6],'2-1':[2,3],'2-4':[2,1]};
for(let t=1;t<=10;t++)for(const P of PARTS){
 const n=P.cnt+((t*7+P.n*3)%5)-(P.n===1?0:1);const w=wr[t+'-'+P.n]||[0,0];
 L.push({id:uid++,kind:'ets',title:`Test ${t} - Part ${P.n}: ${P.name}`,sub:`Đề ETS 2026 · Part ${P.n}`,part:P.n,test:t,n,dur:Math.round(n*(P.n===1?0.5:P.n===2?.12:.2))+' phút',lv:P.n===1?3:P.n===2?(t%3===0?2:1):P.n===3?(t%2?2:1):(t%3===1?1:2),p:prog(t,P.n),wrong:w[0],ago:w[1],order:50-t*4-P.n,cover:P.n===1?'photo':'wave'});
}
const pctOf=l=>Math.round(l.p.reduce((a,b)=>a+b,0)/5);
const mpct=(l,k)=>l.p[MODES.findIndex(m=>m.k===k)];
const recMode=l=>l.kind==='ets'?PARTS[l.part-1].rec:(l.kind==='podcast'?'fu':'sh');
const NOTES=[
 {l:2,s:'Let’s start by reviewing the schedule for this quarter.',t:'“schedule” đọc là /ˈskedʒuːl/ (sờ-két), không phải “sê-đun”.',d:'Hôm qua'},
 {l:0,s:'I thought she was gone for good.',t:'Cụm “for good” nghĩa là mãi mãi, hay gặp trong tin tức.',d:'2 ngày trước'},
 {l:8,s:'Test 1 - Part 3, câu 18',t:'Nghe kỹ giọng Anh ở câu hỏi cuối, đáp án nằm sau từ “however”.',d:'4 ngày trước'},
 {l:10,s:'Could you send me the agenda before the meeting begins?',t:'Mẫu câu lịch sự để nhờ ai đó làm gì.',d:'Tuần trước'}
];
/* ---------- state ---------- */
const S={q:'',src:'all',part:0,lv:0,status:'all',sort:'rec',view:'grid',mode:null,shown:12,saved:new Set([2,9]),page:'normal',user:1};
const ST=['all','new','doing','done','review'],STN={all:'Tất cả',new:'Chưa học',doing:'Đang học',done:'Hoàn thành',review:'Cần ôn'};
const statusOf=l=>{const v=S.mode?mpct(l,S.mode):pctOf(l);return v===0?'new':v>=90?'done':'doing'};
const noteCount=id=>NOTES.filter(n=>n.l===id).length;
const lessonHref=(l,k)=>{if(k==='watch')return 'lesson-unified.html#mode=watch';return `lesson-unified.html#mode=${MODES.find(m=>m.k===(k||S.mode||recMode(l))).key}`};

/* ---------- visuals ---------- */
const PAL=[['#1b2a4a','#141d32','#2a4474','#ffc72c'],['#27455e','#1b3347','#3a6a8a','#7fd1b2'],['#3a3f52','#252a3a','#566184','#c9d2e3'],['#4a3a1f','#2d2413','#7a5d26','#ffc72c']];
const scene=(i)=>{const c=PAL[i%4];return `<svg class="bg" viewBox="0 0 320 180" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><rect width="320" height="180" fill="${c[0]}"/><rect y="118" width="320" height="62" fill="${c[1]}"/><rect x="196" y="20" width="100" height="74" rx="6" fill="${c[2]}"/><rect x="206" y="32" width="14" height="40" fill="${c[0]}" opacity=".6"/><rect x="226" y="44" width="14" height="28" fill="${c[0]}" opacity=".6"/><circle cx="272" cy="40" r="7" fill="${c[3]}"/><rect x="24" y="22" width="110" height="64" rx="6" fill="#f4f6fa"/><rect x="36" y="34" width="60" height="6" rx="3" fill="#c9d2e3"/><rect x="36" y="46" width="40" height="6" rx="3" fill="#dbe1ee"/><rect x="40" y="64" width="12" height="14" rx="3" fill="${c[3]}"/><rect x="58" y="56" width="12" height="22" rx="3" fill="${c[0]}"/><rect x="76" y="68" width="12" height="10" rx="3" fill="${c[3]}"/><circle cx="110" cy="112" r="15" fill="#e9b88d"/><rect x="92" y="127" width="36" height="30" rx="14" fill="${c[3]}"/><circle cx="196" cy="116" r="14" fill="#c98f66"/><rect x="180" y="130" width="34" height="28" rx="13" fill="${c[2]}"/><rect x="60" y="112" width="200" height="8" rx="4" fill="${c[2]}" opacity=".7"/></svg>`};
const photoSvg=(t)=>`<svg class="bg" viewBox="0 0 320 180" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><defs><pattern id="ht${t}" width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="1.6" height="9" style="fill:rgb(var(--color-text-faint)/.22)"/></pattern></defs><rect width="320" height="180" fill="url(#ht${t})"/><rect x="90" y="40" width="140" height="100" rx="12" style="fill:rgb(var(--color-bg-surface));stroke:rgb(var(--color-text-faint)/.45)" stroke-width="2"/><circle cx="196" cy="70" r="9" style="fill:rgb(var(--color-brand-primary))"/><path d="M104 128l32-36 24 26 16-16 34 26z" style="fill:rgb(var(--color-text-faint)/.45)"/></svg>`;
const bars=(l)=>{let s=l.id*97+13;const a=[];for(let i=0;i<30;i++){s=(s*9301+49297)%233280;const r=s/233280;const env=Math.sin(i/29*Math.PI);a.push(14+Math.round((.25+.75*r)*(.35+.65*env)*58))}return `<div class="wbars" aria-hidden="true">${a.map((h,i)=>`<i class="${i%7===3?'y':''}" style="height:${h}px"></i>`).join('')}</div>`};
const lvBars=n=>`<span class="lvd" aria-hidden="true">${[1,2,3].map(i=>`<b class="${i<=n?'on':''}"></b>`).join('')}</span>`;
const lvTag=n=>`<span class="lv">${lvBars(n)}${LV[n]}</span>`;
const ic=(n,c='')=>icon(n,c);
const seg5=(l,cls='')=>`<div class="sp5 ${S.mode?'focus':''} ${cls}" role="img" aria-label="Tiến độ từng chế độ: ${MODES.map((m,i)=>m.short+' '+l.p[i]+'%').join(', ')}">${MODES.map((m,i)=>`<i class="${l.p[i]>=100?'full':''} ${S.mode===m.k?'f':''}" title="${m.name}: ${l.p[i]}%"><b style="width:${l.p[i]}%"></b></i>`).join('')}</div>`;
function progLine(l){
 if(S.mode){const m=MODES.find(x=>x.k===S.mode),v=mpct(l,S.mode);return `<div class="sp5-l"><b>${m.short}</b> ${v===0?'chưa bắt đầu':v+'%'}</div>`}
 const started=MODES.map((m,i)=>[m,l.p[i]]).filter(x=>x[1]>0).sort((a,b)=>b[1]-a[1]).slice(0,2);
 if(!started.length){const r=MODES.find(m=>m.k===recMode(l));return `<div class="sp5-l"><span class="rec">${ic(r.icon)}Gợi ý bắt đầu: ${r.short}</span></div>`}
 return `<div class="sp5-l">${started.map(x=>`<span><b>${x[0].short}</b> ${x[1]}%</span>`).join('<span>·</span>')}</div>`}
function btnFor(l){
 const st=statusOf(l),ms=S.mode?' · '+MODES.find(m=>m.k===S.mode).short:'';
 if(st==='new')return `<a class="btn" href="${lessonHref(l)}" tabindex="-1">${S.mode?'Bắt đầu'+ms:'Bắt đầu'}</a>`;
 if(st==='done')return `<a class="btn" href="${lessonHref(l)}" tabindex="-1">${ic('redo','sm')}Học lại${ms}</a>`;
 return `<a class="btn primary" href="${lessonHref(l)}" tabindex="-1">Tiếp tục${ms}</a>`}
function coverHTML(l,small){
 const quick=small?'':`<div class="quick" aria-label="Luyện nhanh"><a href="${lessonHref(l,'sh')}">${ic('mic')}Shadowing</a><a href="${lessonHref(l,'di')}">${ic('pencil')}Nghe chép</a><a href="${lessonHref(l,'watch')}" onclick="return false">${ic('eye')}Chỉ xem</a></div>`;
 const st=statusOf(l),tags=[];
 if(!small){if(st==='done')tags.push(`<span class="pill g">${ic('check')}Hoàn thành</span>`);else if(l.wrong>0&&l.ago>=2)tags.push(`<span class="pill r">${l.wrong} câu cần ôn</span>`)}
 const tg=tags.length?`<div class="tagrow">${tags.join('')}</div>`:'';
 if(l.kind==='video')return `<div class="cover video">${scene(l.sc)}<span class="pill y tl">${ic('video')}Video</span>${tg}<span class="pill br num">${l.dur}</span><span class="ptn">${ic('play')}</span>${quick}</div>`;
 if(l.kind==='podcast')return `<div class="cover wave">${bars(l)}<span class="pill ink tl">${ic('headphones')}Podcast</span>${tg}<span class="pill br num">${l.dur}</span>${quick}</div>`;
 if(l.cover==='photo')return `<div class="cover photo">${photoSvg(l.id)}<span class="pill ink tl">Part 1</span>${tg}<span class="pill br">${ic('camera')}Có ảnh</span>${quick}</div>`;
 return `<div class="cover wave">${bars(l)}<span class="pill ink tl">Part ${l.part}</span>${tg}<span class="pill br num">${l.n} câu</span>${quick}</div>`}
const saveBtn=l=>`<button class="icon-btn" data-save="${l.id}" aria-pressed="${S.saved.has(l.id)}" aria-label="${S.saved.has(l.id)?'Bỏ lưu bài':'Lưu bài'}">${ic('bookmark')}</button>`;
const noteBtn=l=>{const c=noteCount(l.id);return `<button class="icon-btn nb" data-note="${l.id}" aria-label="Ghi chú${c?' ('+c+')':''}">${ic('note')}${c?`<em>${c}</em>`:''}</button>`};
function card(l,i,extra=''){
 return `<article class="lc ${extra}" style="--i:${Math.min(i,11)}" data-id="${l.id}">${coverHTML(l)}
 <div class="lb"><div class="eb">${l.kind==='ets'?ic('book'):l.kind==='video'?ic('video'):ic('headphones')}<span>${l.sub}</span></div>
 <h3><a href="${lessonHref(l)}">${l.title}</a></h3>
 <div class="meta"><span>${ic('list')}${l.n} câu</span><span>${ic('clock')}${l.dur}</span>${lvTag(l.lv)}</div>
 <div class="prog">${seg5(l)}${progLine(l)}</div></div>
 <div class="lf">${btnFor(l)}${saveBtn(l)}${noteBtn(l)}</div></article>`}
function row(l,i){
 return `<article class="lr" style="--i:${Math.min(i,14)}" data-id="${l.id}">${coverHTML(l,true)}
 <div style="min-width:0"><h3><a href="${lessonHref(l)}">${l.title}</a></h3><div class="meta"><span>${l.sub}</span><span>${l.n} câu</span>${lvTag(l.lv)}</div></div>
 <div class="prog" style="padding:0">${seg5(l)}${progLine(l)}</div>
 <div style="display:flex;gap:6px;position:relative;z-index:2">${btnFor(l)}${saveBtn(l)}</div></article>`}
function mini(l,i){return `<a class="mini" style="--i:${i}" href="${lessonHref(l)}"><div class="meta"><span>${l.kind==='ets'?'Part '+l.part:l.sub}</span><span>${l.n} câu</span></div><h4>${l.title}</h4>${seg5(l)}</a>`}
const skelCard=()=>`<article class="lc skel" aria-hidden="true"><div class="cover"></div><div class="lb"><div class="sk" style="height:12px;width:40%"></div><div class="sk" style="height:18px;width:92%"></div><div class="sk" style="height:18px;width:60%"></div><div class="sk" style="height:12px;width:55%;margin-top:6px"></div><div class="sp5" style="margin-top:12px">${'<i></i>'.repeat(5)}</div></div><div class="lf"><div class="sk" style="height:42px;flex:1;border-radius:12px"></div><div class="sk" style="height:42px;width:42px;border-radius:12px"></div><div class="sk" style="height:42px;width:42px;border-radius:12px"></div></div></article>`;

/* ---------- filtering ---------- */
function filtered(){
 let a=L.filter(l=>{
  if(S.src==='ets'&&l.kind!=='ets')return false;
  if(S.src==='video'&&l.kind!=='video')return false;
  if(S.src==='podcast'&&l.kind!=='podcast')return false;
  if(S.src==='studio'&&!l.studio)return false;
  if(S.part&&l.part!==S.part)return false;
  if(S.lv&&l.lv!==S.lv)return false;
  if(S.status==='review'){if(!(l.wrong>0&&l.ago>=2))return false}else if(S.status!=='all'&&statusOf(l)!==S.status)return false;
  if(S.q){const q=S.q.toLowerCase();if(!(l.title+' '+l.sub).toLowerCase().includes(q))return false}
  return true});
 const f={rec:(x,y)=>{const sx=statusOf(x)==='doing'?1:0,sy=statusOf(y)==='doing'?1:0;return sy-sx||y.order-x.order},new:(x,y)=>y.order-x.order,lv:(x,y)=>x.lv-y.lv||y.order-x.order,prog:(x,y)=>pctOf(y)-pctOf(x)}[S.sort];
 return a.sort(f)}
function render(){
 const wrap=$('#results');
 if(S.page==='loading'){wrap.innerHTML=`<div class="grid3">${skelCard().repeat(6)}</div>`;$('#more').hidden=true;$('#res-t').textContent='Đang tải bài học…';$('#res-s').textContent='';return}
 if(S.page==='empty'){wrap.innerHTML=`<div class="empty"><div class="ic">${ic('headphones')}</div><h3>Chưa có bài luyện nghe nào</h3><p>Thư viện đang được cập nhật. Trong lúc chờ, bạn có thể ôn từ vựng hoặc làm một bài đọc ngắn.</p><div class="acts"><a class="btn primary" href="#">Ôn từ vựng</a><a class="btn" href="onboarding.html">Xem hướng dẫn</a></div></div>`;$('#more').hidden=true;$('#res-t').textContent='Tất cả bài học';$('#res-s').textContent='0 bài';return}
 const a=filtered();$('#res-t').textContent=a.length===L.length?'Tất cả bài học':'Kết quả lọc';
 $('#res-s').textContent=a.length+' bài'+(S.mode?' · đang xem tiến độ '+MODES.find(m=>m.k===S.mode).short:'');
 if(!a.length){wrap.innerHTML=`<div class="empty"><div class="ic">${ic('search')}</div><h3>Không có bài nào khớp</h3><p>Thử bỏ bớt bộ lọc hoặc tìm bằng từ khóa ngắn hơn, ví dụ “Part 2” hay “phỏng vấn”.</p><div class="acts"><button class="btn primary" id="clr">Xóa tất cả bộ lọc</button></div></div>`;$('#more').hidden=true;return}
 if(S.view==='level'){
  $('#more').hidden=true;
  wrap.innerHTML=`<div class="board">${[1,2,3].map(n=>{const g=a.filter(l=>l.lv===n),avg=g.length?Math.round(g.reduce((s,l)=>s+(S.mode?mpct(l,S.mode):pctOf(l)),0)/g.length):0,done=g.filter(l=>statusOf(l)==='done').length;
   return `<div><div class="col-h"><div class="t"><h3>${lvBars(n)}${LV[n]}</h3><span class="tag num">${g.length} bài</span></div><p>${n===1?'Câu ngắn, nói chậm, từ quen thuộc.':n===2?'Tốc độ tự nhiên, từ vựng công việc.':'Nói nhanh, nhiều từ mới, giọng đa dạng.'}</p><div class="bigbar" role="img" aria-label="Trung bình ${avg}%"><i style="width:${avg}%"></i></div><p class="num" style="font-size:12.5px;font-weight:600;color:rgb(var(--color-text-faint))">Trung bình ${avg}% · ${done} bài hoàn thành</p></div><div class="stack">${g.slice(0,5).map((l,i)=>mini(l,i)).join('')}${g.length>5?`<button class="btn" data-lv="${n}">Xem cả ${g.length} bài ${LV[n].toLowerCase()}</button>`:''}${g.length===0?'<p style="color:rgb(var(--color-text-faint));padding:8px 4px">Không có bài nào.</p>':''}</div></div>`}).join('')}</div>`;return}
 const vis=a.slice(0,S.shown);
 wrap.innerHTML=S.view==='list'?`<div class="rows">${vis.map(row).join('')}</div>`:`<div class="grid3">${vis.map((l,i)=>card(l,i)).join('')}</div>`;
 $('#more').hidden=a.length<=S.shown;$('#more-b').textContent=`Xem thêm ${Math.min(12,a.length-S.shown)} bài (còn ${a.length-S.shown})`;
}
function renderBar(){
 const cnt={all:L.length,ets:L.filter(l=>l.kind==='ets').length,video:L.filter(l=>l.kind==='video').length,podcast:L.filter(l=>l.kind==='podcast').length};
 const chips=[['all','Tất cả'],['ets','Đề ETS'],['video','Video'],['podcast','Podcast']].map(c=>`<button class="chip" data-src="${c[0]}" aria-pressed="${S.src===c[0]}">${c[1]} <span class="n num">${cnt[c[0]]}</span></button>`).join('');
 $('#src').innerHTML=chips;$('#src-m').innerHTML=chips;
 const showPart=S.src==='ets'||S.part;
 $('#fr2').innerHTML=(showPart?`<div class="fg"><span class="lbl">Part</span><div class="chips" style="flex:none;overflow:visible;flex-wrap:wrap">${[0,1,2,3,4].map(n=>`<button class="chip" data-part="${n}" aria-pressed="${S.part===n}">${n?`${n} · ${PARTS[n-1].name}`:'Mọi Part'}</button>`).join('')}</div></div>`:'')+
  `<div class="fg"><span class="lbl">Độ khó</span><div class="seg diffseg" id="lvseg" role="group" aria-label="Độ khó">${[0,1,2,3].map(n=>`<button data-lv="${n}" aria-pressed="${S.lv===n}">${n?lvBars(n):''}${n?LV[n]:'Mọi mức'}</button>`).join('')}</div></div>`+
  `<div class="fg"><span class="lbl">Trạng thái</span><div class="chips" style="flex:none;overflow:visible">${ST.map(s=>`<button class="chip" data-st="${s}" aria-pressed="${S.status===s}">${STN[s]}</button>`).join('')}</div></div>`;
 const act=[];
 if(S.q)act.push(['q','Từ khóa: '+S.q]);if(S.part)act.push(['part','Part '+S.part]);if(S.lv)act.push(['lv','Độ khó: '+LV[S.lv]]);if(S.status!=='all')act.push(['st',STN[S.status]]);
 $('#active').innerHTML=act.map(a=>`<span class="pillx">${a[1]}<button data-x="${a[0]}" aria-label="Bỏ lọc ${a[1]}">${ic('x')}</button></span>`).join('')+(act.length>1?`<button class="link" id="clr2">Xóa tất cả</button>`:'');
 const n=act.filter(a=>a[0]!=='q').length;const fc=$('#fcount');fc.hidden=!n;fc.textContent=n;
 $('#view').innerHTML=[['grid','grid','Lưới'],['list','list','Danh sách'],['level','layers','Theo độ khó']].map(v=>`<button data-v="${v[0]}" aria-pressed="${S.view===v[0]}" aria-label="${v[2]}" title="${v[2]}">${ic(v[1],'sm')}<span class="d-only">${v[2]}</span></button>`).join('');
 $('#sort').value=S.sort;
 segAll();
}
function refresh(){renderBar();render();segAll()}

/* ---------- hero ---------- */
const WEEK=['T4','T5','T6','T7','CN','T2','T3'];
function renderHero(){
 const c=L[0];
 const goal=S.user?14:0,streak=S.user?6:0;
 const left=S.user?`<div class="hc-l"><span class="eyebrow">Tiếp tục bài đang học</span><h2>${c.title}</h2>
   <div class="sub"><span>${ic('mic','sm')}</span><b>Shadowing</b><span>·</span><span class="num">câu 47/${c.n}</span><span>·</span><span>9 phút trước</span></div>
   <div style="margin-top:20px;max-width:340px">${seg5(c)}<div class="sp5-l"><b style="color:#fff" class="num">${pctOf(c)}%</b> <span>toàn bài, mỗi đoạn là một chế độ</span></div></div>
   <div class="hc-acts"><a class="btn primary xl" href="${lessonHref(c,'sh')}">${ic('play','sm').replace('class="ico sm','class="ico sm fill')}Tiếp tục Shadowing</a><button class="btn onink xl" data-skills>Đổi cách luyện</button></div></div>
   <a class="hc-th" href="${lessonHref(c,'sh')}" aria-label="Mở bài">${`<div class="cover">${scene(0)}</div>`}<span class="pb">${ic('play')}</span><span class="pill y bl">${ic('video')}Video</span></a>`
  :`<div class="hc-l"><span class="eyebrow">Bắt đầu từ đây</span><h2>Bài đầu tiên cho bạn: Test 1 - Part 2, Hỏi &amp; Đáp</h2>
   <div class="sub"><span>Câu ngắn, nói chậm, hợp để làm quen.</span><span>·</span><b>khoảng 12 phút</b></div>
   <div class="hc-acts"><a class="btn primary xl" href="lesson-unified.html#mode=shadow">Bắt đầu Shadowing</a><a class="btn onink xl" href="onboarding.html">Xem hướng dẫn 1 phút</a></div></div>
   <div class="hc-th" style="pointer-events:none"><div class="cover">${scene(1)}</div></div>`;
 const right=`<div class="hg card"><div class="hg-top"><div class="goal-ring" role="img" aria-label="${goal} trên 20 câu hôm nay"><svg viewBox="0 0 104 104"><circle class="bg" cx="52" cy="52" r="46"/><circle class="fg" id="goal-fg" cx="52" cy="52" r="46"/></svg><div class="mid"><b class="num">${goal}</b><span>/ 20 câu</span></div></div>
  <div><h3>${S.user?'Còn 6 câu nữa là đạt mục tiêu hôm nay':'Mục tiêu hôm nay: 20 câu'}</h3><p>${S.user?'Chỉ cần khoảng 5 phút Shadowing.':'Chỉ khoảng 10 phút mỗi ngày là đủ.'}</p><div class="row2"><button class="btn sm" data-toast="Đổi mục tiêu: 10, 20, 30, 50 câu mỗi ngày">${ic('target','sm')}Đổi mục tiêu</button></div></div></div>
  <div class="hg-sep"></div>
  <div class="streak"><span class="fl">${ic('flame')}</span><div><b class="num">${streak?streak+' ngày liên tiếp':'Chưa có chuỗi ngày'}</b><small>${streak?'Học nốt hôm nay để lên 7 ngày':'Học hôm nay để bắt đầu chuỗi'}</small></div>
  <div class="week" aria-label="7 ngày gần nhất">${WEEK.map((d,i)=>`<span class="${i===6?'today':(S.user&&i<6?'on':'')}"><i>${S.user&&i<6?ic('check'):''}</i>${d}</span>`).join('')}</div></div></div>`;
 $('#hero').innerHTML=(S.page==='loading'?`<div class="hc" style="opacity:.55"></div><div class="hg card"><div class="sk" style="height:112px;width:112px;border-radius:50%"></div></div>`:`<div class="hc">${left}</div>${right}`);
 requestAnimationFrame(()=>requestAnimationFrame(()=>{const f=$('#goal-fg');if(f)f.style.strokeDashoffset=289*(1-goal/20)}));
}
function renderSkills(){
 const pv={sh:`<span class="wv">${[10,18,26,14,30,20,12,24,16,8].map((h,i)=>`<i class="${i>5?'':'y'}" style="height:${h}px"></i>`).join('')}</span><span class="mc">${ic('mic')}</span>`,
  di:`<span>I’d like to</span><span class="gap"></span><span>a</span><span class="gap"></span>`,
  ch:`<span class="opts"><i></i><i class="c"></i><i></i></span>`,
  cp:`<span class="ty">Please <u>shedule</u> a<span class="caret"></span></span>`,
  fu:`<span class="kr"><span class="a">Good morning,</span> <span class="b">every</span><span>one, and thank…</span></span>`};
 $('#skills').innerHTML=MODES.map(m=>{const sub=L.filter(l=>mpct(l,m.k)>0).length;
  return `<button class="skill" data-skill="${m.k}" aria-pressed="${S.mode===m.k}"><span class="ck">${ic('check')}</span><span class="pv" aria-hidden="true">${pv[m.k]}</span><span class="nm">${ic(m.icon,'sm')}${m.name}</span><p>${m.desc}</p><span class="st">${S.user?`<b class="num">${sub}</b> bài đã luyện`:'Chưa luyện bài nào'}</span></button>`}).join('');
 const mm=MODES.find(m=>m.k===S.mode);
 $('#skill-note').innerHTML=mm?`${ic(mm.icon,'sm')}<span>Đang chọn <b>${mm.name}</b>. Các thẻ bài bên dưới sẽ mở thẳng vào chế độ này và hiện tiến độ của riêng nó.</span><button id="skill-clear">Bỏ chọn</button>`:`${ic('info','sm')}<span>Chưa chọn kỹ năng nào. Mỗi bài có đủ 5 cách luyện, bạn có thể đổi ngay trong bài.</span>`;
}
function renderRails(){
 const rev=L.filter(l=>l.wrong>0&&l.ago>=2).sort((a,b)=>b.ago-a.ago).slice(0,7);
 $('#sec-review').hidden=!S.user||!rev.length||S.page!=='normal';
 $('#rail-review').innerHTML=S.page==='loading'?'':rev.map(l=>`<a class="rv" href="${lessonHref(l,'di')}"><div class="rv-h"><span class="cnt"><b class="num">${l.wrong}</b><span>câu yếu</span></span><div style="min-width:0"><div class="meta" style="margin-bottom:3px"><span>${l.kind==='ets'?'Part '+l.part:l.sub}</span></div><h3>${l.title}</h3></div></div><div class="go2"><span>Luyện lần cuối ${l.ago} ngày trước</span><span class="btn sm primary" style="pointer-events:none">Ôn ngay</span></div></a>`).join('');
 const vids=L.filter(l=>l.studio);
 $('#rail-video').innerHTML=S.page==='loading'?skelCard().replace('lc skel','lc skel vcard2').repeat(3):vids.map((l,i)=>card(l,i,'vcard2')).join('');
 $$('.rail-btns').forEach(b=>{b.children[0].innerHTML=ic('chev-l');b.children[1].innerHTML=ic('chev-r')});
 railState();
}
function railState(){$$('.rail-btns').forEach(b=>{const r=$('#rail-'+b.dataset.rail);if(!r)return;b.children[0].disabled=r.scrollLeft<4;b.children[1].disabled=r.scrollLeft+r.clientWidth>=r.scrollWidth-4})}
function renderParts(){
 $('#parts').innerHTML=PARTS.map(P=>{const g=L.filter(l=>l.part===P.n),done=g.filter(l=>pctOf(l)>0).length,avg=Math.round(g.reduce((s,l)=>s+pctOf(l),0)/g.length);
  return `<button class="part" data-p="${P.n}" aria-pressed="${S.part===P.n&&S.src==='ets'}"><span class="no">${P.n}</span><h3>Part ${P.n}: ${P.name}</h3><p>${P.desc}</p><div class="bar" role="img" aria-label="${avg}%"><i style="width:${avg}%"></i></div><div class="ct"><span class="num">${done}/10 test đã luyện</span>${lvTag(P.lv)}</div></button>`}).join('')}
function renderNotes(){
 $('#notes-n').textContent=NOTES.length;
 $('#notes-b').innerHTML=NOTES.length?NOTES.map(n=>{const l=L[n.l];return `<a class="note" href="${lessonHref(l,'sh')}"><small><span>${l.title}</span><span>${n.d}</span></small><span class="s">${n.s}</span><p>${n.t}</p></a>`}).join(''):`<div class="empty" style="padding:40px 16px"><div class="ic">${ic('note')}</div><h3>Chưa có ghi chú</h3><p>Khi học, bấm biểu tượng ghi chú cạnh câu để lưu lại điều cần nhớ.</p></div>`}

/* ---------- overlays ---------- */
let lastF=null;
function open(el,scrim=true){lastF=document.activeElement;el.classList.add('open');el.setAttribute('aria-hidden','false');scrim&&$('#scrim').classList.add('open');setTimeout(()=>{const f=el.querySelector('button,input,a');f&&f.focus({preventScroll:true})},60)}
function close(el){el.classList.remove('open');el.setAttribute('aria-hidden','true');$('#scrim').classList.remove('open');lastF&&lastF.focus&&lastF.focus({preventScroll:true})}
function sheetBody(){
 $('#fs-b').innerHTML=`<div class="grp-t">Xếp theo</div><div class="chips">${[['rec','Gợi ý'],['new','Mới nhất'],['lv','Độ khó'],['prog','Tiến độ']].map(s=>`<button class="chip" data-sort="${s[0]}" aria-pressed="${S.sort===s[0]}">${s[1]}</button>`).join('')}</div>
 ${S.src==='ets'||S.part?`<div class="grp-t">Part</div><div class="chips">${[0,1,2,3,4].map(n=>`<button class="chip" data-part="${n}" aria-pressed="${S.part===n}">${n?'Part '+n:'Mọi Part'}</button>`).join('')}</div>`:''}
 <div class="grp-t">Độ khó</div><div class="seg" style="grid-template-columns:repeat(4,1fr)">${[0,1,2,3].map(n=>`<button data-lv="${n}" aria-pressed="${S.lv===n}">${n?LV[n]:'Mọi mức'}</button>`).join('')}</div>
 <div class="grp-t">Trạng thái</div><div class="chips">${ST.map(s=>`<button class="chip" data-st="${s}" aria-pressed="${S.status===s}">${STN[s]}</button>`).join('')}</div>`;
 segAll();$('#fs-ok').textContent=`Xem ${filtered().length} bài`}
function clearAll(){Object.assign(S,{q:'',part:0,lv:0,status:'all',src:'all',shown:12});$('#q').value='';refresh()}

/* ---------- events ---------- */
document.addEventListener('click',e=>{
 const t=e.target,c=s=>t.closest(s);let b;
 if(b=c('[data-skill]')){const k=b.dataset.skill;S.mode=S.mode===k?null:k;renderSkills();refresh();renderRails();renderHero();return}
 if(c('#skill-clear')){S.mode=null;renderSkills();refresh();renderRails();return}
 if(c('[data-skills]')){$('#skills').scrollIntoView({behavior:'smooth',block:'center'});return}
 if(b=c('#src [data-src],#src-m [data-src]')){S.src=b.dataset.src;if(S.src!=='ets')S.part=0;S.shown=12;refresh();return}
 if(b=c('a[data-src="studio"]')){S.src='video';S.shown=12;refresh();return}
 if(b=c('[data-part]')){S.part=+b.dataset.part;S.shown=12;refresh();if($('#fsheet').classList.contains('open'))sheetBody();return}
 if(b=c('[data-lv]')){S.lv=+b.dataset.lv;if(S.view==='level'&&S.lv){S.view='grid'}S.shown=12;refresh();if($('#fsheet').classList.contains('open'))sheetBody();if(b.matches('.btn'))$('#browse').scrollIntoView({behavior:'smooth'});return}
 if(b=c('[data-st]')){S.status=b.dataset.st;S.shown=12;refresh();if($('#fsheet').classList.contains('open'))sheetBody();return}
 if(b=c('[data-sort]')){S.sort=b.dataset.sort;refresh();sheetBody();return}
 if(b=c('[data-x]')){const k=b.dataset.x;if(k==='q'){S.q='';$('#q').value=''}if(k==='part')S.part=0;if(k==='lv')S.lv=0;if(k==='st')S.status='all';refresh();return}
 if(c('#clr')||c('#clr2')||c('#fs-clear')){clearAll();if($('#fsheet').classList.contains('open'))sheetBody();return}
 if(b=c('#view [data-v]')){S.view=b.dataset.v;S.shown=12;refresh();return}
 if(c('#more-b')){S.shown+=12;render();return}
 if(b=c('[data-p]')){const n=+b.dataset.p;if(S.src==='ets'&&S.part===n){S.part=0}else{S.src='ets';S.part=n}S.shown=12;refresh();renderParts();$('#browse').scrollIntoView({behavior:'smooth'});return}
 if(b=c('[data-save]')){const id=+b.dataset.save;S.saved.has(id)?S.saved.delete(id):S.saved.add(id);$$(`[data-save="${id}"]`).forEach(x=>{x.setAttribute('aria-pressed',S.saved.has(id));x.setAttribute('aria-label',S.saved.has(id)?'Bỏ lưu bài':'Lưu bài')});toast(S.saved.has(id)?'Đã lưu bài':'Đã bỏ lưu');return}
 if(b=c('[data-note]')){open($('#notes'));return}
 if(b=c('[data-toast]')){toast(b.dataset.toast);return}
 if(b=c('.rail-btns [data-dir]')){const r=$('#rail-'+b.parentElement.dataset.rail);r.scrollBy({left:+b.dataset.dir*(r.clientWidth*.8),behavior:'smooth'});return}
 if(c('#notes-open'))return open($('#notes'));
 if(c('#notes-x')||(c('#scrim')&&$('#notes').classList.contains('open'))){close($('#notes'));return}
 if(c('#fopen')){sheetBody();open($('#fsheet'));return}
 if(c('#fs-x')||c('#fs-ok')||(c('#scrim')&&$('#fsheet').classList.contains('open'))){close($('#fsheet'));return}
 if(c('#tw-tour')){$('#tw-p').classList.remove('open');startTour(TOURS.library);return}
 if(c('#tw-t')){const p=$('#tw-p'),o=!p.classList.contains('open');p.classList.toggle('open',o);$('#tw-t').setAttribute('aria-expanded',o);segAll();return}
 if(b=c('#tw-s [data-s]')){S.page=b.dataset.s;$$('#tw-s button').forEach(x=>x.setAttribute('aria-pressed',x===b));paintAll();return}
 if(b=c('#tw-n [data-n]')){S.user=+b.dataset.n;$$('#tw-n button').forEach(x=>x.setAttribute('aria-pressed',x===b));paintAll();return}
});
$('#q').addEventListener('input',e=>{S.q=e.target.value.trim();S.shown=12;refresh()});
$('#sort').addEventListener('change',e=>{S.sort=e.target.value;refresh()});
document.addEventListener('keydown',e=>{
 if(e.key==='/'&&!e.target.matches('input,textarea,select')){e.preventDefault();$('#q').focus()}
 if(e.key==='Escape'){if($('#notes').classList.contains('open'))close($('#notes'));if($('#fsheet').classList.contains('open'))close($('#fsheet'))}
});
$$('.rail').forEach(r=>r.addEventListener('scroll',railState,{passive:true}));
addEventListener('scroll',()=>{const f=$('#fbar');f.classList.toggle('stuck',f.getBoundingClientRect().top<=65)},{passive:true});
function paintAll(){renderHero();renderSkills();renderRails();renderParts();renderNotes();refresh()}
/* init */
initTheme();
$('#notes-x').innerHTML=icon('x');$('#fs-x').innerHTML=icon('x');
const qp=new URLSearchParams(location.search);
if(qp.get('state'))S.page=qp.get('state');if(qp.get('new'))S.user=0;if(qp.get('mode'))S.mode=qp.get('mode');if(qp.get('view'))S.view=qp.get('view');
if(qp.get('src'))S.src=qp.get('src');if(qp.get('lv'))S.lv=+qp.get('lv');if(qp.get('part'))S.part=+qp.get('part');if(qp.get('status'))S.status=qp.get('status');if(qp.get('q')){S.q=qp.get('q');$('#q').value=S.q}
$$('#tw-s button').forEach(x=>x.setAttribute('aria-pressed',x.dataset.s===S.page));$$('#tw-n button').forEach(x=>x.setAttribute('aria-pressed',+x.dataset.n===S.user));
paintAll();
if(!qp.get('state')){S.page='loading';paintAll();setTimeout(()=>{S.page='normal';paintAll()},qp.get('fast')?0:650)}
if(qp.get('tour'))setTimeout(()=>startTour(TOURS.library,{start:+qp.get('tour')-1}),900);
if(qp.get('notes'))setTimeout(()=>open($('#notes')),400);
if(qp.get('filters'))setTimeout(()=>{sheetBody();open($('#fsheet'))},400);
document.fonts&&document.fonts.ready.then(segAll);
})();
