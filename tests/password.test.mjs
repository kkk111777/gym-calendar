// パスワードの決まり（8文字以上・英小文字・英大文字・数字・記号）のテスト
// 使い方（gym-calendar フォルダで）：npm run test:password
import { checkPasswordRule, PASSWORD_SYMBOLS } from "../src/lib/auth/password.ts";

let pass = 0;
let fail = 0;
function check(ok, label, detail = "") {
  if (ok) {
    pass++;
    console.log(`  OK   ${label}`);
  } else {
    fail++;
    console.log(`  NG   ${label}${detail ? `（${detail}）` : ""}`);
  }
}

const ok = (pw) => checkPasswordRule(pw) === null;
const msg = (pw) => checkPasswordRule(pw) ?? "";

check(ok("Abcdef1!"), "8文字・4種類そろい → OK");
check(ok("Gym-Calendar2026"), "ハイフンも記号 → OK");
check(!ok("Abcde1!"), "7文字 → NG");
check(msg("Abcde1!").includes("8文字以上"), "7文字 → 文字数の説明");
check(!ok("abcdef1!"), "大文字なし → NG");
check(msg("abcdef1!").includes("英大文字"), "大文字なし → 英大文字の説明");
check(!ok("ABCDEF1!"), "小文字なし → NG");
check(msg("ABCDEF1!").includes("英小文字"), "小文字なし → 英小文字の説明");
check(!ok("Abcdefg!"), "数字なし → NG");
check(msg("Abcdefg!").includes("数字"), "数字なし → 数字の説明");
check(!ok("Abcdefg1"), "記号なし → NG");
check(msg("Abcdefg1").includes("記号を入れて"), "記号なし → 記号の説明");
check(!ok("Abcdefg1　"), "全角スペースは記号に数えない → NG");
check(!ok("Abcdefg1！"), "全角の！は記号に数えない → NG");
const all = msg("abc");
check(all.includes("8文字以上") && all.includes("英大文字") && all.includes("数字") && all.includes("記号"), "足りないものを全部まとめて説明");
check(!ok(""), "空 → NG");
for (const c of PASSWORD_SYMBOLS) {
  if (!ok(`Abcdef1${c}`)) check(false, `記号 ${c} が使える`);
}
check(true, `Supabase の記号 ${PASSWORD_SYMBOLS.length} 種類が全部使える`);

console.log(`\n結果：OK ${pass} / NG ${fail}`);
if (fail > 0) process.exit(1);
