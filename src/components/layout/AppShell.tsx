import { sessionCapabilities } from "@/server/capabilities";
import type { ReactNode } from "react";
import { requireWorkspace } from "@/server/auth/require-session";
import { SessionProvider } from "@/features/auth/session-provider";
import { Sidebar } from "@/components/shell/sidebar";
import { Header } from "@/components/shell/header";
import { MobileBottomNav } from "./MobileBottomNav";
import type { Workspace } from "@/server/auth/permissions";

export interface AppShellProps {
  workspace: Workspace;
  children: ReactNode;
}

export async function AppShell({ workspace, children }: AppShellProps) {
  const session = await requireWorkspace(workspace);
  const approvalPending =
    ["ORGANIZER", "SCOUT"].includes(session.user.role) && !session.user.isVerified;

  return (
    <SessionProvider
      initial={{
        user: session.user,
        expiresAt: session.expiresAt,
        capabilities: sessionCapabilities(),
      }}
    >
      <div className="min-h-dvh w-full min-w-0 max-w-full overflow-x-hidden bg-background text-foreground">
        {/* Desktop Sidebar */}
        <aside className="fixed inset-y-0 left-0 hidden w-64 overflow-y-auto border-r border-border bg-kheleo-surface/50 backdrop-blur-xl lg:block">
          <Sidebar workspace={workspace} />
        </aside>

        <div className="min-w-0 max-w-full lg:ml-64 flex flex-col min-h-dvh">
          <Header workspace={workspace} />

          <main
            id="main-content"
            className="mx-auto w-full min-w-0 max-w-full overflow-x-hidden xl:max-w-[1440px] flex-1 px-4 py-6 pb-24 sm:px-8 sm:py-8 lg:pb-12"
          >
            {approvalPending ? (
              <section className="panel space-y-3" role="status">
                <h1 className="text-2xl font-semibold">Account awaiting approval</h1>
                <p className="text-muted-foreground">
                  Your {session.user.role === "ORGANIZER" ? "organizer" : "scout"} account has been
                  created. An administrator must approve your identity before you can use these
                  tools. You can sign out and return with your email or phone and password.
                </p>
              </section>
            ) : (
              children
            )}
          </main>

          <footer className="mx-4 mb-16 lg:mb-0 flex flex-wrap justify-between gap-2 border-t border-border/60 py-5 text-[10px] uppercase tracking-widest text-muted-foreground sm:mx-8">
            <span>An equal playing field starts here.</span>
            <span>KheLEO Edge AI · Anti-Sandbagging · Verified Identity</span>
          </footer>
        </div>

        {/* Mobile Sticky Bottom Navigation */}
        <MobileBottomNav workspace={workspace} />
      </div>
    </SessionProvider>
  );
}
