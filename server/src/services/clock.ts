/** The only place services read the current time, so tests can replace it. */
export function now(): Date {
  return new Date();
}
