export function countDigits(digits) {
  const c = Array(10).fill(0);
  digits.forEach(d => c[d]++);
  return c;
}

export function findRuns(digits, test) {
  const runs = [];
  let hits = 0, start = -1;
  for (let i = 0; i <= digits.length; i++) {
    if (i < digits.length && test(digits[i])) {
      hits++;
      if (start < 0) start = i;
    } else if (start >= 0) {
      runs.push({ start, length: i - start });
      start = -1;
    }
  }
  return { hits, runs: runs.sort((a, b) => b.length - a.length) };
}

export function findPeriods({ digits, times }, want, lo, hi, size) {
  const c = Array(10).fill(0), found = [];
  let s = -1;
  const add = (a, b, open) =>
    found.push({ a, b, open, ticks: b - a + (open ? 1 : 0), secs: times[b] - times[a] });
  for (let i = 0; i < digits.length; i++) {
    c[digits[i]]++;
    if (i >= size) c[digits[i - size]]--;
    if (i < size - 1) continue;
    const yes = want.every(d => { const p = c[d] * 100 / size; return p >= lo && p <= hi; });
    if (yes && s < 0) s = i;
    if (!yes && s >= 0) { add(s, i, false); s = -1; }
  }
  if (s >= 0) add(s, digits.length - 1, true);
  return found;
}
