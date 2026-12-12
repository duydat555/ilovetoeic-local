/** Whole minutes for display; never negative, NaN or fractional. */
export function wholeMinutes(value: number): number {
  return Number.isFinite(value) ? Math.max(0, Math.round(value)) : 0;
}

/**
 * Vietnamese duration text for study time: "45 phút", "2 giờ", "47 giờ 14 phút".
 * The server sums seconds into fractional minutes, so always round first.
 */
export function formatMinutes(value: number): string {
  const total = wholeMinutes(value);
  if (total < 60) return `${total} phút`;
  const hours = Math.floor(total / 60);
  const minutes = total % 60;
  return minutes ? `${hours} giờ ${minutes} phút` : `${hours} giờ`;
}
