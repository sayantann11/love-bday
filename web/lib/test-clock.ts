/**
 * The test clock: lets the dashboard make the frame believe it is a chosen moment (e.g. 23:58 the
 * night before her birthday) so the whole birthday can be rehearsed on the real phone. Time keeps
 * running from that moment, and the test switches itself off after TEST_CLOCK_MAX_MS.
 */
export const TEST_CLOCK_MAX_MS = 2 * 60 * 60_000;

export type TestClockSettings = { test_clock_at?: string | null; test_clock_set_at?: string | null };
export type TestClock = { id: number; started_at: string; ends_at: string };

export function frameClock(s: TestClockSettings, real = new Date()): { now: Date; test: TestClock | null } {
  const at = s.test_clock_at ? Date.parse(s.test_clock_at) : NaN;
  const setAt = s.test_clock_set_at ? Date.parse(s.test_clock_set_at) : NaN;
  const elapsed = real.getTime() - setAt;
  if (Number.isNaN(at) || Number.isNaN(setAt) || elapsed < -60_000 || elapsed >= TEST_CLOCK_MAX_MS) {
    return { now: real, test: null };
  }
  return {
    now: new Date(at + Math.max(0, elapsed)),
    test: { id: setAt, started_at: new Date(at).toISOString(), ends_at: new Date(setAt + TEST_CLOCK_MAX_MS).toISOString() },
  };
}
