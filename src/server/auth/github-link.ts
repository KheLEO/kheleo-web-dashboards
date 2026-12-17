import "server-only";
import { randomBytes, randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { z } from "zod";
import { authResponseSchema } from "@/contracts/auth";
import { envelope } from "@/lib/api/response-decoders";
import { callNest } from "@/server/api/nest-client";
import { fail, privateJson, problemResponse } from "@/server/api/problem";
import { getEnvironment } from "@/server/env";
import { assertOrigin } from "@/server/security/request-origin";
import { rateLimit } from "@/server/security/rate-limit";
import { authMethods } from "./methods";
import { homeForRole } from "./permissions";
import { createSession } from "./session";
import { getStore } from "./session-store";

const linkCookie = "kheleo_github_link";
const lifetime = 300;
const proofSchema = z.object({ accessToken: z.string().min(1).max(8192) });
const inputSchema = z
  .object({ password: z.string().min(1).max(256), confirmLink: z.literal(true) })
  .strict();

async function linkNonce(): Promise<string | undefined> {
  const nonce = (await cookies()).get(linkCookie)?.value;
  return nonce && /^[a-f0-9]{64}$/.test(nonce) ? nonce : undefined;
}

export async function rememberGithubLink(accessToken: string): Promise<void> {
  await clearGithubLink();
  const nonce = randomBytes(32).toString("hex");
  await getStore().set(`oauth:github:link:${nonce}`, JSON.stringify({ accessToken }), lifetime);
  (await cookies()).set(linkCookie, nonce, {
    httpOnly: true,
    secure: new URL(getEnvironment().APP_ORIGIN).protocol === "https:",
    sameSite: "lax",
    path: "/",
    maxAge: lifetime,
  });
}

export async function clearGithubLink(): Promise<void> {
  const nonce = await linkNonce();
  if (nonce) await getStore().delete(`oauth:github:link:${nonce}`);
  (await cookies()).delete(linkCookie);
}

export async function hasGithubLink(): Promise<boolean> {
  const nonce = await linkNonce();
  return Boolean(
    authMethods().github && nonce && (await getStore().get(`oauth:github:link:${nonce}`)),
  );
}

export async function linkGithubAccount(request: Request): Promise<Response> {
  try {
    assertOrigin(request);
    if (!authMethods().github) fail(503, "GitHub sign-in is not enabled.");
    const nonce = await linkNonce();
    if (!nonce)
      fail(401, "Your linking session expired. Start GitHub sign-in again.", "GITHUB_LINK_EXPIRED");
    const input = inputSchema.parse(await request.json().catch(() => null));
    await rateLimit("github-link", 30, lifetime);
    await rateLimit(`github-link:${nonce}`, 5, lifetime);
    const store = getStore();
    const raw = await store.get(`oauth:github:link:${nonce}`);
    if (!raw) {
      await clearGithubLink();
      fail(401, "Your linking session expired. Start GitHub sign-in again.", "GITHUB_LINK_EXPIRED");
    }
    const proof = proofSchema.parse(JSON.parse(raw) as unknown);
    const lock = `oauth:github:link:lock:${nonce}`;
    const owner = randomUUID();
    if (!(await store.setIfAbsent(lock, owner, 30)))
      fail(409, "Account linking is already in progress.");
    try {
      const auth = envelope(authResponseSchema).parse(
        await callNest({
          method: "POST",
          path: "auth/github/link",
          operationId: randomUUID(),
          body: JSON.stringify({ identityAccessToken: proof.accessToken, ...input }),
        }),
      );
      const session = await createSession(auth);
      await clearGithubLink();
      return privateJson({ destination: homeForRole(session.user.role) });
    } finally {
      await store.release(lock, owner);
    }
  } catch (error: unknown) {
    return problemResponse(error);
  }
}
