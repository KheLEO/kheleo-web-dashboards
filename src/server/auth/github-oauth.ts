import "server-only";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";
import { authResponseSchema } from "@/contracts/auth";
import { envelope } from "@/lib/api/response-decoders";
import { ApiError } from "@/lib/api/errors";
import { getEnvironment } from "@/server/env";
import { callNest } from "@/server/api/nest-client";
import { fail, privateJson, problemResponse } from "@/server/api/problem";
import { assertOrigin } from "@/server/security/request-origin";
import { rateLimit } from "@/server/security/rate-limit";
import { getStore } from "./session-store";
import { createSession } from "./session";
import { homeForRole } from "./permissions";
import { authMethods } from "./methods";
import { clearGithubLink, rememberGithubLink } from "./github-link";

const nonceCookie = "kheleo_github_flow";
const lifetime = 600;
const flowSchema = z.object({ verifier: z.string().regex(/^[A-Za-z0-9_-]{43}$/) });
const tokenSchema = z.object({ access_token: z.string().min(1).max(8192) });

function providerConfiguration(): { url: URL; key: string } {
  const read = (name: string): string | undefined => process.env[name];
  const raw = read("SUPABASE_URL") || read("NEXT_PUBLIC_SUPABASE_URL");
  const key = read("SUPABASE_PUBLISHABLE_KEY") || read("NEXT_PUBLIC_SUPABASE_ANON_KEY");
  if (!raw || !key)
    fail(503, "GitHub sign-in is not configured yet. You can explore the public demo.");
  const parsed = z.url({ protocol: /^https$/ }).safeParse(raw);
  if (!parsed.success) fail(503, "GitHub sign-in configuration is invalid.");
  const url = new URL(parsed.data);
  if (url.username || url.password || url.search || url.hash || url.pathname !== "/")
    fail(503, "GitHub sign-in configuration is invalid.");
  return { url, key };
}

async function clearFlowCookie(): Promise<void> {
  (await cookies()).delete(nonceCookie);
}

export async function startGithubSignIn(request: Request): Promise<Response> {
  try {
    assertOrigin(request);
    if (!authMethods().github)
      fail(503, "GitHub sign-in is being configured. Please explore the demo.");
    const { url } = providerConfiguration();
    await clearGithubLink();
    const environment = getEnvironment();
    await rateLimit("github-sign-in:start", 60);
    const nonce = randomBytes(32).toString("hex");
    const verifier = randomBytes(32).toString("base64url");
    await getStore().set(`oauth:github:${nonce}`, JSON.stringify({ verifier }), lifetime);
    (await cookies()).set(nonceCookie, nonce, {
      httpOnly: true,
      secure: new URL(environment.APP_ORIGIN).protocol === "https:",
      sameSite: "lax",
      path: "/",
      maxAge: lifetime,
    });
    const authorize = new URL("/auth/v1/authorize", url);
    authorize.searchParams.set("provider", "github");
    authorize.searchParams.set(
      "redirect_to",
      new URL("/api/session/github/callback", environment.APP_ORIGIN).href,
    );
    authorize.searchParams.set("scopes", "read:user user:email");
    authorize.searchParams.set(
      "code_challenge",
      createHash("sha256").update(verifier).digest("base64url"),
    );
    authorize.searchParams.set("code_challenge_method", "s256");
    const response = privateJson({ url: authorize.href });
    response.headers.set("Referrer-Policy", "no-referrer");
    return response;
  } catch (error: unknown) {
    return problemResponse(error);
  }
}

export async function completeGithubSignIn(request: Request): Promise<Response> {
  let failure = "failed";
  try {
    if (!authMethods().github) fail(503, "GitHub sign-in is not enabled.");
    const { url, key } = providerConfiguration();
    const parameters = new URL(request.url).searchParams;
    const nonce = (await cookies()).get(nonceCookie)?.value;
    await clearFlowCookie();
    if (!nonce || !/^[a-f0-9]{64}$/.test(nonce)) fail(401, "Start GitHub sign-in again.");
    const store = getStore();
    const raw = await store.get(`oauth:github:${nonce}`);
    if (!raw || !(await store.setIfAbsent(`oauth:github:used:${nonce}`, "1", lifetime)))
      fail(401, "GitHub sign-in has expired or was already used.");
    await store.delete(`oauth:github:${nonce}`);
    if (parameters.has("error")) {
      failure = "cancelled";
      fail(401, "GitHub sign-in was not completed.");
    }
    const code = z.string().min(1).max(4096).parse(parameters.get("code"));
    const flow = flowSchema.parse(JSON.parse(raw) as unknown);
    const response = await fetch(new URL("/auth/v1/token?grant_type=pkce", url), {
      method: "POST",
      headers: { apikey: key, "Content-Type": "application/json" },
      body: JSON.stringify({ auth_code: code, code_verifier: flow.verifier }),
      cache: "no-store",
      signal: AbortSignal.timeout(10000),
      redirect: "error",
    });
    if (!response.ok) fail(401, "GitHub sign-in could not be verified. Start again.");
    const token = tokenSchema.parse(await response.json());
    const auth = envelope(authResponseSchema).parse(
      await callNest({
        method: "POST",
        path: "auth/github",
        body: JSON.stringify({ identityAccessToken: token.access_token }),
        operationId: randomUUID(),
      }).catch(async (error: unknown) => {
        if (error instanceof ApiError && error.status === 409)
          await rememberGithubLink(token.access_token);
        throw error;
      }),
    );
    const session = await createSession(auth);
    return NextResponse.redirect(
      new URL(homeForRole(session.user.role), getEnvironment().APP_ORIGIN),
      {
        status: 303,
        headers: { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" },
      },
    );
  } catch (error: unknown) {
    if (error instanceof ApiError && error.status === 409) failure = "link_required";
    if (error instanceof ApiError && error.status === 403) failure = "access_denied";
    await clearFlowCookie();
    const destination = new URL("/login", getEnvironment().APP_ORIGIN);
    destination.searchParams.set("authError", failure);
    return NextResponse.redirect(destination, {
      status: 303,
      headers: { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" },
    });
  }
}
