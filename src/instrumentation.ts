/** Open the library before the first request so the launcher can wait for a real answer. */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { getStartup } = await import("./server/platform/app");
    const startup = getStartup();
    if (startup.status !== "ready") return;
    const { tidyImages } = await import("./features/essays/server/images");
    const { expireImports } = await import("./features/imports/server/imports");
    const { expireNoteImports } = await import("./features/note-import/server/review");
    // This is cleanup only. If it fails, the library still opens and the next start tries again.
    await tidyImages(startup.app).catch(() => {});
    await expireImports(startup.app).catch(() => {});
    await expireNoteImports(startup.app).catch(() => {});
    const { dailyBackup, tidyBackups } = await import("./features/backup/server/daily");
    tidyBackups(startup.app);
    // The app can stay open for weeks, and a restore replaces the open library, so look it up each time.
    const current = () => {
      const now = getStartup();
      return now.status === "ready" ? now.app : null;
    };
    const repeat = (
      every: number,
      work: (app: NonNullable<ReturnType<typeof current>>) => Promise<unknown>,
    ) =>
      setInterval(() => {
        const app = current();
        if (app) void work(app).catch(() => {});
      }, every).unref();
    repeat(24 * 60 * 60_000, expireImports);
    repeat(24 * 60 * 60_000, expireNoteImports);
    repeat(15 * 60_000, dailyBackup);
    // Search catches up with the library in the background. If it cannot, a search tries again and says so.
    const { finderOf } = await import("./features/search/server/finder");
    try {
      finderOf(startup.app);
    } catch {
      // The library still opens.
    }
    // Let the first page load before copying the library.
    setTimeout(() => {
      const app = current();
      if (app) void dailyBackup(app).catch(() => {});
    }, 60_000).unref();
  }
}
