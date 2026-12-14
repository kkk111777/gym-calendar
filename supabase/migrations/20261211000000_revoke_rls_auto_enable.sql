-- =====================================================================
-- Security Advisor の警告への対応（2026-12-11）
--
-- rls_auto_enable() は、プロジェクト作成時の設定
-- 「Enable RLS on new tables automatically」で Supabase が作った関数。
-- 新しい表を作ったときに RLS を自動でオンにする「しかけ」で、
-- アプリやユーザーが直接呼ぶものではない。
-- ところが、ログインなし（anon）・ログイン済み（authenticated）の
-- どちらからも実行できる権限が付いていたので、それを外す。
--
-- しかけ（イベントトリガー）として動くときは、この権限は使われないので、
-- 「新しい表の RLS を自動でオン」はこれまでどおり働く。
-- 何度実行しても同じ結果になる。
-- =====================================================================

revoke execute on function public.rls_auto_enable() from public, anon, authenticated;

-- 確かめ：まだ呼べる状態なら、ここでエラーにして止める
do $$
begin
  if has_function_privilege('anon', 'public.rls_auto_enable()', 'execute')
     or has_function_privilege('authenticated', 'public.rls_auto_enable()', 'execute') then
    raise exception 'rls_auto_enable がまだ anon / authenticated から呼べます';
  end if;
end;
$$;
