import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
const post = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api/browser-client", () => ({ browserClient: { post } }));
import { GithubSignInButton } from "@/features/auth/github-sign-in-button";

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});
it("shows provider setup failures and permits a retry without leaving the site", async () => {
  post.mockRejectedValue(new Error("GitHub sign-in is being configured."));
  render(<GithubSignInButton />);
  const user = userEvent.setup();
  const button = screen.getByRole("button", { name: "Continue with GitHub" });
  const before = window.location.href;
  await user.click(button);
  expect(await screen.findByRole("alert")).toHaveTextContent("GitHub sign-in is being configured.");
  expect(button).toBeEnabled();
  expect(post).toHaveBeenCalledWith("/session/github", {});
  expect(window.location.href).toBe(before);
});
it("does not navigate to an invalid authorization destination", async () => {
  post.mockResolvedValue({ data: { url: "https://attacker.example/collect?provider=github" } });
  render(<GithubSignInButton />);
  const before = window.location.href;
  await userEvent.setup().click(screen.getByRole("button", { name: "Continue with GitHub" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("invalid destination");
  expect(window.location.href).toBe(before);
});
