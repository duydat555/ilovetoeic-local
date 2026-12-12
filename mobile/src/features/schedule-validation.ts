/** First problem with a schedule form draft, in Vietnamese, or `null` when it can be saved. */
export function sessionDraftIssue(draft: {
  title: string;
  date: string;
  startTime: string;
  minutes: number;
}): string | null {
  if (!draft.title.trim()) return "Hãy nhập tên buổi học.";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(draft.date))
    return "Ngày phải theo dạng năm-tháng-ngày, ví dụ 2026-12-20.";
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(draft.startTime))
    return "Giờ bắt đầu phải theo dạng HH:MM, ví dụ 19:00.";
  if (draft.minutes < 10 || draft.minutes > 180)
    return "Số phút phải từ 10 đến 180.";
  return null;
}
