import React from 'react';
import { Bot } from 'lucide-react';

export const SUGGESTIONS = [
  'Phân biệt since và for',
  'Mình đang yếu phần nào nhất?',
  'Lên kế hoạch học 4 tuần để đạt 700 TOEIC',
  'Sửa giúp mình đoạn email này',
  'Cách làm Part 5 nhanh hơn',
  'Dịch câu này sang tiếng Anh',
];

export const EmptyState: React.FC<{ onPick: (text: string) => void; name?: string }> = ({ onPick, name }) => (
  <div className="mx-auto flex min-h-full w-full max-w-2xl flex-col items-center justify-center px-2 py-8 text-center">
    <span className="grid size-14 place-items-center rounded-3xl border border-brand-200/80 bg-brand-50 text-brand-700 dark:border-brand-900/40 dark:bg-brand-500/10 dark:text-brand-300"><Bot className="size-7" aria-hidden="true" /></span>
    <h2 className="mt-5 text-2xl font-black tracking-tight text-content sm:text-3xl">{name ? `Xin chào ${name}, mình giúp gì được cho bạn?` : 'Mình giúp gì được cho bạn?'}</h2>
    <p className="mt-2 max-w-md text-sm leading-relaxed text-content-muted sm:text-base">Hỏi về ngữ pháp, từ vựng, cách làm bài hoặc nhờ mình lên kế hoạch học TOEIC riêng cho bạn.</p>
    <div className="mt-7 grid w-full gap-2.5 sm:grid-cols-2">
      {SUGGESTIONS.map((s) => (
        <button key={s} type="button" onClick={() => onPick(s)} className="rounded-2xl border border-line bg-surface px-4 py-3 text-left text-sm font-semibold text-content transition hover:border-brand-500 hover:bg-surface-elevated focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          {s}
        </button>
      ))}
    </div>
  </div>
);
