"use client";

import Link from "next/link";
import { useActionState } from "react";
import { login } from "../auth/actions";
import { Field, FormMessage, SubmitButton } from "../auth/ui";

export function LoginForm() {
  const [state, action, pending] = useActionState(login, undefined);

  return (
    <form action={action} className="space-y-4">
      <Field label="メールアドレス" name="email" type="email" autoComplete="email" />
      <Field label="パスワード" name="password" type="password" autoComplete="current-password" />
      <FormMessage state={state} />
      <SubmitButton pending={pending}>ログイン</SubmitButton>
      <div className="flex justify-between text-sm">
        <Link href="/forgot-password" className="text-emerald-700 underline dark:text-emerald-400">
          パスワードを忘れた
        </Link>
        <Link href="/signup" className="text-emerald-700 underline dark:text-emerald-400">
          新しく登録する
        </Link>
      </div>
    </form>
  );
}
