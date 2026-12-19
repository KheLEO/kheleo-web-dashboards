import type { ReactNode } from "react";
import Link from "next/link";
import { Brand } from "@/components/shell/brand";
export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-dvh">
      <header className="mx-auto max-w-6xl px-5 py-7">
        <Brand />
      </header>
      <main
        id="main-content"
        className="mx-auto grid max-w-6xl gap-10 px-5 py-10 md:grid-cols-2 md:py-20"
      >
        <section className="order-2 max-w-md md:order-1">
          <p className="eyebrow">Your next chapter starts here</p>
          <h1 className="mt-5 text-4xl font-semibold leading-tight tracking-tight sm:text-5xl">
            Built for the athlete.
            <br />
            <span className="text-primary">Backed by identity.</span>
          </h1>
          <p className="mt-6 text-sm leading-7 text-muted-foreground">
            One account connects your sports passport, local competition, and development journey.
            Your permanent identity keeps every achievement yours.
          </p>
          <div className="mt-8 border-l-2 border-primary pl-5 text-sm leading-6 text-muted-foreground">
            Organizer and scout accounts require administrator approval. Athlete accounts can begin
            building their own sports passport after signup. Identity verification is reviewed
            separately.
          </div>
          <Link
            href="/demo"
            className="mt-6 inline-flex min-h-11 items-center font-semibold text-primary underline underline-offset-4"
          >
            Explore the read-only demo · no account needed
          </Link>
        </section>
        <section className="panel order-1 md:order-2">{children}</section>
      </main>
    </div>
  );
}
