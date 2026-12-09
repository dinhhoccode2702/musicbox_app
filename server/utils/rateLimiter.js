// Giới hạn số lần trong một cửa sổ thời gian trượt, lưu trong bộ nhớ.
export class SlidingWindowLimiter {
  constructor(limit, windowMs, now = () => Date.now()) {
    this.limit = limit;
    this.windowMs = windowMs;
    this.now = now;
    this.hits = new Map(); // key -> mảng thời điểm
  }

  // Trả về true nếu còn được phép (và ghi nhận lần này), false nếu đã quá giới hạn.
  hit(key) {
    const t = this.now();
    const from = t - this.windowMs;
    const list = (this.hits.get(key) ?? []).filter((x) => x > from);
    if (list.length >= this.limit) {
      this.hits.set(key, list);
      return false;
    }
    list.push(t);
    this.hits.set(key, list);
    if (this.hits.size > 10_000) this.prune();
    return true;
  }

  prune() {
    const from = this.now() - this.windowMs;
    for (const [key, list] of this.hits) {
      if (!list.some((x) => x > from)) this.hits.delete(key);
    }
  }
}
