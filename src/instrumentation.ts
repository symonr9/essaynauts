/** Open the library before the first request so the launcher can wait for a real answer. */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { getStartup } = await import("./server/platform/app");
    getStartup();
  }
}
