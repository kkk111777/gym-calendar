// 胸・肩・背中・腕の種目の動き。t＝0 が開始姿勢、1 が終了姿勢（motions.ts から使う）
import { LEN, VIEW, along, arm, back, blob, box, circle, dumbbell, dumbbellEnd, floor, head, leg, line, mix, mixPt, move, muscle, off, pt, standing, torso, type Frame, type Pt, type Shape } from "./figure.ts";
import type { MuscleKey } from "./muscles.ts";

const ANKLE_Y = VIEW.floor - 11;
export type Body = { ankle: Pt; knee: Pt; hip: Pt; shoulder: Pt };
export const farLeg = (b: Body, foot = 0) => leg(back(b.ankle), back(b.knee), back(b.hip), "far", foot);
export const bones = (b: Body, a: { elbow: Pt; hand: Pt }): Frame["bones"] => ({ shank: [b.ankle, b.knee], thigh: [b.knee, b.hip], torso: [b.hip, b.shoulder], upperArm: [b.shoulder, a.elbow], forearm: [a.elbow, a.hand] });

/** 台にあおむけで押す種目。lean＝台の角度（-90 で平ら） */
export function press(t: number, lean: number, hip: Pt, from: Pt, to: Pt, tool: "barbell" | "dumbbell", stand: Shape[]): Frame {
  const shoulder = move(hip, lean, LEN.torso);
  const knee = move(hip, mix(110, 92, (lean + 90) / 40), LEN.thigh);
  const b = { ankle: move(knee, 180, LEN.shank), knee, hip, shoulder };
  const hand = mixPt(pt(shoulder.x + from.x, shoulder.y + from.y), pt(shoulder.x + to.x, shoulder.y + to.y), t);
  const near = arm(shoulder, hand, "body", 0.9, { triceps: "secondary" });
  const far = arm(back(shoulder), pt(hand.x + 5, hand.y - 2), "far", 0.9);
  const grip = near.hand;
  return {
    bones: bones(b, near),
    shapes: [
      floor(),
      ...stand,
      ...farLeg(b),
      ...(tool === "dumbbell" ? dumbbellEnd(far.hand) : []),
      ...far.shapes,
      ...head(shoulder, lean),
      torso(hip, shoulder),
      muscle(hip, shoulder, "chest", "primary"),
      ...leg(b.ankle, knee, hip, "body"),
      ...(tool === "barbell" ? [circle(grip, 27, "plate")] : dumbbellEnd(grip)),
      ...near.shapes,
      circle(grip, 4, "metal"),
    ],
  };
}
export const flatBench = (rack: boolean): Shape[] => [
  ...(rack ? [box(98, 112, 7, VIEW.floor - 112, "metal"), line(pt(101, 124), pt(114, 124), 5, "metal")] : []),
  line(pt(88, 210), pt(88, VIEW.floor), 9, "metal"),
  line(pt(186, 210), pt(186, VIEW.floor), 9, "metal"),
  box(62, 202, 146, 12, "pad"),
];
const benchPress = (t: number) => press(t, -90, pt(190, 184), pt(4, -67), pt(28, -25), "barbell", flatBench(true));
const dumbbellBenchPress = (t: number) => press(t, -90, pt(190, 184), pt(4, -67), pt(26, -21), "dumbbell", flatBench(false));
export function incline(t: number, tool: "barbell" | "dumbbell", from: Pt, to: Pt, behind: Shape[] = []): Frame {
  const hip = pt(168, 203);
  return press(t, -52, hip, from, to, tool, [
    ...behind,
    line(pt(150, 226), pt(150, VIEW.floor), 9, "metal"),
    line(pt(106, 190), pt(124, VIEW.floor), 7, "metal"),
    line(pt(100, VIEW.floor), pt(196, VIEW.floor), 7, "metal"),
    line(off(hip, -52, 2, -26), off(hip, -52, 116, -24), 12, "pad"),
    line(pt(152, 226), pt(200, 226), 12, "pad"),
  ]);
}

const inclinePress = (t: number) => incline(t, "dumbbell", pt(4, -67), pt(26, -14));

/** 前腕と直角に持ったダンベル（手のひらが内側のとき） */
export const dumbbellAt = (p: Pt, deg: number): Shape[] => {
  const [a, b] = [off(p, deg, 0, -16), off(p, deg, 0, 16)];
  return [line(a, b, 5, "plate"), ...[a, b].map((c) => line(off(c, deg, -6, 0), off(c, deg, 6, 0), 9, "metal"))];
};
/** ケーブルの機械の柱とおもり（右はし）。lift＝おもりが上がる高さ */
export const stack = (lift: number): Shape[] => [
  box(248, 14, 7, VIEW.floor - 14, "metal"),
  box(298, 14, 7, VIEW.floor - 14, "metal"),
  box(248, 10, 57, 7, "metal"),
  line(pt(276, 16), pt(276, 200 - lift), 2, "cable"),
  ...[0, 1, 2].map((i) => box(259, 200 - lift + i * 11, 35, 9, "metal")),
  ...[3, 4, 5].map((i) => box(259, 200 + i * 11, 35, 9, "plate")),
];

function pushUp(t: number): Frame {
  const lean = mix(71, 86, t);
  const b = standing(pt(52, 244), { shank: lean, thigh: lean, torso: lean });
  const hand = pt(222, 263);
  const near = arm(b.shoulder, hand, "body", 1, { triceps: "secondary" }, "left");
  const far = arm(back(b.shoulder), pt(hand.x + 6, hand.y - 3), "far", 1, {}, "left");
  return {
    bones: bones(b, near),
    shapes: [
      floor(),
      ...farLeg(b, 62),
      ...far.shapes,
      ...head(b.shoulder, lean),
      torso(b.hip, b.shoulder),
      muscle(b.hip, b.shoulder, "abs", "secondary"),
      muscle(b.hip, b.shoulder, "chest", "primary"),
      ...leg(b.ankle, b.knee, b.hip, "body", 62),
      ...near.shapes,
    ],
  };
}

function overheadPress(t: number): Frame {
  const b = standing(pt(150, ANKLE_Y), { shank: 2, thigh: -2, torso: 0 });
  // バーは顔の前をまっすぐ通り、頭をこえたら肩の真上へ
  const hand = pt(b.shoulder.x + mix(25, 2, t ** 4), mix(b.shoulder.y - 4, b.shoulder.y - 75, t));
  const near = arm(b.shoulder, hand, "body", 1, { triceps: "secondary", delt: "primary" }, 1);
  const far = arm(back(b.shoulder), pt(hand.x + 5, hand.y - 2), "far", 1, {}, 1);
  return {
    scale: 0.86,
    bones: bones(b, near),
    shapes: [
      floor(),
      ...farLeg(b),
      ...far.shapes,
      ...head(b.shoulder, -7 * Math.sin(Math.PI * t)),
      torso(b.hip, b.shoulder),
      muscle(b.hip, b.shoulder, "abs", "secondary"),
      ...leg(b.ankle, b.knee, b.hip, "body"),
      circle(near.hand, 27, "plate"),
      ...near.shapes,
      circle(near.hand, 5, "metal"),
    ],
  };
}

export const CX = 160;
export const both = (ps: [number, number][]) => blob([...ps.map(([x, y]) => pt(CX + x, y)), ...ps.slice().reverse().filter(([x]) => x !== 0).map(([x, y]) => pt(CX - x, y))]);
export const body = (d: string, tone: Shape["tone"] = "body", muscle?: MuscleKey): Shape => ({ k: "path", d, tone, ...(muscle && { muscle }) });
/** 正面・後ろから見た胴体（sy＝肩の高さ） */
export const trunk = (sy: number): Shape => body(both([[0, sy - 14], [9, sy - 11], [26, sy - 7], [33, sy + 3], [29, sy + 22], [22, sy + 44], [21, sy + 56], [26, sy + 72], [24, sy + 84], [0, sy + 88]]));
/** 正面・後ろから見た頭（face＝正面） */
export const headFront = (sy: number, face: boolean): Shape[] => [
  body(both([[0, sy - 34], [8, sy - 30], [8, sy - 18], [15, sy - 8], [0, sy - 4]])),
  body(both([[0, sy - 57], [10, sy - 53], [14, sy - 41], [12, sy - 28], [6, sy - 22], [0, sy - 21]]), face ? "body" : "hair"),
  ...(face ? [body(both([[0, sy - 59], [11, sy - 55], [15, sy - 43], [11, sy - 44], [6, sy - 48], [0, sy - 48]]), "hair")] : []),
];
export const limb = (a: Pt, b: Pt, w: [number, number, number]): Shape => body(along(a, b, [[-0.05, w[0]], [0.4, w[1]], [0.8, w[1]], [1.05, w[2]], [1.05, -w[2]], [0.8, -w[1]], [0.4, -w[1]], [-0.05, -w[0]]]));
export const sides = [-1, 1] as const;

function shoulderPress(t: number, machine = false): Frame {
  const sy = 131;
  const arms = sides.map((k) => {
    const shoulder = pt(CX + 29 * k, sy);
    const hand = pt(CX + mix(61, 38, t) * k, mix(sy - 12, sy - 74, t));
    return { shoulder, ...arm(shoulder, hand, "body", 1, { delt: "primary", triceps: "secondary", mirror: k === 1 }, k === 1 ? 1 : -1) };
  });
  return {
    bones: { upperArmL: [arms[0].shoulder, arms[0].elbow], forearmL: [arms[0].elbow, arms[0].hand], upperArmR: [arms[1].shoulder, arms[1].elbow], forearmR: [arms[1].elbow, arms[1].hand] },
    shapes: [
      floor(),
      line(pt(CX, 226), pt(CX, VIEW.floor), 10, "metal"),
      line(pt(CX - 30, VIEW.floor), pt(CX + 30, VIEW.floor), 7, "metal"),
      box(CX - 24, 84, 48, 130, "pad"),
      box(CX - 36, 218, 72, 11, "pad"),
      trunk(sy),
      // 手前に向いた太ももは短く見える
      ...sides.flatMap((k): Shape[] => [
        limb(pt(CX + 34 * k, 259), pt(CX + 31 * k, 222), [6, 9, 10]),
        limb(pt(CX + 31 * k, 224), pt(CX + 16 * k, 206), [12, 14, 13]),
        body(blob([[-8, 0], [-10, 11], [10, 11], [8, 0], [0, -4]].map(([x, y]) => pt(CX + 34 * k + x, 261 + y))), "shoe"),
      ]),
      ...headFront(sy, true),
      ...arms.flatMap((a, i) => [
        // 機械は、横の柱から出たハンドルを握る
        ...(machine ? [line(pt(CX + 108 * sides[i], 150), pt(CX + 108 * sides[i], VIEW.floor), 9, "metal"), line(pt(CX + 108 * sides[i], 150), pt(a.hand.x + 12 * sides[i], a.hand.y), 6, "metal"), line(pt(a.hand.x - 12 * sides[i], a.hand.y), pt(a.hand.x + 12 * sides[i], a.hand.y), 5, "plate")] : dumbbell(a.hand)),
        ...a.shapes,
      ]),
    ],
  };
}

function lateralRaise(t: number): Frame {
  const sy = 80;
  const hip = sy + 72;
  const arms = sides.map((k) => {
    const shoulder = pt(CX + 29 * k, sy);
    return { shoulder, ...arm(shoulder, move(shoulder, mix(171, 91, t) * k, 74.5), "body", 1, { delt: "primary" }, k === 1 ? -1 : 1) };
  });
  return {
    bones: { upperArmL: [arms[0].shoulder, arms[0].elbow], forearmL: [arms[0].elbow, arms[0].hand], upperArmR: [arms[1].shoulder, arms[1].elbow], forearmR: [arms[1].elbow, arms[1].hand] },
    shapes: [
      floor(),
      ...sides.flatMap((k): Shape[] => [
        limb(pt(CX + 23 * k, 259), pt(CX + 20 * k, 206), [5, 9, 9]),
        limb(pt(CX + 20 * k, 208), pt(CX + 13 * k, hip), [9, 13, 13]),
        body(blob([[-8, 0], [-10, 11], [10, 11], [8, 0], [0, -4]].map(([x, y]) => pt(CX + 24 * k + x, 261 + y))), "shoe"),
      ]),
      trunk(sy),
      ...headFront(sy, true),
      ...arms.flatMap((a) => [...a.shapes, ...dumbbellEnd(a.hand)]),
    ],
  };
}

function pullUp(t: number, assist = false): Frame {
  const barY = 50;
  const sy = mix(barY + 72, barY + 22, t);
  const arms = sides.map((k) => {
    const shoulder = pt(CX + 29 * k, sy);
    return { shoulder, ...arm(shoulder, pt(CX + 52 * k, barY), "body", 1, {}, "low") };
  });
  const wing = (k: 1 | -1) => body(blob([[27, 13], [27, 28], [19, 48], [7, 66], [4, 50], [9, 30], [17, 17]].map(([x, y]) => pt(CX + x * k, sy + y))), "primary", "lats");
  return {
    bones: { upperArmL: [arms[0].shoulder, arms[0].elbow], forearmL: [arms[0].elbow, arms[0].hand], upperArmR: [arms[1].shoulder, arms[1].elbow], forearmR: [arms[1].elbow, arms[1].hand] },
    shapes: [
      floor(),
      box(50, 40, 8, VIEW.floor - 40, "metal"),
      box(262, 40, 8, VIEW.floor - 40, "metal"),
      // 補助つきの機械は、ひざをのせた台が下から押してくれる
      ...(assist ? [line(pt(CX, sy + 134), pt(CX, VIEW.floor), 10, "metal"), line(pt(CX - 50, VIEW.floor), pt(CX + 50, VIEW.floor), 7, "metal"), box(CX - 38, sy + 128, 76, 11, "pad")] : []),
      // ひざを曲げて、足は後ろ（手前）へ
      ...sides.flatMap((k): Shape[] => [
        limb(pt(CX + 12 * k, sy + 124), pt(CX + 13 * k, sy + 72), [9, 12, 13]),
        limb(pt(CX + 9 * k, sy + 134), pt(CX + 12 * k, sy + 116), [7, 8, 9]),
        body(blob([[-7, -4], [-8, 8], [0, 13], [8, 8], [7, -4]].map(([x, y]) => pt(CX + 9 * k + x, sy + 133 + y))), "shoe"),
      ]),
      trunk(sy),
      wing(-1),
      wing(1),
      body(both([[0, sy - 2], [12, sy + 8], [6, sy + 24], [0, sy + 42]]), "secondary", "midback"),
      line(pt(54, barY), pt(266, barY), 6, "metal"),
      ...headFront(sy, false),
      ...arms.flatMap((a) => a.shapes),
    ],
  };
}

function seatedRow(t: number): Frame {
  const hip = pt(104, 221);
  const knee = move(hip, 76, LEN.thigh);
  const ankle = move(knee, 110, LEN.shank);
  const lean = mix(8, -5, t);
  const shoulder = move(hip, lean, LEN.torso);
  const b = { ankle, knee, hip, shoulder };
  const hand = mixPt(pt(184, 172), pt(134, 185), t);
  const near = arm(shoulder, hand, "body", 0.98, { mid: "secondary" });
  const far = arm(back(shoulder), pt(hand.x + 4, hand.y - 2), "far", 0.98);
  const lift = 50 * t;
  const foot = -72;
  return {
    bones: bones(b, near),
    shapes: [
      floor(),
      box(252, 60, 7, VIEW.floor - 60, "metal"),
      box(298, 60, 7, VIEW.floor - 60, "metal"),
      box(252, 56, 53, 7, "metal"),
      line(pt(278, 62), pt(278, 200 - lift), 2, "cable"),
      ...[0, 1, 2].map((i) => box(262, 200 - lift + i * 11, 33, 9, "metal")),
      ...[3, 4, 5].map((i) => box(262, 200 + i * 11, 33, 9, "plate")),
      line(pt(104, 246), pt(104, VIEW.floor), 9, "metal"),
      line(pt(104, 262), pt(252, 262), 7, "metal"),
      line(pt(226, 208), pt(232, 262), 7, "metal"),
      box(72, 240, 66, 11, "pad"),
      ...farLeg(b, foot),
      ...far.shapes,
      line(pt(246, 180), hand, 2, "cable"),
      circle(pt(250, 180), 8, "plate"),
      ...head(shoulder, lean * 0.4),
      torso(hip, shoulder),
      muscle(hip, shoulder, "lats", "primary"),
      muscle(hip, shoulder, "midback", "primary"),
      ...leg(ankle, knee, hip, "body", foot),
      line(pt(hand.x, hand.y - 9), pt(hand.x, hand.y + 9), 5, "metal"),
      ...near.shapes,
    ],
  };
}

function barbellRow(t: number): Frame {
  const lean = 58;
  const b = standing(pt(136, ANKLE_Y), { shank: 8, thigh: -27, torso: lean });
  const start = pt(b.shoulder.x - 8, b.shoulder.y + 75);
  const hand = mixPt(start, off(b.hip, lean, LEN.torso * 0.4, 25), t); // おなかへ引く
  const near = arm(b.shoulder, hand, "body", 1, { mid: "secondary" }, "high");
  const far = arm(back(b.shoulder), pt(hand.x + 5, hand.y - 2), "far", 1, {}, "high");
  return {
    bones: bones(b, near),
    shapes: [
      floor(),
      ...farLeg(b),
      ...far.shapes,
      ...head(b.shoulder, lean * 0.86),
      torso(b.hip, b.shoulder),
      muscle(b.hip, b.shoulder, "erectors", "secondary"),
      muscle(b.hip, b.shoulder, "lats", "primary"),
      muscle(b.hip, b.shoulder, "midback", "primary"),
      ...leg(b.ankle, b.knee, b.hip, "body"),
      circle(near.hand, 27, "plate"),
      ...near.shapes,
      circle(near.hand, 5, "metal"),
    ],
  };
}

function curl(t: number, tool: "dumbbell" | "hammer" | "barbell" | "cable"): Frame {
  const b = standing(pt(146, ANKLE_Y), { shank: 2, thigh: -2, torso: 0 });
  const lift = (s: Pt, tone: "body" | "far") => {
    const e = move(s, 178, LEN.upperArm); // 上腕は動かさない
    return arm(s, move(e, mix(tool === "cable" ? 150 : 172, 32, t), LEN.forearm), tone, 1, tone === "body" ? { biceps: "primary" } : {}, 1);
  };
  const near = lift(b.shoulder, "body");
  const far = lift(back(b.shoulder), "far");
  const grip = near.hand;
  const held: Shape[] =
    tool === "dumbbell"
      ? dumbbellEnd(grip)
      : tool === "barbell"
        ? [circle(grip, 24, "plate")]
        : tool === "hammer"
          ? dumbbellAt(grip, mix(172, 32, t))
          : [...stack(52 * t), line(pt(232, 256), grip, 2, "cable"), circle(pt(236, 256), 8, "plate"), circle(grip, 7, "metal")];
  return {
    bones: bones(b, near),
    shapes: [
      floor(),
      ...farLeg(b),
      ...far.shapes,
      ...head(b.shoulder, 0),
      torso(b.hip, b.shoulder),
      ...leg(b.ankle, b.knee, b.hip, "body"),
      ...held,
      ...near.shapes,
    ],
  };
}

export const UPPER = {
  benchPress: { views: [{ label: "横から", frame: benchPress }] },
  dumbbellBenchPress: { views: [{ label: "横から", frame: dumbbellBenchPress }] },
  inclinePress: { views: [{ label: "横から", frame: inclinePress }] },
  pushUp: { views: [{ label: "横から", frame: pushUp }] },
  overheadPress: { views: [{ label: "横から", frame: overheadPress }] },
  shoulderPress: { views: [{ label: "正面から", frame: (t: number) => shoulderPress(t) }] },
  lateralRaise: { views: [{ label: "正面から", frame: lateralRaise }] },
  pullUp: { views: [{ label: "後ろから", frame: (t: number) => pullUp(t) }] },
  shoulderPressMachine: { views: [{ label: "正面から", frame: (t: number) => shoulderPress(t, true) }] },
  assistedPullUp: { views: [{ label: "後ろから", frame: (t: number) => pullUp(t, true) }] },
  seatedRow: { views: [{ label: "横から", frame: seatedRow }] },
  barbellRow: { views: [{ label: "横から", frame: barbellRow }] },
  dumbbellCurl: { views: [{ label: "横から", frame: (t: number) => curl(t, "dumbbell") }] },
  hammerCurl: { views: [{ label: "横から", frame: (t: number) => curl(t, "hammer") }] },
  barbellCurl: { views: [{ label: "横から", frame: (t: number) => curl(t, "barbell") }] },
  cableCurl: { views: [{ label: "横から", frame: (t: number) => curl(t, "cable") }] },
};
