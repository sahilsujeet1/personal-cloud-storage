/**
 * Exponential backoff with jitter: 1 s, 2 s, 4 s … up to 60 s (each up to 30% longer,
 * so many agents don't all retry at the same moment).
 */
export class Backoff {
  private attempt = 0;

  constructor(
    private readonly minMs = 1_000,
    private readonly maxMs = 60_000,
    private readonly random: () => number = Math.random
  ) {}

  /** The wait before the next try; each call doubles it (up to the maximum). */
  next(): number {
    const base = Math.min(this.minMs * 2 ** this.attempt, this.maxMs);
    this.attempt++;
    return Math.round(base + this.random() * 0.3 * base);
  }

  reset(): void {
    this.attempt = 0;
  }
}
