import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, expect, it, vi } from "vitest";
import type { AthletePassport } from "@/contracts/passport";
import { SportsPassportCard } from "@/components/athlete/SportsPassportCard";
import { PassportCard } from "@/features/passport/passport-card";
import { AthletePassportPreview } from "@/features/scouting/athlete-passport-preview";
import { makeOnboardingPassport } from "@/test/factories";

const state = vi.hoisted(() => ({
  id: "00000000-0000-4000-8000-000000000001",
  recalculate: vi.fn(),
  dossier: vi.fn(),
}));

vi.mock("@/features/scouting/queries", () => ({ useDossier: state.dossier }));
vi.mock("@/features/auth/session-provider", () => ({
  useSession: () => ({
    user: { id: state.id, email: "athlete@example.test", role: "ATHLETE", isVerified: true },
  }),
}));
vi.mock("@/features/auth/identity-form", () => ({ IdentityForm: () => null }));
vi.mock("@/features/passport/queries", async () => {
  const { useQuery } = await import("@tanstack/react-query");
  return {
    usePassport: () =>
      useQuery({
        queryKey: ["passport", state.id, state.id, "ATHLETE"],
        // Keep the refetch pending to observe the immediate authoritative mutation result.
        queryFn: () => new Promise<AthletePassport>(() => {}),
        staleTime: Infinity,
      }),
    useSports: () => ({
      data: undefined,
      isPending: false,
      error: null,
      hasNextPage: false,
      isFetchingNextPage: false,
    }),
  };
});
vi.mock("@/features/rankings/api", () => ({
  recalculateGti: (...args: unknown[]) => state.recalculate(...args),
}));

let client: QueryClient;
afterEach(() => {
  cleanup();
  client?.clear();
  vi.clearAllMocks();
});

function showPassport(initialGti = 85, overrides: Partial<AthletePassport> = {}) {
  client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false } },
  });
  client.setQueryData<AthletePassport>(["passport", state.id, state.id, "ATHLETE"], {
    userId: state.id,
    athleteProfileId: "00000000-0000-4000-8000-000000000002",
    dateOfBirth: "2006-05-01",
    gender: "MALE",
    primarySport: "CRICKET",
    secondarySports: [],
    district: "Pune",
    state: "Maharashtra",
    tierClassification: "RURAL",
    physicalStats: { heightCm: null, weightKg: null, dominantSide: "RIGHT" },
    currentGti: initialGti,
    wearableScore: 50,
    matchPerfScore: 85,
    posturePoints: 0,
    biomechanicalScore: 0,
    identityStatus: "VERIFIED",
    sportRecords: [],
    allBadges: [],
    ...overrides,
  });
  render(
    <QueryClientProvider client={client}>
      <SportsPassportCard />
    </QueryClientProvider>,
  );
}

it("shows zero contributions for a new passport even with legacy component defaults", () => {
  const passport = makeOnboardingPassport();
  showPassport(0, { ...passport, wearableScore: 50, matchPerfScore: 50 });
  expect(screen.getByText(/Starting GTI: 0 \/ 100/)).toBeInTheDocument();
  for (const name of ["Biomechanical Form", "Wearable Consistency", "Verified Match Performance"]) {
    const component = within(screen.getByRole("group", { name }));
    expect(component.getByText("0.0")).toBeInTheDocument();
    expect(component.getByText("Not recorded yet")).toBeInTheDocument();
    expect(component.getByText("Contribution 0.00")).toBeInTheDocument();
  }
});

it("keeps a measured 50 and shows contributions that add up to the weighted GTI", () => {
  showPassport(61.5, {
    calculationMode: "WEIGHTED",
    biomechanicalScore: 60,
    wearableScore: 50,
    matchPerfScore: 70,
  });
  expect(screen.queryByText("Not recorded yet")).not.toBeInTheDocument();
  expect(screen.getByText("50.0")).toBeInTheDocument();
  expect(screen.getByText("Contribution 21.00")).toBeInTheDocument();
  expect(screen.getByText("Contribution 12.50")).toBeInTheDocument();
  expect(screen.getByText("Contribution 28.00")).toBeInTheDocument();
  expect(screen.getByRole("meter", { name: "Composite GTI" })).toHaveAttribute(
    "aria-valuenow",
    "61.5",
  );
});

it("distinguishes unrecorded scores from measured ones on the compact passport", () => {
  const profile = { ...makeOnboardingPassport(), wearableScore: 50, matchPerfScore: 50 };
  const { rerender } = render(<PassportCard profile={profile} />);
  expect(screen.getAllByText("Not recorded yet")).toHaveLength(2);
  expect(screen.queryByText("50")).not.toBeInTheDocument();
  rerender(<PassportCard profile={{ ...profile, calculationMode: "WEIGHTED" }} />);
  expect(screen.getAllByText("50")).toHaveLength(2);
});

it("hides legacy scores in an empty scout dossier and keeps scores with recorded activity", () => {
  const data = {
    physical_stats: { height_cm: null, weight_kg: null },
    gti_breakdown: {
      gti: 0,
      biomechanical_score: 0,
      wearable_consistency_score: 50,
      match_performance_score: 50,
    },
    wearable_summary: {
      sessions_monitored: 0,
      readings_count: 0,
      consistency_score: 50,
      avg_heart_rate: null,
      avg_spo2: null,
    },
    gti_history: [],
    recent_drills: [],
    sport_records: [],
  };
  state.dossier.mockReturnValue({ data });
  const { rerender } = render(<AthletePassportPreview userId={state.id} />);
  expect(screen.getByText("GTI 0.0")).toBeInTheDocument();
  expect(screen.queryByText("50.0")).not.toBeInTheDocument();
  expect(screen.getAllByText(/Not recorded yet/)).toHaveLength(4);
  state.dossier.mockReturnValue({
    data: { ...data, wearable_summary: { ...data.wearable_summary, sessions_monitored: 1 } },
  });
  rerender(<AthletePassportPreview userId={state.id} />);
  expect(screen.getAllByText("50.0")).toHaveLength(3);
});

it("shows a genuine zero GTI and zero components immediately after recalculation", async () => {
  state.recalculate.mockResolvedValue({
    gti: 0,
    biomechanicalScore: 0,
    wearableScore: 0,
    matchPerformanceScore: 0,
  });
  showPassport();
  fireEvent.click(screen.getByRole("button", { name: "Recalculate GTI & show breakdown" }));
  await waitFor(() =>
    expect(screen.getByRole("meter", { name: "Composite GTI" })).toHaveAttribute(
      "aria-valuenow",
      "0",
    ),
  );
  const profile = client.getQueryData<AthletePassport>(["passport", state.id, state.id, "ATHLETE"]);
  expect(profile?.currentGti).toBe(0);
  expect(profile?.wearableScore).toBe(0);
  expect(profile?.matchPerfScore).toBe(0);
});

it("uses the backend's finite onboarding baseline and preserves the previous score for a nonfinite result", async () => {
  state.recalculate.mockResolvedValueOnce({
    gti: 30,
    calculationMode: "ONBOARDING_BASELINE",
    watchQualified: false,
    biomechanicalCap: 35,
    biomechanicalScore: 0,
    wearableScore: 50,
    matchPerformanceScore: 50,
  });
  showPassport(0);
  const button = screen.getByRole("button", { name: "Recalculate GTI & show breakdown" });
  fireEvent.click(button);
  await waitFor(() =>
    expect(screen.getByRole("meter", { name: "Composite GTI" })).toHaveAttribute(
      "aria-valuenow",
      "30",
    ),
  );
  await waitFor(() => expect(button).toBeEnabled());
  expect(screen.getByText(/Starting GTI: 30/)).toBeInTheDocument();
  expect(client.getQueryData(["passport", state.id, state.id, "ATHLETE"])).toMatchObject({
    wearableScore: 0,
    matchPerfScore: 0,
  });
  expect(screen.getByText(/Biomechanical Form is capped at 35/)).toBeInTheDocument();
  state.recalculate.mockResolvedValueOnce({
    gti: Number.NaN,
    biomechanicalScore: 0,
    wearableScore: Number.NaN,
    matchPerformanceScore: Number.NaN,
  });
  fireEvent.click(button);
  await waitFor(() => expect(state.recalculate).toHaveBeenCalledTimes(2));
  await waitFor(() => expect(button).toBeEnabled());
  expect(screen.getByRole("meter", { name: "Composite GTI" })).toHaveAttribute(
    "aria-valuenow",
    "30",
  );
});
