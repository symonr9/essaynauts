/** Open the library before the first request so the launcher can wait for a real answer. */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { getStartup } = await import("./server/platform/app");
    const startup = getStartup();
    if (startup.status !== "ready") return;
    const { tidyImages } = await import("./features/essays/server/images");
    const { expireImports } = await import("./features/imports/server/imports");
    // This is cleanup only. If it fails, the library still opens and the next start tries again.
    await tidyImages(startup.app).catch(() => {});
    await expireImports(startup.app).catch(() => {});
    // The app can stay open for weeks, so do not wait for the next start to forget an old file.
    setInterval(() => void expireImports(startup.app).catch(() => {}), 24 * 60 * 60_000).unref();
  }
}
