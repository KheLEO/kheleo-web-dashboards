"use client";

import { useRef, useState, type FormEvent } from "react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { useHydrated } from "@/hooks/use-hydrated";
import { browserClient } from "@/lib/api/browser-client";
import { asApiError } from "@/lib/api/errors";
import { GithubSignInButton } from "./github-sign-in-button";

const resultSchema = z.object({ destination: z.enum(["/athlete", "/organizer", "/scout"]) });

export function GithubAccountLinkForm() {
  const hydrated = useHydrated();
  const flight = useRef(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [expired, setExpired] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (!hydrated || flight.current || expired) return;
    const form = event.currentTarget;
    const values = new FormData(form);
    flight.current = true;
    setBusy(true);
    setFailure(null);
    try {
      const response = await browserClient.post<unknown>("/session/github/link", {
        password: values.get("password"),
        confirmLink: values.get("confirmLink") === "on",
      });
      const { destination } = resultSchema.parse(response.data);
      window.location.assign(destination);
    } catch (error: unknown) {
      const issue = asApiError(error);
      setFailure(issue.message);
      if (issue.problem.code === "GITHUB_LINK_EXPIRED") setExpired(true);
      flight.current = false;
      setBusy(false);
    } finally {
      form.reset();
    }
  }

  if (expired)
    return (
      <section className="space-y-4" aria-label="Restart account linking">
        <p role="alert" className="text-sm leading-6">
          Your linking session expired. Verify with GitHub again, then enter your existing KheLEO
          password in the new form. Your account and passport have not been changed.
        </p>
        <GithubSignInButton />
      </section>
    );

  return (
    <form className="space-y-4" onSubmit={(event) => void submit(event)} aria-busy={busy}>
      <p className="text-sm leading-6">
        GitHub verified your email. To keep your existing sports passport, confirm your current
        KheLEO password. This request expires after five minutes.
      </p>
      <label className="block space-y-2 text-sm font-medium">
        <span>Existing KheLEO password</span>
        <input
          className="min-h-11 w-full rounded-md border bg-background px-3 py-2"
          name="password"
          type="password"
          autoComplete="current-password"
          required
          maxLength={256}
          disabled={!hydrated || busy}
        />
      </label>
      <label className="flex min-h-11 items-start gap-3 text-sm leading-6">
        <input
          className="mt-1"
          name="confirmLink"
          type="checkbox"
          required
          disabled={!hydrated || busy}
        />
        <span>Link this GitHub account to my existing KheLEO account and keep my passport.</span>
      </label>
      {failure && (
        <p role="alert" className="text-sm leading-6">
          {failure}
        </p>
      )}
      <Button type="submit" className="w-full" disabled={!hydrated || busy}>
        {busy ? "Verifying account…" : "Verify password and link GitHub"}
      </Button>
      {!busy && (
        <a
          className="inline-flex min-h-11 items-center text-sm text-primary underline"
          href="/login"
        >
          Restart GitHub sign-in
        </a>
      )}
      <p className="text-xs leading-5 text-muted-foreground">
        If you do not know the password, contact the maintainers for account recovery. No account or
        passport is reset by this form.
      </p>
    </form>
  );
}
