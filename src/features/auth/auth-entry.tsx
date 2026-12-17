import Link from "next/link";
import { Github } from "lucide-react";
import { Button } from "@/components/ui/button";
import { authMethods } from "@/server/auth/methods";
import { LoginForm } from "./login-form";
import { RegistrationForm } from "./registration-form";

interface AuthEntryProps {
  mode: "login" | "register";
  error?: string | undefined;
}
const errors: Record<string, string> = {
  cancelled: "GitHub sign-in was cancelled. You can try again or explore the public demo.",
  failed:
    "GitHub sign-in could not be completed. Please start again. The public demo is available without signing in.",
  link_required:
    "An account already uses this email. Contact the maintainers to link GitHub while preserving your existing sports passport.",
  access_denied: "This account needs maintainer review before GitHub access can be enabled.",
};

export function AuthEntry({ mode, error }: AuthEntryProps) {
  const methods = authMethods();
  return (
    <div className="space-y-6">
      {error && errors[error] && (
        <p
          role="alert"
          className="rounded-lg border border-destructive/40 bg-destructive/10 p-4 text-sm leading-6"
        >
          {errors[error]}
        </p>
      )}
      {methods.github && (
        <section className="space-y-4" aria-label="GitHub sign-in">
          <form action="/api/session/github" method="post">
            <Button type="submit" className="w-full">
              <Github size={18} aria-hidden="true" />
              Continue with GitHub
            </Button>
          </form>
          <p className="text-sm leading-6 text-muted-foreground">
            Use your existing GitHub account. No new password or email code is needed. We request
            your profile and email, never repository access.
          </p>
          {mode === "register" && (
            <p className="text-sm leading-6 text-muted-foreground">
              New accounts start as athletes. Tournament participation still requires separate
              identity verification; organizer and scout access require review.
            </p>
          )}
        </section>
      )}
      {methods.credentials && (mode === "login" ? <LoginForm /> : <RegistrationForm />)}
      {!methods.github && !methods.credentials && (
        <p className="text-sm leading-6 text-muted-foreground">
          Account sign-in is being configured. You can explore the read-only public demo now.
        </p>
      )}
      {!methods.credentials && (
        <p className="text-xs leading-5 text-muted-foreground">
          Email and SMS sign-in are currently unavailable. Existing accounts that need help linking
          GitHub can{" "}
          <a
            className="text-primary underline"
            href="https://github.com/KheLEO/.github/discussions"
          >
            contact the maintainers
          </a>
          .
        </p>
      )}
      <Link
        href="/demo"
        className="inline-flex min-h-11 items-center text-sm font-semibold text-primary underline underline-offset-4"
      >
        Explore the demo without an account
      </Link>
    </div>
  );
}
