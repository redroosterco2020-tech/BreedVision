// اعتبارسنجی پیش‌بینی‌های ژنتیکی با داده‌های واقعی گله — بدون وابستگی خارجی
import { toNum, ols, blup, yearKey, centerByGroup } from "./quantEngine.js";

const avg = (a) => a.reduce((x, y) => x + y, 0) / a.length;
const birthTime = (b) => new Date(b.birthDate).getTime();
const yearOf = (b) => {
  const t = birthTime(b);
  return isFinite(t) ? new Date(t).getFullYear() : NaN;
};

function corr(x, y) {
  const mx = avg(x), my = avg(y);
  let sxx = 0, syy = 0, sxy = 0;
  for (let i = 0; i < x.length; i++) {
    sxx += (x[i] - mx) ** 2; syy += (y[i] - my) ** 2; sxy += (x[i] - mx) * (y[i] - my);
  }
  return sxx > 0 && syy > 0 ? sxy / Math.sqrt(sxx * syy) : NaN;
}

// آمادگی داده برای اعتبارسنجی
export function dataReadiness(flock, field) {
  const byId = new Map(flock.map((b) => [b.id, b]));
  let rec = 0, withDate = 0, bothParents = 0;
  const years = new Set();
  flock.forEach((b) => {
    const y = toNum(b[field]);
    if (!isFinite(y)) return;
    rec++;
    if (isFinite(yearOf(b))) { withDate++; years.add(yearOf(b)); }
    const s = byId.get(b.sireId), d = byId.get(b.damId);
    if (s && d && isFinite(toNum(s[field])) && isFinite(toNum(d[field]))) bothParents++;
  });
  return { rec, withDate, bothParents, cohorts: years.size };
}

// الف) پیش‌بینی انحراف عملکرد نتاج از میانگین والدین: ŷ = h² (MP − میانگین گروه) ، درون سال تولد نتاج
export function predictFromParents(flock, field, h2) {
  const byId = new Map(flock.map((b) => [b.id, b]));
  const items = [];
  flock.forEach((o) => {
    const y = toNum(o[field]);
    const s = byId.get(o.sireId), d = byId.get(o.damId);
    const ps = s ? toNum(s[field]) : NaN, pd = d ? toNum(d[field]) : NaN;
    if (isFinite(y) && isFinite(ps) && isFinite(pd)) items.push({ x: (ps + pd) / 2, y, k: yearKey(o) });
  });
  if (items.length < 10) return { error: "pairs", n: items.length };
  const c = centerByGroup(items);
  if (c.x.length < 10) return { error: "pairs", n: c.x.length };
  const pred = c.x.map((v) => h2 * v);
  const reg = ols(pred, c.y);
  if (!reg) return { error: "novar", n: c.x.length };
  const err = c.y.map((v, i) => v - pred[i]);
  return {
    n: c.x.length,
    groups: c.groups,
    dated: items.some((it) => it.k !== "?"),
    r: corr(pred, c.y),
    rmse: Math.sqrt(avg(err.map((e) => e * e))),
    slope: reg.b,
    se: reg.se,
    realizedH2: reg.b * h2,
  };
}

// ب) اعتبارسنجی پیشرو: رکورد جوان‌ترین گروه (بدون نتاج و هنوز انتخاب‌نشده) پنهان می‌شود
// و EBV آن‌ها که فقط از خویشاوندان آمده با رکورد واقعی مقایسه می‌شود
export function forwardValidation(flock, field, h2) {
  const hasKid = new Set();
  flock.forEach((b) => { if (b.sireId) hasKid.add(b.sireId); if (b.damId) hasKid.add(b.damId); });
  const cand = flock.filter(
    (b) => isFinite(toNum(b[field])) && isFinite(birthTime(b)) && (b.sireId || b.damId) && !hasKid.has(b.id)
  );
  const byYear = new Map();
  cand.forEach((b) => {
    const yr = yearOf(b);
    if (!byYear.has(yr)) byYear.set(yr, []);
    byYear.get(yr).push(b);
  });
  const years = [...byYear.keys()].sort((a, b) => b - a);
  const year = years.find((yr) => byYear.get(yr).length >= 15);
  if (year === undefined) return { error: "records", n: cand.length };
  const V = new Set(byYear.get(year).map((b) => b.id));
  const masked = flock.map((b) => (V.has(b.id) ? { ...b, [field]: "" } : b));
  const res = blup(masked, field, h2);
  if (res.error) return { error: res.error };
  const idx = new Map(flock.map((b, i) => [b.id, i]));
  const x = [], y = [];
  V.forEach((id) => {
    x.push(res.rows[idx.get(id)].ebv);
    y.push(toNum(flock[idx.get(id)][field]));
  });
  const mx = avg(x), my = avg(y);
  const xc = x.map((v) => v - mx), yc = y.map((v) => v - my);
  const reg = ols(xc, yc);
  if (!reg) return { error: "novar", n: x.length };
  const r = corr(xc, yc);
  return {
    n: x.length,
    year,
    slope: reg.b,
    se: reg.se,
    r,
    accuracy: r / Math.sqrt(h2),
    realizedH2: reg.b * h2,
  };
}

// ج) پاسخ واقعی به انتخاب در برابر پیش‌بینی R = h² S (گروه‌های سال تولد)
export function realizedResponse(flock, field, h2) {
  const byId = new Map(flock.map((b) => [b.id, b]));
  const cohort = new Map();
  flock.forEach((b) => {
    const y = toNum(b[field]), yr = yearOf(b);
    if (!isFinite(y) || !isFinite(yr)) return;
    if (!cohort.has(yr)) cohort.set(yr, []);
    cohort.get(yr).push(y);
  });
  const cMean = new Map();
  cohort.forEach((v, yr) => { if (v.length >= 5) cMean.set(yr, avg(v)); });
  if (cMean.size < 2) return { error: "cohorts", cohorts: cMean.size };

  const parentsOf = new Map();
  flock.forEach((o) => {
    const yr = yearOf(o);
    if (!isFinite(yr)) return;
    if (!parentsOf.has(yr)) parentsOf.set(yr, new Set());
    [o.sireId, o.damId].forEach((pid) => { if (pid && byId.has(pid)) parentsOf.get(yr).add(pid); });
  });

  const rows = [];
  [...cMean.keys()].sort().forEach((yr) => {
    const pset = parentsOf.get(yr);
    if (!pset) return;
    const devs = [], refs = [];
    pset.forEach((pid) => {
      const p = byId.get(pid), py = toNum(p[field]), pyr = yearOf(p);
      if (isFinite(py) && cMean.has(pyr)) { devs.push(py - cMean.get(pyr)); refs.push(cMean.get(pyr)); }
    });
    if (devs.length < 2) return;
    const v = cohort.get(yr);
    const m = avg(v);
    const sd = Math.sqrt(v.reduce((s, x) => s + (x - m) ** 2, 0) / (v.length - 1));
    const S = avg(devs);
    rows.push({ year: yr, n: v.length, nPar: devs.length, S, Rpred: h2 * S, Robs: m - avg(refs), se: sd / Math.sqrt(v.length) });
  });
  if (rows.length < 2) return { error: "pairs", rows };
  const sumS = rows.reduce((s, r) => s + r.S, 0);
  const sumP = rows.reduce((s, r) => s + r.Rpred, 0);
  const sumO = rows.reduce((s, r) => s + r.Robs, 0);
  const seSum = Math.sqrt(rows.reduce((s, r) => s + r.se ** 2, 0));
  return {
    rows,
    sumS, sumP, sumO,
    z: seSum > 0 ? (sumO - sumP) / seSum : NaN,
    realizedH2: Math.abs(sumS) > 1e-9 ? sumO / sumS : null,
  };
                                              }
