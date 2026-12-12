/* coach.js · light first-visit tour. startTour([{sel,title,body}],{key}) */
function startTour(steps,opt={}){
 const $=(s,r=document)=>r.querySelector(s);
 if($('.coach-ov'))return;
 const vis=sel=>[...document.querySelectorAll(sel)].find(e=>e.offsetParent!==null||getComputedStyle(e).position==='fixed')||null;
 const ov=document.createElement('div');ov.className='coach-ov';ov.setAttribute('role','dialog');ov.setAttribute('aria-modal','true');ov.setAttribute('aria-label','Hướng dẫn nhanh');
 ov.innerHTML='<div class="coach-spot"></div><div class="coach-card"></div>';document.body.appendChild(ov);
 const spot=$('.coach-spot',ov),card=$('.coach-card',ov);let i=opt.start||0,prevF=document.activeElement;
 function show(n){
  i=n;const s=steps[i],t=vis(s.sel);
  if(t){t.scrollIntoView({block:'center',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'})}
  card.innerHTML=`<button class="icon-btn cx" aria-label="Đóng hướng dẫn">${icon('x')}</button><div class="cs"><span class="eyebrow num">Bước ${i+1} / ${steps.length}</span></div><h3>${s.title}</h3><p>${s.body}</p><div class="cf"><div class="dots">${steps.map((_,k)=>`<i class="${k===i?'on':''}"></i>`).join('')}</div>${i?'<button class="btn ghost sm" data-c="prev">Quay lại</button>':'<button class="btn ghost sm" data-c="skip">Bỏ qua</button>'}<button class="btn primary sm" data-c="next">${i===steps.length-1?'Đã hiểu':'Tiếp'}</button></div>`;
  setTimeout(place,t?260:0);
 }
 function place(){
  const s=steps[i],t=vis(s.sel);if(!t)return;const r=t.getBoundingClientRect(),pad=8;
  Object.assign(spot.style,{left:r.left-pad+'px',top:r.top-pad+'px',width:r.width+pad*2+'px',height:r.height+pad*2+'px'});
  if(innerWidth>700){const cw=card.offsetWidth,ch=card.offsetHeight;let top=r.bottom+pad+14;if(top+ch>innerHeight-12)top=Math.max(12,r.top-pad-14-ch);let left=Math.max(16,Math.min(r.left,innerWidth-cw-16));card.style.left=left+'px';card.style.top=top+'px'}
 }
 function end(done){ov.classList.remove('in');setTimeout(()=>{ov.remove();prevF&&prevF.focus&&prevF.focus({preventScroll:true});opt.onEnd&&opt.onEnd(done)},320);document.removeEventListener('keydown',key,true);removeEventListener('resize',place)}
 const key=e=>{if(e.key==='Escape'){e.stopPropagation();end(false)}else if(e.key==='ArrowRight'||e.key==='Enter'){e.preventDefault();e.stopPropagation();i<steps.length-1?show(i+1):end(true)}else if(e.key==='ArrowLeft'&&i){e.stopPropagation();show(i-1)}};
 ov.addEventListener('click',e=>{const b=e.target.closest('[data-c],.cx');if(!b)return;if(b.classList.contains('cx')||b.dataset.c==='skip')return end(false);if(b.dataset.c==='prev')return show(i-1);i<steps.length-1?show(i+1):end(true)});
 document.addEventListener('keydown',key,true);addEventListener('resize',place);
 show(i);requestAnimationFrame(()=>requestAnimationFrame(()=>{ov.classList.add('in');const b=$('[data-c=next]',ov);b&&b.focus({preventScroll:true})}));
}
const TOURS={
 library:[
  {sel:'#hero',title:'Tiếp tục và mục tiêu hôm nay',body:'Bài đang học dở luôn nằm đầu trang. Bên phải là vòng mục tiêu mỗi ngày và chuỗi ngày học liên tiếp của bạn.'},
  {sel:'#skills',title:'Chọn cách bạn muốn luyện',body:'Có 5 kỹ năng, mỗi kỹ năng một cách học khác nhau. Chọn một kỹ năng, các bài bên dưới sẽ mở thẳng vào đó.'},
  {sel:'#fbar',title:'Tìm đúng bài cần luyện',body:'Lọc theo nguồn, Part, độ khó hoặc trạng thái. Bấm phím / để tìm nhanh.'}
 ],
 lesson:[
  {sel:'.modebar-slot .modeseg',title:'3 chế độ chính',body:'Shadowing để nói theo, Nghe chép để điền từ còn thiếu, Chỉ xem để xem video với phụ đề. Đổi chế độ bất cứ lúc nào, câu đang học được giữ nguyên.'},
  {sel:'.modebar-slot .morebtn',title:'Luyện thêm 5 cách khác',body:'Chọn nghĩa, Chọn từ, Nghe check, Chép cả câu, Nghe cả bài. Mỗi cách có mô tả ngắn để bạn biết nó dành cho việc gì.'},
  {sel:'#aside,#count',title:'Danh sách câu',body:'Câu nào chưa đạt sẽ hiện dạng ô xám. Đạt rồi, chữ sẽ hiện ra. Trên điện thoại, bấm số câu ở thanh dưới để mở danh sách.'}
 ]
};
