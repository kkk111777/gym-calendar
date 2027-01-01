// 筋肉の名前と、「体の前・後ろの図」で色をつける場所。説明文・アニメーション・図が同じ筋肉の名前（キー）を使うので、食い違わない
import { LEN, along, blob, move, pt, type Pt, type Shape } from "./figure.ts";

export const MUSCLES = {
  chest: "胸（大胸筋）",
  frontDelt: "肩の前（三角筋の前部）",
  sideDelt: "肩の横（三角筋の中部）",
  rearDelt: "肩の後ろ（三角筋の後部）",
  biceps: "腕の前（上腕二頭筋など）",
  triceps: "腕の後ろ（上腕三頭筋）",
  forearms: "前腕",
  abs: "おなか（体幹）",
  traps: "首から肩（僧帽筋の上部）",
  midback: "肩甲骨のまわり（菱形筋・僧帽筋の中部）",
  lats: "背中の横（広背筋）",
  erectors: "背骨にそった筋肉（脊柱起立筋）",
  glutes: "お尻（大臀筋）",
  quads: "太ももの前（大腿四頭筋）",
  hams: "太ももの裏（ハムストリング）",
  calves: "ふくらはぎ",
  adductors: "内もも（内転筋）",
  abductors: "お尻の横（中臀筋など）",
} as const;
export type MuscleKey = keyof typeof MUSCLES;

const CX = 80;
const SY = 80; // 肩の高さ
type P = [number, number];
const at = (ps: P[], k: 1 | -1) => blob(ps.map(([x, y]) => pt(CX + x * k, SY + y)));
const whole = (ps: P[]) => blob([...ps.map(([x, y]) => pt(CX + x, SY + y)), ...ps.slice().reverse().filter(([x]) => x !== 0).map(([x, y]) => pt(CX - x, SY + y))]);

const armOf = (k: 1 | -1) => {
  const shoulder = pt(CX + 31 * k, SY + 1);
  const elbow = move(shoulder, 166 * k, LEN.upperArm);
  return { shoulder, elbow, hand: move(elbow, 170 * k, LEN.forearm) };
};
/** 腕の形。[骨の上の位置, 内側へ＋] */
const onArm = (k: 1 | -1, part: "upper" | "fore", ps: P[]) => {
  const a = armOf(k);
  const [p, q]: [Pt, Pt] = part === "upper" ? [a.shoulder, a.elbow] : [a.elbow, a.hand];
  return along(p, q, ps.map(([s, w]) => [s, w * k]));
};
const FOREARM: P[] = [[0.1, 4], [0.35, 6], [0.8, 3], [0.8, -3], [0.35, -6], [0.1, -5]];
const UPPER: P[] = [[0.34, 5], [0.6, 7], [0.92, 4], [0.92, -4], [0.6, -7], [0.34, -5]];
const DELT_IN: P[] = [[-0.14, 7], [0.1, 8], [0.36, 3], [0.3, 0], [0.05, -1], [-0.14, 1]];
const DELT_OUT: P[] = [[-0.14, 1], [0.05, -1], [0.3, 0], [0.42, -2], [0.3, -8], [0.05, -10], [-0.14, -6]];

const pair = (f: (k: 1 | -1) => string) => [f(-1), f(1)];
/** 図のどこに色をつけるか（front＝前から、back＝後ろから見た図） */
const ZONE: Record<MuscleKey, { front?: string[]; back?: string[] }> = {
  chest: { front: pair((k) => at([[2, 5], [14, 0], [24, 5], [24, 17], [13, 24], [2, 20]], k)) },
  frontDelt: { front: pair((k) => onArm(k, "upper", DELT_IN)) },
  sideDelt: { front: pair((k) => onArm(k, "upper", DELT_OUT)), back: pair((k) => onArm(k, "upper", DELT_OUT)) },
  rearDelt: { back: pair((k) => onArm(k, "upper", DELT_IN)) },
  biceps: { front: pair((k) => onArm(k, "upper", UPPER)) },
  triceps: { back: pair((k) => onArm(k, "upper", UPPER)) },
  forearms: { front: pair((k) => onArm(k, "fore", FOREARM)), back: pair((k) => onArm(k, "fore", FOREARM)) },
  abs: { front: [whole([[0, 28], [10, 29], [11, 48], [9, 66], [0, 74]])] },
  traps: { back: [whole([[0, -17], [7, -14], [23, -6], [11, 2], [0, 4]])] },
  midback: { back: [whole([[0, 6], [14, 8], [10, 23], [5, 34], [0, 38]])] },
  lats: { back: pair((k) => at([[26, 14], [26, 28], [19, 46], [9, 58], [7, 42], [11, 28], [18, 16]], k)) },
  erectors: { back: [whole([[0, 41], [5, 43], [7, 58], [5, 66], [0, 67]])] },
  glutes: { back: pair((k) => at([[2, 71], [13, 67], [24, 72], [24, 86], [11, 92], [2, 88]], k)) },
  quads: { front: pair((k) => at([[8, 90], [20, 82], [27, 98], [26, 118], [18, 125], [10, 112]], k)) },
  hams: { back: pair((k) => at([[8, 96], [24, 94], [26, 110], [22, 124], [14, 124], [9, 110]], k)) },
  adductors: { front: pair((k) => at([[3, 90], [9, 90], [13, 106], [12, 118], [7, 112]], k)) },
  abductors: { back: pair((k) => at([[13, 63], [22, 59], [28, 68], [26, 76], [18, 70]], k)) },
  calves: { back: pair((k) => at([[14, 134], [26, 133], [29, 148], [26, 163], [18, 163], [14, 148]], k)) },
};

const body = (d: string, tone: Shape["tone"] = "body"): Shape => ({ k: "path", d, tone });
const limb = (a: Pt, b: Pt, w: P, end: number): Shape => body(along(a, b, [[-0.05, w[0]], [0.4, w[1]], [0.8, w[1]], [1.05, end], [1.05, -end], [0.8, -w[1]], [0.4, -w[1]], [-0.05, -w[0]]]));

export const MAP = { w: 160, h: 285 };
/** 体の前・後ろの図。主働筋と補助筋に色をつける */
export function bodyMap(side: "front" | "back", primary: readonly MuscleKey[], secondary: readonly MuscleKey[]): Shape[] {
  const sides = [-1, 1] as const;
  const color = (keys: readonly MuscleKey[], tone: "primary" | "secondary") => keys.flatMap((m) => (ZONE[m][side] ?? []).map((d): Shape => ({ k: "path", d, tone, muscle: m })));
  return [
    ...sides.flatMap((k) => {
      const a = armOf(k);
      return [
        limb(pt(CX + 23 * k, 259), pt(CX + 20 * k, 206), [5, 9], 9),
        limb(pt(CX + 20 * k, 208), pt(CX + 13 * k, SY + 72), [9, 13], 13),
        body(blob([[-8, 0], [-10, 11], [10, 11], [8, 0], [0, -4]].map(([x, y]) => pt(CX + 24 * k + x, 261 + y))), "shoe"),
        limb(a.elbow, a.shoulder, [7, 9], 10),
        limb(a.hand, a.elbow, [5, 7], 7),
        { k: "circle", x: a.hand.x, y: a.hand.y, r: 7, tone: "body" } as Shape,
        { k: "circle", x: a.shoulder.x - k, y: a.shoulder.y + 1, r: 10, tone: "body" } as Shape,
      ];
    }),
    body(whole([[0, -14], [9, -11], [26, -7], [33, 3], [29, 22], [22, 44], [21, 56], [26, 72], [24, 84], [0, 88]])),
    body(whole([[0, -34], [8, -30], [8, -18], [15, -8], [0, -4]])),
    body(whole([[0, -57], [10, -53], [14, -41], [12, -28], [6, -22], [0, -21]]), side === "front" ? "body" : "hair"),
    ...(side === "front" ? [body(whole([[0, -59], [11, -55], [15, -43], [11, -44], [6, -48], [0, -48]]), "hair")] : []),
    ...color(secondary, "secondary"),
    ...color(primary, "primary"),
  ];
}
