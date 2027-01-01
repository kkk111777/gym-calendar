// おすすめ動画が今も見られるか、題名とチャンネル名が同じかを YouTube の公式の窓口（oEmbed）に聞く。鍵は要らない・無料
// 使い方：npm run check:videos 　NG が出たら src/lib/guides/videos.ts を差し替える
import { VIDEOS } from "../src/lib/guides/videos.ts";
let ng = 0;
const rows = await Promise.all(
  Object.values(VIDEOS).flat().map(async (v) => {
    try {
      const r = await fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${v.youtubeId}`)}`, { signal: AbortSignal.timeout(20000) });
      if (!r.ok) return [false, v, `見られません（${r.status}）。差し替えが必要です`];
      const o = await r.json();
      const plain = (s) => s.normalize("NFC").replace(/[\s\u200b-\u200f\ufeff]+/g, " ").trim(); // 見えない文字の違いは無視する
      const same = plain(o.title) === plain(v.title) && plain(o.author_name) === plain(v.channel);
      return [same, v, same ? "" : `題名かチャンネル名が変わりました：${o.title}／${o.author_name}`];
    } catch (e) {
      return [false, v, `確かめられませんでした（通信の失敗かもしれません）：${e.message}`];
    }
  }),
);
for (const [ok, v, note] of rows) {
  if (!ok) ng++;
  console.log(`  ${ok ? "OK  " : "NG  "} ${v.youtubeId} ${v.title}${note && `\n        ${note}`}`);
}
console.log(`\n結果：OK ${rows.length - ng} / NG ${ng}`);
process.exitCode = ng ? 1 : 0;
