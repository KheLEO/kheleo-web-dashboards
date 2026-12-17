// @vitest-environment node
import { beforeEach, afterEach, expect, it, vi } from "vitest";
import { createHash } from "node:crypto";
import { MemoryStore } from "@/server/auth/session-store";
import { ApiError } from "@/lib/api/errors";
import { authMethods } from "@/server/auth/methods";

const mocks = vi.hoisted(() => ({
  jar: new Map<string, string>(),
  set: vi.fn(),
  createSession: vi.fn(),
  callNest: vi.fn(),
}));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (mocks.jar.has(name) ? { value: mocks.jar.get(name)! } : undefined),
    set: (name: string, value: string, options: unknown) => {
      mocks.jar.set(name, value);
      mocks.set(name, value, options);
    },
    delete: (name: string) => {
      mocks.jar.delete(name);
    },
  }),
}));
vi.mock("@/server/api/nest-client", () => ({ callNest: mocks.callNest }));
vi.mock("@/server/auth/session", () => ({ createSession: mocks.createSession }));
import { startGithubSignIn, completeGithubSignIn } from "@/server/auth/github-oauth";

const origin = "https://kheleo.example.test";
const cookie = "kheleo_github_flow";
const user = {
  id: "10000000-0000-4000-8000-000000000001",
  name: "Sample",
  role: "ATHLETE",
  phone: null,
  email: "athlete@example.test",
  isVerified: false,
  athleteProfileId: null,
};
const globalStore = globalThis as typeof globalThis & { kheleoStore?: MemoryStore };
let store: MemoryStore;
beforeEach(() => {
  vi.stubEnv("NODE_ENV", "test");
  vi.stubEnv("APP_ENV", "test");
  vi.stubEnv("APP_ORIGIN", origin);
  vi.stubEnv("NEST_API_URL", "https://backend.example.test/api/v1");
  vi.stubEnv("SESSION_STORE", "memory");
  vi.stubEnv("GITHUB_LOGIN_ENABLED", "true");
  vi.stubEnv("SUPABASE_URL", "https://identity.example.test");
  vi.stubEnv("SUPABASE_PUBLISHABLE_KEY", "public-test-key");
  mocks.jar.clear();
  vi.clearAllMocks();
  store = new MemoryStore();
  globalStore.kheleoStore = store;
  mocks.callNest.mockResolvedValue({
    success: true,
    timestamp: new Date().toISOString(),
    data: {
      accessToken: "nest-access",
      refreshToken: "nest-refresh",
      tokenType: "Bearer",
      expiresIn: 900,
      user,
    },
  });
  mocks.createSession.mockResolvedValue({ user });
});
afterEach(() => {
  delete globalStore.kheleoStore;
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
function start(originHeader = origin): Promise<Response> {
  return startGithubSignIn(
    new Request(`${origin}/api/session/github`, {
      method: "POST",
      headers: { Origin: originHeader },
    }),
  );
}
async function pending(): Promise<{ nonce: string; verifier: string; authorize: URL }> {
  const response = await start();
  expect(response.status).toBe(200);
  expect(response.headers.has("location")).toBe(false);
  const { url } = (await response.json()) as { url: string };
  const nonce = mocks.jar.get(cookie)!;
  const flow = JSON.parse((await store.get(`oauth:github:${nonce}`))!) as { verifier: string };
  return { nonce, verifier: flow.verifier, authorize: new URL(url) };
}
it("starts a same-origin PKCE flow with a short-lived HttpOnly cookie and identity-only scopes", async () => {
  const { nonce, verifier, authorize } = await pending();
  expect(nonce).toMatch(/^[a-f0-9]{64}$/);
  expect(authorize.origin).toBe("https://identity.example.test");
  expect(authorize.searchParams.get("provider")).toBe("github");
  expect(authorize.searchParams.get("scopes")).toBe("read:user user:email");
  expect(authorize.searchParams.get("code_challenge")).toBe(
    createHash("sha256").update(verifier).digest("base64url"),
  );
  expect(authorize.searchParams.get("code_challenge_method")).toBe("s256");
  expect(authorize.searchParams.get("redirect_to")).toBe(`${origin}/api/session/github/callback`);
  expect(authorize.href).not.toContain(verifier);
  expect(mocks.set).toHaveBeenCalledWith(cookie, nonce, {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: "/",
    maxAge: 600,
  });
});
it("rejects cross-origin starts and disabled configuration", async () => {
  expect((await start("https://attacker.example")).status).toBe(403);
  vi.stubEnv("GITHUB_LOGIN_ENABLED", "false");
  expect((await start()).status).toBe(503);
  expect(mocks.jar.size).toBe(0);
});
it("fails closed when the trusted provider configuration is missing or malformed", async () => {
  vi.stubEnv("SUPABASE_URL", "https://attacker.example/path");
  expect((await start()).status).toBe(503);
  vi.stubEnv("SUPABASE_URL", "http://identity.example.test");
  expect((await start()).status).toBe(503);
});
it("exchanges the code server-side and sends only the proof to the backend", async () => {
  const { verifier } = await pending();
  const fetcher = vi
    .fn<typeof fetch>()
    .mockResolvedValue(
      new Response(
        JSON.stringify({ access_token: "supabase-proof", refresh_token: "never-persist-this" }),
        { status: 200 },
      ),
    );
  vi.stubGlobal("fetch", fetcher);
  const response = await completeGithubSignIn(
    new Request(
      `${origin}/api/session/github/callback?code=provider-code&next=https://attacker.example`,
    ),
  );
  expect(response.status).toBe(303);
  expect(response.headers.get("location")).toBe(`${origin}/athlete`);
  expect(fetcher.mock.calls[0]?.[0]?.toString()).toBe(
    "https://identity.example.test/auth/v1/token?grant_type=pkce",
  );
  expect(JSON.parse(String(fetcher.mock.calls[0]?.[1]?.body))).toEqual({
    auth_code: "provider-code",
    code_verifier: verifier,
  });
  expect(mocks.callNest).toHaveBeenCalledWith(
    expect.objectContaining({
      path: "auth/github",
      body: JSON.stringify({ identityAccessToken: "supabase-proof" }),
    }),
  );
  expect(mocks.createSession).toHaveBeenCalledOnce();
  expect(mocks.jar.has(cookie)).toBe(false);
  expect(response.headers.get("location")).not.toContain("proof");
});
it("rejects absent browser state without exchanging any code", async () => {
  const fetcher = vi.fn<typeof fetch>();
  vi.stubGlobal("fetch", fetcher);
  const response = await completeGithubSignIn(
    new Request(`${origin}/api/session/github/callback?code=stolen-code`),
  );
  expect(new URL(response.headers.get("location")!).searchParams.get("authError")).toBe("failed");
  expect(fetcher).not.toHaveBeenCalled();
  expect(mocks.callNest).not.toHaveBeenCalled();
});
it("prevents replay and preserves no provider tokens in the temporary store", async () => {
  const { nonce } = await pending();
  const fetcher = vi
    .fn<typeof fetch>()
    .mockResolvedValue(new Response(JSON.stringify({ access_token: "proof" }), { status: 200 }));
  vi.stubGlobal("fetch", fetcher);
  const request = () => new Request(`${origin}/api/session/github/callback?code=once`);
  await completeGithubSignIn(request());
  mocks.jar.set(cookie, nonce);
  const replay = await completeGithubSignIn(request());
  expect(new URL(replay.headers.get("location")!).searchParams.get("authError")).toBe("failed");
  expect(fetcher).toHaveBeenCalledOnce();
  expect(await store.get(`oauth:github:${nonce}`)).toBeNull();
});
it("sanitizes provider cancellation and preserves existing-account conflicts", async () => {
  await pending();
  let response = await completeGithubSignIn(
    new Request(
      `${origin}/api/session/github/callback?error=access_denied&error_description=private-information`,
    ),
  );
  expect(response.headers.get("location")).toBe(`${origin}/login?authError=cancelled`);
  await pending();
  vi.stubGlobal(
    "fetch",
    vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response(JSON.stringify({ access_token: "proof" }), { status: 200 })),
  );
  mocks.callNest.mockRejectedValue(
    new ApiError({
      status: 409,
      type: "about:blank",
      title: "Conflict",
      detail: "private account detail",
      instance: "",
      timestamp: new Date().toISOString(),
    }),
  );
  response = await completeGithubSignIn(
    new Request(`${origin}/api/session/github/callback?code=code`),
  );
  expect(response.headers.get("location")).toBe(`${origin}/login?authError=link_required`);
  expect(mocks.createSession).not.toHaveBeenCalled();
});
it("does not expose credential forms through APP_ENV=test in a production build", () => {
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("APP_ENV", "test");
  vi.stubEnv("CONTACT_VERIFICATION_ENABLED", "false");
  expect(authMethods()).toEqual({ github: true, credentials: false });
});
