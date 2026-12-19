const BRAND = Symbol.for("essaynauts.AppError");

/** An expected outcome with a stable code and a sentence that tells the reader what to do next. */
export class AppError extends Error {
  readonly [BRAND] = true;
  /** Next.js loads this module once per bundle, so compare a shared brand instead of the class identity. */
  static [Symbol.hasInstance](value: unknown): boolean {
    return typeof value === "object" && value !== null && BRAND in value;
  }
  constructor(
    readonly code: string,
    readonly status: number,
    message: string,
    readonly details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "AppError";
  }
}

export const notFound = (what: string) => new AppError("not_found", 404, `That ${what} is not available.`);

/** Drizzle wraps driver failures, so the useful code may sit one level down. */
export function storageCode(error: unknown): string {
  const { code, cause } = error as { code?: string; cause?: unknown };
  return code ?? (cause ? storageCode(cause) : "unknown");
}

export function storageError(error: unknown): AppError {
  const code = storageCode(error);
  return code === "SQLITE_FULL" || code === "ENOSPC"
    ? new AppError("storage_full", 507, "This device is out of space. Free some space, then retry.")
    : new AppError(
        "storage_failed",
        500,
        "The change was not saved. Your last save is unchanged. Try again.",
      );
}
