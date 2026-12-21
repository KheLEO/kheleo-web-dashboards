import { afterEach, describe, expect, it, vi } from "vitest";
import { classifyVitals } from "@/contracts/safety";
import { parseHeartRate } from "@/features/wearables/heart-rate-parser";
import { SimulatorSource, simulatedReading } from "@/features/wearables/simulator-source.client";
import { TelemetryDispatcher } from "@/features/wearables/telemetry-dispatcher";
import { ApiError } from "@/lib/api/errors";
import { ids } from "@/test/factories";

function makeApiError(status: number, detail = `HTTP ${status}`): ApiError {
  return new ApiError({
    type: "about:blank",
    title: "Error",
    status,
    detail,
    instance: "",
    timestamp: new Date().toISOString(),
  });
}
describe("backend-aligned biometric thresholds", () => {
  it.each([
    [195, 98, 36.6, "WARNING"],
    [196, 98, 36.6, "CRITICAL"],
    [110, 90, 36.6, "WARNING"],
    [110, 89, 36.6, "CRITICAL"],
    [110, 98, 39.5, "WARNING"],
    [110, 98, 39.6, "CRITICAL"],
    [185, 98, 36.6, "NORMAL"],
    [186, 98, 36.6, "WARNING"],
    [110, 93, 36.6, "NORMAL"],
    [110, 92, 36.6, "WARNING"],
    [110, 98, 38.5, "NORMAL"],
    [110, 98, 38.6, "WARNING"],
  ])(
    "classifies HR %s / SpO2 %s / temp %s as %s",
    (heart_rate, spo2, skin_temperature, expected) => {
      expect(
        classifyVitals({
          heart_rate: Number(heart_rate),
          spo2: Number(spo2),
          skin_temperature: Number(skin_temperature),
        }),
      ).toBe(expected);
    },
  );
  it("parses both little-endian HR formats and rejects short packets", () => {
    expect(parseHeartRate(new DataView(Uint8Array.from([0, 72]).buffer))).toBe(72);
    expect(parseHeartRate(new DataView(Uint8Array.from([1, 200, 0]).buffer))).toBe(200);
    expect(() => parseHeartRate(new DataView(Uint8Array.from([1, 200]).buffer))).toThrow(
      "incomplete",
    );
  });
});
describe("biometric lifecycle and dispatch", () => {
  afterEach(() => vi.useRealTimers());
  it("stops simulator timers and emits deterministic data", async () => {
    vi.useFakeTimers();
    const source = new SimulatorSource("critical");
    const listener = vi.fn();
    await source.start(listener, vi.fn());
    await vi.advanceTimersByTimeAsync(2000);
    expect(listener).toHaveBeenCalledTimes(3);
    source.stop();
    await vi.advanceTimersByTimeAsync(2000);
    expect(listener).toHaveBeenCalledTimes(3);
    expect(simulatedReading("normal", 0, 10)).toMatchObject({
      heartRate: 110,
      timestamp: 10,
      source: "simulator",
    });
  });
  it("keeps critical pending readings ahead of normal data while one request is in flight", async () => {
    vi.useFakeTimers();
    let release: (() => void) | undefined;
    const send = vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise<void>((resolve) => {
            release = resolve;
          }),
      )
      .mockResolvedValue(undefined);
    const dispatcher = new TelemetryDispatcher(send, vi.fn());
    const base = {
      athlete_id: ids.athlete,
      heart_rate: 110,
      spo2: 98,
      skin_temperature: 36.6,
      timestamp: Date.now(),
    };
    dispatcher.push(base);
    await vi.advanceTimersByTimeAsync(0);
    dispatcher.push({ ...base, heart_rate: 202 });
    dispatcher.push({ ...base, heart_rate: 111 });
    expect(send).toHaveBeenCalledTimes(1);
    release?.();
    await vi.advanceTimersByTimeAsync(0);
    expect(send).toHaveBeenCalledTimes(2);
    expect(JSON.parse(String(send.mock.calls[1]?.[0].body)) as unknown).toMatchObject({
      heart_rate: 202,
    });
    dispatcher.stop();
  });
  it("retries a failed sample with the identical operation ID and payload", async () => {
    vi.useFakeTimers();
    const send = vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValue(undefined);
    const error = vi.fn();
    const dispatcher = new TelemetryDispatcher(send, error);
    dispatcher.push({
      athlete_id: ids.athlete,
      heart_rate: 202,
      spo2: 88,
      skin_temperature: 40,
      timestamp: Date.now(),
    });
    await vi.advanceTimersByTimeAsync(0);
    dispatcher.retry();
    await vi.advanceTimersByTimeAsync(0);
    expect(send.mock.calls[0]?.[0]).toBe(send.mock.calls[1]?.[0]);
    expect(error).toHaveBeenCalledTimes(1);
    dispatcher.stop();
  });
  it("preserves a queued critical sample when retrying a failed normal reading", async () => {
    vi.useFakeTimers();
    const send = vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValue(undefined);
    const dispatcher = new TelemetryDispatcher(send, vi.fn());
    const normal = {
      athlete_id: ids.athlete,
      heart_rate: 110,
      spo2: 98,
      skin_temperature: 36.6,
      timestamp: Date.now(),
    };
    dispatcher.push(normal);
    await vi.advanceTimersByTimeAsync(0);
    dispatcher.push({ ...normal, heart_rate: 202 });
    dispatcher.retry();
    await vi.advanceTimersByTimeAsync(1);
    expect(send).toHaveBeenCalledTimes(2);
    expect(JSON.parse(String(send.mock.calls[1]?.[0].body)) as unknown).toMatchObject({
      heart_rate: 202,
    });
    await vi.advanceTimersByTimeAsync(5000);
    expect(send).toHaveBeenCalledTimes(3);
    expect(send.mock.calls[0]?.[0]).toBe(send.mock.calls[2]?.[0]);
    dispatcher.stop();
  });
  it("does not report a rejected in-flight send after the dispatcher is stopped", async () => {
    vi.useFakeTimers();
    let rejectSend: ((reason: Error) => void) | undefined;
    const error = vi.fn();
    const send = vi.fn(
      () =>
        new Promise<void>((_resolve, reject) => {
          rejectSend = reject;
        }),
    );
    const dispatcher = new TelemetryDispatcher(send, error);
    dispatcher.push({
      athlete_id: ids.athlete,
      heart_rate: 202,
      spo2: 88,
      skin_temperature: 40,
      timestamp: Date.now(),
    });
    await vi.advanceTimersByTimeAsync(0);
    dispatcher.stop();
    rejectSend?.(new Error("Connection closed"));
    await vi.advanceTimersByTimeAsync(0);
    expect(error).not.toHaveBeenCalled();
    dispatcher.retry();
    await vi.advanceTimersByTimeAsync(5000);
    expect(send).toHaveBeenCalledOnce();
  });
  it("preempts a failed normal reading immediately when a CRITICAL reading arrives", async () => {
    vi.useFakeTimers();
    const send = vi
      .fn()
      .mockRejectedValueOnce(makeApiError(503, "network down"))
      .mockResolvedValue(undefined);
    const error = vi.fn();
    const recovered = vi.fn();
    const dispatcher = new TelemetryDispatcher(send, error, recovered);
    const normal = {
      athlete_id: ids.athlete,
      heart_rate: 110,
      spo2: 98,
      skin_temperature: 36.6,
      timestamp: Date.now(),
    };
    dispatcher.push(normal);
    await vi.advanceTimersByTimeAsync(0);
    expect(send).toHaveBeenCalledTimes(1);
    expect(error).toHaveBeenCalledTimes(1);

    // CRITICAL reading must send immediately without waiting for manual retry or backoff.
    dispatcher.push({ ...normal, heart_rate: 204, timestamp: Date.now() + 1 });
    await vi.advanceTimersByTimeAsync(0);
    expect(send).toHaveBeenCalledTimes(2);
    expect(JSON.parse(String(send.mock.calls[1]?.[0].body)) as unknown).toMatchObject({
      heart_rate: 204,
    });
    // Failed normal reading is still queued, so error banner must not clear yet.
    expect(recovered).not.toHaveBeenCalled();

    // Auto-retry sends the original failed normal reading at its 1s backoff mark.
    await vi.advanceTimersByTimeAsync(999);
    expect(send).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(send).toHaveBeenCalledTimes(3);
    expect(send.mock.calls[0]?.[0]).toBe(send.mock.calls[2]?.[0]);
    expect(recovered).toHaveBeenCalledTimes(1);
    dispatcher.stop();
  });
  it("replaces a failed normal reading with a failed preempting CRITICAL alert", async () => {
    vi.useFakeTimers();
    const send = vi
      .fn()
      .mockRejectedValueOnce(makeApiError(503, "normal failed"))
      .mockRejectedValueOnce(makeApiError(503, "critical failed"))
      .mockResolvedValue(undefined);
    const error = vi.fn();
    const recovered = vi.fn();
    const dispatcher = new TelemetryDispatcher(send, error, recovered);
    const base = {
      athlete_id: ids.athlete,
      heart_rate: 110,
      spo2: 98,
      skin_temperature: 36.6,
      timestamp: Date.now(),
    };
    dispatcher.push(base);
    await vi.advanceTimersByTimeAsync(0);
    dispatcher.push({ ...base, heart_rate: 205, timestamp: Date.now() + 1 });
    await vi.advanceTimersByTimeAsync(0);
    expect(send).toHaveBeenCalledTimes(2);

    // Retry fires at 1s with the CRITICAL operation ID, not the older normal reading.
    await vi.advanceTimersByTimeAsync(1000);
    expect(send).toHaveBeenCalledTimes(3);
    expect(send.mock.calls[1]?.[0]).toBe(send.mock.calls[2]?.[0]);
    expect(JSON.parse(String(send.mock.calls[2]?.[0].body)) as unknown).toMatchObject({
      heart_rate: 205,
    });
    expect(recovered).toHaveBeenCalledTimes(1);
    dispatcher.stop();
  });
  it("applies bounded exponential backoff for transient 5xx failures and stops after 5 retries", async () => {
    vi.useFakeTimers();
    const send = vi.fn().mockRejectedValue(makeApiError(503, "Service unavailable"));
    const error = vi.fn();
    const dispatcher = new TelemetryDispatcher(send, error);
    const critical = {
      athlete_id: ids.athlete,
      heart_rate: 202,
      spo2: 88,
      skin_temperature: 40,
      timestamp: Date.now(),
    };
    dispatcher.push(critical);
    await vi.advanceTimersByTimeAsync(0);
    expect(send).toHaveBeenCalledTimes(1);

    const delays = [1000, 2000, 4000, 8000, 16000];
    for (let i = 0; i < delays.length; i += 1) {
      const wait = delays[i] ?? 0;
      await vi.advanceTimersByTimeAsync(wait - 1);
      expect(send).toHaveBeenCalledTimes(i + 1);
      await vi.advanceTimersByTimeAsync(1);
      expect(send).toHaveBeenCalledTimes(i + 2);
      expect(send.mock.calls[i + 1]?.[0]).toBe(send.mock.calls[0]?.[0]);
    }

    // No more automatic retries after the 5th retry (6 total attempts).
    await vi.advanceTimersByTimeAsync(60000);
    expect(send).toHaveBeenCalledTimes(6);
    expect(error).toHaveBeenCalledTimes(6);

    // Manual retry still works after auto-retry exhaustion with the identical operation ID.
    send.mockResolvedValueOnce(undefined);
    dispatcher.retry();
    await vi.advanceTimersByTimeAsync(0);
    expect(send).toHaveBeenCalledTimes(7);
    expect(send.mock.calls[6]?.[0]).toBe(send.mock.calls[0]?.[0]);
    dispatcher.stop();
  });
  it("does not auto-retry permanent 4xx errors or ZodError, but still allows CRITICAL preemption", async () => {
    vi.useFakeTimers();
    const send = vi
      .fn()
      .mockRejectedValueOnce(makeApiError(400, "Bad request"))
      .mockResolvedValueOnce(undefined);
    const error = vi.fn();
    const recovered = vi.fn();
    const dispatcher = new TelemetryDispatcher(send, error, recovered);
    const normal = {
      athlete_id: ids.athlete,
      heart_rate: 112,
      spo2: 98,
      skin_temperature: 36.6,
      timestamp: Date.now(),
    };
    dispatcher.push(normal);
    await vi.advanceTimersByTimeAsync(0);
    expect(send).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(60000);
    expect(send).toHaveBeenCalledTimes(1);

    dispatcher.push({ ...normal, heart_rate: 201, timestamp: Date.now() + 1 });
    await vi.advanceTimersByTimeAsync(0);
    expect(send).toHaveBeenCalledTimes(2);
    expect(JSON.parse(String(send.mock.calls[1]?.[0].body)) as unknown).toMatchObject({
      heart_rate: 201,
    });
    // Permanent failed normal packet remains pending manual retry.
    expect(recovered).not.toHaveBeenCalled();

    const zodError = new Error("Invalid payload");
    zodError.name = "ZodError";
    const sendZod = vi.fn().mockRejectedValueOnce(zodError);
    const zodDispatcher = new TelemetryDispatcher(sendZod, vi.fn());
    zodDispatcher.push({ ...normal, heart_rate: 202 });
    await vi.advanceTimersByTimeAsync(0);
    await vi.advanceTimersByTimeAsync(60000);
    expect(sendZod).toHaveBeenCalledTimes(1);

    dispatcher.stop();
    zodDispatcher.stop();
  });
  it("honors backoff for a failed CRITICAL alert before sending a queued newer CRITICAL alert", async () => {
    vi.useFakeTimers();
    const send = vi
      .fn()
      .mockRejectedValueOnce(makeApiError(502, "Bad gateway"))
      .mockResolvedValue(undefined);
    const dispatcher = new TelemetryDispatcher(send, vi.fn());
    const base = {
      athlete_id: ids.athlete,
      heart_rate: 200,
      spo2: 89,
      skin_temperature: 39.8,
      timestamp: Date.now(),
    };
    dispatcher.push(base);
    await vi.advanceTimersByTimeAsync(0);
    expect(send).toHaveBeenCalledTimes(1);

    dispatcher.push({ ...base, heart_rate: 210, timestamp: Date.now() + 200 });
    await vi.advanceTimersByTimeAsync(999);
    expect(send).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(1);
    expect(send).toHaveBeenCalledTimes(2);
    expect(send.mock.calls[1]?.[0]).toBe(send.mock.calls[0]?.[0]);

    await vi.advanceTimersByTimeAsync(1);
    expect(send).toHaveBeenCalledTimes(3);
    expect(JSON.parse(String(send.mock.calls[2]?.[0].body)) as unknown).toMatchObject({
      heart_rate: 210,
    });
    dispatcher.stop();
  });
  it("retries transient 408 and 429 failures automatically", async () => {
    vi.useFakeTimers();
    const send = vi
      .fn()
      .mockRejectedValueOnce(makeApiError(429, "Too many requests"))
      .mockRejectedValueOnce(makeApiError(408, "Timeout"))
      .mockResolvedValueOnce(undefined);
    const recovered = vi.fn();
    const dispatcher = new TelemetryDispatcher(send, vi.fn(), recovered);
    dispatcher.push({
      athlete_id: ids.athlete,
      heart_rate: 115,
      spo2: 98,
      skin_temperature: 36.6,
      timestamp: Date.now(),
    });
    await vi.advanceTimersByTimeAsync(0);
    expect(send).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1000);
    expect(send).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(2000);
    expect(send).toHaveBeenCalledTimes(3);
    expect(recovered).toHaveBeenCalledTimes(1);
    dispatcher.stop();
  });
});
