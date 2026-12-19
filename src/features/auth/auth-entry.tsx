import Link from "next/link";
import { LoginForm } from "./login-form";
import { RegistrationForm } from "./registration-form";

interface AuthEntryProps {
  mode: "login" | "register";
  error?: string | undefined;
}

export function AuthEntry({ mode }: AuthEntryProps) {
  return (
    <div className="space-y-6">
      {mode === "login" ? <LoginForm /> : <RegistrationForm />}
      <p className="text-sm leading-6 text-muted-foreground">
        Sign in with your email or phone number and KheLEO password. Aadhaar can be added to your
        sports passport for identity review; entering a number does not automatically verify it.
      </p>
      <Link
        href="/demo"
        className="inline-flex min-h-11 items-center text-sm font-semibold text-primary underline underline-offset-4"
      >
        Explore the demo without an account
      </Link>
    </div>
  );
}
