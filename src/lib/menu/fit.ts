// メニューを、使える時間に収める（フェーズ3 手順3-5-②、2027-01-02 本人承認）。計算だけで、DB には触らない。
//
// 決まり
// * v1.8 の計算（回復・疲れ・足りない部位）が作ったメニューから選ぶだけ。種目もセットも、元より増やさない
// * 全部入るなら、何も変えない
// * 入らなければ、土台（押す・引く・脚を1種目ずつ、各2セットまで）から、入るものを次の順に足す
//     1. まだ入っていない部位　2. 目的のセット数　3. 有酸素運動　4. 同じ部位の2種目め　5. 追加のセット
// * 同じ順位なら、優先したい部位 → 毎回やる種目 → この1週間で足りない部位、の順
// * 休憩・準備運動・ならし・予備は縮めない
// * 有酸素運動は 元の分数 → 10分 → 別の日 の順に短くする
// * 土台だけで予備の時間に食い込むなら、土台のまま何も足さない。使える時間も超えるなら「超えます」と正直に知らせる（over）
import type { Cardio, FitInput, FitResult, Removed } from "../engine/adapt.ts";
import { GROUPS, GROUP_LABEL, mark, type Group } from "../engine/config.ts";
import { mainGroups } from "../engine/model.ts";
import { menuList } from "../engine/proposal.ts";
import type { Item } from "../engine/progression.ts";
import { repsRange } from "./draft.ts";
import { cardioMinutes, menuTime, roomOf, TIME_RULE, timeKind, type TimeItem, type TimeKind, type TimeRule } from "./time.ts";

const BASE_SETS = 2;
const CARDIO_MIN = 10;
const CARDIO_STEP = 5;

export const itemTime = (it: Item, kind: TimeKind): TimeItem => ({
  kind,
  type: it.bw ? "reps_only" : "weight_reps",
  most: repsRange(it.repsText).repsMax,
  sets: it.sets,
  rest: it.restText,
  first: !!it.first,
});

export function makeFit(kindOf: (name: string) => TimeKind | undefined, priority: Group | null, rule: TimeRule = TIME_RULE) {
  return function fit({ ctx, items, cardio, minutes: limit, sel }: FitInput): FitResult {
    const { catalog, side, cfg, goalP } = ctx;
    const room = roomOf(limit, rule);
    const c0 = cardioMinutes(cardio?.text);
    const names = items.map((i) => i.name);
    const want = new Map(items.map((i) => [i.name, i.sets]));
    type Sets = Map<string, number>;
    const pick = (s: Sets) => items.filter((i) => s.has(i.name)).map((i) => ({ ...i, sets: s.get(i.name) as number }));
    const minutes = (s: Sets, c: number) => menuTime(pick(s).map((i) => itemTime(i, kindOf(i.name) ?? timeKind({ id: "" }))), c, rule).total;
    const fits = (s: Sets, c: number) => minutes(s, c) <= room + 1e-9;
    const same: FitResult = { items, removed: [], cardio, time: { limit, dropped: [], reduced: [], cardioFrom: null, over: false } };
    if (!items.length || fits(want, c0)) return same;

    // 順位
    const mains = (n: string) => mainGroups(catalog[n]);
    const A = menuList(cfg, catalog, side, "A");
    const B = menuList(cfg, catalog, side, "B");
    const every = (n: string) => A.includes(n) && B.includes(n);
    const score = (n: string) => GROUPS.reduce((s, g) => s + (catalog[n].weights[g] * (sel.need?.[g] ?? 0)) / Math.max(1, sel.target?.sets ?? 1), 0);
    const first = (n: string) => (priority && mains(n).includes(priority) ? 1 : 0);
    const rank = names.slice().sort((a, b) => first(b) - first(a) || Number(every(b)) - Number(every(a)) || score(b) - score(a) || names.indexOf(a) - names.indexOf(b));

    // 土台
    let cur: Sets = new Map();
    const covers = (s: Sets, gs: Group[]) => [...s.keys()].some((n) => mains(n).some((g) => gs.includes(g)));
    const low = (n: string) => Math.min(BASE_SETS, want.get(n) as number);
    const regions: Group[][] = side ? GROUPS.map((g) => [g]) : [["push"], ["pull"], ["quad", "post"]];
    for (const gs of regions) {
      if (covers(cur, gs)) continue;
      const n = rank.find((x) => mains(x).some((g) => gs.includes(g)));
      if (n) cur.set(n, low(n));
    }
    if (!cur.size) cur.set(rank[0], low(rank[0]));
    let c = Math.min(c0, CARDIO_MIN);
    if (c > 0 && !fits(cur, c)) c = 0;
    const over = minutes(cur, c) > limit;

    if (fits(cur, c)) {
      const put = (n: string, sets: number) => {
        const next = new Map(cur).set(n, sets);
        if (!fits(next, c)) return false;
        cur = next;
        return true;
      };
      const normal = (n: string) => Math.min(want.get(n) as number, goalP.sets.min);
      // 1. まだ入っていない部位
      for (const g of GROUPS) if (!covers(cur, [g])) rank.filter((n) => mains(n).includes(g)).some((n) => put(n, low(n)));
      // 2. 目的のセット数
      for (const n of rank) while (cur.has(n) && (cur.get(n) as number) < normal(n) && put(n, (cur.get(n) as number) + 1));
      // 3. 有酸素運動
      for (let k = c ? c + CARDIO_STEP : Math.min(c0, CARDIO_MIN); k > 0 && c < c0; k += CARDIO_STEP) {
        const t = Math.min(k, c0);
        if (!fits(cur, t)) break;
        c = t;
      }
      // 4. 同じ部位の2種目め
      for (const n of rank) if (!cur.has(n)) void (put(n, normal(n)) || put(n, low(n)));
      // 5. 追加のセット
      for (const n of rank) while (cur.has(n) && (cur.get(n) as number) < (want.get(n) as number) && put(n, (cur.get(n) as number) + 1));
    }

    const why = `使える時間（${limit}分）に収めるため`;
    const kept = pick(cur).map((it) => {
      const from = want.get(it.name) as number;
      if (it.sets === from) return it;
      // 「1セット増やす」という理由は、増やさなくなったので言いかえる
      const adjust = (it.adjust ?? []).map((a) => a.replace("1セット増やして、刺激を増やします。", "1セット増やすところですが、今回は時間の都合で見送ります。"));
      return { ...it, setNote: undefined, adjust: [...adjust, `${why}、${from}セットを${it.sets}セットにしました。休憩は短くしていません。${mark("仮定")}`] };
    });
    const removed: Removed[] = names
      .filter((n) => !cur.has(n))
      .map((n) => {
        const mate = kept.find((k) => mains(k.name).some((g) => mains(n).includes(g)));
        const label = mains(n).map((g) => GROUP_LABEL[g]).join("・");
        return { name: n, why: `${why}、今回は外しました。${mate ? `${label}は${mate.name}で鍛えます。` : label ? `${label}は、次の回で選ばれやすくなります。` : ""}休憩は短くしていません。${mark("仮定")}` };
      });
    return {
      items: kept,
      removed,
      cardio: cardio && c !== c0 ? shorter(cardio, c0, c, why) : cardio,
      time: { limit, dropped: removed.map((r) => r.name), reduced: kept.filter((k) => k.sets !== want.get(k.name)).map((k) => k.name), cardioFrom: c !== c0 ? c0 : null, over },
    };
  };
}

function shorter(cardio: Cardio, from: number, to: number, why: string): Cardio {
  const rest = `残りは別の日や、ジムの外で歩くなどで補えます。${mark("仮定")} ${cardio.reason}`;
  if (to === 0) return { text: "今日はやらない（別の日にする）", minutes: 0, reason: `${why}、有酸素運動（${from}分）は別の日にします。${mark("仮定")} ${cardio.reason}` };
  return { text: `${to}分${cardio.text.slice(Math.max(0, cardio.text.indexOf("（")))}`, minutes: to, reason: `${why}、${from}分を${to}分にしました。${rest}` };
}
