import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { BrowserSession } from "@/features/auth/api";
import type { BiometricReading } from "@/features/wearables/types";
import type { MutationOperation } from "@/lib/api/operation";
import { ApiError } from "@/lib/api/errors";
import { ids, makeUser } from "@/test/factories";

interface WearableState {
  readings: BiometricReading[];
  latest: BiometricReading | undefined;
  error: Error | null;
  status: "idle" | "connecting" | "connected";
  connect: (source: unknown) => Promise<void>;
  stop: () => void;
}

const mocks = vi.hoisted(() => ({
  wearable: null as WearableState | null,
  session: null as BrowserSession | null,
  sendHardwareTelemetry: vi.fn<(operation: MutationOperation) => Promise<unknown>>(),
  sendSimulatedTelemetry: vi.fn<(operation: MutationOperation) => Promise<unknown>>(),
}));

function updateWearable(patch: Partial<WearableState>): void {
  if (!mocks.wearable) throw new Error("wearable mock not initialized");
  mocks.wearable = { ...mocks.wearable, ...patch };
}

vi.mock("@/features/wearables/use-wearable", () => ({
  useWearable: () => {
    if (!mocks.wearable) throw new Error("wearable mock not initialized");
    return mocks.wearable;
  },
}));

vi.mock("@/features/auth/session-provider", () => ({
  useSession: () => {
    if (!mocks.session) throw new Error("session mock not initialized");
    return mocks.session;
  },
}));

vi.mock("@/features/safety/api", () => ({
  sendHardwareTelemetry: mocks.sendHardwareTelemetry,
  sendSimulatedTelemetry: mocks.sendSimulatedTelemetry,
}));

vi.mock("@/features/safety/vitals-chart", () => ({
  VitalsChart: () => null,
}));

import { WearablePanel } from "@/features/wearables/wearable-panel";

function makeError503(): ApiError {
  return new ApiError({
    type: "about:blank",
    title: "Service unavailable",
    status: 503,
    detail: "Temporary network outage",
    instance: "",
    timestamp: new Date().toISOString(),
  });
}

function makeReading(overrides: Partial<BiometricReading> = {}): BiometricReading {
  return {
    heartRate: 112,
    spo2: 98,
    skinTemperature: 36.7,
    timestamp: Date.now(),
    source: "bluetooth",
    ...overrides,
  };
}

function makeWrapper() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return function Wrapper({ children }: { children: React.ReactNode }) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  };
}

beforeEach(() => {
  vi.useFakeTimers();
  mocks.sendHardwareTelemetry.mockReset();
  mocks.sendSimulatedTelemetry.mockReset();
  mocks.session = {
    user: makeUser("ATHLETE"),
    expiresAt: Date.now() + 60_000,
    capabilities: {
      safeEvents: true,
      simulatorIngestion: true,
      hardwareTelemetryIngestion: true,
      drillPracticeIngestion: false,
    },
  };
  mocks.wearable = {
    readings: [],
    latest: undefined,
    error: null,
    status: "connected",
    connect: vi.fn(async () => undefined),
    stop: vi.fn(),
  };
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("WearablePanel dispatcher lifecycle", () => {
  it("retains failed telemetry across transient BLE disconnect and clears banner on auto-retry recovery", async () => {
    mocks.sendHardwareTelemetry
      .mockRejectedValueOnce(makeError503())
      .mockResolvedValueOnce({ alert_triggered: false, status: "NORMAL" });

    const Wrapper = makeWrapper();
    const view = render(<WearablePanel />, { wrapper: Wrapper });

    fireEvent.click(screen.getByLabelText("Stream readings to my athlete record"));

    // First reading transitions readingSource from undefined -> "bluetooth".
    const first = makeReading();
    updateWearable({ latest: first, readings: [first], status: "connected" });
    view.rerender(<WearablePanel />);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(mocks.sendHardwareTelemetry).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Temporary network outage")).toBeInTheDocument();

    // Simulate transient BLE disconnect while ingest stays enabled.
    updateWearable({ status: "idle" });
    view.rerender(<WearablePanel />);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });
    expect(mocks.sendHardwareTelemetry).toHaveBeenCalledTimes(2);
    expect(mocks.sendHardwareTelemetry.mock.calls[1]?.[0]).toBe(
      mocks.sendHardwareTelemetry.mock.calls[0]?.[0],
    );
    expect(screen.queryByText("Temporary network outage")).not.toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Backend ingestion status: NORMAL");
  });

  it("stops retrying queued telemetry when kheleo:session-ended fires", async () => {
    mocks.sendHardwareTelemetry.mockRejectedValue(makeError503());
    const first = makeReading({ source: "bluetooth" });
    updateWearable({ latest: first, readings: [first], status: "connected" });

    render(<WearablePanel />, { wrapper: makeWrapper() });
    fireEvent.click(screen.getByLabelText("Stream readings to my athlete record"));

    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(mocks.sendHardwareTelemetry).toHaveBeenCalledTimes(1);

    await act(async () => {
      window.dispatchEvent(new Event("kheleo:session-ended"));
      await vi.advanceTimersByTimeAsync(60_000);
    });
    expect(mocks.sendHardwareTelemetry).toHaveBeenCalledTimes(1);
  });

  it("routes simulator packets to simulator endpoint without recreating dispatcher", async () => {
    mocks.sendSimulatedTelemetry.mockResolvedValue({ alert_triggered: false, status: "NORMAL" });
    const simReading = makeReading({ source: "simulator" });
    updateWearable({ latest: simReading, readings: [simReading], status: "connected" });

    render(<WearablePanel />, { wrapper: makeWrapper() });
    fireEvent.click(screen.getByLabelText("Stream readings to my athlete record"));

    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(mocks.sendSimulatedTelemetry).toHaveBeenCalledTimes(1);
    expect(mocks.sendHardwareTelemetry).not.toHaveBeenCalled();
    expect(
      JSON.parse(String(mocks.sendSimulatedTelemetry.mock.calls[0]?.[0].body)) as unknown,
    ).toMatchObject({ athlete_id: ids.athlete, source: "SIMULATOR" });
  });
});
