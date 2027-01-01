// 共通の種目の ID（supabase/migrations で決めた番号）。同じ名前で器具ちがいの種目があるので、名前ではなく ID で結びつける
export const exerciseId = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
