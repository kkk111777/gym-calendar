"use server";

// 提案の「登録」（手順3-4-②）。画面から来たものは信じず、形を確かめてから DB に渡す
import { revalidatePath } from "next/cache";
import { cleanItems, cleanMenu, MINUTES_MAX } from "@/lib/menu/draft";
import { registerProposal, updateRegisteredItems, type RegisterResult } from "@/lib/menu/store";
import { isUuid } from "@/lib/records/workout";
import { createClient } from "@/lib/supabase/server";

const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/;
const isIso = (v: unknown): v is string => typeof v === "string" && ISO.test(v) && !Number.isNaN(Date.parse(v));

export async function registerProposalAction(input: {
  eventId: unknown;
  startsAt: unknown;
  endsAt: unknown;
  menu: unknown;
  allowOverlap: unknown;
}): Promise<RegisterResult> {
  const menu = cleanMenu(input?.menu);
  if (!menu || !isUuid(input.eventId) || !isIso(input.startsAt) || !isIso(input.endsAt)) return { ok: false, code: "bad_input" };
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getClaims();
  if (!auth?.claims?.sub) return { ok: false, code: "not_logged_in" };
  const { data: p } = await supabase.from("profiles").select("timezone").maybeSingle();
  return registerProposal(
    supabase,
    { eventId: input.eventId, startsAt: input.startsAt, endsAt: input.endsAt, menu, allowOverlap: input.allowOverlap === true },
    String(p?.timezone ?? "Asia/Tokyo"),
  );
}

/** 登録したメニューを直す（2026-12-26）。直すのは種目だけで、予定の日時と筋トレの記録には触らない */
export async function updateMenuAction(input: { eventId: unknown; items: unknown; revision: unknown; minutes?: unknown }): Promise<{ ok: true } | { ok: false; code: string }> {
  const items = cleanItems(input?.items);
  if (!items || !isUuid(input.eventId) || typeof input.revision !== "number" || !Number.isInteger(input.revision)) return { ok: false, code: "bad_input" };
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getClaims();
  if (!auth?.claims?.sub) return { ok: false, code: "not_logged_in" };
  const m = input.minutes;
  const minutes = typeof m === "number" && Number.isInteger(m) && m >= 1 && m <= MINUTES_MAX ? m : undefined;
  const r = await updateRegisteredItems(supabase, input.eventId, items, input.revision, minutes);
  if (r.ok) revalidatePath(`/proposal/${input.eventId}`);
  return r;
}
