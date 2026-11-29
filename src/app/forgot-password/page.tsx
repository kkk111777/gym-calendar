"use client";

import Link from "next/link";
import { useActionState } from "react";
import { requestPasswordReset } from "../auth/actions";
import { AuthCard, Field, FormMessage, SubmitButton } from "../auth/ui";

export default function ForgotPasswordPage() {
  const [state, action, pending] = useActionState(requestPasswordReset, undefined);

  return (
    <AuthCard title="パスワードの再設定">
      <form action={action} className="space-y-4">
        <p className="text-sm text-zinc-600 dark:text-zinc-300">
          登録したメールアドレスに、再設定用のリンクを送ります。
        </p>
        <Field label="メールアドレス" name="email" type="email" autoComplete="email" />
        <FormMessage state={state} />
        <SubmitButton pending={pending}>メールを送る</SubmitButton>
        <p className="text-center text-sm">
          <Link href="/login" className="text-emerald-700 underline dark:text-emerald-400">
            ログイン画面へもどる
          </Link>
        </p>
      </form>
    </AuthCard>
  );
}
