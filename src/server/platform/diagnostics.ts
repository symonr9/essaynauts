import "server-only";

export interface Diagnostic {
  event: string;
  requestId?: string;
  route?: string;
  status?: number;
  code?: string;
  ms?: number;
}

/** The only place the server logs. The type leaves no field for text, titles, paths or credentials. */
export function report(entry: Diagnostic): void {
  if (process.env.NODE_ENV === "test" && !process.env.ESSAYNAUTS_LOG) return;
  console.log(JSON.stringify({ at: new Date().toISOString(), ...entry }));
}
