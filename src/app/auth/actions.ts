"use server";

// 登録・ログイン・ログアウト・パスワード再設定の処理（サーバー側で動く）
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import type { AuthError } from "@supabase/supabase-js";
import { checkPasswordRule } from "@/lib/auth/password";
import { createClient } from "@/lib/supabase/server";

export type FormState = { error?: string; message?: string } | undefined;

// 今開いているサイトのURL（メールのリンクの戻り先に使う）
async function getOrigin() {
  const h = await headers();
  const origin = h.get("origin");
  if (origin) return origin;
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const proto = h.get("x-forwarded-proto") ?? "http";
  return `${proto}://${host}`;
}

function readText(formData: FormData, name: string) {
  const value = formData.get(name);
  return typeof value === "string" ? value.trim() : "";
}

function checkPassword(password: string, confirm: string) {
  const ruleError = checkPasswordRule(password);
  if (ruleError) return ruleError;
  if (password !== confirm) {
    return "確認用のパスワードが一致しません。";
  }
  return null;
}

// Supabase の英語のエラーを、日本語の説明に置きかえる
function toJapanese(error: AuthError) {
  switch (error.code) {
    case "invalid_credentials":
      return "メールアドレスかパスワードがちがいます。";
    case "email_not_confirmed":
      return "メールアドレスの確認がまだです。届いたメールのリンクを押してください。";
    case "user_already_exists":
    case "email_exists":
      return "このメールアドレスはすでに登録されています。";
    case "weak_password":
      return "パスワードが弱すぎます。8文字以上で、英小文字・英大文字・数字・記号をそれぞれ1つ以上入れてください。";
    case "same_password":
      return "今と同じパスワードは使えません。";
    case "over_email_send_rate_limit":
    case "over_request_rate_limit":
      return "短い時間に何度も送ったため、一時的に止められています。しばらく待ってからためしてください。";
    default:
      return "うまくいきませんでした。時間をおいて、もう一度ためしてください。";
  }
}

export async function signup(_prev: FormState, formData: FormData): Promise<FormState> {
  const email = readText(formData, "email");
  const password = String(formData.get("password") ?? "");
  const confirm = String(formData.get("confirm") ?? "");

  if (!email) return { error: "メールアドレスを入れてください。" };
  const problem = checkPassword(password, confirm);
  if (problem) return { error: problem };

  const supabase = await createClient();
  const { error } = await supabase.auth.signUp({
    email,
    password,
    options: { emailRedirectTo: `${await getOrigin()}/auth/confirm?next=/` },
  });
  if (error) return { error: toJapanese(error) };

  return {
    message:
      "確認メールを送りました。メールのリンクを押すと登録が終わります。届かないときは、迷惑メールのフォルダも見てください。",
  };
}

export async function login(_prev: FormState, formData: FormData): Promise<FormState> {
  const email = readText(formData, "email");
  const password = String(formData.get("password") ?? "");
  if (!email || !password) {
    return { error: "メールアドレスとパスワードを入れてください。" };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) return { error: toJapanese(error) };

  redirect("/");
}

export async function logout() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}

export async function requestPasswordReset(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const email = readText(formData, "email");
  if (!email) return { error: "メールアドレスを入れてください。" };

  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${await getOrigin()}/auth/confirm?next=/update-password`,
  });
  if (error) return { error: toJapanese(error) };

  // 登録されていないアドレスかどうかは、あえて言わない（他人に調べられないように）
  return {
    message:
      "そのメールアドレスが登録されていれば、再設定のメールが届きます。メールのリンクを押してください。",
  };
}

export async function updatePassword(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const password = String(formData.get("password") ?? "");
  const confirm = String(formData.get("confirm") ?? "");
  const problem = checkPassword(password, confirm);
  if (problem) return { error: problem };

  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims) {
    return {
      error: "リンクの期限が切れたようです。もう一度、再設定のメールを送ってください。",
    };
  }

  const { error } = await supabase.auth.updateUser({ password });
  if (error) return { error: toJapanese(error) };

  redirect("/");
}
