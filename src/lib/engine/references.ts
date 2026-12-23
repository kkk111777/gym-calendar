// 参考文献（v1.8 要件定義書「9. 参考文献と対応表」をそのまま写したもの。フェーズ3 手順3-1）
// * 番号は v1.1 からずっと同じ。使っていない文献も、番号をずらさないために残す
// * settings.ts の refs と、理由の文の [番号] はこの番号を指す
// * 確認の深さ（v1.8 より）：[1]〜[22] は 2026-10-11 に原典で確認。[23] は ACSM の説明ページ、
//   [24]〜[30][33][34] は要旨と書誌情報まで（2026-10-13）。[31] は題名・著者と研究助成の報告まで、
//   [32] は題名・著者と他の論文での引用までで、どちらも本文は未確認（この2本を根拠にしたルールは【仮定】か「方向」）。
//   [35] と [8] の体力向上の数字は 2026-10-16 に Europe PMC の要旨で確認

export type Reference = { no: number; title: string; url: string | null; usedFor: string; support: string };

export const REFERENCES: readonly Reference[] = [
  { no: 1, title: "Morán-Navarro ほか 2017, Eur J Appl Physiol", url: "https://doi.org/10.1007/s00421-017-3725-7", usedFor: "基本48〜72時間、限界までの延長", support: "数字／方向" },
  { no: 2, title: "Korak ほか 2015, Int J Exerc Sci", url: "https://digitalcommons.wku.edu/ijes/vol8/iss1/10", usedFor: "使っていない", support: "—" },
  { no: 3, title: "Zainuddin ほか 2005, J Athl Train", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC1250256", usedFor: "使っていない", support: "—" },
  { no: 4, title: "Knowles ほか 2018, J Sci Med Sport", url: "https://pubmed.ncbi.nlm.nih.gov/29422383/", usedFor: "睡眠不足で増量しない", support: "方向" },
  { no: 5, title: "Petré ほか 2021, Sports Med", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC8053170", usedFor: "有酸素運動で回復を変えない", support: "方向" },
  { no: 6, title: "Belcher ほか 2019, Appl Physiol Nutr Metab", url: "https://pubmed.ncbi.nlm.nih.gov/30779596/", usedFor: "BIG3で回復時間を変えない、基本48〜72時間", support: "数字" },
  { no: 7, title: "Schoenfeld ほか 2016, Sports Med", url: "https://pubmed.ncbi.nlm.nih.gov/27102172/", usedFor: "使っていない", support: "—" },
  { no: 8, title: "ACSM 2009, Med Sci Sports Exerc", url: "https://doi.org/10.1249/MSS.0b013e3181915670", usedFor: "増量2〜10%の範囲、「2回続けて」の条件、回数・休憩の幅、種目に変化をつける（メニューA・B、v1.6）、体力向上の重さ40〜60%・15回より多く・休憩90秒未満（v1.7）", support: "数字／方向" },
  { no: 9, title: "Schoenfeld ほか 2017, J Strength Cond Res", url: "https://doi.org/10.1519/JSC.0000000000002200", usedFor: "筋肥大と力の伸びは一致しない", support: "方向" },
  { no: 10, title: "Plotkin ほか 2022, PeerJ", url: "https://doi.org/10.7717/peerj.14142", usedFor: "回数を増やして伸ばす", support: "方向" },
  { no: 11, title: "Robinson ほか 2024, Sports Med", url: "https://doi.org/10.1007/s40279-024-02069-2", usedFor: "目標RIR", support: "方向" },
  { no: 12, title: "Schoenfeld ほか 2017, J Sports Sci", url: "https://doi.org/10.1080/02640414.2016.1210197", usedFor: "筋肥大はセット数で見る", support: "方向" },
  { no: 13, title: "Schoenfeld ほか 2019, J Sports Sci", url: "https://doi.org/10.1080/02640414.2018.1555906", usedFor: "使っていない", support: "—" },
  { no: 14, title: "Grgic ほか 2018, Sports Med", url: "https://doi.org/10.1007/s40279-018-0872-x", usedFor: "使っていない", support: "—" },
  { no: 15, title: "Bosquet ほか 2013, Scand J Med Sci Sports", url: "https://doi.org/10.1111/sms.12047", usedFor: "21日空いたら据え置き", support: "数字" },
  { no: 16, title: "Ogasawara ほか 2013, Eur J Appl Physiol", url: "https://doi.org/10.1007/s00421-012-2511-9", usedFor: "21日空いたら据え置き", support: "数字" },
  { no: 17, title: "Bartolomei ほか 2017, Eur J Appl Physiol", url: "https://doi.org/10.1007/s00421-017-3598-9", usedFor: "基本48〜72時間、量で回復が変わる", support: "方向" },
  { no: 18, title: "Helland ほか 2020, PeerJ", url: "https://doi.org/10.7717/peerj.10044", usedFor: "使っていない", support: "—" },
  { no: 19, title: "Zhang ほか 2021, Front Physiol", url: "https://doi.org/10.3389/fphys.2021.651112", usedFor: "使っていない", support: "—" },
  { no: 20, title: "Bull ほか 2020（WHO）, Br J Sports Med", url: "https://doi.org/10.1136/bjsports-2020-102955", usedFor: "週に2回以上", support: "数字" },
  { no: 21, title: "Laurent ほか 2011, J Strength Cond Res", url: "https://doi.org/10.1519/JSC.0b013e3181c69ec6", usedFor: "疲労感で延長・日をずらす", support: "方向" },
  { no: 22, title: "Li ほか 2024, Cells", url: "https://doi.org/10.3390/cells13030255", usedFor: "年齢で回復を変えない", support: "方向" },
  { no: 23, title: "ACSM 2026, Med Sci Sports Exerc", url: "https://journals.lww.com/acsm-msse/fulltext/2026/04000/american_college_of_sports_medicine_position.21.aspx", usedFor: "週に2回以上、筋肥大は週約10セット、筋力は約80%で2〜3セット、限界までは要らない", support: "数字" },
  { no: 24, title: "Pelland ほか 2026, Sports Med", url: "https://doi.org/10.1007/s40279-025-02344-w", usedFor: "補助の筋を0.5セット、量と伸びの関係", support: "数字" },
  { no: 25, title: "Zourdos ほか 2016, J Strength Cond Res", url: "https://doi.org/10.1519/JSC.0000000000001049", usedFor: "RIRの尺度", support: "数字" },
  { no: 26, title: "Halperin ほか 2022, Sports Med", url: "https://pubmed.ncbi.nlm.nih.gov/34542869/", usedFor: "RIRのずれ約1回、最後のセットだけ記録", support: "数字" },
  { no: 27, title: "Refalo ほか 2023, Sports Med", url: "https://doi.org/10.1007/s40279-022-01784-y", usedFor: "限界までは要らない", support: "方向" },
  { no: 28, title: "Singer ほか 2024, Front Sports Act Living", url: "https://doi.org/10.3389/fspor.2024.1429789", usedFor: "筋肥大の休憩2〜3分", support: "方向" },
  { no: 29, title: "Schoenfeld ほか 2016, J Strength Cond Res", url: "https://doi.org/10.1519/JSC.0000000000001272", usedFor: "筋肥大の休憩2〜3分", support: "数字" },
  { no: 30, title: "Craven ほか 2022, Sports Med", url: "https://doi.org/10.1007/s40279-022-01706-y", usedFor: "睡眠6時間未満で増量しない、補正に使わない", support: "数字（6時間以下を睡眠不足と定義）" },
  { no: 31, title: "Nosaka ほか 2002, Scand J Med Sci Sports", url: "https://kaken.nii.ac.jp/grant/KAKENHI-PROJECT-14580049", usedFor: "筋肉痛を小さく扱う", support: "方向" },
  { no: 32, title: "LeSuer ほか 1997, J Strength Cond Res", url: null, usedFor: "推定1RMの式、デッドリフトで低く出る", support: "方向" },
  { no: 33, title: "Hecksteden ほか 2015, J Appl Physiol", url: "https://doi.org/10.1152/japplphysiol.00714.2014", usedFor: "繰り返してから補正、記録が少ないうちは控えめ", support: "方向" },
  { no: 34, title: "Grgic ほか 2020, Sports Med Open", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC7367986/", usedFor: "1RMの日々のぶれ中央値4.2%、判定の境目", support: "数字" },
  { no: 35, title: "Donnelly ほか 2009（ACSM）, Med Sci Sports Exerc 41(2):459-471", url: "https://doi.org/10.1249/MSS.0b013e3181949333", usedFor: "やせたい：週150〜250分は体重が増えるのを防ぐ・減るのは少し、250分超で体重がはっきり減る。筋トレは体重を減らす効果を高めないが、筋肉を増やし脂肪を減らすのを助けることがある（v1.7）", support: "数字／方向" },
];
