/** Nhịp hỏi lại khi máy chủ lỗi: giãn dần tới 15 giây, và thôi hẳn khi thứ đang theo dõi không còn (404 nhiều lần liền).
 * Không thôi ngay ở 404 đầu tiên: AI vừa khởi động lại, BE chưa trả lời, thì dự án còn nguyên vẫn báo 404 một lúc. */
const MAX_MS = 15000;
const GONE_AFTER = 5;

export function pollWait(baseMs) {
  let fails = 0, missing = 0;
  return {
    ok() { fails = 0; missing = 0; return baseMs; },
    /** → số ms chờ tới lần hỏi sau */
    fail(err) {
      fails += 1;
      missing = err?.status === 404 ? missing + 1 : 0;
      return Math.min(baseMs * 2 ** Math.min(fails, 6), MAX_MS);
    },
    get gone() { return missing >= GONE_AFTER; },
  };
}
