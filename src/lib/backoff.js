const STOP_STATUS_CODES = new Set([401, 403, 411, 440]);
const RESTART_REQUIRED = 515;
const BASE_DELAY_MS = 1000;
const MAX_DELAY_MS = 30_000;

export function reconnectDelay(statusCode, attempt = 1) {
  if (STOP_STATUS_CODES.has(statusCode)) return null;
  if (statusCode === RESTART_REQUIRED) return 0;
  const safeAttempt = Number.isInteger(attempt) && attempt > 0 ? attempt : 1;
  return Math.min(MAX_DELAY_MS, BASE_DELAY_MS * 2 ** (safeAttempt - 1));
}
