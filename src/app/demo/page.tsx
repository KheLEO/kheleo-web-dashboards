import type { Metadata } from "next";
import Link from "next/link";
import { BrandLogo } from "@/components/shared/BrandLogo";
import { Button } from "@/components/ui/button";
import { DemoExplorer } from "@/features/demo/demo-explorer";
import { ThemeSwitcher } from "@/providers/ThemeProvider";

export const metadata: Metadata = {
  title: "Explore the demo",
  description:
    "Explore KheLEO’s athlete, organizer and scouting workflows with fictional sample data. No account required.",
};

export default function DemoPage() {
  return (
    <div className="min-h-dvh">
      <header className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-5 py-6">
        <BrandLogo href="/" />
        <div className="flex flex-wrap items-center gap-2">
          <ThemeSwitcher />
          <Button asChild variant="secondary">
            <Link href="/login">Sign in</Link>
          </Button>
        </div>
      </header>
      <main id="main-content" className="mx-auto max-w-6xl px-5 pb-16 pt-5 sm:pt-10">
        <div className="mb-8 rounded-xl border border-primary/40 bg-primary/10 p-5">
          <p className="text-sm font-semibold text-primary">
            Public demo · read-only · no account required
          </p>
          <h1 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">Explore KheLEO</h1>
          <p className="mt-3 max-w-3xl text-sm leading-7 text-muted-foreground">
            All people, scores and scenarios below are fictional sample data. This preview never
            accesses real athlete records, connects to a wearable or changes a tournament.
          </p>
        </div>
        <DemoExplorer />
        <footer className="mt-10 flex flex-wrap items-center justify-between gap-5 border-t pt-7">
          <p className="max-w-xl text-sm leading-6 text-muted-foreground">
            Want to build your own sports passport? Real accounts and workspaces use separate
            authenticated services.
          </p>
          <Button asChild>
            <Link href="/signup">Create an account</Link>
          </Button>
        </footer>
      </main>
    </div>
  );
}
