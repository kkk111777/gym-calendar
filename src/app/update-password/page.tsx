"use client";

import { useActionState } from "react";
import { updatePassword } from "../auth/actions";
import { AuthCard, Field, FormMessage, SubmitButton } from "../auth/ui";
import { PASSWORD_HINT } from "@/lib/auth/password";

export default function UpdatePasswordPage() {
  const [state, action, pending] = useActionState(updatePassword, undefined);

  return (
    <AuthCard title="新しいパスワード">
      <form action={action} className="space-y-4">
        <Field
          label="新しいパスワード"
          name="password"
          type="password"
          autoComplete="new-password"
          hint={PASSWORD_HINT}
        />
        <Field label="新しいパスワード（確認用）" name="confirm" type="password" autoComplete="new-password" />
        <FormMessage state={state} />
        <SubmitButton pending={pending}>変更する</SubmitButton>
      </form>
    </AuthCard>
  );
}
