"use client";

import { useEffect, useRef, useState } from "react";
import { Github } from "lucide-react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { useHydrated } from "@/hooks/use-hydrated";
import { browserClient } from "@/lib/api/browser-client";
import { asApiError } from "@/lib/api/errors";

const authorizeSchema = z.object({ url: z.url({ protocol: /^https$/ }) });

export function GithubSignInButton() {
  const hydrated = useHydrated();
  const flight = useRef(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  useEffect(() => {
    function resetOnReturn(event: PageTransitionEvent): void {
      if (event.persisted) {
        flight.current = false;
        setBusy(false);
      }
    }
    window.addEventListener("pageshow", resetOnReturn);
    return () => window.removeEventListener("pageshow", resetOnReturn);
  }, []);
  async function begin(): Promise<void> {
    if (flight.current || !hydrated) return;
    flight.current = true;
    setBusy(true);
    setFailure(null);
    try {
      const response = await browserClient.post<unknown>("/session/github", {});
      const { url } = authorizeSchema.parse(response.data);
      const destination = new URL(url);
      if (
        destination.pathname !== "/auth/v1/authorize" ||
        destination.searchParams.get("provider") !== "github"
      )
        throw new Error("GitHub sign-in returned an invalid destination. Please try again.");
      window.location.assign(destination.href);
    } catch (error: unknown) {
      setFailure(asApiError(error).message);
      flight.current = false;
      setBusy(false);
    }
  }
  return (
    <div className="space-y-3">
      <Button
        type="button"
        className="w-full"
        onClick={() => void begin()}
        disabled={!hydrated || busy}
        aria-busy={busy}
      >
        <Github size={18} aria-hidden="true" />
        {busy ? "Opening GitHub…" : "Continue with GitHub"}
      </Button>
      {failure && (
        <p role="alert" className="text-sm leading-6">
          {failure}
        </p>
      )}
    </div>
  );
}
