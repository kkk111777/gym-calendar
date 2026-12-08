// 体重・体組成：いまの値・メーター・体型・基準値の一覧（表示だけの部品）
import {
  AVERAGE_BMI,
  AVERAGE_BODY_FAT,
  AVERAGE_WEIGHT,
  BMI,
  BMI_TARGET,
  BODY_FAT,
  BODY_TYPE,
  DIGITS,
  FFMI,
  SKELETAL_MUSCLE_PCT,
  SMI,
  SOURCES,
  STANDARDS_VERSION,
  type AverageRow,
  type Sex,
  type SourceId,
} from "@/lib/body/standards";
import {
  BODY_TYPE_METHOD_LABEL,
  FFMI_BAND_LABEL,
  bmiTargetFor,
  fmt,
  smiPercentilesFor,
  weightRangeFor,
  type BodyTypeMethod,
  type Judged,
  type Latest,
  type Level,
  type RecordEval,
  type Summary,
} from "@/lib/body/judge";
import { DEVICE_MAKER_LABEL, type DeviceMaker } from "@/lib/body/data";

export function dayLabel(date: string) {
  const [, m, d] = date.split("-").map(Number);
  return `${m}月${d}日`;
}
export function yearDayLabel(date: string) {
  const [y, m, d] = date.split("-").map(Number);
  return `${y}年${m}月${d}日`;
}
export function deviceLabel(maker: string | null, model: string | null) {
  if (!maker && !model) return "機器：未入力";
  const mk = maker ? (DEVICE_MAKER_LABEL[maker as DeviceMaker] ?? maker) : "";
  return `機器：${[mk, model].filter(Boolean).join(" ")}`;
}
const signed = (v: number, digits: number) => `${v > 0 ? "+" : v < 0 ? "−" : "±"}${Math.abs(v).toFixed(digits)}`;

const sexOf = (e: RecordEval): Sex | null => (e.sex === "male" || e.sex === "female" ? e.sex : null);
const findRow = (rows: AverageRow[], age: number | null) =>
  age === null ? null : (rows.find((r) => age >= r.minAge && age <= r.maxAge) ?? null);

// ---------------------------------------------------------------------
// メーター
// ---------------------------------------------------------------------
type Tone = "vlow" | "low" | "normal" | "high" | "vhigh";
const TONE: Record<Tone, string> = {
  vlow: "bg-sky-300 dark:bg-sky-700",
  low: "bg-sky-100 dark:bg-sky-900",
  normal: "bg-emerald-200 dark:bg-emerald-800",
  high: "bg-amber-100 dark:bg-amber-900",
  vhigh: "bg-amber-300 dark:bg-amber-700",
};
type Zone = { from: number; to: number; label: string; tone: Tone };
type Mark = { value: number; label: string };

type MeterProps = {
  value: number;
  digits: number;
  zones: Zone[];
  marks?: Mark[]; // 平均・中央値など（▲）
  band?: { from: number; to: number; label: string }; // 健康上の目標（緑の線）
};

function Meter({ value, digits, zones, marks = [], band }: MeterProps) {
  const min = zones[0].from;
  const max = zones[zones.length - 1].to;
  const pos = (v: number) => `${Math.min(100, Math.max(0, ((v - min) / (max - min)) * 100))}%`;
  return (
    <div className="mt-3" aria-hidden="true">
      <div className="relative h-5">
        <span
          className="absolute -translate-x-1/2 text-xs font-bold whitespace-nowrap text-zinc-900 dark:text-zinc-50"
          style={{ left: pos(value) }}
        >
          ▼ {value.toFixed(digits)}
        </span>
      </div>
      <div className="relative flex h-4 overflow-hidden rounded-full">
        {zones.map((z) => (
          <div key={z.label + z.from} className={TONE[z.tone]} style={{ width: `${((z.to - z.from) / (max - min)) * 100}%` }} />
        ))}
        <div className="absolute top-0 h-4 w-0.5 bg-zinc-900 dark:bg-zinc-50" style={{ left: pos(value) }} />
      </div>
      <div className="flex text-[11px] leading-4 text-zinc-600 dark:text-zinc-300">
        {zones.map((z) => (
          <div key={z.label + z.from} className="truncate text-center" style={{ width: `${((z.to - z.from) / (max - min)) * 100}%` }}>
            {z.label}
          </div>
        ))}
      </div>
      {band && (
        <div className="relative mt-1 h-3">
          <div
            className="absolute top-1 h-1.5 rounded bg-emerald-600"
            style={{ left: pos(band.from), width: `calc(${pos(band.to)} - ${pos(band.from)})` }}
          />
        </div>
      )}
      {marks.length > 0 && (
        <div className="relative h-4">
          {marks.map((m) => (
            <span key={m.label} className="absolute -translate-x-1/2 text-[11px] text-zinc-500" style={{ left: pos(m.value) }}>
              ▲
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

// メーターの下に、何の範囲かを文字で出す
function Legend({ lines }: { lines: string[] }) {
  return (
    <ul className="mt-1 space-y-0.5 text-xs text-zinc-600 dark:text-zinc-300">
      {lines.map((l) => (
        <li key={l}>{l}</li>
      ))}
    </ul>
  );
}

const KIND_LABEL = {
  health: "健康上の判定",
  reference: "アプリの参考範囲",
  maker: "メーカーの基準",
  scale: "体組成計の判定",
} as const;

function JudgmentLine({ j, reason }: { j: Judged; reason?: string | null }) {
  if (j.judgment) {
    return (
      <p className="mt-1 text-sm">
        判定：<span className="font-bold">{j.judgment.label}</span>
        <span className="text-xs text-zinc-500">（{KIND_LABEL[j.judgment.kind]}）</span>
      </p>
    );
  }
  return <p className="mt-1 text-xs text-zinc-500">{reason ?? j.reason}</p>;
}

// ---------------------------------------------------------------------
// 1項目のカード
// ---------------------------------------------------------------------
function Card({
  title,
  unit,
  digits,
  latest,
  children,
  note,
}: {
  title: string;
  unit: string;
  digits: number;
  latest: Latest<Judged>;
  children?: React.ReactNode;
  note?: string;
}) {
  if (!latest || latest.item.value === null) {
    return (
      <section className="rounded-xl bg-white p-4 shadow-sm dark:bg-zinc-900">
        <h3 className="text-sm font-bold text-zinc-700 dark:text-zinc-200">{title}</h3>
        <p className="mt-1 text-sm text-zinc-500">まだ記録がありません</p>
      </section>
    );
  }
  const { item, evaluation, diff, previousDate } = latest;
  return (
    <section className="rounded-xl bg-white p-4 shadow-sm dark:bg-zinc-900">
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-sm font-bold text-zinc-700 dark:text-zinc-200">{title}</h3>
        <span className="text-xs text-zinc-500">{dayLabel(evaluation.record.measuredOn)} 測定</span>
      </div>
      <p className="mt-1 text-2xl font-bold tabular-nums">
        {fmt(item.value, digits)}
        <span className="ml-1 text-sm font-normal text-zinc-500">{unit}</span>
        {diff !== null && previousDate && (
          <span className="ml-2 text-sm font-normal text-zinc-600 dark:text-zinc-300">
            前回比 {signed(diff, digits)}（{dayLabel(previousDate)}）
          </span>
        )}
      </p>
      <JudgmentLine j={item} />
      {item.judgment && children}
      {note && <p className="mt-2 text-xs text-zinc-500">{note}</p>}
    </section>
  );
}

// ---------------------------------------------------------------------
// いまの値（メイン）
// ---------------------------------------------------------------------
export function CurrentValues({ summary }: { summary: Summary }) {
  const w = summary.weight;
  const b = summary.bmi;
  const bf = summary.bodyFat;
  const ff = summary.ffmi;
  const mk = summary.muscles.muscle_mass_kg;
  const sp = summary.muscles.skeletal_muscle_pct;
  const smi = summary.muscles.smi;

  return (
    <div className="space-y-3">
      <Card title="体重" unit="kg" digits={DIGITS.weight} latest={w}>
        {w && w.evaluation.record.heightCm && <WeightMeter e={w.evaluation} value={w.item.value!} />}
      </Card>
      <Card title="BMI" unit="" digits={DIGITS.bmi} latest={b}>
        {b && <BmiMeter e={b.evaluation} value={b.item.value!} />}
      </Card>
      <Card title="体脂肪率" unit="%" digits={DIGITS.bodyFat} latest={bf}>
        {bf && <BodyFatMeter e={bf.evaluation} value={bf.item.value!} />}
      </Card>
      {bf && bf.evaluation.fatMassKg !== null && (
        <p className="px-1 text-xs text-zinc-600 dark:text-zinc-300">
          {dayLabel(bf.evaluation.record.measuredOn)}の記録から：体脂肪量 {fmt(bf.evaluation.fatMassKg, DIGITS.fatMass)}kg ／ 除脂肪体重{" "}
          {fmt(bf.evaluation.leanMassKg, DIGITS.leanMass)}kg
        </p>
      )}
      <Card
        title="筋肉量"
        unit="kg"
        digits={DIGITS.muscleMass}
        latest={mk}
        note={mk ? `${deviceLabel(mk.evaluation.record.deviceMaker, mk.evaluation.record.deviceModel)}。前回比は同じ機器どうし。筋肉量（kg）には公開された基準がないため、メーターは出しません` : undefined}
      />
      {sp && (
        <Card
          title="骨格筋率"
          unit="%"
          digits={DIGITS.skeletalPct}
          latest={sp}
          note={`${deviceLabel(sp.evaluation.record.deviceMaker, sp.evaluation.record.deviceModel)}。前回比は同じ機器どうし`}
        >
          <SkeletalMeter e={sp.evaluation} value={sp.item.value!} />
        </Card>
      )}
      {smi && (
        <Card
          title="SMI（四肢の筋肉量÷身長²）"
          unit="kg/m²"
          digits={DIGITS.smi}
          latest={smi}
          note={`${deviceLabel(smi.evaluation.record.deviceMaker, smi.evaluation.record.deviceModel)}。前回比は同じ機器どうし`}
        >
          <SmiMeter e={smi.evaluation} value={smi.item.value!} />
        </Card>
      )}
      <Card
        title="FFMI（除脂肪体重÷身長²）"
        unit="kg/m²"
        digits={DIGITS.ffmi}
        latest={ff}
        note="FFMIは筋肉量そのものではありません（骨・内臓・水分も含みます）。体脂肪率から計算するので、体組成計によって値がずれます"
      >
        {ff && <FfmiMeter e={ff.evaluation} value={ff.item.value!} />}
      </Card>
      {ff && !ff.item.judgment && summary.ffmiJudged && (
        <p className="px-1 text-xs text-zinc-600 dark:text-zinc-300">
          最後に判定できたFFMI：{fmt(summary.ffmiJudged.item.value, DIGITS.ffmi)}「{summary.ffmiJudged.item.judgment?.label}」（
          {dayLabel(summary.ffmiJudged.evaluation.record.measuredOn)}判定）
        </p>
      )}
    </div>
  );
}

function WeightMeter({ e, value }: { e: RecordEval; value: number }) {
  const h = e.record.heightCm!;
  const r = weightRangeFor(h);
  const target = bmiTargetFor(e.age);
  const m2 = (h / 100) ** 2;
  const sex = sexOf(e);
  const avg = sex ? findRow(AVERAGE_WEIGHT.rows, e.age)?.[sex] : null;
  const min = Math.floor(Math.min(r.low * 0.8, value - 3));
  const max = Math.ceil(Math.max(r.high * 1.25, value + 3));
  return (
    <>
      <Meter
        value={value}
        digits={DIGITS.weight}
        zones={[
          { from: min, to: r.low, label: "低い", tone: "low" },
          { from: r.low, to: r.high, label: "標準", tone: "normal" },
          { from: r.high, to: max, label: "高い", tone: "high" },
        ]}
        band={target ? { from: target.low * m2, to: target.high * m2, label: "目標" } : undefined}
        marks={avg ? [{ value: avg, label: "平均" }] : []}
      />
      <Legend
        lines={[
          `標準：${fmt(r.low, 1)}〜${fmt(r.high, 1)}kg未満（BMI ${BMI.low}〜${BMI.high}未満、測定時の身長 ${fmt(h, 1)}cm）`,
          ...(target ? [`緑の線＝健康上の目標 ${fmt(target.low * m2, 1)}〜${fmt(target.high * m2, 1)}kg（${e.age}歳、BMI ${target.low}〜${target.high}）`] : []),
          ...(avg ? [`▲＝平均 ${avg}kg（${findRow(AVERAGE_WEIGHT.rows, e.age)?.label}・${sex === "male" ? "男性" : "女性"}）`] : []),
        ]}
      />
    </>
  );
}

function BmiMeter({ e, value }: { e: RecordEval; value: number }) {
  const target = bmiTargetFor(e.age);
  const sex = sexOf(e);
  const row = findRow(AVERAGE_BMI.rows, e.age);
  const avg = sex && row ? row[sex] : null;
  return (
    <>
      <Meter
        value={value}
        digits={DIGITS.bmi}
        zones={[
          { from: 14, to: BMI.low, label: "低い", tone: "low" },
          { from: BMI.low, to: BMI.high, label: "標準", tone: "normal" },
          { from: BMI.high, to: 35, label: "高い", tone: "high" },
        ]}
        band={target ? { from: target.low, to: target.high, label: "目標" } : undefined}
        marks={avg ? [{ value: avg, label: "平均" }] : []}
      />
      <Legend
        lines={[
          `判定：${BMI.low}未満 低い／${BMI.high}未満 標準／${BMI.high}以上 高い（日本肥満学会）`,
          ...(target ? [`緑の線＝健康上の目標 ${target.low}〜${target.high}（${e.age}歳、食事摂取基準2025）`] : []),
          ...(avg && row ? [`▲＝平均 ${avg}（${row.label}・${sex === "male" ? "男性" : "女性"}、国民健康・栄養調査）`] : []),
        ]}
      />
    </>
  );
}

function BodyFatMeter({ e, value }: { e: RecordEval; value: number }) {
  const sex = sexOf(e)!;
  const band = BODY_FAT.bands.find((b) => e.age! >= b.minAge && e.age! <= b.maxAge)!;
  const t = band[sex];
  const row = findRow(AVERAGE_BODY_FAT.rows, e.age);
  const avg = row ? row[sex] : null;
  return (
    <>
      <Meter
        value={value}
        digits={DIGITS.bodyFat}
        zones={[
          { from: Math.max(0, t.low - 10), to: t.low, label: "低い", tone: "low" },
          { from: t.low, to: t.high, label: "標準", tone: "normal" },
          { from: t.high, to: t.high + 15, label: "高い", tone: "high" },
        ]}
        marks={avg ? [{ value: avg, label: "平均" }] : []}
      />
      <Legend
        lines={[
          `アプリの参考範囲（${band.minAge}〜${band.maxAge}歳・${sex === "male" ? "男性" : "女性"}）：${t.low}%未満 低い／${t.high}%未満 標準／${t.high}%以上 高い（Gallagher 2000）`,
          ...(avg && row ? [`▲＝平均 ${avg}%（${row.label}、Miyatake 2005。測定方法が家庭用とは違う）`] : []),
          "医学的な正常・異常ではありません",
        ]}
      />
    </>
  );
}

function FfmiMeter({ e, value }: { e: RecordEval; value: number }) {
  const sex = sexOf(e)!;
  const band = FFMI.bands.find((b) => e.age! >= b.minAge && e.age! <= b.maxAge)!;
  const p = band[sex];
  return (
    <>
      <Meter
        value={value}
        digits={DIGITS.ffmi}
        zones={[
          { from: p.p10 - 2, to: p.p10, label: FFMI_BAND_LABEL.very_low, tone: "vlow" },
          { from: p.p10, to: p.p25, label: FFMI_BAND_LABEL.low, tone: "low" },
          { from: p.p25, to: p.p75, label: FFMI_BAND_LABEL.middle, tone: "normal" },
          { from: p.p75, to: p.p90, label: FFMI_BAND_LABEL.high, tone: "high" },
          { from: p.p90, to: p.p90 + 2, label: FFMI_BAND_LABEL.very_high, tone: "vhigh" },
        ]}
        marks={[{ value: p.p50, label: "中央値" }]}
      />
      <Legend
        lines={[
          `アプリの参考範囲（${band.minAge}〜${band.maxAge}歳・${sex === "male" ? "男性" : "女性"}）：P10 ${p.p10}／P25 ${p.p25}／P75 ${p.p75}／P90 ${p.p90}`,
          `▲＝中央値 ${p.p50}。韓国の全国データ（InBody）の分布。真ん中＝多くの人がいる範囲で、健康の範囲ではありません`,
        ]}
      />
    </>
  );
}

function SmiMeter({ e, value }: { e: RecordEval; value: number }) {
  const sex = sexOf(e)!;
  const p = smiPercentilesFor(e.age!, sex)!;
  const band = SMI.bands.find((b) => e.age! >= b.minAge && e.age! <= b.maxAge)!;
  return (
    <>
      <Meter
        value={value}
        digits={DIGITS.smi}
        zones={[
          { from: p.p5 - 0.5, to: p.p25, label: "低い", tone: "low" },
          { from: p.p25, to: p.p75, label: "標準", tone: "normal" },
          { from: p.p75, to: p.p95 + 0.5, label: "高い", tone: "high" },
        ]}
        marks={[{ value: p.p50, label: "中央値" }]}
      />
      <Legend
        lines={[
          `アプリの参考範囲（${band.minAge}〜${band.maxAge}歳・${sex === "male" ? "男性" : "女性"}）：P25 ${p.p25.toFixed(2)}未満 低い／P75 ${p.p75.toFixed(2)}まで 標準（P5 ${p.p5.toFixed(2)}・P95 ${p.p95.toFixed(2)}）`,
          `▲＝中央値 ${p.p50.toFixed(2)}。日本人をタニタの機械で測った分布（押田 2025）`,
        ]}
      />
    </>
  );
}

function SkeletalMeter({ e, value }: { e: RecordEval; value: number }) {
  const sex = sexOf(e)!;
  const t = SKELETAL_MUSCLE_PCT[sex];
  return (
    <>
      <Meter
        value={value}
        digits={DIGITS.skeletalPct}
        zones={[
          { from: t.low - 6, to: t.low, label: "低い", tone: "low" },
          { from: t.low, to: t.high, label: "標準", tone: "normal" },
          { from: t.high, to: t.high + 6, label: "高い", tone: "high" },
        ]}
      />
      <Legend
        lines={[`メーカーの基準（${sex === "male" ? "男性" : "女性"}、年代の区別なし）：${t.low}%未満 低い／${t.high}%未満 標準／${t.high}%以上 高い（オムロン）`]}
      />
    </>
  );
}

// ---------------------------------------------------------------------
// 体型（9マス）
// ---------------------------------------------------------------------
const ROWS: Level[] = ["high", "normal", "low"];
const COLS: Level[] = ["low", "normal", "high"];
const MUSCLE_ROW = { high: "筋肉 多い", normal: "筋肉 標準", low: "筋肉 少ない" };
const FAT_COL = { low: "体脂肪 低い", normal: "体脂肪 標準", high: "体脂肪 高い" };

export function BodyTypeCard({ summary }: { summary: Summary }) {
  const t = summary.bodyType;
  return (
    <section className="rounded-xl bg-white p-4 shadow-sm dark:bg-zinc-900">
      <h3 className="text-sm font-bold text-zinc-700 dark:text-zinc-200">体型（アプリ独自の参考）</h3>
      {t ? (
        <>
          <p className="mt-1 text-xl font-bold text-emerald-700 dark:text-emerald-400">{t.bodyType.label}</p>
          <p className="text-xs text-zinc-600 dark:text-zinc-300">
            {dayLabel(t.evaluation.record.measuredOn)}判定 ／ 判定方法：{BODY_TYPE_METHOD_LABEL[t.bodyType.method as BodyTypeMethod]}
          </p>
        </>
      ) : (
        <p className="mt-1 text-sm text-zinc-500">{summary.bodyTypeReason}</p>
      )}
      <table className="mt-3 w-full table-fixed border-collapse text-center text-xs">
        <thead>
          <tr>
            <th className="w-16" />
            {COLS.map((c) => (
              <th key={c} className="pb-1 font-normal text-zinc-500">
                {FAT_COL[c]}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {ROWS.map((r) => (
            <tr key={r}>
              <th className="pr-1 text-left font-normal text-zinc-500">{MUSCLE_ROW[r]}</th>
              {COLS.map((c) => {
                const here = t && t.bodyType.muscle === r && t.bodyType.fat === c;
                return (
                  <td
                    key={c}
                    className={`border border-zinc-200 px-1 py-2 dark:border-zinc-700 ${here ? "bg-emerald-600 font-bold text-white" : ""}`}
                  >
                    {BODY_TYPE.grid[r][c]}
                    {here && <span className="block text-[10px]">あなた</span>}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-2 text-xs text-zinc-500">
        同じ日の記録の値だけで判定（20〜79歳）。医学的な診断ではありません。基準の版 {STANDARDS_VERSION}
      </p>
    </section>
  );
}

// ---------------------------------------------------------------------
// 年代別の基準値（開いたときだけ）
// ---------------------------------------------------------------------
function Th({ children }: { children: React.ReactNode }) {
  return <th className="border-b border-zinc-200 px-1 py-1 text-left font-bold dark:border-zinc-700">{children}</th>;
}
function Td({ children, hl }: { children: React.ReactNode; hl?: boolean }) {
  return <td className={`border-b border-zinc-100 px-1 py-1 tabular-nums dark:border-zinc-800 ${hl ? "bg-emerald-50 font-bold dark:bg-emerald-950" : ""}`}>{children}</td>;
}
// その年代の行にかかる「健康上の目標BMI」（資料の区分のまま書く）
function targetText(min: number, max: number) {
  const lo = Math.max(min, 18);
  if (lo > max) return "―";
  return BMI_TARGET.bands
    .filter((b) => b.maxAge >= lo && b.minAge <= max)
    .map((b) => `${b.maxAge >= 200 ? `${b.minAge}歳〜` : `${b.minAge}〜${b.maxAge}歳`} ${b.low.toFixed(1)}〜${b.high}`)
    .join("／");
}
const v = (x: number | null) => (x === null ? "資料なし" : String(x));

export function ReferenceTables({ age, sex }: { age: number | null; sex: Sex | null }) {
  const sexes: Sex[] = sex ? [sex] : ["male", "female"];
  const SL = { male: "男性", female: "女性" };
  const hit = (min: number, max: number) => age !== null && age >= min && age <= max;
  return (
    <div className="space-y-5 text-xs">
      <p className="text-zinc-600 dark:text-zinc-300">
        {age !== null ? `測定時の年齢（いまは ${age}歳）の行を緑にしています。` : "生年月を入れると、自分の年代の行に色がつきます。"}
        「平均」「中央値」は分布の真ん中の目安で、「健康上の目標」「アプリの参考範囲」とは別物です。
      </p>

      <div>
        <h4 className="font-bold">BMI・体重</h4>
        <p className="text-zinc-500">判定（男女共通・18歳以上）：18.5未満 低い／25未満 標準／25以上 高い</p>
        <table className="mt-1 w-full">
          <thead>
            <tr>
              <Th>年代</Th>
              <Th>健康上の目標BMI</Th>
              {sexes.map((s) => (
                <Th key={s}>平均BMI・体重（{SL[s]}）</Th>
              ))}
            </tr>
          </thead>
          <tbody>
            {AVERAGE_BMI.rows.map((r, i) => {
              const w = AVERAGE_WEIGHT.rows[i];
              return (
                <tr key={r.label}>
                  <Td hl={hit(r.minAge, r.maxAge)}>{r.label}</Td>
                  <Td hl={hit(r.minAge, r.maxAge)}>
                    {targetText(r.minAge, r.maxAge)}
                  </Td>
                  {sexes.map((s) => (
                    <Td key={s} hl={hit(r.minAge, r.maxAge)}>
                      {v(r[s])} ／ {w && w[s] !== null ? `${w[s]}kg` : "体重は資料なし"}
                    </Td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
        <p className="text-zinc-500">目標：食事摂取基準2025（18〜49歳は資料で1つの区分）。平均：令和6年 国民健康・栄養調査（10代のBMIは15〜19歳）</p>
      </div>

      <div>
        <h4 className="font-bold">体脂肪率（%）</h4>
        <table className="mt-1 w-full">
          <thead>
            <tr>
              <Th>年代</Th>
              {sexes.map((s) => (
                <Th key={s}>参考範囲の標準（{SL[s]}）</Th>
              ))}
            </tr>
          </thead>
          <tbody>
            {BODY_FAT.bands.map((b) => (
              <tr key={b.minAge}>
                <Td hl={hit(b.minAge, b.maxAge)}>
                  {b.minAge}〜{b.maxAge}歳
                </Td>
                {sexes.map((s) => (
                  <Td key={s} hl={hit(b.minAge, b.maxAge)}>
                    {b[s].low}〜{b[s].high}未満
                  </Td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        <table className="mt-2 w-full">
          <thead>
            <tr>
              <Th>年代</Th>
              {sexes.map((s) => (
                <Th key={s}>平均（{SL[s]}）</Th>
              ))}
            </tr>
          </thead>
          <tbody>
            {AVERAGE_BODY_FAT.rows.map((r) => (
              <tr key={r.label}>
                <Td hl={hit(r.minAge, r.maxAge)}>{r.label}</Td>
                {sexes.map((s) => (
                  <Td key={s} hl={hit(r.minAge, r.maxAge)}>
                    {v(r[s])}
                  </Td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        <p className="text-zinc-500">参考範囲：Gallagher 2000（20〜79歳）。平均：Miyatake 2005（BOD PODで測定）</p>
      </div>

      <div>
        <h4 className="font-bold">FFMI（kg/m²）</h4>
        <table className="mt-1 w-full">
          <thead>
            <tr>
              <Th>年代</Th>
              {sexes.map((s) => (
                <Th key={s}>P10／P25／中央値／P75／P90（{SL[s]}）</Th>
              ))}
            </tr>
          </thead>
          <tbody>
            {FFMI.bands.map((b) => (
              <tr key={b.minAge}>
                <Td hl={hit(b.minAge, b.maxAge)}>
                  {b.minAge}〜{b.maxAge}歳
                </Td>
                {sexes.map((s) => (
                  <Td key={s} hl={hit(b.minAge, b.maxAge)}>
                    {b[s].p10}／{b[s].p25}／{b[s].p50}／{b[s].p75}／{b[s].p90}
                  </Td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        <p className="text-zinc-500">Kim 2026（韓国の全国調査・InBody）。日本人の18〜64歳のFFMIの資料は見つかっていません</p>
      </div>

      <div>
        <h4 className="font-bold">SMI（kg/m²、タニタの値）</h4>
        <table className="mt-1 w-full">
          <thead>
            <tr>
              <Th>年代</Th>
              {sexes.map((s) => (
                <Th key={s}>P25／中央値／P75（{SL[s]}）</Th>
              ))}
            </tr>
          </thead>
          <tbody>
            {SMI.bands.map((b) => (
              <tr key={b.minAge}>
                <Td hl={hit(b.minAge, b.maxAge)}>
                  {b.minAge === 15 ? "18〜19" : b.minAge}〜{b.maxAge === 95 ? "95" : b.maxAge}歳
                </Td>
                {sexes.map((s) => (
                  <Td key={s} hl={hit(b.minAge, b.maxAge)}>
                    {b[s].p25.toFixed(2)}／{b[s].p50.toFixed(2)}／{b[s].p75.toFixed(2)}
                  </Td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        <p className="text-zinc-500">押田 2025（日本人・タニタ MC-780A-N）。18〜19歳は論文の15〜19歳の値</p>
      </div>

      <div>
        <h4 className="font-bold">骨格筋率（%、オムロンの値）</h4>
        <p>
          男性 {SKELETAL_MUSCLE_PCT.male.low}〜{SKELETAL_MUSCLE_PCT.male.high}未満 ／ 女性 {SKELETAL_MUSCLE_PCT.female.low}〜
          {SKELETAL_MUSCLE_PCT.female.high}未満 が標準（年代の区別なし、18〜80歳）
        </p>
      </div>

      <div>
        <h4 className="font-bold">筋肉量（kg）</h4>
        <p>公開された数字の基準がないため、判定しません（体組成計の判定を記録したときだけ、それを表示します）。</p>
      </div>
    </div>
  );
}

export function SourceList() {
  return (
    <div className="space-y-3 text-xs">
      <ul className="space-y-2">
        {(Object.keys(SOURCES) as SourceId[]).map((id) => (
          <li key={id}>
            <p className="font-bold">
              {SOURCES[id].url ? (
                <a href={SOURCES[id].url} target="_blank" rel="noreferrer" className="text-emerald-700 underline dark:text-emerald-400">
                  {SOURCES[id].title}
                </a>
              ) : (
                SOURCES[id].title
              )}
            </p>
            <p className="text-zinc-600 dark:text-zinc-300">{SOURCES[id].detail}</p>
          </li>
        ))}
      </ul>
      <p className="text-zinc-600 dark:text-zinc-300">
        年齢は生年月から出すので、誕生月の1日に1つ上がります（誕生日ちょうどの年齢と、1か月ほどずれることがあります）。
        判定は四捨五入して表示している値で行います。基準の版：{STANDARDS_VERSION}
      </p>
    </div>
  );
}
