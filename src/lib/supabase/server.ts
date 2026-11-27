// サーバー側（ページを作るときなど）から Supabase につなぐための部品
// リクエストごとに新しく作る（ほかの人のログイン情報と混ざらないように）
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

export async function createClient() {
  const cookieStore = await cookies();

  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options),
            );
          } catch {
            // サーバーコンポーネントからは cookie を書けない。
            // ログイン状態の更新は proxy.ts が行うので、ここは無視してよい。
          }
        },
      },
    },
  );
}
