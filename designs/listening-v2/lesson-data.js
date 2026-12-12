const LESSON={
  title:'Họp nhóm hàng tuần: lên lịch và báo cáo',channel:'Office English · Tập 3',topic:'Công sở',level:'Trung cấp',
  sentences:[
['Good morning, everyone, and thank you for joining today’s meeting.','Chào buổi sáng mọi người, cảm ơn đã tham dự cuộc họp hôm nay.',['thank'],[['join','/dʒɔɪn/','v','tham gia'],['meeting','/ˈmiːtɪŋ/','n','cuộc họp']]],
['Let’s start by reviewing the schedule for this quarter.','Hãy bắt đầu bằng việc xem lại lịch trình của quý này.',['quarter','schedule'],[['review','/rɪˈvjuː/','v','xem xét lại'],['quarter','/ˈkwɔːrtər/','n','quý (3 tháng)']]],
['The marketing team has developed a thorough plan for the new campaign.','Nhóm marketing đã xây dựng một kế hoạch kỹ lưỡng cho chiến dịch mới.',['thorough','developed'],[['thorough','/ˈθʌrə/','adj','kỹ lưỡng, toàn diện'],['campaign','/kæmˈpeɪn/','n','chiến dịch']]],
['Is the conference room available on Thursday afternoon?','Phòng họp có trống vào chiều thứ Năm không?',['available'],[['available','/əˈveɪləbl/','adj','có sẵn, còn trống'],['conference room','/ˈkɒnfərəns ruːm/','n','phòng họp']]],
['Please make sure that every report is submitted before the deadline.','Vui lòng đảm bảo mọi báo cáo được nộp trước thời hạn.',['deadline'],[['submit','/səbˈmɪt/','v','nộp, trình'],['deadline','/ˈdedlaɪn/','n','hạn chót']]],
['I’d like to schedule a meeting to discuss the budget with you.','Tôi muốn sắp xếp một cuộc họp để bàn về ngân sách với bạn.',['schedule','budget'],[['schedule','/ˈskedʒuːl/','v','lên lịch, sắp xếp'],['discuss','/dɪˈskʌs/','v','thảo luận'],['budget','/ˈbʌdʒɪt/','n','ngân sách']]],
['Our client particularly enjoyed the comfortable atmosphere of the venue.','Khách hàng của chúng tôi đặc biệt thích bầu không khí thoải mái của địa điểm.',['particularly','atmosphere','comfortable'],[['particularly','/pərˈtɪkjələrli/','adv','đặc biệt là'],['atmosphere','/ˈætməsfɪər/','n','bầu không khí'],['venue','/ˈvenjuː/','n','địa điểm tổ chức']]],
['We received several applications for the vacant position last week.','Tuần trước chúng tôi đã nhận được nhiều hồ sơ cho vị trí đang trống.',['received'],[['application','/ˌæplɪˈkeɪʃn/','n','hồ sơ ứng tuyển'],['vacant','/ˈveɪkənt/','adj','còn trống (vị trí)']]],
['Could you send me the agenda before the meeting begins?','Bạn có thể gửi cho tôi chương trình họp trước khi cuộc họp bắt đầu không?',['agenda'],[['agenda','/əˈdʒendə/','n','chương trình nghị sự'],['begin','/bɪˈɡɪn/','v','bắt đầu']]],
['The new manager worked closely with our team throughout the project.','Quản lý mới đã làm việc chặt chẽ với nhóm của chúng tôi trong suốt dự án.',['worked','throughout'],[['closely','/ˈkloʊsli/','adv','chặt chẽ, sát sao'],['throughout','/θruːˈaʊt/','prep','suốt, xuyên suốt']]],
['Sales increased by fifteen percent compared to the previous year.','Doanh số tăng mười lăm phần trăm so với năm trước.',['increased','percent'],[['increase','/ɪnˈkriːs/','v','tăng lên'],['previous','/ˈpriːviəs/','adj','trước đó']]],
['If everyone agrees, we will move on to the next item.','Nếu mọi người đồng ý, chúng ta sẽ chuyển sang mục tiếp theo.',['item'],[['agree','/əˈɡriː/','v','đồng ý'],['item','/ˈaɪtəm/','n','mục, hạng mục']]],
['Thank you all for your hard work and your valuable feedback.','Cảm ơn tất cả vì sự chăm chỉ và những phản hồi giá trị của các bạn.',['valuable','thank'],[['valuable','/ˈvæljuəbl/','adj','có giá trị'],['feedback','/ˈfiːdbæk/','n','phản hồi']]],
['That brings us to the end of today’s meeting.','Vậy là chúng ta đã đến cuối cuộc họp hôm nay.',['brings'],[['bring to an end','/brɪŋ tu ən end/','phr','kết thúc'],['wrap up','/ræp ʌp/','phr','tổng kết, kết thúc']]]
  ].map(([en,vi,badKeys,vocab])=>({en,vi,badKeys,vocab})),
  BAD:{
    thank:['/θæŋk/','/tæŋk/','Đặt đầu lưỡi giữa hai hàm răng rồi thổi nhẹ để ra âm /θ/ (“th”). Đừng đọc thành “t”.'],
    quarter:['/ˈkwɔːrtər/','/ˈkwɑːtə/','Sau “kw” hãy tròn môi đọc /ɔːr/. Tránh kéo thành âm “a”.'],
    schedule:['/ˈskedʒuːl/','/ˈʃedjuːl/','Chữ “sch” đọc là /sk/ (sờ-két), không phải /ʃ/. Nhấn âm đầu: SKE-juul.'],
    thorough:['/ˈθʌrə/','/ˈtɔːrəʊ/','Bắt đầu bằng /θ/ (lưỡi giữa răng), rồi đọc nhanh “ờ-rơ”. Đuôi “gh” là âm câm.'],
    developed:['/dɪˈveləpt/','/dɪˈveləpɪd/','Đuôi “-ed” sau âm /p/ đọc thành /t/, không thêm âm tiết: di-VE-lờpt.'],
    available:['/əˈveɪləbl/','/əˈweɪləbl/','Âm “v” cần răng trên chạm môi dưới. Đừng tròn môi như âm “w”.'],
    deadline:['/ˈdedlaɪn/','/ˈdiːdlaɪn/','“ea” trong “dead” đọc là /e/ (như “đét”), không kéo dài thành /iː/.'],
    budget:['/ˈbʌdʒɪt/','/ˈbuːdʒet/','Nguyên âm đầu là /ʌ/ (như “ơ” ngắn), không phải “u”.'],
    particularly:['/pərˈtɪkjələrli/','/ˈpɑːtikjulali/','Nhấn vào âm tiết thứ hai: pờ-TÍCK-yờ-lờ-li.'],
    atmosphere:['/ˈætməsfɪər/','/ætˈmɒsfiə/','Nhấn âm đầu: AT-mờs-fear, không nhấn âm thứ hai.'],
    comfortable:['/ˈkʌmftəbl/','/ˈkɒmfɔːtəbl/','Chỉ có 3 âm tiết: KUMF-tờ-bl. Âm “or” bị nuốt đi.'],
    received:['/rɪˈsiːvd/','/rɪˈseɪvd/','“ei” sau “c” đọc là /iː/ kéo dài (ri-SIIVD), kết thúc gọn bằng /vd/.'],
    agenda:['/əˈdʒendə/','/əˈɡendə/','Chữ “g” trước “e” đọc là /dʒ/ (giờ) như trong “general”.'],
    worked:['/wɜːrkt/','/wɜːrkɪd/','Đuôi “-ed” sau âm /k/ đọc thành /t/ và không thêm âm tiết: WURKT.'],
    throughout:['/θruːˈaʊt/','/truːˈaʊt/','Mở đầu bằng /θ/ (lưỡi giữa răng), không đọc thành “t”. Nhấn âm cuối: thru-OUT.'],
    increased:['/ɪnˈkriːst/','/ɪnˈkriːsɪd/','Đuôi “-ed” sau âm /s/ đọc thành /t/: in-KREEST.'],
    percent:['/pərˈsent/','/ˈpɜːsent/','Nhấn âm tiết thứ hai: pờ-SENT, không nhấn ở “per”.'],
    item:['/ˈaɪtəm/','/ˈɪtəm/','Chữ “i” đọc là nguyên âm đôi /aɪ/ (“ai”), không phải /ɪ/.'],
    valuable:['/ˈvæljuəbl/','/ˈvæluːbl/','Chỉ 3 âm tiết: VAL-yu-bl, nuốt âm giữa.'],
    brings:['/brɪŋz/','/brɪŋs/','Âm cuối “s” sau âm hữu thanh đọc là /z/ (rung cổ họng).']
  },
  seed:[88,73,91,64,79]
};
LESSON.sentences.forEach(s=>{
  s.words=s.en.split(' ');
  let t=.25;s.timing=s.words.map(w=>{const L=w.replace(/[^a-z’']/gi,'').length,d=.16+.052*L,o={s:t,d};t+=d+.07;return o});
  s.dur=t+.2;
  s.blanks=s.words.map((w,i)=>[i,w.replace(/[^a-z’']/gi,'').length]).filter(x=>x[1]>=6).sort((a,b)=>b[1]-a[1]).slice(0,3).map(x=>x[0]).sort((a,b)=>a-b);
});
