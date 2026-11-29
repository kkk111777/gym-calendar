import type { Metadata } from "next";
import { AuthCard } from "../auth/ui";
import { SignupForm } from "./signup-form";

export const metadata: Metadata = { title: "新規登録 | Gym Calendar" };

export default function SignupPage() {
  return (
    <AuthCard title="新規登録">
      <SignupForm />
    </AuthCard>
  );
}
