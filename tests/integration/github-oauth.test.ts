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
import { rememberGithubLink, hasGithubLink, linkGithubAccount } from "@/server/auth/github-link";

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
  expect(await hasGithubLink()).toBe(true);
  expect(mocks.set).toHaveBeenCalledWith(
    "kheleo_github_link",
    expect.stringMatching(/^[a-f0-9]{64}$/),
    expect.objectContaining({ httpOnly: true, secure: true, maxAge: 300 }),
  );
});

function link(
  body: Record<string, unknown> = { password: "synthetic-existing-password", confirmLink: true },
  requestOrigin = origin,
): Promise<Response> {
  return linkGithubAccount(
    new Request(`${origin}/api/session/github/link`, {
      method: "POST",
      headers: { Origin: requestOrigin, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
}
it("links only a browser-bound proof, creates the original account session and prevents replay", async () => {
  await rememberGithubLink("server-only-proof");
  const response = await link();
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ destination: "/athlete" });
  expect(mocks.callNest).toHaveBeenCalledWith(
    expect.objectContaining({
      path: "auth/github/link",
      body: JSON.stringify({
        identityAccessToken: "server-only-proof",
        password: "synthetic-existing-password",
        confirmLink: true,
      }),
    }),
  );
  expect(mocks.createSession).toHaveBeenCalledOnce();
  expect(await hasGithubLink()).toBe(false);
  expect((await link()).status).toBe(401);
});
it("requires same-origin intent, an active proof and explicit consent without trusting client tokens", async () => {
  const missing = await link();
  expect(missing.status).toBe(401);
  expect(await missing.json()).toMatchObject({ code: "GITHUB_LINK_EXPIRED" });
  await rememberGithubLink("server-only-proof");
  expect((await link(undefined, "https://attacker.example")).status).toBe(403);
  expect((await link({ password: "synthetic", confirmLink: false })).status).toBe(400);
  expect(
    (await link({ password: "synthetic", confirmLink: true, identityAccessToken: "forged" }))
      .status,
  ).toBe(400);
  expect(mocks.callNest).not.toHaveBeenCalled();
});
it("retains the challenge after a rejected password but limits attempts and never creates a session", async () => {
  await rememberGithubLink("server-only-proof");
  mocks.callNest.mockRejectedValue(
    new ApiError({
      status: 401,
      type: "about:blank",
      title: "Unauthorized",
      detail: "Password could not be verified.",
      instance: "",
      timestamp: new Date().toISOString(),
    }),
  );
  for (let attempt = 0; attempt < 5; attempt++) expect((await link()).status).toBe(401);
  expect(await hasGithubLink()).toBe(true);
  expect((await link()).status).toBe(429);
  expect(mocks.callNest).toHaveBeenCalledTimes(5);
  expect(mocks.createSession).not.toHaveBeenCalled();
});
it("rejects expired proof and clears a pending link when a new GitHub flow starts", async () => {
  await rememberGithubLink("server-only-proof");
  const nonce = mocks.jar.get("kheleo_github_link")!;
  await store.delete(`oauth:github:link:${nonce}`);
  expect(await hasGithubLink()).toBe(false);
  const expired = await link();
  expect(expired.status).toBe(401);
  expect(await expired.json()).toMatchObject({ code: "GITHUB_LINK_EXPIRED" });
  expect(mocks.jar.has("kheleo_github_link")).toBe(false);
  await rememberGithubLink("replacement-proof");
  const replacement = mocks.jar.get("kheleo_github_link")!;
  await start();
  expect(await store.get(`oauth:github:link:${replacement}`)).toBeNull();
  expect(mocks.jar.has("kheleo_github_link")).toBe(false);
});
it("rejects concurrent link submissions without duplicating the upstream mutation", async () => {
  await rememberGithubLink("server-only-proof");
  const nonce = mocks.jar.get("kheleo_github_link")!;
  await store.setIfAbsent(`oauth:github:link:lock:${nonce}`, "another-request", 30);
  expect((await link()).status).toBe(409);
  expect(mocks.callNest).not.toHaveBeenCalled();
});
it("does not expose credential forms through APP_ENV=test in a production build", () => {
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("APP_ENV", "test");
  vi.stubEnv("CONTACT_VERIFICATION_ENABLED", "false");
  expect(authMethods()).toEqual({ github: true, credentials: false });
});
