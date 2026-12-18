import { render, screen, waitFor, cleanup } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { SchemaForm } from "@/components/ui/form";
import { loginSchema, registerSchema } from "@/contracts/auth";
import { loginFields, registrationFields } from "@/features/auth/schemas";

vi.mock("@/features/auth/session-provider", () => ({
  useSession: () => ({
    user: { id: "10000000-0000-4000-8000-000000000001", role: "ATHLETE", isVerified: true },
  }),
}));

vi.mock("@/features/passport/api", () => ({
  savePassport: vi.fn().mockResolvedValue({}),
}));

import { ProfileForm } from "@/features/passport/profile-form";

afterEach(cleanup);
it.each(["ORGANIZER", "SCOUT"])(
  "submits signup with the selected %s role",
  async (role: string) => {
    const submit = vi.fn().mockResolvedValue(undefined);
    const user = userEvent.setup();
    render(
      <SchemaForm
        schema={registerSchema}
        fields={registrationFields}
        defaults={{ role: "ATHLETE" }}
        submit={submit}
        submitLabel="Create account"
      />,
    );
    await user.type(screen.getByLabelText("Full name"), "Synthetic Staff");
    await user.type(screen.getByLabelText("Email address"), "staff@example.test");
    await user.type(screen.getByLabelText("Phone number"), "+12025550180");
    await user.type(screen.getByLabelText("Password", { exact: true }), "synthetic password");
    await user.selectOptions(screen.getByRole("combobox", { name: "Account role" }), role);
    await user.click(screen.getByRole("button", { name: "Create account" }));
    await waitFor(() => expect(submit).toHaveBeenCalledTimes(1));
    expect(submit.mock.calls[0]?.[0]).toMatchObject({ role });
  },
);

it("shows and hides the entered password without submitting or changing it", async () => {
  const submit = vi.fn().mockResolvedValue(undefined);
  const user = userEvent.setup();
  render(
    <SchemaForm schema={loginSchema} fields={loginFields} submit={submit} submitLabel="Sign in" />,
  );
  const password = screen.getByLabelText("Password", { exact: true });
  await user.type(password, " password with spaces ");
  expect(password).toHaveAttribute("type", "password");
  await user.click(screen.getByRole("button", { name: "Show password" }));
  expect(password).toHaveAttribute("type", "text");
  expect(password).toHaveValue(" password with spaces ");
  await user.click(screen.getByRole("button", { name: "Hide password" }));
  expect(password).toHaveAttribute("type", "password");
  expect(password).toHaveValue(" password with spaces ");
  expect(submit).not.toHaveBeenCalled();
});

it("submits email/phone and password through the login form", async () => {
  const submit = vi.fn().mockResolvedValue(undefined);
  const user = userEvent.setup();
  render(
    <SchemaForm schema={loginSchema} fields={loginFields} submit={submit} submitLabel="Sign in" />,
  );
  await user.type(screen.getByLabelText(/Email or phone number/i), "athlete@example.com");
  await user.type(screen.getByLabelText("Password", { exact: true }), "password123");
  await user.click(screen.getByRole("button", { name: "Sign in" }));
  await waitFor(() => expect(submit).toHaveBeenCalledTimes(1));
  expect(submit.mock.calls[0]?.[0]).toMatchObject({
    identifier: "athlete@example.com",
    password: "password123",
  });
});

it("renders cascading State and District dropdowns with multi-sport chips", async () => {
  const client = new QueryClient();
  const user = userEvent.setup();
  render(
    <QueryClientProvider client={client}>
      <ProfileForm />
    </QueryClientProvider>,
  );

  const stateSelect = screen.getByLabelText("State / Union Territory");
  const districtSelect = screen.getByLabelText("District");

  // District should be disabled when no state is selected
  expect(districtSelect).toBeDisabled();
  expect(screen.getByText("Select a state first...")).toBeInTheDocument();

  // Select Jharkhand
  await user.selectOptions(stateSelect, "Jharkhand");
  expect(districtSelect).toBeEnabled();

  // Districts for Jharkhand should be present
  expect(screen.getByRole("option", { name: "East Singhbhum" })).toBeInTheDocument();
  expect(screen.getByRole("option", { name: "Seraikela Kharsawan" })).toBeInTheDocument();
  expect(screen.getByRole("option", { name: "Ranchi" })).toBeInTheDocument();

  // Select East Singhbhum
  await user.selectOptions(districtSelect, "East Singhbhum");
  expect(districtSelect).toHaveValue("East Singhbhum");

  // Changing to Uttar Pradesh resets district
  await user.selectOptions(stateSelect, "Uttar Pradesh");
  expect(districtSelect).toHaveValue("");
  expect(screen.getByRole("option", { name: "Ghaziabad" })).toBeInTheDocument();
  expect(screen.getByRole("option", { name: "Varanasi" })).toBeInTheDocument();

  // Check Dominant Hand / Stance options
  expect(screen.getByRole("option", { name: "Right-handed / Right-footed" })).toBeInTheDocument();

  // Check scout search visibility friendly labels
  expect(
    screen.getByRole("option", {
      name: "Yes — Make my profile visible to verified Scouts & Academies",
    }),
  ).toBeInTheDocument();

  // Select Primary sport as Cricket
  const primarySportSelect = screen.getByLabelText("Primary sport");
  await user.selectOptions(primarySportSelect, "CRICKET");

  // Other sports chips should not include Cricket, but should include Football
  expect(screen.queryByRole("button", { name: "Cricket" })).not.toBeInTheDocument();
  const footballChip = screen.getByRole("button", { name: "Football" });
  expect(footballChip).toHaveAttribute("aria-pressed", "false");
  await user.click(footballChip);
  expect(footballChip).toHaveAttribute("aria-pressed", "true");
});
