import { startGithubSignIn } from "@/server/auth/github-oauth";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const POST = startGithubSignIn;
