"use client";
// 「動きを見る」：アニメーション・やり方・動画へのリンク。提案・登録したメニュー・記録の3画面で同じものを使う。
// 登録のない種目では何も出さない。アニメーションと文は通信しない。YouTube は、ボタンを押したときだけ開く。
import { useEffect, useId, useState } from "react";
import { VIEW, type Frame, type Tone } from "@/lib/guides/figure";
import { guideFor, poseAt, type Guide } from "@/lib/guides/guides";
import { MOTIONS, type Motion } from "@/lib/guides/motions";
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
const SUB = "text-xs leading-5 text-zinc-600 dark:text-zinc-300";
const btn = (on: boolean) =>
  `min-h-11 rounded-lg border-2 px-2 text-sm font-bold ${on ? "border-emerald-600 bg-emerald-600 text-white" : "border-zinc-300 bg-white text-zinc-800 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-100"}`;
const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

export function ExerciseGuide({ exerciseId, name }: { exerciseId: string; name: string }) {
  const [open, setOpen] = useState(false);
  const panel = useId();
  const guide = guideFor(exerciseId);
  if (!guide) return null;
  return (
    <div className="mt-1">
      <button type="button" aria-expanded={open} aria-controls={panel} onClick={() => setOpen((v) => !v)} className="inline-flex min-h-11 items-center rounded-lg border-2 border-emerald-600 px-3 text-sm font-bold text-emerald-800 dark:text-emerald-300">
        {open ? "▲ 動きを閉じる" : "▶ 動きを見る"}
      </button>
      <div id={panel}>{open && <Panel guide={guide} name={name} />}</div>
    </div>
  );
}

function Panel({ guide, name }: { guide: Guide; name: string }) {
  return (
    <div className="mt-2 space-y-3 text-sm text-zinc-800 dark:text-zinc-100">
      <Player guide={guide} name={name} />
      <div className="space-y-1">
        <Muscles color={COLOR.primary} label="主に使う筋肉" names={guide.primary} />
        <Muscles color={COLOR.secondary} label="一緒に使う筋肉" names={guide.secondary} />
      </div>
      <div>
        <p className="font-bold">やり方</p>
        <ol className="mt-1 list-decimal space-y-1 pl-5 leading-6">
          {guide.steps.map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ol>
      </div>
      <div className="rounded-xl bg-amber-50 p-3 text-amber-900 dark:bg-amber-950 dark:text-amber-100">
        <p className="font-bold">⚠ 気をつけること</p>
        <ul className="mt-1 list-disc space-y-1 pl-5 leading-6">
          {guide.cautions.map((s) => (
            <li key={s}>{s}</li>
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
          <p className={SUB}>押すとYouTubeが開きます（通信量がかかります）。</p>
        </div>
      )}
      <p className={SUB}>動きは目安です。体つきや機械によって、形は少し変わります。痛みがあるときはやめてください。</p>
      <details>
        <summary className={`inline-flex min-h-11 cursor-pointer items-center font-bold ${SUB}`}>説明の参考にした資料（{guide.sources.length}件・英語）</summary>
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

function Muscles({ color, label, names }: { color: string; label: string; names: string[] }) {
  return (
    <p className="flex items-start gap-2">
      <span aria-hidden className="mt-1.5 size-3 shrink-0 rounded-full" style={{ background: color }} />
      <span>
        <span className="font-bold">{label}</span>：{names.join("、")}
      </span>
    </p>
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
  return (
    <svg viewBox={`0 0 ${VIEW.w} ${VIEW.h}`} role="img" aria-label={label} className="block h-auto w-full">
      {frame.shapes.map((s, i) => {
        const c = COLOR[s.tone];
        if (s.k === "path") return <path key={i} d={s.d} fill={c} stroke={s.tone === "edge" ? c : undefined} strokeWidth={4} />;
        if (s.k === "line") return <line key={i} x1={s.a.x} y1={s.a.y} x2={s.b.x} y2={s.b.y} stroke={c} strokeWidth={s.w} strokeLinecap="round" />;
        // 大きなおもりは、体が見えるように透かす
        if (s.r > 20) return <circle key={i} cx={s.x} cy={s.y} r={s.r} fill={c} fillOpacity={0.35} stroke={COLOR.metal} strokeWidth={4} />;
        return <circle key={i} cx={s.x} cy={s.y} r={s.r} fill={c} />;
      })}
    </svg>
  );
}
