import { useState } from 'react';
import CoachMarks from '../CoachMarks';

// Dev-only page (route /__coach-demo) used by tests/coach-marks.browser.mjs.
export default function CoachDemo() {
  const params = new URLSearchParams(window.location.search);
  const skipMiddle = params.get('skip') === '1';
  const [force, setForce] = useState(false);
  return (
    <div className="min-h-[160vh] bg-canvas p-6 text-content">
      <div className="mx-auto max-w-3xl space-y-24">
        <section id="demo-a" className="rounded-3xl border border-line bg-surface p-8">Khối thứ nhất: phần tiếp tục học</section>
        {!skipMiddle && <section id="demo-b" className="rounded-3xl border border-line bg-surface p-8">Khối thứ hai: chọn kỹ năng</section>}
        <section id="demo-hidden" style={{ display: 'none' }}>ẩn</section>
        <section id="demo-c" className="mt-40 rounded-3xl border border-line bg-surface p-8">Khối thứ ba: bộ lọc</section>
        <button id="demo-replay" type="button" className="rounded-xl bg-accent px-4 py-2 text-accent-contrast" onClick={() => setForce(true)}>Hướng dẫn sử dụng</button>
      </div>
      <CoachMarks
        storageKey={params.get('key') || 'demo'}
        delayMs={100}
        forceOpen={force}
        onClose={() => setForce(false)}
        steps={[
          { target: '#demo-a', title: 'Tiếp tục và mục tiêu hôm nay', body: 'Bài đang học dở luôn nằm đầu trang. Bên phải là vòng mục tiêu mỗi ngày.' },
          { target: '#demo-b', title: 'Chọn cách bạn muốn luyện', body: 'Có 5 kỹ năng, mỗi kỹ năng một cách học khác nhau.' },
          { target: '#demo-hidden', title: 'Không hiện', body: 'Bước này bị bỏ qua.' },
          { target: '#demo-c', title: 'Tìm đúng bài cần luyện', body: 'Lọc theo nguồn, Part, độ khó hoặc trạng thái.' },
        ]}
      />
    </div>
  );
}
