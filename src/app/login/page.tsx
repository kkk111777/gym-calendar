import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthCard } from "../auth/ui";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "ログイン | Gym Calendar" };

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <AuthCard title="ログイン">
      <Suspense>
        <LinkError searchParams={searchParams} />
      </Suspense>
      <LoginForm />
    </AuthCard>
  );
}

// メールのリンクがうまく使えなかったときのお知らせ
async function LinkError({ searchParams }: Pick<PageProps<"/login">, "searchParams">) {
  const { error } = await searchParams;
  if (error !== "link") return null;
  return (
    <p role="alert" className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-700 dark:bg-red-950 dark:text-red-200">
      メールのリンクが使えませんでした。期限切れか、すでに使われたリンクです。もう一度ためしてください。
    </p>
  );
}
