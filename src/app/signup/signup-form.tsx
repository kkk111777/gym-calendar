"use client";

import Link from "next/link";
import { useActionState } from "react";
import { signup } from "../auth/actions";
import { Field, FormMessage, SubmitButton } from "../auth/ui";
import { PASSWORD_HINT } from "@/lib/auth/password";

export function SignupForm() {
  const [state, action, pending] = useActionState(signup, undefined);

  // 確認メールを送れたら、入力欄はしまってお知らせだけ出す
  if (state?.message) {
    return (
      <div className="space-y-4">
        <FormMessage state={state} />
        <Link href="/login" className="block text-center text-sm text-emerald-700 underline dark:text-emerald-400">
          ログイン画面へ
        </Link>
      </div>
    );
  }

  return (
    <form action={action} className="space-y-4">
      <Field label="メールアドレス" name="email" type="email" autoComplete="email" />
      <Field
        label="パスワード"
        name="password"
        type="password"
        autoComplete="new-password"
        hint={PASSWORD_HINT}
      />
      <Field label="パスワード（確認用）" name="confirm" type="password" autoComplete="new-password" />
      <FormMessage state={state} />
      <SubmitButton pending={pending}>登録する</SubmitButton>
      <p className="text-center text-sm">
        <Link href="/login" className="text-emerald-700 underline dark:text-emerald-400">
          登録済みの方はログイン
        </Link>
      </p>
    </form>
  );
}
