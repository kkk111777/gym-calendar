// パスワードの決まり（登録・再設定のとき）
// Supabase の設定「Lowercase, uppercase letters, digits and symbols」と同じ決まりにしている。
// Supabase 側でも同じことを確かめるが、先にアプリで日本語の説明を出すためにここでも見る。

export const MIN_PASSWORD_LENGTH = 8;

// Supabase が「記号」として数えるもの
export const PASSWORD_SYMBOLS = "!@#$%^&*()_+-=[]{};'\\:\"|<>?,./`~";

export const PASSWORD_HINT = `${MIN_PASSWORD_LENGTH}文字以上。英小文字・英大文字・数字・記号をそれぞれ1つ以上`;

// 足りないものを日本語で返す。問題なければ null
export function checkPasswordRule(password: string): string | null {
  const missing: string[] = [];
  if (!/[a-z]/.test(password)) missing.push("英小文字");
  if (!/[A-Z]/.test(password)) missing.push("英大文字");
  if (!/[0-9]/.test(password)) missing.push("数字");
  if (![...password].some((c) => PASSWORD_SYMBOLS.includes(c))) missing.push("記号");

  const parts: string[] = [];
  if (password.length < MIN_PASSWORD_LENGTH) parts.push(`${MIN_PASSWORD_LENGTH}文字以上にしてください`);
  if (missing.length > 0) parts.push(`${missing.join("・")}を入れてください`);
  if (parts.length === 0) return null;
  return `パスワードは${parts.join("。また、")}。（使える記号：${PASSWORD_SYMBOLS}）`;
}
