// 自分で選ぶ種目の動き（2027-01-02 に追加）。t＝0 が開始姿勢、1 が終了姿勢（motions.ts から使う）
import { LEN, VIEW, arm, back, blob, box, circle, dumbbell, dumbbellEnd, elbow, floor, head, kneeOf, leg, line, mix, mixPt, move, muscle, off, pt, standing, torso, type ArmMarks, type Frame, type Pt, type Shape } from "./figure.ts";
import { CX, body, bones, farLeg, flatBench, headFront, incline, limb, press, sides, stack, trunk } from "./motions-upper.ts";

const ANKLE_Y = VIEW.floor - 11;
const shoe = (x: number, y = 261): Shape => body(blob([[-8, 0], [-10, 11], [10, 11], [8, 0], [0, -4]].map(([dx, dy]) => pt(x + dx, y + dy))), "shoe");

// ───── 正面・後ろ・上から見た種目 ─────
/** 立った脚（正面・後ろから） */
const standLegs = (hip: number): Shape[] => sides.flatMap((k) => [limb(pt(CX + 23 * k, 259), pt(CX + 20 * k, 206), [5, 9, 9]), limb(pt(CX + 20 * k, 208), pt(CX + 13 * k, hip), [9, 13, 13]), shoe(CX + 24 * k)]);
/** 座った脚（手前に向いた太ももは短く見える） */
const seatLegs = (): Shape[] => sides.flatMap((k) => [limb(pt(CX + 34 * k, 259), pt(CX + 31 * k, 222), [6, 9, 10]), limb(pt(CX + 31 * k, 224), pt(CX + 16 * k, 206), [12, 14, 13]), shoe(CX + 34 * k)]);
const chestFront = (sy: number): Shape[] => sides.map((k) => body(blob([[2, 5], [14, 0], [24, 5], [24, 17], [13, 24], [2, 20]].map(([x, y]) => pt(CX + x * k, sy + y))), "primary", "chest"));
const midbackBack = (sy: number, tone: "primary" | "secondary"): Shape => body(blob([[0, -2], [12, 8], [6, 24], [0, 42], [-6, 24], [-12, 8]].map(([x, y]) => pt(CX + x, sy + y))), tone, "midback");
/** 左右の腕。手の位置を k＝±1 で左右対称に置く。len＝見えている長さの割合 */
const pairArms = (sy: number, hand: Pt, len: number, marks: ArmMarks, bend: "low" | "high" | "out" = "low") =>
  sides.map((k) => {
    const shoulder = pt(CX + 29 * k, sy);
    return arm(shoulder, pt(CX + hand.x * k, sy + hand.y), "body", len, { ...marks, mirror: k === 1 }, bend === "out" ? (k === 1 ? "right" : "left") : bend);
  });
const still = (sy: number): Frame["bones"] => ({ torso: [pt(CX, sy), pt(CX, sy + 72)] });

/** 腕を横に開いて、胸の前で閉じる動き（フライ）。手前に向いた腕は短く見える */
const flyArms = (sy: number, t: number, y0: number, y1: number, marks: ArmMarks = { delt: "secondary" }) => pairArms(sy, pt(mix(98, 9, t), mix(y0, y1, t)), mix(0.98, 0.6, t), marks);

/** 台にあおむけの人を、真上から見た図 */
function dumbbellFly(t: number): Frame {
  const sy = 131;
  const arms = flyArms(sy, 1 - t, 10, 12);
  return {
    bones: still(sy),
    shapes: [
      box(CX - 24, 54, 48, 162, "pad"),
      ...seatLegs(),
      trunk(sy),
      ...headFront(sy, true),
      ...chestFront(sy),
      ...arms.flatMap((a) => [line(pt(a.hand.x, a.hand.y - 12), pt(a.hand.x, a.hand.y + 12), 5, "plate"), box(a.hand.x - 9, a.hand.y - 21, 18, 10, "metal"), box(a.hand.x - 9, a.hand.y + 11, 18, 10, "metal"), ...a.shapes]),
    ],
  };
}

function pecFly(t: number): Frame {
  const sy = 131;
  const arms = flyArms(sy, t, 4, 8);
  return {
    bones: still(sy),
    shapes: [
      floor(),
      line(pt(CX, 226), pt(CX, VIEW.floor), 10, "metal"),
      line(pt(CX - 80, 44), pt(CX + 80, 44), 8, "metal"),
      box(CX - 24, 64, 48, 150, "pad"),
      box(CX - 36, 218, 72, 11, "pad"),
      trunk(sy),
      ...seatLegs(),
      ...headFront(sy, true),
      ...chestFront(sy),
      ...arms.flatMap((a, i) => [line(pt(CX + 58 * sides[i], 46), pt(a.hand.x, a.hand.y - 16), 5, "metal"), line(pt(a.hand.x, a.hand.y - 18), pt(a.hand.x, a.hand.y + 14), 7, "plate"), ...a.shapes]),
    ],
  };
}

function cableCrossover(t: number): Frame {
  const sy = 84;
  const arms = flyArms(sy, t, 6, 26);
  return {
    bones: still(sy),
    shapes: [
      floor(),
      ...sides.flatMap((k) => [line(pt(CX + 146 * k, 40), pt(CX + 146 * k, VIEW.floor), 9, "metal"), circle(pt(CX + 140 * k, 74), 8, "plate")]),
      line(pt(14, 40), pt(306, 40), 7, "metal"),
      ...standLegs(sy + 72),
      trunk(sy),
      ...headFront(sy, true),
      ...chestFront(sy),
      ...arms.flatMap((a, i) => [line(pt(CX + 140 * sides[i], 74), a.hand, 2, "cable"), ...a.shapes, circle(a.hand, 4, "metal")]),
    ],
  };
}

/** 後ろから見た図。腕は体の向こう側（前）から、横へ開く */
function rearDeltFly(t: number): Frame {
  const sy = 131;
  const arms = flyArms(sy, 1 - t, 4, 4, { delt: "primary" });
  return {
    bones: still(sy),
    shapes: [
      floor(),
      line(pt(CX - 80, 44), pt(CX + 80, 44), 8, "metal"),
      box(CX - 20, 100, 40, 90, "pad"),
      ...arms.flatMap((a, i) => [line(pt(CX + 58 * sides[i], 46), pt(a.hand.x, a.hand.y - 16), 5, "metal"), line(pt(a.hand.x, a.hand.y - 18), pt(a.hand.x, a.hand.y + 14), 7, "plate"), ...a.shapes]),
      ...sides.flatMap((k) => [limb(pt(CX + 34 * k, 259), pt(CX + 28 * k, 212), [6, 9, 10]), shoe(CX + 34 * k)]),
      line(pt(CX, 226), pt(CX, VIEW.floor), 10, "metal"),
      trunk(sy),
      midbackBack(sy, "secondary"),
      box(CX - 36, 217, 72, 11, "pad"),
      ...arms.flatMap((a) => a.shapes.filter((s) => s.tone === "primary")),
      ...headFront(sy, false),
    ],
  };
}

function facePullBack(t: number): Frame {
  const sy = 80;
  const arms = pairArms(sy, pt(mix(10, 52, t), mix(-10, -32, t)), mix(0.55, 0.9, t), { delt: "primary" }, "out");
  return {
    bones: still(sy),
    shapes: [
      floor(),
      ...sides.map((k) => line(pt(CX, sy - 42), arms[k === 1 ? 1 : 0].hand, 3, "cable")),
      ...arms.flatMap((a) => a.shapes),
      ...standLegs(sy + 72),
      trunk(sy),
      midbackBack(sy, "primary"),
      ...arms.flatMap((a) => a.shapes.filter((s) => s.tone === "primary")),
      ...headFront(sy, false),
    ],
  };
}

function facePullSide(t: number): Frame {
  const b = standing(pt(104, ANKLE_Y), { shank: 6, thigh: -8, torso: mix(2, -3, t) });
  const hand = mixPt(pt(b.shoulder.x + 74, b.shoulder.y - 14), pt(b.shoulder.x + 24, b.shoulder.y - 26), t);
  const near = arm(b.shoulder, hand, "body", mix(1, 0.66, t), { delt: "primary" });
  const far = arm(back(b.shoulder), pt(hand.x + 5, hand.y - 2), "far", mix(1, 0.66, t));
  return {
    bones: { shank: [b.ankle, b.knee], thigh: [b.knee, b.hip], torso: [b.hip, b.shoulder] },
    shapes: [
      floor(),
      ...stack(50 * t),
      ...farLeg(b),
      ...far.shapes,
      ...head(b.shoulder, 0),
      torso(b.hip, b.shoulder),
      muscle(b.hip, b.shoulder, "midback", "primary"),
      ...leg(b.ankle, b.knee, b.hip, "body"),
      line(pt(240, 52), pt(near.hand.x + 8, near.hand.y), 2, "cable"),
      circle(pt(243, 52), 8, "plate"),
      line(pt(near.hand.x + 8, near.hand.y), near.hand, 5, "metal"),
      ...near.shapes,
    ],
  };
}

function cableLateralRaise(t: number): Frame {
  const sy = 80;
  const shoulder = pt(CX + 29, sy);
  const near = arm(shoulder, move(shoulder, mix(188, 91, t), 74.5), "body", 1, { delt: "primary" }, -1);
  const rest = arm(pt(CX - 29, sy), pt(CX - 27, sy + 64), "body", 0.95, {}, "left"); // もう片方の手は腰
  return {
    bones: { upperArm: [shoulder, near.elbow], forearm: [near.elbow, near.hand] },
    shapes: [
      floor(),
      box(34, 30, 9, VIEW.floor - 30, "metal"),
      ...standLegs(sy + 72),
      trunk(sy),
      ...headFront(sy, true),
      ...rest.shapes,
      line(pt(46, 258), near.hand, 2, "cable"),
      circle(pt(42, 258), 8, "plate"),
      ...near.shapes,
      circle(near.hand, 7, "metal"),
    ],
  };
}

/** 座って、ひざを閉じる（inner）・開く（outer） */
function thighs(t: number, work: "inner" | "outer"): Frame {
  const sy = 117;
  const open = work === "inner" ? 1 - t : t;
  const x = mix(20, 62, open);
  const hipY = sy + 78;
  return {
    bones: { shankL: [pt(CX - x, 218), pt(CX - x, 256)], shankR: [pt(CX + x, 218), pt(CX + x, 256)] },
    shapes: [
      floor(),
      line(pt(CX, 222), pt(CX, VIEW.floor), 10, "metal"),
      box(CX - 26, 64, 52, 140, "pad"),
      box(CX - 38, 210, 76, 11, "pad"),
      ...pairArms(sy, pt(40, 76), 1, {}, "out").flatMap((a) => a.shapes),
      trunk(sy),
      ...headFront(sy, true),
      ...sides.flatMap((k): Shape[] => {
        const hip = pt(CX + 14 * k, hipY);
        const knee = pt(CX + x * k, 218);
        const side = work === "inner" ? -1 : 1; // 筋肉とパッドのある側
        const mark = ([s, w]: number[]) => pt(mix(hip.x, knee.x, s) + w * k * side, mix(hip.y, knee.y, s) + (work === "inner" ? 3 : 0));
        return [
          limb(pt(CX + x * k, 258), knee, [6, 9, 10]),
          limb(knee, hip, [12, 14, 13]),
          work === "inner"
            ? body(blob([[0.15, -3], [0.5, -4], [0.95, -3], [1, 8], [0.5, 12], [0.1, 9]].map(mark)), "primary", "adductors")
            : body(blob([[9, -12], [18, -17], [25, -9], [24, 1], [15, -2]].map(([dx, dy]) => pt(CX + dx * k, hipY + dy))), "primary", "abductors"),
          shoe(CX + x * k),
          line(pt(CX + (x + 15 * side) * k, 206), pt(CX + (x + 15 * side) * k, 230), 9, "pad"),
        ];
      }),
    ],
  };
}

// ───── 横から見た、上半身の種目 ─────
function dips(t: number): Frame {
  const hand = pt(158, 146);
  const lean = mix(8, 30, t);
  const shoulder = mixPt(pt(164, 72), pt(182, 108), t);
  const hip = move(shoulder, lean + 180, LEN.torso);
  const knee = move(hip, mix(176, 186, t), LEN.thigh);
  const ankle = move(knee, 262, LEN.shank);
  const b = { ankle, knee, hip, shoulder };
  const near = arm(shoulder, hand, "body", 1, { triceps: "secondary", delt: "secondary" }, "left");
  const far = arm(back(shoulder), pt(hand.x + 6, hand.y - 3), "far", 1, {}, "left");
  return {
    bones: bones(b, near),
    shapes: [
      floor(),
      line(pt(102, 143), pt(226, 143), 5, "plate"),
      line(pt(220, 146), pt(220, VIEW.floor), 8, "metal"),
      ...farLeg(b, 82),
      ...far.shapes,
      ...head(shoulder, lean * 0.6),
      torso(hip, shoulder),
      muscle(hip, shoulder, "chest", "primary"),
      ...leg(ankle, knee, hip, "body", 82),
      line(pt(102, 149), pt(214, 149), 6, "metal"),
      line(pt(106, 149), pt(106, VIEW.floor), 8, "metal"),
      ...near.shapes,
    ],
  };
}

function tricepsPushdown(t: number): Frame {
  const b = standing(pt(142, ANKLE_Y), { shank: 6, thigh: -8, torso: 8 });
  const push = (s: Pt, tone: "body" | "far") => arm(s, move(move(s, 176, LEN.upperArm), mix(58, 168, t), LEN.forearm), tone, 1, tone === "body" ? { triceps: "primary" } : {}, 1);
  const near = push(b.shoulder, "body");
  const far = push(back(b.shoulder), "far");
  return {
    bones: bones(b, near),
    shapes: [
      floor(),
      ...stack(48 * t),
      ...farLeg(b),
      ...far.shapes,
      ...head(b.shoulder, 4),
      torso(b.hip, b.shoulder),
      ...leg(b.ankle, b.knee, b.hip, "body"),
      line(pt(214, 26), near.hand, 2, "cable"),
      line(pt(214, 14), pt(250, 14), 6, "metal"),
      circle(pt(214, 22), 8, "plate"),
      line(move(near.hand, mix(58, 168, t) + 90, 8), move(near.hand, mix(58, 168, t) - 90, 8), 6, "metal"),
      ...near.shapes,
    ],
  };
}

function oneArmRow(t: number): Frame {
  const hip = pt(122, 158);
  const lean = 80;
  const shoulder = move(hip, lean, LEN.torso);
  const near0 = kneeOf(hip, pt(104, ANKLE_Y), "right");
  const b = { ...near0, hip, shoulder };
  const fs = back(shoulder);
  const knee2 = move(back(hip), 172, LEN.thigh);
  const hand = mixPt(pt(shoulder.x + 2, shoulder.y + 74), pt(hip.x + 38, hip.y + 14), t);
  const near = arm(shoulder, hand, "body", 1, { mid: "secondary" }, "left");
  return {
    bones: bones(b, near),
    shapes: [
      floor(),
      line(pt(86, 226), pt(86, VIEW.floor), 8, "metal"),
      line(pt(226, 226), pt(226, VIEW.floor), 8, "metal"),
      box(56, 220, 192, 11, "pad"),
      ...leg(move(knee2, 268, LEN.shank), knee2, back(hip), "far", 84),
      ...arm(fs, pt(fs.x + 16, 216), "far", 1, {}, "right").shapes,
      ...head(shoulder, lean),
      torso(hip, shoulder),
      muscle(hip, shoulder, "lats", "primary"),
      muscle(hip, shoulder, "midback", "primary"),
      ...leg(b.ankle, b.knee, hip, "body"),
      ...dumbbell(near.hand),
      ...near.shapes,
    ],
  };
}

function kneePushUp(t: number): Frame {
  const lean = mix(56, 80, t);
  const knee = pt(98, 260);
  const hip = move(knee, lean, LEN.thigh);
  const shoulder = move(hip, lean, LEN.torso);
  const ankle = move(knee, -72, LEN.shank);
  const b = { ankle, knee, hip, shoulder };
  const hand = pt(212, 264);
  const near = arm(shoulder, hand, "body", 1, { triceps: "secondary", delt: "secondary" }, "left");
  const far = arm(back(shoulder), pt(hand.x + 6, hand.y - 3), "far", 1, {}, "left");
  return {
    bones: bones(b, near),
    shapes: [
      floor(),
      ...farLeg(b, 110),
      ...far.shapes,
      ...head(shoulder, lean),
      torso(hip, shoulder),
      muscle(hip, shoulder, "abs", "secondary"),
      muscle(hip, shoulder, "chest", "primary"),
      ...leg(ankle, knee, hip, "body", 110),
      ...near.shapes,
    ],
  };
}

function pikePushUp(t: number): Frame {
  const ankle = pt(84, 246);
  const shoulder = mixPt(pt(168, 190), pt(184, 214), t);
  const hip = elbow(shoulder, ankle, LEN.torso, LEN.thigh + LEN.shank - 0.5, "high").elbow;
  const k = kneeOf(hip, ankle, "right");
  const b = { ...k, hip, shoulder };
  const lean = (Math.atan2(shoulder.x - hip.x, hip.y - shoulder.y) * 180) / Math.PI;
  const hand = pt(204, 262);
  const near = arm(shoulder, hand, "body", 1, { triceps: "secondary", delt: "primary" }, "left");
  const far = arm(back(shoulder), pt(hand.x + 6, hand.y - 3), "far", 1, {}, "left");
  return {
    bones: bones(b, near),
    shapes: [
      floor(),
      ...farLeg(b, 48),
      ...far.shapes,
      ...head(shoulder, lean + 8),
      torso(hip, shoulder),
      muscle(hip, shoulder, "chest", "secondary"),
      muscle(hip, shoulder, "abs", "secondary"),
      ...leg(b.ankle, b.knee, hip, "body", 48),
      ...near.shapes,
    ],
  };
}

function floorPress(t: number): Frame {
  const hip = pt(178, 250);
  const shoulder = move(hip, -90, LEN.torso);
  const k = kneeOf(hip, pt(250, ANKLE_Y), "high");
  const b = { ...k, hip, shoulder };
  // ひじが床にふれる所まで下ろす。ひじは手前に開くので、腕は少し短く見える
  const hand = mixPt(pt(shoulder.x + 6, shoulder.y - 67), pt(shoulder.x + 30, shoulder.y - 20), t);
  const near = arm(shoulder, hand, "body", 0.9, { triceps: "secondary" });
  const far = arm(back(shoulder), pt(hand.x + 5, hand.y - 2), "far", 0.9);
  return {
    bones: bones(b, near),
    shapes: [
      line(pt(20, VIEW.floor), pt(300, VIEW.floor), 6, "pad"),
      ...farLeg(b),
      ...dumbbellEnd(far.hand),
      ...far.shapes,
      ...head(shoulder, -90),
      torso(hip, shoulder),
      muscle(hip, shoulder, "chest", "primary"),
      ...leg(b.ankle, b.knee, hip, "body"),
      ...dumbbellEnd(near.hand),
      ...near.shapes,
      circle(near.hand, 4, "metal"),
    ],
  };
}

/** 横から見た、機械のいすに座った体。back＝背もたれ、pad＝胸当て */
function seated(lean: number, hip = pt(124, 205)) {
  const knee = move(hip, 90, LEN.thigh);
  return { hip, knee, ankle: pt(knee.x, knee.y + LEN.shank), shoulder: move(hip, lean, LEN.torso) };
}
const chair = (hip: Pt): Shape[] => [line(pt(hip.x + 4, hip.y + 24), pt(hip.x + 4, VIEW.floor), 9, "metal"), box(hip.x - 32, hip.y + 16, 66, 11, "pad")];

function chestPress(t: number): Frame {
  const b = seated(-4);
  const s = b.shoulder;
  const hand = mixPt(pt(s.x + 26, s.y + 20), pt(s.x + 66, s.y + 12), t);
  const near = arm(s, hand, "body", 0.94, { triceps: "secondary" });
  const far = arm(back(s), pt(hand.x + 5, hand.y - 2), "far", 0.94);
  return {
    bones: bones(b, near),
    shapes: [
      floor(),
      ...chair(b.hip),
      line(off(b.hip, -4, 6, -28), off(b.hip, -4, 110, -28), 12, "pad"),
      ...farLeg(b),
      ...far.shapes,
      ...head(s, -2),
      torso(b.hip, s),
      muscle(b.hip, s, "chest", "primary"),
      ...leg(b.ankle, b.knee, b.hip, "body"),
      // 上の支点から下がったアームを、前へ押す
      line(pt(s.x + 50, 34), pt(hand.x, hand.y - 12), 6, "metal"),
      line(pt(s.x - 34, 34), pt(s.x + 50, 34), 7, "metal"),
      line(pt(s.x - 34, 34), pt(s.x - 34, VIEW.floor), 8, "metal"),
      line(pt(hand.x, hand.y - 12), pt(hand.x, hand.y + 11), 7, "plate"),
      ...near.shapes,
    ],
  };
}

function machineRow(t: number): Frame {
  const b = seated(3, pt(104, 205));
  const s = b.shoulder;
  const hand = mixPt(pt(s.x + 73, s.y + 14), pt(s.x + 22, s.y + 36), t);
  const near = arm(s, hand, "body", 0.98, { mid: "secondary" });
  const far = arm(back(s), pt(hand.x + 4, hand.y - 2), "far", 0.98);
  return {
    bones: bones(b, near),
    shapes: [
      floor(),
      ...stack(48 * t),
      ...chair(b.hip),
      ...farLeg(b),
      ...far.shapes,
      line(pt(s.x + 32, s.y + 30), pt(250, s.y + 48), 6, "metal"),
      line(pt(s.x + 26, s.y + 10), pt(s.x + 25, s.y + 50), 11, "pad"),
      ...head(s, 1),
      torso(b.hip, s),
      muscle(b.hip, s, "lats", "primary"),
      muscle(b.hip, s, "midback", "primary"),
      ...leg(b.ankle, b.knee, b.hip, "body"),
      line(pt(214, 232), hand, 6, "metal"),
      line(pt(214, 232), pt(250, 232), 6, "metal"),
      line(pt(hand.x, hand.y - 9), pt(hand.x, hand.y + 9), 6, "plate"),
      ...near.shapes,
    ],
  };
}

function overheadExtension(t: number): Frame {
  const b = standing(pt(150, ANKLE_Y), { shank: 2, thigh: -2, torso: 0 });
  const turn = mix(3, -118, t); // 前腕の向き。上腕は動かさない
  const raise = (s: Pt, tone: "body" | "far") => arm(s, move(move(s, 8, LEN.upperArm), turn, LEN.forearm), tone, 1, tone === "body" ? { triceps: "primary" } : {}, 1);
  const near = raise(b.shoulder, "body");
  const far = raise(back(b.shoulder), "far");
  const h = near.hand;
  return {
    scale: 0.82,
    bones: bones(b, near),
    shapes: [
      floor(),
      ...farLeg(b),
      ...far.shapes,
      ...head(b.shoulder, 2),
      torso(b.hip, b.shoulder),
      ...leg(b.ankle, b.knee, b.hip, "body"),
      // ダンベルはたてに持つ
      line(pt(h.x, h.y - 14), pt(h.x, h.y + 14), 6, "plate"),
      box(h.x - 11, h.y - 23, 22, 11, "metal"),
      box(h.x - 11, h.y + 12, 22, 11, "metal"),
      ...near.shapes,
    ],
  };
}

const rail = (x: number): Shape[] => [line(pt(x, 20), pt(x, VIEW.floor), 6, "metal"), line(pt(x - 24, VIEW.floor), pt(x + 24, VIEW.floor), 7, "metal")];
// スミスマシンは、バーがレールにそって、まっすぐ上下する
const smithBenchPress = (t: number) => press(t, -90, pt(190, 184), pt(24, -62), pt(24, -25), "barbell", [...rail(146), ...flatBench(false)]);
const smithInclinePress = (t: number) => incline(t, "barbell", pt(22, -63), pt(22, -17), rail(136.4));
const inclineBenchPress = (t: number) => incline(t, "barbell", pt(4, -67), pt(26, -18), [box(88, 96, 7, VIEW.floor - 96, "metal"), line(pt(92, 108), pt(106, 108), 5, "metal")]);

// ───── 横から見た、脚・おなかの種目 ─────
function bodyweightSquat(t: number): Frame {
  const lean = mix(2, 32, t);
  const b = standing(pt(138, ANKLE_Y), { shank: mix(3, 31, t), thigh: mix(-3, -84, t), torso: lean });
  const near = arm(b.shoulder, move(b.shoulder, mix(172, 88, t), 75), "body", 1, {}, "low"); // 腕は、しゃがみながら前へ
  const far = arm(back(b.shoulder), move(back(b.shoulder), mix(172, 88, t), 75), "far");
  return {
    bones: bones(b, near),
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
      ...near.shapes,
    ],
  };
}

const SMITH_X = 138;
function smithSquat(t: number): Frame {
  const pose = (lean: number) => standing(pt(156, ANKLE_Y), { shank: mix(-3, 22, t), thigh: mix(-5, -82, t), torso: lean });
  const barOf = (lean: number) => off(pose(lean).shoulder, lean, 3, -15);
  // バーがレールからずれないように、上体の傾きを決める
  let [lo, hi] = [-10, 70];
  for (let i = 0; i < 30; i++) {
    const m = (lo + hi) / 2;
    if (barOf(m).x < SMITH_X) lo = m;
    else hi = m;
  }
  const b = pose(lo);
  const bar = barOf(lo);
  const near = arm(b.shoulder, bar, "body", 0.9);
  return {
    bones: bones(b, near),
    shapes: [
      floor(),
      ...rail(SMITH_X),
      ...farLeg(b),
      ...head(b.shoulder, lo * 0.45),
      torso(b.hip, b.shoulder),
      ...leg(b.ankle, b.knee, b.hip, "body"),
      muscle(b.knee, b.hip, "hams", "secondary"),
      muscle(b.knee, b.hip, "quads", "primary"),
      muscle(b.hip, b.shoulder, "glutes", "primary"),
      circle(bar, 27, "plate"),
      ...near.shapes,
      circle(bar, 5, "metal"),
    ],
  };
}

function hackSquat(t: number): Frame {
  const tilt = -35; // 背もたれの傾き
  const hip = move(pt(132, 146), tilt + 180, 46 * t);
  const shoulder = move(hip, tilt, LEN.torso);
  const ankle = pt(207, 228);
  const k = kneeOf(hip, ankle, "right");
  const b = { ...k, hip, shoulder };
  const near = arm(shoulder, off(shoulder, tilt, 6, 24), "body", 0.85, {}, "low"); // 肩のパッドの横のハンドルを握る
  const sole = off(ankle, tilt, -14, 6);
  return {
    bones: bones(b, near),
    shapes: [
      floor(),
      line(off(pt(132, 146), tilt, 116, -38), off(pt(132, 146), tilt, -126, -38), 7, "metal"),
      line(off(pt(132, 146), tilt, 90, -40), pt(34, VIEW.floor), 8, "metal"),
      line(pt(30, VIEW.floor), pt(262, VIEW.floor), 7, "metal"),
      line(off(sole, tilt, 0, -34), off(sole, tilt, 0, 40), 8, "metal"),
      line(off(sole, tilt, -2, 8), pt(238, VIEW.floor), 8, "metal"),
      line(off(hip, tilt, -8, -27), off(hip, tilt, 108, -27), 12, "pad"),
      ...farLeg(b, tilt),
      ...head(shoulder, tilt * 0.7),
      torso(hip, shoulder),
      ...leg(b.ankle, b.knee, hip, "body", tilt),
      muscle(b.knee, hip, "hams", "secondary"),
      muscle(b.knee, hip, "quads", "primary"),
      muscle(hip, shoulder, "glutes", "secondary"),
      line(off(shoulder, tilt, 12, -18), off(shoulder, tilt, 12, 8), 11, "pad"),
      ...near.shapes,
    ],
  };
}

function legExtension(t: number): Frame {
  const hip = pt(112, 190);
  const shoulder = move(hip, -8, LEN.torso);
  const knee = move(hip, 90, LEN.thigh);
  const swing = mix(184, 97, t); // ひざから見た、足首の向き
  const ankle = move(knee, swing, LEN.shank);
  const b = { ankle, knee, hip, shoulder };
  const near = arm(shoulder, pt(128, 198), "body", 0.94);
  const roller = off(ankle, swing + 180, 8, 15);
  return {
    bones: bones(b, near),
    shapes: [
      floor(),
      line(pt(118, 214), pt(118, VIEW.floor), 9, "metal"),
      line(pt(70, VIEW.floor), pt(190, VIEW.floor), 7, "metal"),
      line(off(hip, -8, 4, -27), off(hip, -8, 104, -27), 12, "pad"),
      box(78, 207, 84, 11, "pad"),
      ...farLeg(b, swing - 180),
      ...head(shoulder, -4),
      torso(hip, shoulder),
      ...leg(ankle, knee, hip, "body", swing - 180),
      muscle(knee, hip, "quads", "primary"),
      line(knee, roller, 5, "metal"),
      circle(knee, 5, "metal"),
      circle(roller, 10, "pad"),
      line(pt(116, 202), pt(138, 202), 5, "metal"),
      ...near.shapes,
    ],
  };
}

function calfRaise(t: number): Frame {
  // 足の指のつけ根を台の上で固定して、かかとを上げ下げする
  const ball = pt(160, 248);
  const foot = mix(-16, 34, t);
  const r = (foot * Math.PI) / 180;
  const ankle = pt(ball.x - (16 * Math.cos(r) - 10 * Math.sin(r)), ball.y - (16 * Math.sin(r) + 10 * Math.cos(r)));
  const b = standing(ankle, { shank: 2, thigh: -2, torso: 0 });
  const s = b.shoulder;
  const near = arm(s, pt(s.x + 32, s.y - 4), "body", 0.9, {}, "low");
  const far = arm(back(s), pt(s.x + 38, s.y - 6), "far", 0.9);
  return {
    scale: 0.9,
    bones: bones(b, near),
    shapes: [
      floor(),
      box(148, 250, 52, VIEW.floor - 250, "metal"),
      line(pt(246, 20), pt(246, VIEW.floor), 9, "metal"),
      line(pt(190, VIEW.floor), pt(262, VIEW.floor), 7, "metal"),
      ...farLeg(b, foot),
      ...far.shapes,
      line(pt(246, s.y - 6), pt(s.x + 8, s.y - 12), 7, "metal"),
      ...head(s, 0),
      torso(b.hip, s),
      ...leg(b.ankle, b.knee, b.hip, "body", foot),
      muscle(b.ankle, b.knee, "calves", "primary"),
      line(pt(s.x - 13, s.y - 9), pt(s.x + 11, s.y - 9), 10, "pad"),
      line(pt(s.x + 32, s.y - 14), pt(s.x + 32, s.y + 4), 6, "metal"),
      ...near.shapes,
    ],
  };
}

function abCrunch(t: number): Frame {
  const hip = pt(122, 205);
  const lean = mix(-6, 38, t);
  const b = { ...seated(lean, hip) };
  const s = b.shoulder;
  const near = arm(s, off(s, lean, 24, 20), "body", 0.72, {}, "low"); // 頭の横のハンドルを握る
  return {
    bones: bones(b, near),
    shapes: [
      floor(),
      ...chair(hip),
      line(pt(hip.x - 34, 120), pt(hip.x - 34, VIEW.floor), 8, "metal"),
      line(pt(hip.x - 30, 168), pt(hip.x - 30, 208), 12, "pad"),
      // 上体と一緒に倒れるアーム
      line(off(s, lean, 40, -20), pt(hip.x - 34, 158), 6, "metal"),
      circle(pt(hip.x - 34, 158), 7, "plate"),
      line(off(s, lean, 40, -20), off(s, lean, 24, 22), 6, "metal"),
      ...farLeg(b),
      ...head(s, lean + mix(0, 22, t)),
      torso(hip, s),
      muscle(hip, s, "abs", "primary"),
      ...leg(b.ankle, b.knee, hip, "body"),
      circle(pt(b.ankle.x + 17, b.ankle.y - 12), 9, "pad"),
      line(pt(b.ankle.x + 17, b.ankle.y - 12), pt(b.ankle.x + 30, VIEW.floor), 5, "metal"),
      ...near.shapes,
    ],
  };
}

function plank(t: number): Frame {
  const shoulder = pt(222, 224);
  // 始めは腰が床の近く。腰を上げて、肩からかかとまでをまっすぐにする
  const ankle = pt(mix(47.5, 41.2, t), 248);
  const hip = elbow(shoulder, ankle, LEN.torso, LEN.thigh + LEN.shank - 0.5, "low").elbow;
  const k = kneeOf(hip, ankle, "low");
  const b = { ...k, hip, shoulder };
  const el = move(shoulder, 180, LEN.upperArm);
  const near = arm(shoulder, move(el, 92, LEN.forearm), "body", 1, {}, 1);
  const far = arm(back(shoulder), move(back(el), 92, LEN.forearm), "far", 1, {}, 1);
  return {
    bones: bones(b, near),
    shapes: [
      floor(),
      ...farLeg(b, 66),
      ...far.shapes,
      ...head(shoulder, 84),
      torso(hip, shoulder),
      muscle(hip, shoulder, "erectors", "secondary"),
      muscle(hip, shoulder, "abs", "primary"),
      ...leg(b.ankle, b.knee, hip, "body", 66),
      ...near.shapes,
    ],
  };
}

const side = (frame: (t: number) => Frame) => ({ views: [{ label: "横から", frame }] });
const front = (frame: (t: number) => Frame) => ({ views: [{ label: "正面から", frame }] });
export const MORE = {
  dumbbellFly: { views: [{ label: "真上から", frame: dumbbellFly }] },
  pecFly: front(pecFly),
  cableCrossover: front(cableCrossover),
  rearDeltFly: { views: [{ label: "後ろから", frame: rearDeltFly }] },
  facePull: { views: [{ label: "横から", frame: facePullSide }, { label: "後ろから", frame: facePullBack }] },
  cableLateralRaise: front(cableLateralRaise),
  adduction: front((t) => thighs(t, "inner")),
  abduction: front((t) => thighs(t, "outer")),
  dips: side(dips),
  tricepsPushdown: side(tricepsPushdown),
  oneArmRow: side(oneArmRow),
  kneePushUp: side(kneePushUp),
  pikePushUp: side(pikePushUp),
  floorPress: side(floorPress),
  chestPress: side(chestPress),
  machineRow: side(machineRow),
  overheadExtension: side(overheadExtension),
  inclineBenchPress: side(inclineBenchPress),
  smithBenchPress: side(smithBenchPress),
  smithInclinePress: side(smithInclinePress),
  bodyweightSquat: side(bodyweightSquat),
  smithSquat: side(smithSquat),
  hackSquat: side(hackSquat),
  legExtension: side(legExtension),
  calfRaise: side(calfRaise),
  abCrunch: side(abCrunch),
  plank: side(plank),
};
