"use client";
// 「動きを見る」：アニメーション・やり方・動画へのリンク。提案・登録したメニュー・記録の3画面で同じものを使う。
// 登録のない種目では何も出さない。アニメーションと文は通信しない。YouTube は、ボタンを押したときだけ開く。
import { useEffect, useId, useState, useRef } from "react";
import { VIEW, type Frame, type Shape, type Tone } from "@/lib/guides/figure";
import { guideFor, poseAt, type Guide } from "@/lib/guides/guides";
import { MOTIONS, type Motion } from "@/lib/guides/motions";
import { MAP, MUSCLES, bodyMap } from "@/lib/guides/muscles";
import { videoUrl } from "@/lib/guides/videos";

const COLOR: Record<Tone, string> = {
  body: "#8fa1b8",
  edge: "#e8edf4",
  far: "#64748b",
  hair: "#334155",
  shoe: "#475569",
  primary: "#ef4444",
  secondary: "#fbbf24",
  metal: "#1e293b",
  pad: "#7c3aed",
  plate: "#94a3b8",
  cable: "#475569",
  floor: "#cbd5e1",
};
const SUB = "text-[13px] leading-5 text-zinc-600 dark:text-zinc-300";
const btn = (on: boolean) =>
  `min-h-11 rounded-lg border-2 px-2 text-sm font-bold ${on ? "border-emerald-600 bg-emerald-600 text-white" : "border-zinc-300 bg-white text-zinc-800 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-100"}`;
const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

export function ExerciseGuide({ exerciseId, name }: { exerciseId: string; name: string }) {
  const [open, setOpen] = useState(false);
  const panel = useId();
  const top = useRef<HTMLDivElement>(null);
  const guide = guideFor(exerciseId);
  if (!guide) return null;
  return (
    <div ref={top} className="mt-1 scroll-mt-4">
      <button type="button" aria-expanded={open} aria-controls={panel} onClick={() => setOpen((v) => !v)} className="inline-flex min-h-11 items-center rounded-lg border-2 border-emerald-600 px-3 text-sm font-bold text-emerald-800 dark:text-emerald-300">
        {open ? "▲ 動きを閉じる" : "▶ 動きを見る"}
      </button>
      <div id={panel}>
        {open && (
          <>
            <Panel guide={guide} name={name} />
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                top.current?.scrollIntoView({ block: "start" }); // 下で閉じても、元のボタンの場所に戻る
                top.current?.querySelector("button")?.focus({ preventScroll: true });
              }}
              className={`mt-3 w-full ${btn(false)}`}
            >
              ▲ 説明を閉じる
            </button>
          </>
        )}
      </div>
    </div>
  );
}

function Panel({ guide, name }: { guide: Guide; name: string }) {
  return (
    <div className="mt-2 space-y-3 text-sm text-zinc-800 dark:text-zinc-100">
      <Player guide={guide} name={name} />
      <Muscles guide={guide} name={name} />
      <div>
        <p className="font-bold">やり方</p>
        <ol className="mt-1 list-decimal space-y-1 pl-5 leading-6">
          {guide.steps.map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ol>
      </div>
      <div className="rounded-xl bg-red-50 p-3 text-red-950 dark:bg-red-950 dark:text-red-50">
        <p className="font-bold">よくあるNGフォーム</p>
        <ul className="mt-1 space-y-2 leading-6">
          {guide.ng.map((n) => (
            <li key={n.bad}>
              <p className="font-bold">✕ {n.bad}</p>
              <p>
                <span className="font-bold">→ 直し方：</span>
                {n.fix}
              </p>
              {n.by.length === 0 && <General />}
            </li>
          ))}
        </ul>
      </div>
      <div className="rounded-xl bg-amber-50 p-3 text-amber-900 dark:bg-amber-950 dark:text-amber-100">
        <p className="font-bold">⚠ 気をつけること</p>
        <ul className="mt-1 list-disc space-y-1 pl-5 leading-6">
          {guide.cautions.map((s) => (
            <li key={s.text}>
              {s.text}
              {s.by.length === 0 && <General />}
            </li>
          ))}
        </ul>
      </div>
      {guide.videos.length > 0 && (
        <div className="space-y-2">
          <p className="font-bold">おすすめの動画</p>
          {guide.videos.map((v) => (
            <div key={v.youtubeId} className="rounded-xl border border-zinc-300 p-3 dark:border-zinc-600">
              <p className="font-bold break-words">{v.title}</p>
              <p className={SUB}>
                {v.channel}・{clock(v.seconds)}
                {v.startSec > 0 && `（${clock(v.startSec)} から始まります）`}
              </p>
              <p className={SUB}>{v.point}</p>
              <a href={videoUrl(v)} target="_blank" rel="noopener noreferrer" className="mt-2 flex min-h-11 items-center justify-center rounded-lg bg-red-600 px-3 font-bold text-white hover:bg-red-700">
                YouTubeで詳しく見る ↗
              </a>
            </div>
          ))}
          <p className={SUB}>押すとYouTubeが開きます（通信量がかかります）。動画は、題名・説明文・場面の画像で選びました。音声と細かい動きは確認していません。</p>
        </div>
      )}
      <p className={SUB}>動きは目安です。体つきや機械によって、形は少し変わります。痛みがあるときはやめてください。</p>
      <details>
        <summary className={`inline-flex min-h-11 cursor-pointer items-center font-bold ${SUB}`}>▼ 参考にした資料と、確認できていないこと</summary>
        {guide.unchecked && (
          <div className={`mb-2 ${SUB}`}>
            <p className="font-bold">確認できていないこと・資料で違うこと</p>
            <ul className="list-disc space-y-1 pl-5">
              {guide.unchecked.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ul>
          </div>
        )}
        <p className={`font-bold ${SUB}`}>参考にした資料（本文を読んだもの）</p>
        <ul className={`space-y-1 ${SUB}`}>
          {guide.sources.map((s) => (
            <li key={s.url}>
              {s.publisher}：
              <a href={s.url} target="_blank" rel="noopener noreferrer" className="underline">
                {s.title}
              </a>
            </li>
          ))}
        </ul>
      </details>
    </div>
  );
}

/** 資料で裏づけが取れていない注意に付ける印 */
function General() {
  return <span className="block text-[13px] leading-5 opacity-80">※一般的な注意（資料では未確認）</span>;
}

function Muscles({ guide, name }: { guide: Guide; name: string }) {
  const groups = [
    { label: "主働筋（主に使う筋肉）", color: COLOR.primary, keys: guide.primary },
    { label: "補助筋（一緒に使う筋肉）", color: COLOR.secondary, keys: guide.secondary },
  ];
  return (
    <div className="grid grid-cols-[1fr_9.5rem] items-center gap-2">
      <div className="space-y-2">
        {groups.filter((g) => g.keys.length > 0).map((g) => (
          <div key={g.label}>
            <p className="flex items-center gap-2 font-bold">
              <span aria-hidden className="size-4 shrink-0 rounded border border-zinc-500" style={{ background: g.color }} />
              {g.label}
            </p>
            <ul className="pl-6 leading-6">
              {g.keys.map((k) => (
                <li key={k}>{guide.names?.[k] ?? MUSCLES[k]}</li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="grid grid-cols-2 rounded-xl border border-zinc-200 bg-slate-50 pb-1 text-center text-[13px] font-bold text-slate-700">
        {(["front", "back"] as const).map((side) => (
          <div key={side}>
            <svg viewBox={`22 14 ${MAP.w - 44} ${MAP.h - 14}`} role="img" aria-label={`${name}で使う筋肉（${side === "front" ? "前" : "後ろ"}）`} data-guide-map className="block h-auto w-full">
              <Shapes shapes={bodyMap(side, guide.primary, guide.secondary)} />
            </svg>
            {side === "front" ? "前" : "後ろ"}
          </div>
        ))}
      </div>
    </div>
  );
}

function Player({ guide, name }: { guide: Guide; name: string }) {
  const views: Motion["views"] = MOTIONS[guide.motion].views;
  const [view, setView] = useState(0);
  // 端末で「動きを減らす」にしている人には、止めたまま出す（押すまで画面側でしか作られないので window を読んでよい）
  const [playing, setPlaying] = useState(() => !window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const [speed, setSpeed] = useState<0.5 | 1>(1);
  const [time, setTime] = useState(0);
  const [still, setStill] = useState<0 | 1 | null>(null); // 開始・終了の姿勢で止めているとき

  useEffect(() => {
    if (!playing) return;
    let last: number | null = null;
    let id = requestAnimationFrame(function step(now) {
      const passed = last === null ? 0 : Math.min(now - last, 100);
      last = now;
      setTime((v) => v + (passed / 1000) * speed);
      id = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(id);
  }, [playing, speed]);

  const pose = still === null ? poseAt(guide, time) : { t: still, say: still === 0 ? `開始姿勢：${guide.startLabel}` : `終了姿勢：${guide.endLabel}` };
  const stop = (at: 0 | 1) => {
    setPlaying(false);
    setStill(at);
    setTime(at === 0 ? 0 : guide.go.sec);
  };
  return (
    <div className="space-y-2">
      {views.length > 1 && (
        <div className="grid grid-cols-2 gap-2">
          {views.map((v, i) => (
            <button key={v.label} type="button" aria-pressed={view === i} onClick={() => setView(i)} className={btn(view === i)}>
              {v.label}
            </button>
          ))}
        </div>
      )}
      <div className="overflow-hidden rounded-xl border border-zinc-200 bg-slate-50">
        <p className="bg-slate-800 px-3 py-1.5 text-center text-base font-bold text-white" data-guide-say>
          {pose.say}
        </p>
        <Drawing frame={views[view].frame(pose.t)} label={`${name}の動き（${views[view].label}）`} />
      </div>
      <div className="grid grid-cols-[1.6fr_1fr_1fr] gap-2">
        <button
          type="button"
          onClick={() => {
            setStill(null);
            setPlaying((v) => !v);
          }}
          className="min-h-11 rounded-lg bg-emerald-600 px-2 text-sm font-bold text-white"
        >
          {playing ? "⏸ 一時停止" : "▶ 再生"}
        </button>
        {([0.5, 1] as const).map((s) => (
          <button key={s} type="button" aria-pressed={speed === s} onClick={() => setSpeed(s)} className={btn(speed === s)}>
            {s}倍速
          </button>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-2">
        <button type="button" aria-pressed={still === 0} onClick={() => stop(0)} className={btn(still === 0)}>
          開始姿勢で止める
        </button>
        <button type="button" aria-pressed={still === 1} onClick={() => stop(1)} className={btn(still === 1)}>
          終了姿勢で止める
        </button>
      </div>
    </div>
  );
}

function Drawing({ frame, label }: { frame: Frame; label: string }) {
  const s = frame.scale ?? 1;
  return (
    <svg viewBox={`0 0 ${VIEW.w} ${VIEW.h}`} role="img" aria-label={label} data-guide-move className="block h-auto w-full">
      <g transform={s === 1 ? undefined : `translate(${(VIEW.w / 2) * (1 - s)} ${VIEW.floor * (1 - s)}) scale(${s})`}>
        <Shapes shapes={frame.shapes} />
      </g>
    </svg>
  );
}

function Shapes({ shapes }: { shapes: Shape[] }) {
  return shapes.map((s, i) => {
    const c = COLOR[s.tone];
    if (s.k === "path") return <path key={i} d={s.d} fill={c} stroke={s.tone === "edge" ? c : undefined} strokeWidth={4} />;
    if (s.k === "line") return <line key={i} x1={s.a.x} y1={s.a.y} x2={s.b.x} y2={s.b.y} stroke={c} strokeWidth={s.w} strokeLinecap="round" />;
    // 大きなおもりは、体が見えるように透かす
    if (s.r > 20) return <circle key={i} cx={s.x} cy={s.y} r={s.r} fill={c} fillOpacity={0.35} stroke={COLOR.metal} strokeWidth={4} />;
    return <circle key={i} cx={s.x} cy={s.y} r={s.r} fill={c} />;
  });
}
