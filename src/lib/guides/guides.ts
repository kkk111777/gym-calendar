// 種目の動きの説明（2026-12-28 本人の希望）。文・出典・アニメーション・動画を、種目の ID で結びつける。
// 登録のない種目（自分で作った種目も）は null。画面は何も出さないだけで、エラーにはしない。
import { MORE_TEXTS } from "./texts-more.ts";
import { TEXTS as FIRST_TEXTS, type GuideText } from "./texts.ts";
import { VIDEOS, type GuideVideo } from "./videos.ts";

export type Guide = GuideText & { videos: GuideVideo[] };

const TEXTS: Record<string, GuideText> = { ...FIRST_TEXTS, ...MORE_TEXTS };
export const GUIDE_IDS = Object.keys(TEXTS);

export function guideFor(id: string | null | undefined): Guide | null {
  if (!id || !Object.hasOwn(TEXTS, id)) return null;
  return { ...TEXTS[id], videos: Object.hasOwn(VIDEOS, id) ? VIDEOS[id] : [] };
}

const HOLD = 0.5; // 開始・終了で少し止まる（秒）
/** 再生の時間（秒）→ 姿勢（0〜1）と、画面に出す言葉 */
export function poseAt(g: Pick<GuideText, "go" | "back" | "hold">, seconds: number): { t: number; say: string } {
  const hold = g.hold?.sec ?? HOLD;
  const s = seconds % (g.go.sec + g.back.sec + hold + HOLD);
  const ease = (x: number) => (1 - Math.cos(Math.PI * x)) / 2;
  if (s < g.go.sec) return { t: ease(s / g.go.sec), say: g.go.say };
  if (s < g.go.sec + hold) return { t: 1, say: g.hold?.say ?? g.go.say };
  if (s < g.go.sec + hold + g.back.sec) return { t: 1 - ease((s - g.go.sec - hold) / g.back.sec), say: g.back.say };
  return { t: 0, say: g.back.say };
}
