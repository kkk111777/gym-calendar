// 動きのアニメーションの「体」と「器具」の形を作る計算。通信はしない。画面には触らない（描くのは app/guide/exercise-guide.tsx）
//
// 骨の長さを固定して関節の角度だけを動かすので、途中でも体が伸び縮みしない。
// 座標：右が前、下が＋。角度：0＝真上、＋＝前（右）に倒れる
export type Pt = { x: number; y: number };
export type Tone = "body" | "edge" | "far" | "hair" | "shoe" | "primary" | "secondary" | "metal" | "pad" | "plate" | "cable" | "floor";
export type Shape =
  | { k: "path"; d: string; tone: Tone }
  | { k: "circle"; x: number; y: number; r: number; tone: Tone }
  | { k: "line"; a: Pt; b: Pt; w: number; tone: Tone };
/** 体の部分の座標（骨の長さが変わらないことをテストで確かめるため） */
export type Bones = Record<string, [Pt, Pt]>;
export type Frame = { shapes: Shape[]; bones: Bones };

export const VIEW = { w: 320, h: 285, floor: 272 };
export const LEN = { shank: 56, thigh: 58, torso: 68, upperArm: 40, forearm: 36 };

const RAD = Math.PI / 180;
export const pt = (x: number, y: number): Pt => ({ x, y });
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const mixPt = (a: Pt, b: Pt, t: number): Pt => pt(mix(a.x, b.x, t), mix(a.y, b.y, t));
export const move = (p: Pt, deg: number, len: number): Pt => pt(p.x + Math.sin(deg * RAD) * len, p.y - Math.cos(deg * RAD) * len);
const n1 = (v: number) => Math.round(v * 10) / 10;

/** 点をなめらかにつないだ、閉じた形 */
export function blob(ps: Pt[]): string {
  const n = ps.length;
  const at = (i: number) => ps[(i + n) % n];
  let d = `M${n1(ps[0].x)} ${n1(ps[0].y)}`;
  for (let i = 0; i < n; i++) {
    const [p0, p1, p2, p3] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    d += `C${n1(p1.x + (p2.x - p0.x) / 6)} ${n1(p1.y + (p2.y - p0.y) / 6)} ${n1(p2.x - (p3.x - p1.x) / 6)} ${n1(p2.y - (p3.y - p1.y) / 6)} ${n1(p2.x)} ${n1(p2.y)}`;
  }
  return d + "Z";
}

/** 骨 a→b に沿った形。[骨の上の位置 0〜1, 骨からの離れ（＋が前）] */
export function along(a: Pt, b: Pt, ps: [number, number][]): string {
  const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  const u = pt((b.x - a.x) / len, (b.y - a.y) / len);
  return blob(ps.map(([s, w]) => pt(a.x + u.x * s * len - u.y * w, a.y + u.y * s * len + u.x * w)));
}

/** 2本の骨（上腕・前腕）の曲がる所。lower＝下に出る方を選ぶ */
export function elbow(shoulder: Pt, hand: Pt, l1: number, l2: number): { elbow: Pt; hand: Pt } {
  const dx = hand.x - shoulder.x;
  const dy = hand.y - shoulder.y;
  const raw = Math.hypot(dx, dy) || 0.001;
  const d = Math.min(Math.max(raw, Math.abs(l1 - l2) + 0.5), l1 + l2 - 0.01);
  const [ux, uy] = [dx / raw, dy / raw];
  const h = pt(shoulder.x + ux * d, shoulder.y + uy * d);
  const s = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
  const q = Math.sqrt(Math.max(0, l1 * l1 - s * s));
  const c = [1, -1].map((k) => pt(shoulder.x + ux * s - uy * q * k, shoulder.y + uy * s + ux * q * k));
  return { elbow: c[0].y >= c[1].y ? c[0] : c[1], hand: h };
}

const SHANK: [number, number][] = [[-0.04, 4], [0.45, 6], [0.9, 9], [1.05, 5], [1.02, -7], [0.72, -13], [0.4, -9], [-0.04, -5]];
const THIGH: [number, number][] = [[-0.08, 5], [0.08, 10], [0.4, 14], [0.8, 15], [1.08, 10], [1.1, -9], [0.8, -16], [0.4, -12], [0.02, -9]];
const TORSO: [number, number][] = [[-0.14, 6], [0.05, 14], [0.3, 13], [0.55, 15], [0.78, 18], [0.98, 11], [1.12, 1], [1.02, -10], [0.75, -16], [0.4, -11], [0.15, -17], [-0.05, -20], [-0.18, -11]];
export const MUSCLE: Record<string, [number, number][]> = {
  quads: [[0.12, 9], [0.42, 13], [0.8, 13.5], [0.97, 9], [0.78, 2], [0.35, 1]],
  hams: [[0.08, -8], [0.4, -11], [0.78, -15], [0.92, -10], [0.72, -3], [0.3, -3]],
  glutes: [[-0.16, -11], [-0.04, -19], [0.12, -17], [0.2, -8], [0.04, -2], [-0.14, -3]],
  erectors: [[0.2, -13], [0.4, -10.5], [0.62, -13.5], [0.9, -12], [0.84, -7], [0.5, -5], [0.24, -7]],
  lats: [[0.22, -10], [0.5, -13], [0.78, -15], [0.93, -7], [0.8, 4], [0.5, -1]],
  core: [[0.06, 13], [0.3, 12.5], [0.54, 14], [0.56, 7], [0.3, 5], [0.08, 6]],
};

const shape = (d: string, tone: Tone): Shape => ({ k: "path", d, tone });
export const circle = (p: Pt, r: number, tone: Tone): Shape => ({ k: "circle", x: n1(p.x), y: n1(p.y), r, tone });
export const line = (a: Pt, b: Pt, w: number, tone: Tone): Shape => ({ k: "line", a: pt(n1(a.x), n1(a.y)), b: pt(n1(b.x), n1(b.y)), w, tone });
export const muscle = (a: Pt, b: Pt, name: keyof typeof MUSCLE, tone: "primary" | "secondary"): Shape => shape(along(a, b, MUSCLE[name]), tone);
export const box = (x: number, y: number, w: number, h: number, tone: Tone): Shape => shape(`M${n1(x)} ${n1(y)}h${w}v${h}h${-w}Z`, tone);

export const floor = (): Shape => line(pt(14, VIEW.floor + 1), pt(306, VIEW.floor + 1), 2, "floor");

/** 横から見た脚（足首→ひざ→腰） */
export function leg(ankle: Pt, knee: Pt, hip: Pt, tone: Tone): Shape[] {
  const f = ([x, y]: number[]) => pt(ankle.x + x, ankle.y + y);
  return [
    shape(along(ankle, knee, SHANK), tone),
    shape(along(knee, hip, THIGH), tone),
    circle(knee, 9, tone),
    shape(blob([[-9, 10], [-10, 2], [-5, -5], [5, -4], [14, 2], [25, 5], [27, 10], [9, 11]].map(f)), tone === "far" ? "far" : "shoe"),
  ];
}

export const torso = (hip: Pt, shoulder: Pt): Shape => shape(along(hip, shoulder, TORSO), "body");

/** 横顔の頭と首。deg＝頭の傾き */
export function head(shoulder: Pt, deg: number): Shape[] {
  const c = move(shoulder, deg, 35);
  const cs = Math.cos(deg * RAD);
  const sn = Math.sin(deg * RAD);
  const f = ([fw, up]: number[]) => pt(c.x + fw * cs + up * sn, c.y + fw * sn - up * cs);
  return [
    shape(along(move(shoulder, deg, -2), move(shoulder, deg, 27), [[0, 9], [0.5, 6], [1, 7], [1, -8], [0.5, -7], [0, -10]]), "body"),
    shape(blob([[-12, 4], [-10, 14], [0, 18], [9, 15], [12, 7], [13, 2], [16, -2], [13, -4], [13, -8], [9, -14], [2, -12], [-6, -11], [-11, -5]].map(f)), "body"),
    shape(blob([[-13, -5], [-15, 5], [-10, 17], [1, 21], [10, 17], [12, 10], [4, 11], [-3, 6], [-5, -3], [-9, -8]].map(f)), "hair"),
  ];
}

/** 腕（肩→ひじ→手）。k＝見えている長さの割合（手前や奥に向くと短く見える） */
export function arm(shoulder: Pt, target: Pt, tone: Tone, k = 1, biceps?: "secondary"): { shapes: Shape[]; elbow: Pt; hand: Pt } {
  const r = elbow(shoulder, target, LEN.upperArm * k, LEN.forearm * k);
  const shapes: Shape[] = [
    shape(along(shoulder, r.elbow, [[-0.18, 6], [0.15, 10], [0.55, 9], [1, 6], [1.12, 0], [1, -6], [0.55, -8], [0.15, -10], [-0.18, -6]]), tone),
    shape(along(r.elbow, r.hand, [[-0.12, 4], [0.25, 7.5], [0.7, 5], [1, 4], [1, -4], [0.7, -5], [0.25, -7.5], [-0.12, -4]]), tone),
    circle(r.hand, 6, tone),
  ];
  // 手前の腕は、体と重なっても分かるように、下にふちどりを敷く
  if (tone === "body") shapes.unshift(...shapes.slice(0, 2).map((s): Shape => ({ ...s, tone: "edge" })));
  if (biceps) shapes.splice(shapes.length - 2, 0, shape(along(shoulder, r.elbow, [[0.25, 5], [0.55, 6], [0.85, 3], [0.85, -3], [0.55, -5], [0.25, -4]]), biceps));
  return { shapes, elbow: r.elbow, hand: r.hand };
}

/** 奥の手足を少しずらして、奥行きを出す */
export const back = (p: Pt): Pt => pt(p.x + 6, p.y - 3);
