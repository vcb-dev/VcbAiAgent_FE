// Cỡ phụ đề tính bằng số trên khung 720×1280, cùng thước với trình dựng video (job_settings.sub_px ở server).
import { store } from "./editor-store.js";

export const FS_MIN = 18, FS_MAX = 120;
export const SIZE_CHIPS = [24, 28, 32, 36, 40, 44, 48, 54, 60, 72, 84, 96];
const NAMED = { sm: 32, md: 40, lg: 52 };                 // video cũ lưu cỡ bằng chữ
const NAMED_KENH = { sm: 32, md: 35, lg: 38 };

export function sizeOf(settings) {
  const v = settings?.subtitle_size;
  if (typeof v === "number") return v;
  const named = settings?.subtitle_style === "kenh" ? NAMED_KENH : NAMED;
  return named[v] || named.md;
}

/** Đoạn chia đôi (khối 1/2) chứa giây t, null khi không có. Chữ trong đoạn này nằm giữa khung (half_split.mid_spans ở server). */
export function midAt(t) {
  const p = (store.job?.parts || []).find((x) => x.role === "split" && x.duration && t >= x.start - 0.01 && t < x.start + x.duration - 0.01);
  return p ? { start: p.start, end: p.start + p.duration } : null;
}

/** Khung chữ đã kéo có hiệu lực tại giây t. Chỗ kéo trong đoạn chia đôi chỉ áp cho đoạn đó và ngược lại. */
export function offsetAt(t) {
  const mid = !!midAt(t);
  const ks = (store.job?.sub_pos || []).filter((k) => (k.at ?? 0) <= t + 0.01 && !!midAt(k.at ?? 0) === mid);
  const k = ks.length ? ks[ks.length - 1] : null;
  return { dx: k?.dx || 0, dy: k?.dy || 0, w: k?.w || 0, fs: k?.fs || 0 };
}

/** Bỏ cỡ riêng của từng dòng khi chọn cỡ cho cả video (giống _sub_size_all ở server). */
export function resizeAll(subPos, px) {
  return (subPos || []).map(({ fs, ...k }) => (fs && k.w ? { ...k, w: Math.min(Math.max(Math.round(k.w * px / fs), 140), 620) } : k));
}
