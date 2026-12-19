import { expect, it, vi } from "vitest";
import { renderToString } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn(), refresh: vi.fn() }) }));
import { AuthEntry } from "@/features/auth/auth-entry";

it("renders password access without GitHub or contact delivery in production", () => {
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("GITHUB_LOGIN_ENABLED", "true");
  const client = new QueryClient();
  try {
    for (const mode of ["login", "register"] as const) {
      const html = renderToString(
        <QueryClientProvider client={client}>
          <AuthEntry mode={mode} />
        </QueryClientProvider>,
      );
      expect(html).toContain('type="password"');
      expect(html).not.toContain("Continue with GitHub");
      expect(html).not.toContain("being configured");
      if (mode === "register") {
        expect(html).toContain("Aadhaar number (optional)");
        expect(html).toContain('value="ORGANIZER"');
        expect(html).toContain('value="SCOUT"');
      }
    }
  } finally {
    client.clear();
    vi.unstubAllEnvs();
  }
});
