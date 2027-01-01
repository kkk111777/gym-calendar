// 脚・お尻・腰の種目の動き。t＝0 が開始姿勢、1 が終了姿勢（motions.ts から使う）
import { LEN, VIEW, arm, back, box, circle, dumbbell, floor, head, kneeOf, leg, line, mix, mixPt, move, muscle, off, pt, standing, torso, type Frame, type Pt, type Shape } from "./figure.ts";

const ANKLE_Y = VIEW.floor - 11;
const REACH = LEN.upperArm + LEN.forearm - 0.01;
const smooth = (v: number) => {
  const x = Math.min(1, Math.max(0, v));
  return x * x * (3 - 2 * x);
};
type Body = { ankle: Pt; knee: Pt; hip: Pt; shoulder: Pt };
const farLeg = (b: Body, foot = 0) => leg(back(b.ankle), back(b.knee), back(b.hip), "far", foot);
const bones = (b: Body, a?: { elbow: Pt; hand: Pt }): Frame["bones"] => ({
  shank: [b.ankle, b.knee],
  thigh: [b.knee, b.hip],
  torso: [b.hip, b.shoulder],
  ...(a && { upperArm: [b.shoulder, a.elbow], forearm: [a.elbow, a.hand] }),
});

function backSquat(t: number): Frame {
  const lean = mix(4, 38, t);
  const b = standing(pt(140, ANKLE_Y), { shank: mix(3, 30, t), thigh: mix(-4, -84, t), torso: lean });
  const bar = off(b.shoulder, lean, 3, -15); // 首のうしろ、背中の上にのせる
  const near = arm(b.shoulder, bar, "body", 0.9);
  return {
    bones: bones(b, near),
    shapes: [
      floor(),
      ...farLeg(b),
      ...head(b.shoulder, lean * 0.45),
      torso(b.hip, b.shoulder),
      muscle(b.hip, b.shoulder, "abs", "secondary"),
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

const PLATE = 31; // 床に置いたおもりの半径
const PULL = { shank: 15, thigh: -74 };
// 床のバーに、まっすぐ伸ばした腕がちょうど届く体の傾き
const PULL_LEAN = (() => {
  const hip = standing(pt(0, ANKLE_Y), { ...PULL, torso: 0 }).hip;
  return (Math.acos((hip.y - (VIEW.floor - PLATE - REACH)) / LEN.torso) * 180) / Math.PI;
})();
function deadlift(t: number): Frame {
  const lean = mix(PULL_LEAN, 0, t);
  const b = standing(pt(140, ANKLE_Y), { shank: mix(PULL.shank, 2, t), thigh: mix(PULL.thigh, -2, t), torso: lean });
  // バーは脚のすぐ前を通る。腕は伸ばしたまま
  const front = (y: number) => {
    const [p, q] = y < b.knee.y ? [b.hip, b.knee] : [b.knee, b.ankle];
    return mix(p.x, q.x, Math.min(1, Math.max(0, (y - p.y) / (q.y - p.y)))) + 18;
  };
  let bar = pt(b.shoulder.x, b.shoulder.y + REACH);
  for (let i = 0; i < 6; i++) {
    const dx = front(bar.y) - b.shoulder.x;
    bar = pt(b.shoulder.x + dx, b.shoulder.y + Math.sqrt(Math.max(1, REACH * REACH - dx * dx)));
  }
  const near = arm(b.shoulder, bar, "body");
  const far = arm(back(b.shoulder), pt(bar.x + 5, bar.y - 2), "far");
  return {
    bones: bones(b, near),
    shapes: [
      floor(),
      ...farLeg(b),
      ...far.shapes,
      ...head(b.shoulder, lean * 0.7),
      torso(b.hip, b.shoulder),
      muscle(b.hip, b.shoulder, "erectors", "secondary"),
      ...leg(b.ankle, b.knee, b.hip, "body"),
      muscle(b.knee, b.hip, "quads", "primary"),
      muscle(b.knee, b.hip, "hams", "primary"),
      muscle(b.hip, b.shoulder, "glutes", "primary"),
      circle(bar, PLATE, "plate"),
      ...near.shapes,
      circle(bar, 5, "metal"),
    ],
  };
}

function legCurl(t: number): Frame {
  const hip = pt(160, 176);
  const shoulder = move(hip, 90, LEN.torso);
  const knee = move(hip, -92, LEN.thigh);
  const swing = mix(-94, 12, t); // ひざから見た、足首の向き
  const ankle = move(knee, swing, LEN.shank);
  const roller = off(ankle, swing + 180, 6, -16);
  const near = arm(shoulder, pt(244, 222), "body", 0.9);
  const b = { ankle, knee, hip, shoulder };
  return {
    bones: bones(b, near),
    shapes: [
      floor(),
      line(pt(118, 204), pt(118, VIEW.floor), 9, "metal"),
      line(pt(226, 204), pt(226, VIEW.floor), 9, "metal"),
      line(pt(92, VIEW.floor), pt(262, VIEW.floor), 7, "metal"),
      line(pt(236, 224), pt(254, 224), 5, "metal"),
      box(108, 195, 150, 11, "pad"),
      ...farLeg(b, swing + 180),
      ...head(shoulder, 84),
      torso(hip, shoulder),
      ...leg(ankle, knee, hip, "body", swing + 180),
      muscle(knee, hip, "hams", "primary"),
      muscle(ankle, knee, "calves", "secondary"),
      // 足首を押さえるパッドと、ひざを中心に回る腕
      line(knee, roller, 5, "metal"),
      circle(knee, 5, "metal"),
      circle(roller, 10, "pad"),
      ...near.shapes,
    ],
  };
}

function legPress(t: number): Frame {
  const hip = pt(104, 212);
  const recline = -28;
  const shoulder = move(hip, recline, LEN.torso);
  const push = 80; // 押す向き
  const k = kneeOf(hip, move(hip, push, mix(74, 110, t)), "high");
  const sole = move(k.ankle, push, 15);
  const near = arm(shoulder, pt(118, 226), "body", 0.94);
  const b = { ankle: k.ankle, knee: k.knee, hip, shoulder };
  const lift = 36 * t;
  return {
    bones: bones(b, near),
    shapes: [
      floor(),
      box(262, 60, 7, VIEW.floor - 60, "metal"),
      box(300, 60, 7, VIEW.floor - 60, "metal"),
      box(262, 56, 45, 7, "metal"),
      line(pt(284, 62), pt(284, 200 - lift), 2, "cable"),
      ...[0, 1, 2].map((i) => box(271, 200 - lift + i * 11, 27, 9, "metal")),
      ...[3, 4, 5].map((i) => box(271, 200 + i * 11, 27, 9, "plate")),
      line(pt(70, 262), pt(262, 262), 7, "metal"),
      line(pt(104, 238), pt(104, 262), 9, "metal"),
      line(sole, pt(sole.x + 4, 262), 6, "metal"),
      line(off(hip, recline, -8, -27), off(hip, recline, 112, -25), 12, "pad"),
      line(pt(88, 237), pt(134, 233), 12, "pad"),
      ...leg(back(b.ankle), back(b.knee), back(hip), "far", push - 180),
      ...head(shoulder, recline * 0.5),
      torso(hip, shoulder),
      ...leg(b.ankle, b.knee, hip, "body", push - 180),
      muscle(b.knee, hip, "hams", "secondary"),
      muscle(b.knee, hip, "quads", "primary"),
      muscle(hip, shoulder, "glutes", "primary"),
      line(move(sole, push - 90, 34), move(sole, push + 90, 20), 8, "metal"),
      line(pt(112, 230), pt(126, 226), 5, "metal"),
      ...near.shapes,
    ],
  };
}

/** 前後に足を開く種目。手前の脚が前、奥の脚がうしろ */
function split(hip: Pt, lean: number, front: { ankle: Pt; foot?: number }, rear: { ankle: Pt; foot: number }, behind: Shape[] = [], load = true): Frame {
  const shoulder = move(hip, lean, LEN.torso);
  const f = kneeOf(hip, front.ankle, "right");
  const r = kneeOf(hip, rear.ankle, "right");
  const hang = pt(shoulder.x + 2, shoulder.y + REACH - 1);
  // ダンベルなしのときは、手を腰に当てる
  const near = load ? arm(shoulder, hang, "body", 1, {}, "left") : arm(shoulder, off(hip, lean, 12, 10), "body", 0.9, {}, "left");
  const far = load ? arm(back(shoulder), pt(hang.x + 9, hang.y - 3), "far", 1, {}, "left") : arm(back(shoulder), off(hip, lean, 12, 18), "far", 0.9, {}, "left");
  return {
    bones: { ...bones({ ...f, hip, shoulder }, near), rearShank: [r.ankle, r.knee], rearThigh: [r.knee, hip] },
    shapes: [
      floor(),
      ...behind,
      ...far.shapes,
      ...leg(r.ankle, r.knee, hip, "far", rear.foot),
      ...head(shoulder, lean * 0.5),
      torso(hip, shoulder),
      muscle(hip, shoulder, "abs", "secondary"),
      ...leg(f.ankle, f.knee, hip, "body", front.foot),
      muscle(f.knee, hip, "hams", "secondary"),
      muscle(f.knee, hip, "quads", "primary"),
      muscle(hip, shoulder, "glutes", "primary"),
      ...(load ? dumbbell(near.hand) : []),
      ...near.shapes,
    ],
  };
}

const bulgarianSquat = (t: number): Frame =>
  split(mixPt(pt(146, 153), pt(134, 203), t), mix(5, 16, t), { ankle: pt(174, ANKLE_Y) }, { ankle: pt(72, 205), foot: 150 }, [
    line(pt(46, 222), pt(46, VIEW.floor), 8, "metal"),
    line(pt(80, 222), pt(80, VIEW.floor), 8, "metal"),
    box(30, 214, 66, 11, "pad"),
  ]);

function lunge(t: number, load = true): Frame {
  const step = smooth(t / 0.65);
  const down = smooth((t - 0.2) / 0.8);
  return split(
    pt(mix(122, 152, smooth(t)), mix(150, 200, down)),
    mix(2, 6, t),
    { ankle: pt(mix(124, 196, step), ANKLE_Y - 12 * Math.sin(Math.PI * step)) },
    { ankle: pt(mix(118, 102, smooth(t)), mix(ANKLE_Y, 244, smooth(t))), foot: mix(0, 50, smooth(t)) },
    [],
    load,
  );
}

function hipThrust(t: number): Frame {
  const shoulder = pt(92, 190);
  const lean = mix(-52, -90, t); // 腰から肩への向き
  const hip = move(shoulder, lean + 180, LEN.torso);
  const k = kneeOf(hip, pt(217, ANKLE_Y), "high");
  const b = { ...k, hip, shoulder };
  const bar = off(hip, lean, 2, 25);
  const near = arm(shoulder, bar, "body", 1);
  return {
    bones: bones(b, near),
    shapes: [
      floor(),
      line(pt(50, 218), pt(50, VIEW.floor), 8, "metal"),
      line(pt(90, 218), pt(90, VIEW.floor), 8, "metal"),
      box(34, 209, 70, 12, "pad"),
      ...farLeg(b),
      ...head(shoulder, mix(-40, -58, t)),
      torso(hip, shoulder),
      ...leg(b.ankle, b.knee, hip, "body"),
      muscle(b.knee, hip, "hams", "secondary"),
      muscle(hip, shoulder, "glutes", "primary"),
      circle(bar, 28, "plate"),
      ...near.shapes,
      circle(bar, 8, "pad"),
      circle(bar, 4, "metal"),
    ],
  };
}

function hipLift(t: number): Frame {
  const shoulder = pt(86, 249);
  const lean = mix(-91, -111, t);
  const hip = move(shoulder, lean + 180, LEN.torso);
  const k = kneeOf(hip, pt(203, ANKLE_Y), "high");
  const b = { ...k, hip, shoulder };
  const near = arm(shoulder, pt(158, 264), "body", 1);
  return {
    bones: bones(b, near),
    shapes: [
      line(pt(26, VIEW.floor), pt(240, VIEW.floor), 6, "pad"),
      ...farLeg(b),
      ...head(shoulder, -88),
      torso(hip, shoulder),
      muscle(hip, shoulder, "abs", "secondary"),
      ...leg(b.ankle, b.knee, hip, "body"),
      muscle(b.knee, hip, "hams", "secondary"),
      muscle(hip, shoulder, "glutes", "primary"),
      ...near.shapes,
    ],
  };
}

function backExtensionBench(t: number): Frame {
  const tilt = 45;
  const ankle = pt(78, 238);
  const knee = move(ankle, tilt, LEN.shank);
  const hip = move(knee, tilt, LEN.thigh);
  const lean = mix(128, tilt + 2, t);
  const shoulder = move(hip, lean, LEN.torso);
  const b = { ankle, knee, hip, shoulder };
  const near = arm(shoulder, off(shoulder, lean, -8, 22), "body", 0.85, {}, 1); // 腕は胸の前で組む
  const pad = off(hip, tilt, -26, 24);
  return {
    bones: bones(b, near),
    shapes: [
      floor(),
      line(pt(50, 268), pt(226, 268), 7, "metal"),
      line(pad, pt(pad.x + 6, 268), 9, "metal"),
      line(pt(78, 256), pt(pad.x + 2, 214), 7, "metal"),
      line(off(ankle, tilt, -14, -16), off(ankle, tilt, -14, 30), 7, "metal"),
      line(pt(70, 258), pt(70, 268), 9, "metal"),
      ...farLeg(b, tilt),
      ...head(shoulder, lean),
      torso(hip, shoulder),
      ...leg(ankle, knee, hip, "body", tilt),
      muscle(knee, hip, "hams", "secondary"),
      muscle(hip, shoulder, "glutes", "secondary"),
      muscle(hip, shoulder, "erectors", "primary"),
      line(move(pad, tilt, -18), move(pad, tilt, 16), 15, "pad"),
      circle(off(ankle, tilt, 10, -18), 9, "pad"),
      ...near.shapes,
    ],
  };
}

function backExtensionFloor(t: number): Frame {
  const hip = pt(158, 253);
  const lean = mix(90, 70, t);
  const shoulder = move(hip, lean, LEN.torso);
  const knee = move(hip, -91, LEN.thigh);
  const ankle = move(knee, -91, LEN.shank);
  const b = { ankle, knee, hip, shoulder };
  const near = arm(shoulder, off(shoulder, lean, 30, -4), "body", 0.55, {}, "high"); // 手は頭の横。ひじは手前に開く
  return {
    bones: bones(b, near),
    shapes: [
      line(pt(20, VIEW.floor), pt(300, VIEW.floor), 6, "pad"),
      ...head(shoulder, lean),
      torso(hip, shoulder),
      ...leg(ankle, knee, hip, "body", 155),
      muscle(knee, hip, "hams", "secondary"),
      muscle(hip, shoulder, "glutes", "secondary"),
      muscle(hip, shoulder, "erectors", "primary"),
      ...near.shapes,
    ],
  };
}

export const LOWER = {
  backSquat: { views: [{ label: "横から", frame: backSquat }] },
  deadlift: { views: [{ label: "横から", frame: deadlift }] },
  legCurl: { views: [{ label: "横から", frame: legCurl }] },
  legPress: { views: [{ label: "横から", frame: legPress }] },
  bulgarianSquat: { views: [{ label: "横から", frame: bulgarianSquat }] },
  lunge: { views: [{ label: "横から", frame: (t: number) => lunge(t) }] },
  bodyweightLunge: { views: [{ label: "横から", frame: (t: number) => lunge(t, false) }] },
  hipThrust: { views: [{ label: "横から", frame: hipThrust }] },
  hipLift: { views: [{ label: "横から", frame: hipLift }] },
  backExtension: { views: [{ label: "台で（ジム）", frame: backExtensionBench }, { label: "床で（自宅）", frame: backExtensionFloor }] },
};
