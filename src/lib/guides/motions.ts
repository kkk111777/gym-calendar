// 種目ごとの動き。t＝0 が開始姿勢、1 が終了姿勢。途中の姿勢も同じ計算で出る
import { MORE } from "./motions-more.ts";
import { LOWER } from "./motions-lower.ts";
import { UPPER } from "./motions-upper.ts";
import { LEN, VIEW, along, arm, back, blob, box, circle, dumbbellEnd, floor, head, leg, line, mix, mixPt, move, muscle, pt, standing, torso, type Frame, type Pt, type Shape } from "./figure.ts";

export type Motion = { views: { label: string; frame: (t: number) => Frame }[] };

const ANKLE_Y = VIEW.floor - 11;

const farLeg = (b: { ankle: Pt; knee: Pt; hip: Pt }) => leg(back(b.ankle), back(b.knee), back(b.hip), "far");

function gobletSquat(t: number): Frame {
  const lean = mix(2, 26, t);
  const b = standing(pt(138, ANKLE_Y), { shank: mix(3, 31, t), thigh: mix(-3, -84, t), torso: lean });
  // ダンベルは、胸の前でたてに持つ（体幹と一緒に動き、ほぼまっすぐのまま）
  const chest = move(b.hip, lean, LEN.torso * 0.86);
  const c = move(chest, lean + 90, 28);
  const tilt = lean * 0.35;
  const top = move(c, tilt, 13);
  const bottom = move(c, tilt, -15);
  const grip = move(top, tilt, -6);
  const near = arm(b.shoulder, pt(grip.x - 2, grip.y), "body");
  const far = arm(back(b.shoulder), pt(grip.x + 5, grip.y - 1), "far");
  const plate = (p: Pt): Shape => ({ k: "path", tone: "metal", d: along(move(p, tilt, -6), move(p, tilt, 6), [[0, 10], [0.12, 13], [0.88, 13], [1, 10], [1, -10], [0.88, -13], [0.12, -13], [0, -10]]) });
  return {
    bones: { shank: [b.ankle, b.knee], thigh: [b.knee, b.hip], torso: [b.hip, b.shoulder], upperArm: [b.shoulder, near.elbow], forearm: [near.elbow, near.hand] },
    shapes: [
      floor(),
      ...farLeg(b),
      ...far.shapes,
      ...head(b.shoulder, lean * 0.45),
      torso(b.hip, b.shoulder),
      muscle(b.hip, b.shoulder, "abs", "secondary"),
      ...leg(b.ankle, b.knee, b.hip, "body"),
      muscle(b.knee, b.hip, "hams", "secondary"),
      muscle(b.knee, b.hip, "quads", "primary"),
      muscle(b.hip, b.shoulder, "glutes", "primary"),
      line(top, bottom, 7, "plate"),
      plate(top),
      plate(bottom),
      ...near.shapes,
    ],
  };
}

function romanianDeadlift(t: number, dumbbells = false): Frame {
  const lean = mix(2, 76, t);
  const b = standing(pt(140, ANKLE_Y), { shank: mix(4, 0, t), thigh: mix(-4, -27, t), torso: lean });
  // バーは脚のすぐ前を通る。腕は伸ばしたまま
  const reach = LEN.upperArm + LEN.forearm - 0.01;
  const front = (y: number) => {
    const [p, q] = y < b.knee.y ? [b.hip, b.knee] : [b.knee, b.ankle];
    return mix(p.x, q.x, Math.min(1, Math.max(0, (y - p.y) / (q.y - p.y)))) + 19;
  };
  let bar = pt(b.shoulder.x, b.shoulder.y + reach);
  for (let i = 0; i < 6; i++) {
    const dx = front(bar.y) - b.shoulder.x;
    bar = pt(b.shoulder.x + dx, b.shoulder.y + Math.sqrt(Math.max(1, reach * reach - dx * dx)));
  }
  const near = arm(b.shoulder, bar, "body");
  const far = arm(back(b.shoulder), pt(bar.x + 5, bar.y - 2), "far");
  return {
    bones: { shank: [b.ankle, b.knee], thigh: [b.knee, b.hip], torso: [b.hip, b.shoulder], upperArm: [b.shoulder, near.elbow], forearm: [near.elbow, near.hand] },
    shapes: [
      floor(),
      ...farLeg(b),
      ...far.shapes,
      ...head(b.shoulder, lean * 0.86),
      torso(b.hip, b.shoulder),
      muscle(b.hip, b.shoulder, "erectors", "secondary"),
      ...leg(b.ankle, b.knee, b.hip, "body"),
      muscle(b.knee, b.hip, "hams", "primary"),
      muscle(b.hip, b.shoulder, "glutes", "primary"),
      ...(dumbbells ? dumbbellEnd(near.hand) : [circle(bar, 27, "plate")]),
      ...near.shapes,
      circle(bar, 5, "metal"),
    ],
  };
}

const TRAVEL = 74; // バーが下がる距離＝おもりが上がる距離

function latPulldownSide(t: number): Frame {
  const hip = pt(120, 205);
  const knee = pt(hip.x + LEN.thigh, 205);
  const ankle = pt(knee.x + 2, knee.y + LEN.shank);
  const lean = mix(-4, -14, t);
  const shoulder = move(hip, lean, LEN.torso);
  const hand = mixPt(pt(137, 69), pt(128, 69 + TRAVEL), t);
  const near = arm(shoulder, hand, "body", 0.94, { mid: "secondary" });
  const far = arm(back(shoulder), pt(hand.x + 5, hand.y - 2), "far", 0.94);
  const lift = TRAVEL * t;
  const pulley = pt(132, 22);
  return {
    bones: { shank: [ankle, knee], thigh: [knee, hip], torso: [hip, shoulder], upperArm: [shoulder, near.elbow], forearm: [near.elbow, near.hand] },
    shapes: [
      floor(),
      // 機械：柱・上のはり・おもり・いす・ももを押さえるパッド
      box(236, 14, 8, VIEW.floor - 14, "metal"),
      box(290, 14, 8, VIEW.floor - 14, "metal"),
      box(122, 10, 176, 8, "metal"),
      line(pt(267, 18), pt(267, 196 - lift), 2, "cable"),
      ...[0, 1, 2].map((i) => box(248, 196 - lift + i * 11, 38, 9, "metal")),
      ...[3, 4, 5].map((i) => box(248, 196 + i * 11, 38, 9, "plate")),
      circle(pt(267, 20), 7, "plate"),
      line(pulley, near.hand, 2, "cable"),
      circle(pulley, 8, "plate"),
      line(pt(166, 178), pt(238, 178), 6, "metal"),
      line(pt(112, 226), pt(112, VIEW.floor), 9, "metal"),
      ...leg(back(ankle), back(knee), back(hip), "far"),
      ...far.shapes,
      box(86, 221, 62, 9, "pad"),
      ...head(shoulder, lean * 0.4),
      torso(hip, shoulder),
      muscle(hip, shoulder, "lats", "primary"),
      ...leg(ankle, knee, hip, "body"),
      circle(pt(166, 179), 10, "pad"),
      ...near.shapes,
      circle(near.hand, 4, "metal"),
    ],
  };
}

function latPulldownBack(t: number): Frame {
  const cx = 160;
  const sy = mix(129, 137, t); // 引くときは、先に肩が下がる
  const barY = mix(60, 142, t);
  const side = (k: 1 | -1) => {
    const shoulder = pt(cx + 29 * k, sy);
    const a = arm(shoulder, pt(cx + 60 * k, barY), "body");
    return { shoulder, ...a };
  };
  const [L, R] = [side(-1), side(1)];
  const both = (ps: number[][]) => blob([...ps.map(([x, y]) => pt(cx + x, y)), ...ps.slice().reverse().filter(([x]) => x !== 0).map(([x, y]) => pt(cx - x, y))]);
  const wing = (k: 1 | -1): Shape => ({ k: "path", tone: "primary", muscle: "lats", d: blob([[27, sy + 13], [27, sy + 28], [19, sy + 49], [7, 198], [4, 180], [9, sy + 30], [17, sy + 17]].map(([x, y]) => pt(cx + x * k, y))) });
  return {
    bones: { upperArmR: [R.shoulder, R.elbow], forearmR: [R.elbow, R.hand], upperArmL: [L.shoulder, L.elbow], forearmL: [L.elbow, L.hand] },
    shapes: [
      floor(),
      box(cx - 5, 18, 10, VIEW.floor - 18, "plate"),
      box(cx - 34, 10, 68, 8, "metal"),
      line(pt(cx, 20), pt(cx, barY), 2, "cable"),
      circle(pt(cx, 22), 8, "metal"),
      line(pt(cx - 48, 189), pt(cx + 48, 189), 13, "pad"),
      line(pt(cx - 56, barY), pt(cx + 56, barY), 5, "metal"),
      line(pt(cx - 55, barY), pt(cx - 78, barY + 9), 5, "metal"),
      line(pt(cx + 55, barY), pt(cx + 78, barY + 9), 5, "metal"),
      ...([-1, 1] as const).flatMap((k): Shape[] => [
        { k: "path", tone: "body", d: along(pt(cx + 33 * k, 262), pt(cx + 28 * k, 208), [[0, 5], [0.35, 7], [0.7, 10], [1, 9], [1, -9], [0.7, -10], [0.35, -7], [0, -5]]) },
        { k: "path", tone: "shoe", d: blob([[-8, 0], [-9, 10], [9, 10], [8, 0], [0, -4]].map(([x, y]) => pt(cx + 34 * k + x, 261 + y))) },
      ]),
      line(pt(cx, 226), pt(cx, VIEW.floor), 10, "metal"),
      { k: "path", tone: "body", d: both([[0, sy - 14], [9, sy - 11], [26, sy - 7], [33, sy + 3], [29, sy + 22], [22, sy + 46], [21, 188], [27, 206], [25, 219], [0, 221]]) },
      wing(-1),
      wing(1),
      { k: "path", tone: "secondary", muscle: "midback", d: both([[0, sy - 2], [12, sy + 8], [6, sy + 24], [0, sy + 42]]) },
      box(cx - 34, 217, 68, 11, "pad"),
      { k: "path", tone: "body", d: both([[0, sy - 34], [8, sy - 30], [8, sy - 18], [15, sy - 8], [0, sy - 4]]) },
      { k: "path", tone: "hair", d: both([[0, sy - 57], [10, sy - 53], [14, sy - 41], [12, sy - 28], [6, sy - 22], [0, sy - 21]]) },
      ...L.shapes,
      ...R.shapes,
    ],
  };
}

export const MOTIONS = {
  ...UPPER,
  ...LOWER,
  ...MORE,
  gobletSquat: { views: [{ label: "横から", frame: gobletSquat }] },
  romanianDeadlift: { views: [{ label: "横から", frame: (t: number) => romanianDeadlift(t) }] },
  dumbbellRomanianDeadlift: { views: [{ label: "横から", frame: (t: number) => romanianDeadlift(t, true) }] },
  latPulldown: { views: [{ label: "横から", frame: latPulldownSide }, { label: "後ろから", frame: latPulldownBack }] },
} satisfies Record<string, Motion>;
export type MotionKey = keyof typeof MOTIONS;
