import Link from "next/link";
import { AuthEntry } from "@/features/auth/auth-entry";
import { hasGithubLink } from "@/server/auth/github-link";

export const dynamic = "force-dynamic";
interface LoginPageProps {
  searchParams: Promise<{ authError?: string }>;
}

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const { authError } = await searchParams;
  const linkPending = authError === "link_required" && (await hasGithubLink());
  return (
    <>
      <h2 className="text-2xl font-semibold">Welcome back</h2>
      <p className="mb-7 mt-2 text-sm text-muted-foreground">
        Sign in to your sports passport and workspace.
      </p>
      <AuthEntry mode="login" error={authError} linkPending={linkPending} />
      <p className="mt-6 text-sm text-muted-foreground">
        New to KheLEO?{" "}
        <Link className="text-primary underline underline-offset-4" href="/signup">
          Create your account
        </Link>
      </p>
    </>
  );
}
