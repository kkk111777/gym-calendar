// フェーズ3 手順3-1：v1.8 の計算テスト（test/run-tests.js、127件）を新しい計算（src/lib/engine）で流す。
// 使い方（gym-calendar フォルダで）：npm run test:engine
// テストの中身（名前・入力・期待する答え）は v1.8 から1文字も変えていない。変えたのは読み込み方だけ
// （v1.8 は .gs ファイルを vm で読み込んでいた → ここでは TypeScript の計算を import する）。
// v1.8 と同じく日本時間で動かす（計算が端末の時間帯で日付を決めるため。時間帯の対応は手順3-2）。
// v1.8 のテストに使っていない変数が2つあるが、中身を変えないためにそのままにする
/* eslint-disable @typescript-eslint/no-unused-vars */
process.env.TZ = 'Asia/Tokyo';
import * as G from '../src/lib/engine/index.ts';

let pass = 0, fail = 0;
function check(name, cond, detail) {
  if (cond) { pass++; console.log('  OK  ' + name); }
  else { fail++; console.log('  NG  ' + name + (detail !== undefined ? '  → ' + JSON.stringify(detail) : '')); }
}

const EX_ROWS = [
  { '種類': '種目', '名前または文': 'ベンチプレス', '押す': 1, '引く': 0, '脚の前': 0, '体の背面': 0, '自重': 'いいえ' },
  { '種類': '種目', '名前または文': '懸垂', '押す': 0, '引く': 1, '脚の前': 0, '体の背面': 0, '自重': 'はい' },
  { '種類': '種目', '名前または文': 'スクワット', '押す': 0, '引く': 0, '脚の前': 1, '体の背面': 0.5, '自重': 'いいえ' },
  { '種類': '種目', '名前または文': 'デッドリフト', '押す': 0, '引く': 0.5, '脚の前': 0.5, '体の背面': 1, '自重': 'いいえ' },
];

/** セッションを行の形で作る。exs: [{name, w, reps:[...], rir, unusual}] */
function makeData(list) {
  const setRows = [], condRows = [];
  list.forEach(function (s, i) {
    const id = 'S' + i;
    const t = new Date(s.time);
    s.exs.forEach(function (ex) {
      ex.reps.forEach(function (r, k) {
        const lastSet = k === ex.reps.length - 1;
        setRows.push({ '記録ID': id, '日時': t, '種目': ex.name, 'セット番号': k + 1, '重量kg': ex.w, '回数': r,
          'RIR': lastSet && ex.rir !== undefined && ex.rir !== null ? ex.rir : '', 'いつもと違う': lastSet && ex.unusual ? 'はい' : '' });
      });
    });
    const c = s.cond || { sleep: 7, fatigue: 2, soreness: 2 };
    condRows.push({ '記録ID': id, '日時': t, '種類': 'ジムの後', '睡眠時間': c.sleep, '疲労感': c.fatigue, '筋肉痛': c.soreness });
    if (s.check) condRows.push({ '記録ID': '', '日時': new Date(s.check.time), '種類': '前日', '睡眠時間': s.check.sleep, '疲労感': s.check.fatigue, '筋肉痛': 2 });
  });
  const catalog = G.buildCatalog(EX_ROWS);
  const built = G.buildSessions(setRows, condRows, catalog);
  return { sessions: built.sessions, conds: built.conds, catalog: catalog, cfg: G.defaultSettings(), quotes: [] };
}

/** 提案のうちベンチプレス */
function bench(p) { return p.items.filter(function (x) { return x.name === 'ベンチプレス'; })[0]; }

/** 3日おきの日付 */
function day(n, h) { const d = new Date('2026-11-02T19:00:00+09:00'); d.setDate(d.getDate() + n * 3); if (h) d.setHours(h); return d.toISOString(); }

console.log('\n[1] RIRを押さずに保存 → RIRは空欄・推定1RMは計算しない・提案は出る');
{
  const d = makeData([
    { time: day(0), exs: [{ name: 'ベンチプレス', w: 60, reps: [10, 10, 9] }] },
    { time: day(1), exs: [{ name: 'ベンチプレス', w: 60, reps: [10, 10, 10] }] },
  ]);
  const ex = d.sessions[1].exercises[0];
  check('RIRが null', ex.rir === null, ex.rir);
  check('推定1RMが null', ex.e1rm === null, ex.e1rm);
  const p = G.buildProposal(d, new Date(day(1, 21)), []);
  check('提案が出る', !p.empty && p.items.some(function (it) { return it.name === 'ベンチプレス' && !it.first; }), p.items);
}

console.log('\n[2] RIR不明で上限まで → 1回目は同じ重量、2回続けば+2.5%');
{
  const d1 = makeData([
    { time: day(0), exs: [{ name: 'ベンチプレス', w: 60, reps: [10, 10, 10] }] },
    { time: day(1), exs: [{ name: 'ベンチプレス', w: 60, reps: [12, 12, 12] }] },
  ]);
  const p1 = G.buildProposal(d1, new Date(day(1, 21)), []);
  check('1回目は60kgのまま（ルール8）', bench(p1).weight === 60 && bench(p1).rule === 8, bench(p1));
  const d2 = makeData([
    { time: day(0), exs: [{ name: 'ベンチプレス', w: 60, reps: [12, 12, 12] }] },
    { time: day(1), exs: [{ name: 'ベンチプレス', w: 60, reps: [12, 12, 12] }] },
  ]);
  const p2 = G.buildProposal(d2, new Date(day(1, 21)), []);
  check('2回続けば62.5kg（60×2.5%=1.5→2.5kg刻みで最低2.5kg）', bench(p2).weight === 62.5 && bench(p2).rule === 8, bench(p2));
}

console.log('\n[3]「低下」1回では基本時間が変わらず、2回続くと変わる');
{
  // 基準づくり3回 → 4回目と5回目で低下（控えめの段階）
  const base = [100, 100, 100].map(function (w, i) { return { time: day(i), exs: [{ name: 'スクワット', w: 100, reps: [8, 8, 8], rir: 2 }] }; });
  const drop1 = base.concat([{ time: day(3), exs: [{ name: 'スクワット', w: 100, reps: [8, 8, 6], rir: 1 }] }]);
  const d1 = makeData(drop1);
  const r1 = G.replay(d1.sessions, d1.cfg, d1.catalog, G.goalParams(d1.cfg));
  check('1回目の低下の判定が「低下」', r1.judgments['S3|スクワット'] === '低下', r1.judgments);
  check('1回では脚の前が48時間のまま', r1.base.quad === 48, r1.base);
  const drop2 = drop1.concat([{ time: day(4), exs: [{ name: 'スクワット', w: 100, reps: [8, 7, 6], rir: 1 }] }]);
  const d2 = makeData(drop2);
  const r2 = G.replay(d2.sessions, d2.cfg, d2.catalog, G.goalParams(d2.cfg));
  check('2回続くと+6時間（控えめの段階）', r2.base.quad === 54, r2.base);
  check('補助の筋群（体の背面）は変わらない', r2.base.post === 48, r2.base);
  check('変更履歴が1行増える', r2.log.length === 1 && r2.log[0].after === '54時間', r2.log);

  // 通常の段階（使える記録8回以上）では +12時間
  const many = [];
  for (let i = 0; i < 7; i++) many.push({ time: day(i), exs: [{ name: 'スクワット', w: 100, reps: [8, 8, 8], rir: 2 }] });
  many.push({ time: day(7), exs: [{ name: 'スクワット', w: 100, reps: [8, 8, 6], rir: 1 }] });
  many.push({ time: day(8), exs: [{ name: 'スクワット', w: 100, reps: [8, 8, 6], rir: 1 }] });
  const d3 = makeData(many);
  const r3 = G.replay(d3.sessions, d3.cfg, d3.catalog, G.goalParams(d3.cfg));
  check('通常の段階では+12時間', r3.base.quad === 60, r3.base);
}

console.log('\n[4] 睡眠6時間未満・「いつもと違う」・RIR不明の日は「使わない」で、連続の数が変わらない');
{
  const list = [100, 100, 100].map(function (w, i) { return { time: day(i), exs: [{ name: 'スクワット', w: 100, reps: [8, 8, 8], rir: 2 }] }; });
  list.push({ time: day(3), exs: [{ name: 'スクワット', w: 100, reps: [8, 8, 6], rir: 1 }] });            // 低下1
  list.push({ time: day(4), exs: [{ name: 'スクワット', w: 100, reps: [6, 6, 5], rir: 0 }], cond: { sleep: 5, fatigue: 3, soreness: 2 } }); // 睡眠不足
  list.push({ time: day(5), exs: [{ name: 'スクワット', w: 100, reps: [6, 6, 5], rir: 0, unusual: true }] }); // いつもと違う
  list.push({ time: day(6), exs: [{ name: 'スクワット', w: 100, reps: [6, 6, 5] }] });                      // RIR不明
  const d = makeData(list);
  const r = G.replay(d.sessions, d.cfg, d.catalog, G.goalParams(d.cfg));
  check('睡眠不足の日は使わない', /使わない（睡眠5時間）/.test(r.judgments['S4|スクワット']), r.judgments['S4|スクワット']);
  check('いつもと違う日は使わない', /いつもと違う/.test(r.judgments['S5|スクワット']), r.judgments['S5|スクワット']);
  check('RIR不明の日は使わない', /RIR不明/.test(r.judgments['S6|スクワット']), r.judgments['S6|スクワット']);
  check('低下の連続は1のまま', r.exState['スクワット'].drop === 1, r.exState['スクワット'].drop);
  check('基本時間は48のまま', r.base.quad === 48, r.base);
}

console.log('\n[5] 基本時間は48時間未満にも72時間超にもならない');
{
  const list = [];
  for (let i = 0; i < 8; i++) list.push({ time: day(i), exs: [{ name: 'ベンチプレス', w: 60, reps: [10, 10, 10], rir: 2 }] });
  let w = 60;
  for (let i = 8; i < 20; i++) { w -= 0; list.push({ time: day(i), exs: [{ name: 'ベンチプレス', w: 60, reps: [10, 10, 10 - (i - 7)], rir: 0 }] }); }
  const d = makeData(list);
  const r = G.replay(d.sessions, d.cfg, d.catalog, G.goalParams(d.cfg));
  check('上限72時間で止まる', r.base.push === 72, r.base);
  check('上限でさらに低下が続くと「1セット減らす」になる', !!r.pendingReduce.push || r.log.some(function (l) { return l.item === 'セット数'; }), r.log.map(function (l) { return l.item; }));
  // 好調が続いても48時間未満にならない
  const up = [];
  for (let i = 0; i < 20; i++) up.push({ time: day(i), exs: [{ name: 'ベンチプレス', w: 60 + i * 2.5, reps: [10, 10, 10], rir: 2 }] });
  const d2 = makeData(up);
  const r2 = G.replay(d2.sessions, d2.cfg, d2.catalog, G.goalParams(d2.cfg));
  check('下限48時間を割らない', r2.base.push === 48, r2.base);
}

console.log('\n[6] 行けない曜日・時間帯の外・予定とその前後30分には候補が出ない');
{
  const cfg = G.defaultSettings();
  cfg.days = '月,水,金';
  // 2026-11-02 は月曜
  const now = new Date('2026-11-02T08:00:00+09:00');
  const earliest = new Date('2026-11-02T08:00:00+09:00');
  const ev = [
    { start: +new Date('2026-11-02T18:00:00+09:00'), end: +new Date('2026-11-02T19:30:00+09:00'), allDay: false, mine: false, declined: false },
    { start: +new Date('2026-11-04T00:00:00+09:00'), end: +new Date('2026-11-05T00:00:00+09:00'), allDay: true, mine: false, declined: false },
  ];
  const c = G.findCandidates(earliest, ev, cfg, now);
  const fmt = function (x) { return x.start.toLocaleString('ja-JP'); };
  check('候補は3つ', c.length === 3, c.map(fmt));
  check('1つ目は月曜20:00（18:00〜19:30の予定＋30分を避ける）', c[0] && c[0].start.getTime() === +new Date('2026-11-02T20:00:00+09:00'), c.map(fmt));
  check('水曜（終日の予定）と火・木（行けない曜日）は出ない', c.every(function (x) { return [1, 5].indexOf(x.start.getDay()) >= 0; }), c.map(fmt));
  check('時間帯（18:00-22:00）の中に収まる', c.every(function (x) { return x.start.getHours() >= 18 && x.end.getHours() * 60 + x.end.getMinutes() <= 22 * 60; }), c.map(fmt));
  const ev2 = ev.concat([{ start: +new Date('2026-11-06T19:00:00+09:00'), end: +new Date('2026-11-06T21:00:00+09:00'), allDay: false, mine: false, declined: false }]);
  const c2 = G.findCandidates(earliest, ev2, cfg, now);
  check('金曜は18:00〜22:00の間に90分の空きがないので飛ばす', c2.every(function (x) { return x.start.toISOString().slice(0, 10) !== '2026-11-06'; }), c2.map(fmt));
  const ev3 = [{ start: +new Date('2026-11-02T18:00:00+09:00'), end: +new Date('2026-11-02T22:00:00+09:00'), allDay: false, mine: false, declined: true }];
  const c3 = G.findCandidates(earliest, ev3, cfg, now);
  check('「不参加」の予定は無視する', c3[0].start.getTime() === +new Date('2026-11-02T18:00:00+09:00'), c3.map(fmt));
}

console.log('\n[8] 推定1RMが下がっても、筋肥大の評価は週のセット数と回数だけで決まる');
{
  const list = [];
  for (let i = 0; i < 6; i++) list.push({ time: day(i), exs: [
    { name: 'ベンチプレス', w: 60, reps: i < 3 ? [12, 12, 12] : [8, 8, 8], rir: i < 3 ? 2 : 0 },
    { name: '懸垂', w: 0, reps: [10, 10, 10], rir: 2 },
    { name: 'スクワット', w: 100, reps: [10, 10, 10, 10], rir: 2 },
    { name: 'デッドリフト', w: 110, reps: [5, 5, 5], rir: 2 },
  ] });
  const d = makeData(list);
  const end = new Date(list[5].time);
  const r = G.replay(d.sessions, d.cfg, d.catalog, G.goalParams(d.cfg));
  const ev = G.evaluate(d.sessions, r, d.catalog, d.cfg, end);
  const ws = ev.weeklySets;
  check('デッドリフト3セット → 体の背面3・引く1.5・脚の前1.5', (function () {
    const f = G.fractionalSets(d.sessions[0], d.catalog);
    return f.post === 3 + 2 && f.pull === 1.5 + 3 && f.quad === 4 + 1.5;
  })(), G.fractionalSets(d.sessions[0], d.catalog));
  check('評価の文に推定1RMを使っていない', ev.summary === '刺激は足りている' || ev.summary === '刺激が足りない', ev.summary);
  const d2 = makeData(list.map(function (s) { return { time: s.time, exs: s.exs.map(function (e) { return Object.assign({}, e, { rir: 2, reps: e.reps.map(function () { return 12; }) }); }) }; }));
  const r2 = G.replay(d2.sessions, d2.cfg, d2.catalog, G.goalParams(d2.cfg));
  const ev2 = G.evaluate(d2.sessions, r2, d2.catalog, d2.cfg, end);
  check('推定1RMが違っても筋肥大の評価は同じ', ev.summary === ev2.summary, [ev.summary, ev2.summary, ws]);
}

console.log('\n[追加] 重量の各ルール');
{
  const cfg = G.defaultSettings();
  const P = function (list, now, check) {
    const d = makeData(list);
    if (check) d.conds.push({ id: '', time: new Date(check.time), type: '前日', sleep: check.sleep, fatigue: check.fatigue, soreness: 2 });
    const name = list[list.length - 1].exs[0].name;
    return G.buildProposal(d, new Date(now), []).items.filter(function (x) { return x.name === name; })[0];
  };
  const b = function (reps, rir, w) { return { name: 'ベンチプレス', w: w || 60, reps: reps, rir: rir }; };
  let it = P([{ time: day(0), exs: [b([12, 12, 12], 4)] }], day(0, 22));
  check('ルール5：RIR4（目標1〜2より2以上多い）→ +5%（3kg→2.5kg刻みで2.5kg）', it.rule === 5 && it.weight === 62.5, it);
  it = P([{ time: day(0), exs: [b([12, 12, 12], 2, 100)] }], day(0, 22));
  check('ルール6：RIR2 → +2.5%（100kgなら+2.5kg）', it.rule === 6 && it.weight === 102.5, it);
  it = P([{ time: day(0), exs: [b([12, 12, 12], 0)] }], day(0, 22));
  check('ルール7：RIR0 → 同じ', it.rule === 7 && it.weight === 60, it);
  it = P([{ time: day(0), exs: [b([10, 9, 7], 0)] }], day(0, 22));
  check('ルール4：下限未満 → 同じ', it.rule === 4 && it.weight === 60, it);
  it = P([{ time: day(0), exs: [b([10, 9, 7], 0)] }, { time: day(1), exs: [b([9, 7, 6], 0)] }], day(1, 22));
  check('ルール3：2回続けて下限未満 → 10%下げる（54kg→55kg）', it.rule === 3 && it.weight === 55, it);
  it = P([{ time: day(0), exs: [b([12, 12, 12], 2)] }], day(0, 22), { time: day(0, 23), sleep: 5, fatigue: 2 });
  check('ルール2：前日チェックの睡眠5時間 → 増やさない', it.rule === 2 && it.weight === 60, it);
  it = P([{ time: '2026-09-01T19:00:00+09:00', exs: [b([12, 12, 12], 2)] }], '2026-10-01T19:00:00+09:00');
  check('ルール1：21日以上空いた → 同じ', it.rule === 1 && it.weight === 60, it);
  it = P([{ time: day(0), exs: [b([10, 10, 9], 2)] }], day(0, 22));
  check('ルール9：それ以外 → 同じ重量で回数+1', it.rule === 9 && it.weight === 60, it);
  it = P([{ time: day(0), exs: [{ name: '懸垂', w: 0, reps: [12, 12, 12], rir: 2 }] }], day(0, 22));
  check('自重の種目は回数の目標を+1', it.weight === 0 && /13回を目標/.test(it.repsText), it);
}

console.log('\n[追加] 回復の推定とメモ');
{
  const d = makeData([{ time: day(0), exs: [{ name: 'スクワット', w: 100, reps: [8, 8, 8, 8, 8, 8, 8, 8], rir: 0 }], cond: { sleep: 7, fatigue: 4, soreness: 4 } }]);
  const p = G.buildProposal(d, new Date(day(0, 21)), []);
  const quad = p.recovery.filter(function (r) { return r.group === 'quad'; })[0];
  check('脚の前：48+24+24+24+12=132 → 最大96時間', quad.hours === 96, quad);
  const memo = G.buildMemo(p, d.cfg, { text: 'テスト', speaker: '誰か', source: '出典' });
  check('メモに「推定」と「無理しない」と名言がある', /推定/.test(memo) && /無理しないでください/.test(memo) && /「テスト」— 誰か/.test(memo), memo);
  check('メモはメニューが一番上', memo.indexOf('【今日のメニュー】') === 0, memo.slice(0, 40));
  check('メモに専門用語（RIR・換算・【仮定】）が出ない', !/RIR|換算|【仮定】|【論文】|【指針】/.test(memo), memo);
}

console.log('\n[追加] リセット');
{
  const list = [];
  for (let i = 0; i < 5; i++) list.push({ time: day(i), exs: [{ name: 'スクワット', w: 100, reps: i < 3 ? [8, 8, 8] : [8, 8, 6], rir: i < 3 ? 2 : 1 }] });
  const d = makeData(list);
  d.cfg.resetAt = new Date(day(4, 23)).toISOString();
  const r = G.replay(d.sessions, d.cfg, d.catalog, G.goalParams(d.cfg));
  check('リセット後は初期値48時間に戻る', r.base.quad === 48, r.base);
  check('履歴にリセットが残る', r.log.some(function (l) { return l.item === 'リセット'; }), r.log);
}

console.log('\n[追加] 目的ごとのメニュー');
{
  const rows = EX_ROWS.concat([
    { '種類': '種目', '名前または文': 'インクラインダンベルプレス', '押す': 1, '引く': 0, '脚の前': 0, '体の背面': 0, '自重': 'いいえ', '刻みkg': 1 },
    { '種類': '種目', '名前または文': 'レッグカール', '押す': 0, '引く': 0, '脚の前': 0, '体の背面': 1, '自重': 'いいえ' },
    { '種類': '種目', '名前または文': '腕立て伏せ', '押す': 1, '引く': 0, '脚の前': 0, '体の背面': 0, '自重': 'はい' },
    { '種類': '種目', '名前または文': 'ルーマニアンデッドリフト', '押す': 0, '引く': 0.5, '脚の前': 0, '体の背面': 1, '自重': 'いいえ' },
  ]);
  const mk = function (goal, list) {
    const d = makeData(list);
    d.catalog = G.buildCatalog(rows);
    d.cfg.goal = goal;
    d.cfg.menu_hyp_b = 'なし'; d.cfg.menu_str_b = 'なし'; d.cfg.menu_hlt_b = 'なし'; // メニューBは下の [v1.6] で確かめる
    return d;
  };
  const names = function (p) { return p.items.map(function (x) { return x.name; }).join(','); };
  const hist = [{ time: day(0), exs: [{ name: 'ベンチプレス', w: 60, reps: [10, 10, 10], rir: 2 }, { name: 'スクワット', w: 100, reps: [10, 10, 10], rir: 2 }] }];
  const now = new Date(day(0, 22));
  const pH = G.buildProposal(mk('筋肥大', hist), now, []);
  check('筋肥大は6種目（大きい種目から）', names(pH) === 'スクワット,ベンチプレス,デッドリフト,懸垂,インクラインダンベルプレス,レッグカール', names(pH));
  const pS = G.buildProposal(mk('筋力向上', hist), now, []);
  check('筋力向上はBIG3と懸垂', names(pS) === 'スクワット,ベンチプレス,デッドリフト,懸垂', names(pS));
  const pL = G.buildProposal(mk('健康維持', hist), now, []);
  check('健康維持は腕立て伏せ・ルーマニアンデッドリフトを含む', names(pL) === 'スクワット,腕立て伏せ,懸垂,ルーマニアンデッドリフト', names(pL));
  const inc = pH.items.filter(function (x) { return x.name === 'インクラインダンベルプレス'; })[0];
  check('初めての種目は「重さは自分で選ぶ」・セット数は下限', inc.first && G.weightText(inc) === '重さは自分で選ぶ' && inc.sets === 3, inc);
  const d2 = mk('筋肥大', hist); d2.cfg.menu_hyp = 'ベンチプレス,存在しない種目';
  check('設定で変えたメニューが使われ、一覧にない種目は飛ばす', names(G.buildProposal(d2, now, [])) === 'ベンチプレス', names(G.buildProposal(d2, now, [])));
  const d3 = mk('筋肥大', hist); d3.cfg.split = '上下交互';
  check('上下交互なら次にやる側（下半身）だけ', names(G.buildProposal(d3, now, [])) === 'スクワット,デッドリフト,レッグカール', names(G.buildProposal(d3, now, [])));
  const d4 = mk('筋力向上', [{ time: day(0), exs: [{ name: 'ベンチプレス', w: 60, reps: [10, 10, 10], rir: 2 }] }]);
  d4.cfg.menu_str = '';
  check('メニューが空なら前回と同じ種目', names(G.buildProposal(d4, now, [])) === 'ベンチプレス', names(G.buildProposal(d4, now, [])));
  const memo = G.buildMemo(pH, d2.cfg, null);
  check('メモに初めての種目が「重さは自分で選ぶ」で出る', /インクラインダンベルプレス 重さは自分で選ぶ/.test(memo), memo);
}

console.log('\n[追加] 目的を変えたときの重さの換算');
{
  // 筋肥大で 60kg×12回 RIR2 → 筋力向上（3〜6回、RIR2〜3）: 60×(1+14/30)=88 → 88/(1+8/30)=69.47 → 67.5kg
  const d = makeData([{ time: day(0), exs: [{ name: 'ベンチプレス', w: 60, reps: [12, 12, 12], rir: 2 }] }]);
  d.cfg.goal = '筋力向上';
  const it = bench(G.buildProposal(d, new Date(day(0, 22)), []));
  check('筋肥大→筋力向上：60kg×12回 → 67.5kg・3〜6回', it.rule === 0 && it.weight === 67.5 && it.repsText === '3〜6回', it);
  // 筋力向上で 80kg×5回 RIR不明 → 筋肥大（8〜12回、RIR1〜2）: RIR0として 80×(1+5/30)=93.3 → 93.3/(1+13/30)=65.1 → 65kg
  const d2 = makeData([{ time: day(0), exs: [{ name: 'ベンチプレス', w: 80, reps: [5, 5, 5] }] }]);
  const it2 = bench(G.buildProposal(d2, new Date(day(0, 22)), []));
  check('筋力向上→筋肥大：80kg×5回（RIR不明）→ 65kg、理由に「未記入なので軽めに」', it2.rule === 0 && it2.weight === 65 && /未記入なので.*軽めに計算/.test(it2.reason), it2);
  // 7回（下限8から1回だけ足りない）は換算しない
  const d3 = makeData([{ time: day(0), exs: [{ name: 'ベンチプレス', w: 60, reps: [8, 7, 7], rir: 0 }] }]);
  check('1回足りないだけなら換算しない（ルール4）', bench(G.buildProposal(d3, new Date(day(0, 22)), [])).rule === 4);
  // 自重は重さを変えず回数を目的に合わせる
  const d4 = makeData([{ time: day(0), exs: [{ name: '懸垂', w: 0, reps: [14, 13, 12], rir: 2 }] }]);
  d4.cfg.goal = '筋力向上'; d4.cfg.menu_str_b = 'なし';
  const it4 = G.buildProposal(d4, new Date(day(0, 22)), []).items.filter(function (x) { return x.name === '懸垂'; })[0];
  check('自重は回数を目的の範囲に', it4.rule === 0 && it4.repsText === '3〜6回', it4);
}

console.log('\n[追加] 種目ごとの重さの刻み');
{
  const rows = EX_ROWS.concat([{ '種類': '種目', '名前または文': 'インクラインダンベルプレス', '押す': 1, '引く': 0, '脚の前': 0, '体の背面': 0, '自重': 'いいえ', '刻みkg': 1 }]);
  const d = makeData([{ time: day(0), exs: [{ name: 'インクラインダンベルプレス', w: 20, reps: [12, 12, 12], rir: 2 }] }]);
  d.catalog = G.buildCatalog(rows);
  d.sessions = G.buildSessions([], [], d.catalog).sessions.concat(d.sessions);
  d.cfg.menu_hyp = 'インクラインダンベルプレス';
  const it = G.buildProposal(d, new Date(day(0, 22)), []).items[0];
  check('ダンベル20kg（1kg刻み）は+1kg → 21kg', it.weight === 21, it);
}

console.log('\n[v1.5] その日の体の状態に合わせたメニュー');
{
  const full = function (o) {
    o = o || {};
    return [
      { name: 'スクワット', w: 100, reps: [8, 8, 8, 8], rir: 2 },
      { name: 'ベンチプレス', w: 60, reps: [10, 10, 10, 10], rir: 2 },
      { name: 'デッドリフト', w: 110, reps: [8, 8, 8], rir: o.dlRir === undefined ? 2 : o.dlRir },
      { name: '懸垂', w: 0, reps: [10, 10, 10], rir: 2 },
    ];
  };
  const one = function (opts, check, cond) {
    const d = makeData([{ time: day(0), exs: full(opts), cond: cond }]);
    if (check) d.conds.push({ id: '', time: new Date(day(1, 21)), type: '前日', sleep: check.sleep, fatigue: check.fatigue, soreness: check.soreness === undefined ? 2 : check.soreness });
    d.cfg.menu_hyp = 'スクワット,ベンチプレス,デッドリフト,懸垂';
    return d;
  };
  const it = function (p, n) { return p.items.filter(function (x) { return x.name === n; })[0]; };
  const nowAt = new Date(day(1, 22));

  let p = G.buildProposal(one(), nowAt, []);
  check('前日チェックなし・疲れの合図なし → 通常', p.ready.label === '通常', p.ready);
  check('通常ならメニューは目的のまま4種目', p.items.length === 4 && !p.items.some(function (x) { return x.light; }), p.items.map(function (x) { return x.name; }));
  check('重視すること（筋肥大）が出る', /あと1〜2回/.test(p.focus[0]), p.focus);

  p = G.buildProposal(one({}, { sleep: 7, fatigue: 4 }), nowAt, []);
  check('疲労感4 → やや疲れ', p.ready.label === 'やや疲れ', p.ready);
  check('全身の疲れ → セット数を1つ減らす（4→3）', it(p, 'ベンチプレス').sets === 3, it(p, 'ベンチプレス'));
  check('重なりやすい組：後のデッドリフトを軽め（110→97.5kg・3セット）', it(p, 'デッドリフト').light && it(p, 'デッドリフト').weight === 97.5, it(p, 'デッドリフト'));
  check('先のスクワットは軽めにしない', !it(p, 'スクワット').light, it(p, 'スクワット'));
  check('変更点に理由つきで出る', p.changes.some(function (c) { return /デッドリフト/.test(c.what) && /重なりやすい/.test(c.why); }), p.changes);

  p = G.buildProposal(one({}, { sleep: 5.5, fatigue: 2 }), nowAt, []);
  check('睡眠5.5時間 → やや疲れ・余裕を1回多く（あと2〜3回）', p.ready.label === 'やや疲れ' && it(p, 'ベンチプレス').rirText === 'あと2〜3回できるところで止める', it(p, 'ベンチプレス'));
  check('睡眠不足ではセット数は減らさない（原因で対応を変える）', it(p, 'ベンチプレス').sets === 4, it(p, 'ベンチプレス'));

  p = G.buildProposal(one({}, { sleep: 7, fatigue: 2, soreness: 4 }), nowAt, []);
  check('筋肉痛4 → 前回鍛えた筋群の種目だけ1セット減らす', it(p, 'ベンチプレス').sets === 3 && it(p, 'ベンチプレス').adjust.some(function (a) { return /筋肉痛/.test(a); }), it(p, 'ベンチプレス'));

  p = G.buildProposal(one({}, { sleep: 5.5, fatigue: 5 }), nowAt, []);
  check('睡眠5.5＋疲労感5 → 強い疲れ', p.ready.label === '強い疲れ', p.ready);
  check('強い疲れ → デッドリフトを外す', !it(p, 'デッドリフト') && p.changes.some(function (c) { return c.what === '外した：デッドリフト'; }), p.changes);
  check('強い疲れ → セット数は下限・重さは増やさない', p.items.every(function (x) { return x.sets === 3; }) && it(p, 'ベンチプレス').weight <= 60, p.items);

  p = G.buildProposal(one({}, { sleep: 4.5, fatigue: 5 }), nowAt, []);
  check('睡眠4.5＋疲労感5 → 休養をすすめる', p.ready.label === '休養をすすめる' && /休養/.test(p.focus[0]), p.ready);
  check('休養 → 候補は翌日以降・全部軽め', p.candidates[0].start >= G.addDays(G.startOfDay(new Date(day(1, 21))), 1) && p.items.every(function (x) { return x.light; }), p.items);
}

console.log('\n[v1.5] 一部の筋群だけ回復が遅いとき（部分メニュー）');
{
  const d = makeData([{ time: day(0), exs: [
    { name: 'スクワット', w: 100, reps: [8, 8, 8], rir: 2 },
    { name: 'ベンチプレス', w: 60, reps: [10, 10, 10], rir: 2 },
    { name: 'デッドリフト', w: 110, reps: [8, 8, 8], rir: 0 },
    { name: '懸垂', w: 0, reps: [10, 10, 10], rir: 2 },
  ] }]);
  d.cfg.menu_hyp = 'スクワット,ベンチプレス,デッドリフト,懸垂';
  const p = G.buildProposal(d, new Date(day(0, 21)), []);
  const c0 = p.candidates[0];
  check('デッドで限界まで → 体の背面だけ72時間で、早めの部分メニューが1つ目の候補', c0.kind === 'partial' && c0.blocked.join() === 'post', c0 && { kind: c0.kind, blocked: c0.blocked });
  check('部分メニューはデッドリフトを外し、ほかは残す', c0.plan.items.map(function (x) { return x.name; }).join() === 'スクワット,ベンチプレス,懸垂', c0.plan.items.map(function (x) { return x.name; }));
  check('おすすめは全身の候補（変える理由がなければ前回のメニュー）', p.candidates[p.recommended].kind === 'full' && p.candidates[p.recommended].plan.items.length === 4, p.recommended);
  check('部分メニューの理由に「回復の途中（推定）」', c0.plan.changes.some(function (c) { return /回復の途中（推定）/.test(c.why); }), c0.plan.changes);

  // 外して足りなくなったら補う
  const d2 = makeData([{ time: day(0), exs: [{ name: 'デッドリフト', w: 110, reps: [8, 8, 8], rir: 0 }, { name: 'スクワット', w: 100, reps: [8, 8, 8], rir: 2 }] }]);
  d2.cfg.menu_hyp = 'デッドリフト,スクワット';
  const p2 = G.buildProposal(d2, new Date(day(0, 21)), []);
  const c2 = p2.candidates[0];
  check('種目が3つ未満になったら、ほかの目的のメニューから回復した筋群の種目で補う', c2.kind === 'partial' && c2.plan.items.length === 3 && c2.plan.items.filter(function (x) { return x.added; }).length === 2,
    c2.plan.items.map(function (x) { return x.name + (x.added ? '（代わり）' : ''); }));
}

console.log('\n[v1.5] 記録の傾向（停滞・疲れやすい種目・軽めの日・休養の効果）');
{
  // 筋力向上：80kg×5回が5回続く → 停滞4回 → 10%下げて上げ直す
  const list = [];
  for (let i = 0; i < 5; i++) list.push({ time: day(i), exs: [{ name: 'ベンチプレス', w: 80, reps: [5, 5, 5], rir: 2 }] });
  const d = makeData(list); d.cfg.goal = '筋力向上'; d.cfg.menu_str = 'ベンチプレス';
  let b = bench(G.buildProposal(d, new Date(day(4, 22)), []));
  check('筋力向上の停滞 → 72.5kgに下げて上げ直す', b.weight === 72.5 && b.adjust.some(function (a) { return /停滞/.test(a); }), b);
  const d1 = makeData(list.slice(0, 3)); d1.cfg.goal = '筋力向上'; d1.cfg.menu_str = 'ベンチプレス';
  check('停滞2回では変えない（1回の不調で大きく変えない）', bench(G.buildProposal(d1, new Date(day(2, 22)), [])).weight === 80);
  const dh = makeData(list.map(function (s) { return { time: s.time, exs: [{ name: 'ベンチプレス', w: 60, reps: [10, 10, 10], rir: 2 }] }; }));
  dh.cfg.menu_hyp = 'ベンチプレス'; dh.cfg.weeklySetsTarget = 0;
  b = bench(G.buildProposal(dh, new Date(day(4, 22)), []));
  check('筋肥大の停滞 → 1セット増やす（3→4）', b.sets === 4 && b.weight === 60, b);

  // 疲れやすい種目：直近の判定で「低下」が3回 → 軽めの日を1回おき
  const sq = [];
  for (let i = 0; i < 3; i++) sq.push({ time: day(i), exs: [{ name: 'スクワット', w: 100, reps: [8, 8, 8], rir: 2 }] });
  ['D', 'O', 'D', 'O', 'D'].forEach(function (k, j) {
    sq.push({ time: day(3 + j), exs: [{ name: 'スクワット', w: 100, reps: k === 'D' ? [8, 8, 6] : [8, 8, 8], rir: k === 'D' ? 1 : 2 }] });
  });
  const ds = makeData(sq); ds.cfg.menu_hyp = 'スクワット';
  const s1 = G.buildProposal(ds, new Date(day(7, 22)), []).items[0];
  check('疲れやすい種目 → 今回は軽め（90kg）', s1.light && s1.weight === 90, s1);
  const ds2 = makeData(sq.concat([{ time: day(8), exs: [{ name: 'スクワット', w: 90, reps: [8, 8, 8], rir: 3 }] }])); ds2.cfg.menu_hyp = 'スクワット';
  const r2 = G.replay(ds2.sessions, ds2.cfg, ds2.catalog, G.goalParams(ds2.cfg));
  check('軽めの日は個人補正に使わない', /10%以上下げた/.test(r2.judgments['S8|スクワット']), r2.judgments['S8|スクワット']);
  const s2 = G.buildProposal(ds2, new Date(day(8, 22)), []).items[0];
  check('軽めの日の次は軽めにせず、その前の100kgをもとに提案', !s2.light && s2.weight === 100 && s2.adjust.some(function (a) { return /前回は軽めの日/.test(a); }), s2);

  // 休養の効果：長く空けた回の方が伸びる → おすすめを後ろの候補に
  const rest = [];
  let t = new Date('2026-11-02T19:00:00+09:00').getTime();
  [100, 100, 110, 110, 120, 120, 130, 130].forEach(function (w, i) {
    if (i > 0) t += (i % 2 === 0 ? 5 : 2) * 24 * 3600 * 1000;
    rest.push({ time: new Date(t).toISOString(), exs: [{ name: 'スクワット', w: w, reps: [8, 8, 8], rir: 2 }] });
  });
  const dr = makeData(rest); dr.cfg.menu_hyp = 'スクワット';
  const pr = G.buildProposal(dr, new Date(t + 3 * 3600 * 1000), []);
  check('長く空けた回の方が伸びる傾向 → 脚の前に休養の効果あり', !!pr.restEffect.quad, pr.restEffect);
  check('おすすめは回復の目安＋24時間より後の候補', pr.recommended > 0 && pr.candidates[pr.recommended].start.getTime() >= pr.recovery[0].end.getTime() + 24 * 3600 * 1000, pr.recommended);
}

console.log('\n[v1.5] メモ');
{
  const d = makeData([{ time: day(0), exs: [{ name: 'ベンチプレス', w: 60, reps: [12, 12, 12], rir: 2 }] }]);
  d.conds.push({ id: '', time: new Date(day(1, 21)), type: '前日', sleep: 7, fatigue: 4, soreness: 2 });
  const p = G.buildProposal(d, new Date(day(1, 22)), []);
  const memo = G.buildMemo(p, d.cfg, null);
  check('メモに体の状態・今日のポイント・前回からの変更・調整の理由', /【体の状態（推定）】やや疲れ/.test(memo) && /【今日のポイント】/.test(memo) && /【前回からの変更】/.test(memo) && /調整：疲労感4/.test(memo), memo);
}

console.log('\n[v1.8] 前回の内容から、目的に近づく種目を選ぶ');
{
  const rows = EX_ROWS.concat([
    { '種類': '種目', '名前または文': 'ラットプルダウン', '押す': 0, '引く': 1, '脚の前': 0, '体の背面': 0, '自重': 'いいえ' },
    { '種類': '種目', '名前または文': 'レッグプレス', '押す': 0, '引く': 0, '脚の前': 1, '体の背面': 0.5, '自重': 'いいえ' },
    { '種類': '種目', '名前または文': 'ダンベルショルダープレス', '押す': 1, '引く': 0, '脚の前': 0, '体の背面': 0, '自重': 'いいえ', '刻みkg': 1 },
  ]);
  const mk = function (list) {
    const d = makeData(list);
    d.catalog = G.buildCatalog(rows);
    d.cfg.menu_hyp = 'スクワット,ベンチプレス,懸垂';
    d.cfg.menu_hyp_b = 'レッグプレス,ダンベルショルダープレス,ラットプルダウン';
    return d;
  };
  const names = function (p) { return p.items.map(function (x) { return x.name; }).join(','); };
  const A = [{ name: 'スクワット', w: 100, reps: [10, 10, 10], rir: 2 }, { name: 'ベンチプレス', w: 60, reps: [10, 10, 10], rir: 2 }, { name: '懸垂', w: 0, reps: [10, 10, 10], rir: 2 }];
  const B = [{ name: 'レッグプレス', w: 150, reps: [10, 10, 10], rir: 2 }, { name: 'ダンベルショルダープレス', w: 16, reps: [10, 10, 10], rir: 2 }, { name: 'ラットプルダウン', w: 50, reps: [10, 10, 10], rir: 2 }];
  // v1.8：AとBの交互ではなく、前回の内容と1週間のセット数から種目を選ぶ
  let p = G.buildProposal(mk([{ time: day(0), exs: A }]), new Date(day(0, 22)), []);
  check('前回やった種目は、同じ部位の別の種目に入れかえる', names(p) === 'レッグプレス,ダンベルショルダープレス,ラットプルダウン', names(p));
  check('外した理由に「同じ筋肉を別の種目で」', p.changes.some(function (c) { return c.what === '外した：スクワット' && /レッグプレスで鍛えます/.test(c.why); }), p.changes);
  p = G.buildProposal(mk([{ time: day(0), exs: A }, { time: day(1), exs: B }]), new Date(day(1, 22)), []);
  check('その次はまた入れかえ、重さはその種目の前回の記録から', names(p) === 'スクワット,ベンチプレス,懸垂' && p.items[1].weight === 60, p.items);
  const d1 = mk([{ time: day(0), exs: A }]); d1.cfg.menu_hyp_b = 'なし';
  check('Bが「なし」なら毎回A', names(G.buildProposal(d1, new Date(day(0, 22)), [])) === 'スクワット,ベンチプレス,懸垂');
  const d2 = mk([{ time: day(0), exs: A }]); d2.cfg.split = '上下交互';
  const p2 = G.buildProposal(d2, new Date(day(0, 22)), []);
  check('上下交互：上半身の日の次は下半身、下半身の記録がまだないのでAの種目', p2.side === '下半身' && names(p2) === 'スクワット', [p2.side, names(p2)]);
  const memo = G.buildMemo(p, d1.cfg, null);
  check('メモに目的が出る（画面の言葉）', /【今日のメニュー】筋肉を大きくしたい（上から順に）/.test(memo), memo.slice(0, 60));

  // 足りない部位を優先：前回は上半身だけ → 次は脚の前・体の背面
  const d3 = mk([{ time: day(0), exs: [{ name: 'ベンチプレス', w: 60, reps: [10, 10, 10, 10], rir: 2 }, { name: '懸垂', w: 0, reps: [10, 10, 10, 10], rir: 2 }] }]);
  d3.cfg.menu_hyp = 'ベンチプレス,懸垂'; d3.cfg.menu_hyp_b = 'スクワット,デッドリフト';
  const p3 = G.buildProposal(d3, new Date(day(0, 22)), []);
  check('1週間で足りない脚の前・体の背面の種目を選ぶ', names(p3) === 'スクワット,デッドリフト', names(p3));
  check('入れた理由に「あと何セット足りない」', p3.changes.some(function (c) { return c.what === '新しく入れる：スクワット' && /あと10セット足りない/.test(c.why); }), p3.changes);
  check('重視することに「足りない部位を優先」', p3.focus.some(function (f) { return /足りない脚の前・体の背面/.test(f); }), p3.focus);

  // AとBの両方にある種目は毎回やる
  const d4 = mk([{ time: day(0), exs: [{ name: 'スクワット', w: 100, reps: [10, 10, 10], rir: 2 }, { name: 'ベンチプレス', w: 60, reps: [10, 10, 10], rir: 2 }] }]);
  d4.cfg.menu_hyp = 'スクワット,ベンチプレス'; d4.cfg.menu_hyp_b = 'ベンチプレス,ラットプルダウン';
  const p4 = G.buildProposal(d4, new Date(day(0, 22)), []);
  check('AとBの両方にあるベンチプレスは続けてやる', names(p4) === 'ベンチプレス,ラットプルダウン', names(p4));
}

console.log('\n[v1.7] 目的を5つから選ぶ');
{
  const rows = EX_ROWS.concat([
    { '種類': '種目', '名前または文': 'ラットプルダウン', '押す': 0, '引く': 1, '脚の前': 0, '体の背面': 0, '自重': 'いいえ' },
    { '種類': '種目', '名前または文': 'ゴブレットスクワット', '押す': 0, '引く': 0, '脚の前': 1, '体の背面': 0.5, '自重': 'いいえ', '刻みkg': 1 },
    { '種類': '種目', '名前または文': '腕立て伏せ', '押す': 1, '引く': 0, '脚の前': 0, '体の背面': 0, '自重': 'はい' },
  ]);
  const mk = function (goal, check) {
    const d = makeData([{ time: day(0), exs: [{ name: 'スクワット', w: 100, reps: [10, 10, 10], rir: 2 }, { name: 'ベンチプレス', w: 60, reps: [12, 12, 12], rir: 2 }] }]);
    if (check) d.conds.push({ id: '', time: new Date(day(1, 21)), type: '前日', sleep: check.sleep, fatigue: check.fatigue, soreness: 2 });
    d.catalog = G.buildCatalog(rows);
    d.cfg.goal = goal;
    ['fat', 'end', 'hyp', 'str', 'hlt'].forEach(function (k) { d.cfg['menu_' + k + '_b'] = 'なし'; });
    return d;
  };
  const nowAt = new Date(day(1, 22));
  const names = function (p) { return p.items.map(function (x) { return x.name; }).join(','); };
  check('目的は5つ（画面の言葉つき）', Object.keys(G.GOAL_PREFIX).length === 5 && G.GOAL_SCREEN['ダイエット'] === 'やせたい（ダイエット）' && G.GOAL_SCREEN['体力向上'] === '体力をつけたい');

  let p = G.buildProposal(mk('ダイエット'), nowAt, []);
  const b = p.items.filter(function (x) { return x.name === 'ベンチプレス'; })[0];
  check('やせたい：10〜15回・休憩1〜2分', b.repsText.indexOf('10〜15回') === 0 && b.restText === '1〜2分', b);
  check('やせたい：メニューAの種目（一覧にあるもの）', names(p) === 'スクワット,ベンチプレス,ラットプルダウン', names(p));
  check('やせたい：最後に有酸素運動20〜30分', p.cardio && /^20〜30分/.test(p.cardio.text) && p.cardio.minutes === 20, p.cardio);
  const memo = G.buildMemo(p, p.rp && mk('ダイエット').cfg, null);
  check('やせたい：メモに有酸素運動と食事の一文', /4\. 有酸素運動 20〜30分/.test(memo) && /食事の助言はしません/.test(memo) && /【今日のメニュー】やせたい（ダイエット）/.test(memo), memo.slice(0, 400));

  p = G.buildProposal(mk('体力向上'), nowAt, []);
  check('体力をつけたい：メニューAの種目（一覧にあるもの）', names(p) === 'ゴブレットスクワット,腕立て伏せ,ラットプルダウン', names(p));
  const dE = mk('体力向上'); dE.cfg.menu_end = 'スクワット';
  const s = G.buildProposal(dE, nowAt, []).items[0];
  check('体力をつけたい：15〜20回・休憩1〜1.5分', p.items.every(function (x) { return x.repsText.indexOf('15〜20回') === 0 && x.restText === '1〜1.5分'; }), p.items.map(function (x) { return x.repsText + '/' + x.restText; }));
  check('体力をつけたい：前回10回のスクワットは重さを換算して軽く', s && s.rule === 0 && s.weight < 100, s);
  check('体力をつけたい：有酸素運動あり', p.cardio && p.cardio.minutes === 20, p.cardio);

  ['筋肥大', '筋力向上', '健康維持'].forEach(function (g) {
    check(g + '：有酸素運動の行は出ない', G.buildProposal(mk(g), nowAt, []).cardio === null);
  });
  check('やや疲れ（疲労感4）→ 有酸素運動は20分', G.buildProposal(mk('ダイエット', { sleep: 7, fatigue: 4 }), nowAt, []).cardio.text.indexOf('20分') === 0);
  check('強い疲れ → 10分', G.buildProposal(mk('ダイエット', { sleep: 5.5, fatigue: 5 }), nowAt, []).cardio.minutes === 10);
  check('休養をすすめる → やらない', G.buildProposal(mk('ダイエット', { sleep: 4.5, fatigue: 5 }), nowAt, []).cardio.minutes === 0);
  const d0 = mk('ダイエット'); d0.cfg.fat_cardio = '0-0';
  check('有酸素運動の設定を 0-0 にすると出さない', G.buildProposal(d0, nowAt, []).cardio === null);
}

console.log('\n[v1.7] 体重と有酸素運動の評価');
{
  const cfg = G.defaultSettings();
  const end = new Date('2026-11-15T22:00:00+09:00');
  const w = function (d, kg) { return { date: new Date('2026-11-' + d + 'T07:00:00+09:00'), kg: kg }; };
  let t = G.weightTrend([w('03', 65.4), w('05', 65.2), w('10', 64.9), w('13', 64.9)], end, cfg);
  check('1週間の平均が0.2kg以上下がれば「減っている」', t.label === '減っている' && t.diff === -0.4, t);
  t = G.weightTrend([w('03', 65.0), w('05', 65.0), w('10', 65.1), w('13', 65.0)], end, cfg);
  check('差が0.2kg未満なら「横ばい」', t.label === '横ばい', t);
  t = G.weightTrend([w('03', 64.0), w('05', 64.2), w('10', 64.6), w('13', 64.6)], end, cfg);
  check('0.2kg以上上がれば「増えている」', t.label === '増えている', t);
  t = G.weightTrend([w('05', 65), w('10', 64.9), w('13', 64.8)], end, cfg);
  check('前の7日の記録が1回だけなら「記録不足」', t.label === '記録不足', t);
  const other = [{ date: new Date('2026-11-14T20:00:00+09:00'), minutes: 25 }, { date: new Date('2026-11-12T07:00:00+09:00'), minutes: 40 }, { date: new Date('2026-11-01T07:00:00+09:00'), minutes: 60 }];
  check('有酸素運動の合計は直近7日だけ（25+40=65分）', G.weeklyCardio(other, end) === 65);
  const d = makeData([{ time: '2026-11-14T19:00:00+09:00', exs: [{ name: 'スクワット', w: 100, reps: [12, 12, 12], rir: 2 }] }]);
  d.cfg.goal = 'ダイエット';
  const rp = G.replay(d.sessions, d.cfg, d.catalog, G.goalParams(d.cfg));
  const ev = G.evaluate(d.sessions, rp, d.catalog, d.cfg, end, { weights: [w('03', 65.4), w('05', 65.2), w('10', 64.9), w('13', 64.9)], other: other });
  check('やせたいの評価：体重と有酸素運動（目安150分）と食事の一文', ev.summary === '体重：減っている' && ev.notes.some(function (n) { return /65分（目安150分以上）/.test(n); }) && ev.notes.some(function (n) { return /食事の助言はしません/.test(n); }), ev);
  d.cfg.goal = '体力向上';
  const ev2 = G.evaluate(d.sessions, rp, d.catalog, d.cfg, end, { other: other });
  check('体力をつけたいの評価：有酸素運動の分数と回数の伸び', ev2.summary === '有酸素運動 65分／目安150分' && ev2.trends[0].label === '記録不足', ev2);
  check('前の版の呼び方（extra なし）でも動く', G.evaluate(d.sessions, rp, d.catalog, G.defaultSettings(), end).summary !== '');
}

console.log('\n[v1.6] 分かりやすい文');
{
  const d = makeData([{ time: day(0), exs: [{ name: 'ベンチプレス', w: 60, reps: [12, 12, 12], rir: 2 }] }]);
  const it = bench(G.buildProposal(d, new Date(day(0, 22)), []));
  check('理由は「前回は…できた。…重くします」の形', /^前回は60kgで12・12・12回（最後のセットは、あと2回できた）。全部のセットで12回できたので、2.5kg重くします（60→62.5kg）。〔指針\[8\]〕$/.test(it.reason), it.reason);
  check('止めどころは「あと1〜2回できるところで止める」', it.rirText === 'あと1〜2回できるところで止める', it.rirText);
  const d2 = makeData([{ time: day(0), exs: [{ name: 'ベンチプレス', w: 60, reps: [12, 12, 12], rir: 0 }] }]);
  check('あと0回は「限界までやった」', /限界までやった/.test(bench(G.buildProposal(d2, new Date(day(0, 22)), [])).reason));
  check('根拠の印は〔研究〕〔指針〕〔目安〕', G.mark('論文', [4, 30]) === '〔研究[4][30]〕' && G.mark('仮定') === '〔目安〕' && G.mark('指針', '8') === '〔指針[8]〕');
}

console.log('\n[v1.8] 自重で作った種目を、あとから重りありに直したとき');
{
  // ベンチプレスを自重のつもりで記録（重さ0）→ 種目の一覧では重りあり
  const d = makeData([{ time: day(0), exs: [{ name: 'ベンチプレス', w: 0, reps: [10, 10, 10], rir: 2 }] }]);
  d.cfg.menu_hyp = 'ベンチプレス';
  check('重さ0の記録では推定1RMを出さない', d.sessions[0].exercises[0].e1rm === null, d.sessions[0].exercises[0]);
  const it = bench(G.buildProposal(d, new Date(day(0, 22)), []));
  check('重さ0の記録はもとにせず「初めて」として出す', it.first && G.weightText(it) === '重さは自分で選ぶ', it);
  const rp = G.replay(d.sessions, d.cfg, d.catalog, G.goalParams(d.cfg));
  check('個人補正にも使わない', /重さが0/.test(rp.judgments['S0|ベンチプレス']), rp.judgments);
}

console.log('\n結果: ' + pass + '件OK / ' + fail + '件NG');
process.exit(fail ? 1 : 0);
