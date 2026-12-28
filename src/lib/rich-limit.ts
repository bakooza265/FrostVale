import { AppError } from "./errors.ts";
import { storedMax, visibleLength } from "./minimessage.ts";

/**
 * Length check for text that may contain MiniMessage / hex / &-codes: only what the reader sees counts toward the limit,
 * the colour tags do not. A generous hard cap on the raw text stops abuse (and fits the database column).
 */
export function checkRich(text: string, what: string, opts: { max: number; min?: number }): string {
  const min = opts.min ?? 0;
  const n = visibleLength(text);
  if (n > opts.max) throw new AppError("VALIDATION", `${what}: at most ${opts.max} characters (colour codes do not count; this one has ${n})`);
  if (n < min) throw new AppError("VALIDATION", `${what} must be ${min === 1 ? "filled in" : `at least ${min} characters`}`);
  if (text.length > storedMax(opts.max)) throw new AppError("VALIDATION", `${what}: too many colour codes (at most ${storedMax(opts.max)} characters in total)`);
  return text;
}
