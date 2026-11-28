import React, { useMemo, useState } from "react";
import { Card, Field, inputCls, Table } from "./knowledgeShared.jsx";
import { TRAIT_META, SPECIES } from "../lib/constants.js";
import { toNum } from "./quantEngine.js";
import { dataReadiness, predictFromParents, forwardValidation, realizedResponse } from "./validate.js";

const f2 = (x) => (isFinite(x) ? x.toFixed(2) : "—");
const sg = (x) => (x > 0 ? "+" : "") + f2(x);

const ERR = {
  records: "اطلاعات کافی نیست: رکورد، تاریخ تولد یا شجره کافی ثبت نشده است (برای اعتبارسنجی پیشرو حداقل ۱۵ پرنده بدون نتاج در جوان‌ترین سال تولد لازم است).",
  pairs: "اطلاعات کافی نیست: حداقل ۱۰ جفت والد–نتاج با رکورد (در گروه‌های سال تولد) لازم است.",
  cohorts: "اطلاعات کافی نیست: حداقل ۲ سال تولد با ۵ رکورد یا بیشتر لازم است.",
  novar: "تنوع داده برای محاسبه کافی نیست.",
  size: "تعداد پرنده‌ها برای محاسبه EBV بیش از حد مجاز (۳۰۰) است.",
  h2: "h² باید بین ۰ و ۱ باشد.",
  variance: "همه رکوردها یکسان‌اند.",
  singular: "محاسبه ممکن نشد؛ شجره ناسازگار است.",
};

function traitsFor(species) {
  const poultry = (species || "").startsWith("poultry");
  return Object.entries(TRAIT_META).filter(([k]) =>
    poultry ? k !== "milkProduction" : !["eggProduction", "hatchPercent"].includes(k)
  );
}

function SlopeVerdict({ b, se, n }) {
  if (!isFinite(b) || !isFinite(se)) return null;
  const ok = Math.abs(b - 1) <= 2 * se;
  const txt = ok
    ? "سازگار با ۱: پیش‌بینی بدون تورش است."
    : b < 1
    ? "شیب کمتر از ۱: پیش‌بینی بیش‌برآورد است (h² فرضی احتمالاً بیشتر از واقع)."
    : "شیب بیشتر از ۱: پیش‌بینی کم‌برآورد است (h² فرضی احتمالاً کمتر از واقع).";
  return (
    <div className="flex flex-col gap-1">
      <div className="text-sm font-bold" style={{ color: ok ? "#2f9e6f" : "#c8553d" }}>{txt}</div>
      {(se > 0.4 || n < 30) && (
        <div className="text-[11px] text-[#d9a441] leading-6">
          خطای معیار بزرگ است (یا تعداد کم است)؛ با این داده نتیجه فقط جهت‌دهنده است، نه قطعی.
        </div>
      )}
    </div>
  );
}

function Msg({ children }) {
  return <p className="text-sm text-[var(--text-secondary)] leading-7">{children}</p>;
}

export default function QuantValidate({ breeders = [] }) {
  const [species, setSpecies] = useState(() => {
    const c = {};
    breeders.forEach((b) => { c[b.species] = (c[b.species] || 0) + 1; });
    const top = Object.entries(c).sort((a, b) => b[1] - a[1])[0];
    return top ? top[0] : "poultry_chicken";
  });
  const [trait, setTrait] = useState("weight");
  const [h2Over, setH2Over] = useState("");

  const traits = useMemo(() => traitsFor(species), [species]);
  const field = traits.some(([k]) => k === trait) ? trait : traits[0][0];
  const meta = TRAIT_META[field];
  const flock = useMemo(() => breeders.filter((b) => (b.species || "") === species), [breeders, species]);
  const h2o = toNum(h2Over);
  const h2Own = h2o > 0 && h2o < 1;
  const h2 = h2Own ? h2o : meta.h2;

  const ready = useMemo(() => dataReadiness(flock, field), [flock, field]);
  const A = useMemo(() => predictFromParents(flock, field, h2), [flock, field, h2]);
  const B = useMemo(() => forwardValidation(flock, field, h2), [flock, field, h2]);
  const C = useMemo(() => realizedResponse(flock, field, h2), [flock, field, h2]);

  const zOK = C && !C.error && isFinite(C.z) ? Math.abs(C.z) <= 2 : null;

  return (
    <div className="flex flex-col gap-3">
      <Card className="flex flex-col gap-3">
        <Field label="گونه">
          <select className={inputCls} value={species} onChange={(e) => setSpecies(e.target.value)}>
            {SPECIES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
          </select>
        </Field>
        <Field label="صفت">
          <select className={inputCls} value={field} onChange={(e) => setTrait(e.target.value)}>
            {traits.map(([k, m]) => <option key={k} value={k}>{m.label}</option>)}
          </select>
        </Field>
        <Field label={`h² مورد آزمون (پیش‌فرض ${meta.h2})`}>
          <input className={inputCls} inputMode="decimal" placeholder={String(meta.h2)} value={h2Over} onChange={(e) => setH2Over(e.target.value)} />
        </Field>
        <div className="text-[11px] text-[var(--text-secondary)] leading-6">
          h² در حال آزمون: <b>{f2(h2)}</b> ({h2Own ? "واردشده توسط شما" : "مقدار فرضی پیش‌فرض"}). این بخش می‌سنجد پیش‌بینی‌های مبتنی بر این h² با نتایج واقعی گله جور هستند یا نه.
        </div>
      </Card>

      <Card className="text-sm leading-7">
        <div className="font-bold">آمادگی داده</div>
        <div>پرنده با رکورد: <b>{ready.rec}</b> — با تاریخ تولد: <b>{ready.withDate}</b></div>
        <div>نتاجی که هر دو والد رکورد دارند: <b>{ready.bothParents}</b> — سال‌های تولد: <b>{ready.cohorts}</b></div>
        <div className="text-[11px] text-[var(--text-secondary)] leading-6 mt-1">
          هرچه تاریخ تولد، شجره و رکورد کامل‌تر باشد، اعتبارسنجی دقیق‌تر است. تاریخ تولد برای حذف روند ژنتیکی و محیطی بین نسل‌ها لازم است.
        </div>
      </Card>

      <Card className="flex flex-col gap-2">
        <div className="text-sm font-bold">الف) پیش‌بینی عملکرد نتاج از والدین</div>
        {A.error ? (
          <Msg>{ERR[A.error]}</Msg>
        ) : (
          <div className="text-sm leading-7 flex flex-col gap-1">
            <div>جفت‌های استفاده‌شده: <b>{A.n}</b> در {A.groups} گروه سال تولد</div>
            <div>همبستگی پیش‌بینی و واقعیت: <b>{f2(A.r)}</b> — RMSE: <b>{f2(A.rmse)}</b> {meta.unit}</div>
            <div>
              شیب واقعیت بر پیش‌بینی: <b dir="ltr">{f2(A.slope)} ± {f2(A.se)}</b>{" "}
              <span className="text-[11px] text-[var(--text-secondary)]">(برای h² درست حدود ۱)</span>
            </div>
            <div>h² واقعی‌شده از این داده: <b>{f2(A.realizedH2)}</b> در برابر h² آزمون‌شده {f2(h2)}</div>
            <SlopeVerdict b={A.slope} se={A.se} n={A.n} />
            {!A.dated && (
              <div className="text-[11px] text-[#d9a441] leading-6">
                تاریخ تولد ثبت نشده است؛ روند پیشرفت بین نسل‌ها ممکن است شیب را بیشتر از واقع نشان دهد.
              </div>
            )}
          </div>
        )}
      </Card>

      <Card className="flex flex-col gap-2">
        <div className="text-sm font-bold">ب) اعتبارسنجی پیشرو EBV</div>
        <p className="text-[11px] text-[var(--text-secondary)] leading-6">
          رکورد جوان‌ترین گروهِ بدون نتاج پنهان می‌شود، EBV آن‌ها فقط از خویشاوندان محاسبه می‌شود و با رکورد واقعی مقایسه می‌گردد.
        </p>
        {B.error ? (
          <Msg>{ERR[B.error]}</Msg>
        ) : (
          <div className="text-sm leading-7 flex flex-col gap-1">
            <div>گروه اعتبارسنجی: پرنده‌های متولد <b>{B.year}</b> — تعداد: <b>{B.n}</b></div>
            <div>همبستگی EBV و رکورد: <b>{f2(B.r)}</b> — دقت تخمینی EBV (r÷h): <b>{f2(B.accuracy)}</b></div>
            <div>
              شیب رکورد بر EBV: <b dir="ltr">{f2(B.slope)} ± {f2(B.se)}</b>{" "}
              <span className="text-[11px] text-[var(--text-secondary)]">(برای EBV بدون تورش حدود ۱)</span>
            </div>
            <SlopeVerdict b={B.slope} se={B.se} n={B.n} />
          </div>
        )}
      </Card>

      <Card className="flex flex-col gap-2">
        <div className="text-sm font-bold">ج) پاسخ واقعی به انتخاب در برابر R = h² × S</div>
        {C.error ? (
          <Msg>{ERR[C.error]}</Msg>
        ) : (
          <>
            <Table
              head={["سال", "تعداد", "والدین", "S", "R پیش‌بینی", "ΔP واقعی"]}
              rows={C.rows.map((r) => [r.year, r.n, r.nPar, sg(r.S), sg(r.Rpred), sg(r.Robs)])}
            />
            <div className="text-sm leading-7">
              مجموع: پیش‌بینی <b>{sg(C.sumP)}</b> ، واقعی <b>{sg(C.sumO)}</b> {meta.unit}
              {C.realizedH2 != null && (
                <>
                  {" "}— h² واقعی‌شده (ΣΔP÷ΣS): <b>{f2(C.realizedH2)}</b>
                </>
              )}
            </div>
            {zOK !== null && (
              <div className="text-sm font-bold" style={{ color: zOK ? "#2f9e6f" : "#c8553d" }}>
                {zOK
                  ? "پیشرفت واقعی با پیش‌بینی سازگار است."
                  : C.sumO < C.sumP
                  ? "پیشرفت واقعی کمتر از پیش‌بینی است (h² فرضی زیاد یا محیط نامساعد‌تر)."
                  : "پیشرفت واقعی بیشتر از پیش‌بینی است (h² فرضی کم یا محیط مساعدتر)."}
              </div>
            )}
            <p className="text-[11px] text-[var(--text-secondary)] leading-6">
              تفاوت سال‌ها در تغذیه و مدیریت هم روی ΔP اثر می‌گذارد و از پیشرفت ژنتیکی جدا نمی‌شود. S برای هر سال از انحراف رکورد والدین نسبت به هم‌گروه‌های خودشان به دست می‌آید. تعداد کم والدین و پرنده‌ها خطا را بزرگ می‌کند.
            </p>
          </>
        )}
      </Card>

      <p className="text-[11px] text-[var(--text-secondary)] leading-6">
        اگر چند نسل پشت‌سرهم انتخاب کرده باشید، h² واقعی‌شده معمولاً کمی کمتر از h² جمعیت پایه است (کاهش واریانس ژنتیکی در اثر انتخاب). ناسازگاری یک آزمون فقط وقتی اعلام می‌شود که فاصله از حالت ایده‌آل بیش از ۲ خطای معیار باشد. این بخش برآورد آموزشی است، نه تأیید قطعی.
      </p>
    </div>
  );
      }
