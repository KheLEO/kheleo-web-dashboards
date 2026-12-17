import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToString } from "react-dom/server";
const post = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api/browser-client", () => ({ browserClient: { post } }));
import { GithubAccountLinkForm } from "@/features/auth/github-account-link-form";

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});
it("keeps linking disabled until hydration", () => {
  const html = renderToString(<GithubAccountLinkForm />);
  expect(html).toContain('disabled=""');
  expect(html).toContain('autoComplete="current-password"');
});
it("requires consent and clears the password after a failed verification", async () => {
  post.mockRejectedValue(new Error("Existing password could not be verified."));
  render(<GithubAccountLinkForm />);
  const user = userEvent.setup();
  const password = screen.getByLabelText("Existing KheLEO password");
  const button = screen.getByRole("button", { name: "Verify password and link GitHub" });
  await user.type(password, "synthetic-existing-password");
  await user.click(button);
  expect(post).not.toHaveBeenCalled();
  await user.click(screen.getByRole("checkbox"));
  await user.click(button);
  expect(await screen.findByRole("alert")).toHaveTextContent("could not be verified");
  expect(post).toHaveBeenCalledWith("/session/github/link", {
    password: "synthetic-existing-password",
    confirmLink: true,
  });
  await waitFor(() => expect(password).toHaveValue(""));
  expect(button).toBeEnabled();
});
it("rejects an untrusted redirect destination", async () => {
  post.mockResolvedValue({ data: { destination: "https://attacker.example" } });
  render(<GithubAccountLinkForm />);
  const before = window.location.href;
  const user = userEvent.setup();
  await user.type(screen.getByLabelText("Existing KheLEO password"), "synthetic-existing-password");
  await user.click(screen.getByRole("checkbox"));
  await user.click(screen.getByRole("button", { name: "Verify password and link GitHub" }));
  expect(await screen.findByRole("alert")).toBeInTheDocument();
  expect(window.location.href).toBe(before);
});
