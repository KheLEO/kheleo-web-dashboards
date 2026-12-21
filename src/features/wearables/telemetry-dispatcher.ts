import type { TelemetryRequest } from "@/contracts/safety";
import { classifyVitals } from "@/contracts/safety";
import { ApiError } from "@/lib/api/errors";
import { createOperation, type MutationOperation } from "@/lib/api/operation";

const NORMAL_INTERVAL_MS = 5000;
const INITIAL_RETRY_DELAY_MS = 1000;
const MAX_RETRY_DELAY_MS = 16000;
const MAX_AUTO_RETRIES = 5;

interface QueuedReading {
  reading: TelemetryRequest;
  operation: MutationOperation;
  attempts: number;
  retryable: boolean;
  nextRetryAt: number;
}

function isCritical(reading: TelemetryRequest): boolean {
  return classifyVitals(reading) === "CRITICAL";
}

function isTransientError(error: unknown): boolean {
  if (error instanceof ApiError) {
    return error.status >= 500 || error.status === 408 || error.status === 429;
  }
  return !(error instanceof Error && error.name === "ZodError");
}

function retryDelayMs(attempts: number): number {
  return Math.min(INITIAL_RETRY_DELAY_MS * 2 ** (attempts - 1), MAX_RETRY_DELAY_MS);
}

export class TelemetryDispatcher {
  private inFlight = false;
  private stopped = false;
  private lastSent = -Infinity;
  private pending: QueuedReading | null = null;
  private failed: QueuedReading | null = null;
  private retrying: QueuedReading | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private readonly send: (operation: MutationOperation) => Promise<unknown>,
    private readonly onError: (error: unknown) => void,
    private readonly onSuccess?: () => void,
  ) {}

  push(reading: TelemetryRequest): void {
    if (this.stopped) return;
    const critical = isCritical(reading);
    if (this.pending && isCritical(this.pending.reading) && !critical) return;
    this.pending = {
      reading,
      operation: createOperation(reading),
      attempts: 0,
      retryable: true,
      nextRetryAt: 0,
    };
    this.schedule();
  }

  retry(): void {
    if (this.failed && !this.stopped) {
      this.failed.attempts = 0;
      this.failed.nextRetryAt = 0;
      this.retrying = this.failed;
      this.failed = null;
      this.schedule();
    }
  }

  private canAutoRetry(item: QueuedReading): boolean {
    return item.retryable && item.attempts <= MAX_AUTO_RETRIES;
  }

  private nextReading(): QueuedReading | null {
    const failedIsCritical = this.failed !== null && isCritical(this.failed.reading);
    const retryingIsCritical = this.retrying !== null && isCritical(this.retrying.reading);
    if (
      this.pending &&
      isCritical(this.pending.reading) &&
      !retryingIsCritical &&
      !failedIsCritical
    ) {
      return this.pending;
    }
    if (failedIsCritical && this.failed && this.canAutoRetry(this.failed) && !retryingIsCritical) {
      return this.failed;
    }
    if (this.retrying) return this.retrying;
    if (this.failed) return this.canAutoRetry(this.failed) ? this.failed : null;
    return this.pending;
  }

  private schedule(): void {
    const next = this.nextReading();
    if (this.stopped || this.inFlight || !next) return;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    const now = Date.now();
    const delay =
      next === this.failed
        ? Math.max(0, next.nextRetryAt - now)
        : isCritical(next.reading)
          ? 0
          : Math.max(0, NORMAL_INTERVAL_MS - (now - this.lastSent));
    this.timer = setTimeout(() => {
      void this.dispatch();
    }, delay);
  }

  private async dispatch(): Promise<void> {
    this.timer = null;
    const next = this.nextReading();
    if (this.stopped || !next || this.inFlight) return;
    if (next === this.retrying) this.retrying = null;
    else if (next === this.failed) this.failed = null;
    else this.pending = null;
    this.inFlight = true;
    this.lastSent = Date.now();
    try {
      await this.send(next.operation);
      if (!this.stopped && !this.failed) this.onSuccess?.();
    } catch (error: unknown) {
      if (!this.stopped) {
        next.attempts += 1;
        next.retryable = isTransientError(error);
        next.nextRetryAt = next.retryable
          ? Date.now() + retryDelayMs(next.attempts)
          : Number.POSITIVE_INFINITY;
        // Preserve a failed CRITICAL reading ahead of an older failed non-critical packet.
        if (!this.failed || isCritical(next.reading) || !isCritical(this.failed.reading)) {
          this.failed = next;
        }
        this.onError(error);
      }
    } finally {
      this.inFlight = false;
      this.schedule();
    }
  }

  stop(): void {
    this.stopped = true;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    this.pending = null;
    this.failed = null;
    this.retrying = null;
  }
}
