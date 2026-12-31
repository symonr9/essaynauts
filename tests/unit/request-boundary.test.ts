import { createHmac } from "node:crypto";
import { auditEvent } from "@/server/db/schema";
import { getSettings } from "@/features/settings/server/settings";
import { BALANCED } from "@/features/worlds/shared/tuning";
import { getStorageCheck } from "@/features/storage-check/server/storage-check";
import { placeOf, readLimited } from "@/server/http/api";
import { control } from "@/server/http/control";
import type { Startup } from "@/server/platform/app";
import { Sessions } from "@/server/platform/session";
import { controlClient } from "../../scripts/lib.mjs";
import {
  browserFor,
  HOST,
  openTestApp,
  removeTemporaryRoots,
  LAUNCHER_KEY,
  type TestApp,
} from "./support/library";

let app: TestApp;
let browse: ReturnType<typeof browserFor>;
let logged: string[];

beforeEach(() => {
  process.env.ESSAYNAUTS_LOG = "1";
  logged = [];
  jest.spyOn(console, "log").mockImplementation((line: string) => void logged.push(line));
  app = openTestApp();
  browse = browserFor(app);
});
afterEach(() => {
  delete process.env.ESSAYNAUTS_LOG;
  jest.restoreAllMocks();
  app.close();
  removeTemporaryRoots();
});

describe("LOCAL-01 request boundary", () => {
  const save = { baseRevision: 0, marker: "private-marker" };

  it("accepts the local reader and returns the committed revision", async () => {
    expect(await browse("PUT", "/storage-check", save)).toMatchObject({ status: 200, body: { revision: 1 } });
    expect((await browse("GET", "/storage-check")).body.record.marker).toBe("private-marker");
  });

  it.each([
    ["no session", { cookie: "" }, 401],
    ["a forged session", { cookie: "essaynauts-x=abc" }, 401],
    ["a replayed cookie without this origin's key", { "x-essaynauts-key": "" }, 401],
    ["a replayed cookie with a guessed key", { "x-essaynauts-key": "0".repeat(64) }, 401],
    ["an unexpected host", { host: "evil.example:4100" }, 403],
    ["localhost, which other pages can share", { host: "localhost:4100" }, 403],
    ["an unrelated origin", { origin: "http://evil.example" }, 403],
    ["another local port", { origin: "http://127.0.0.1:4101" }, 403],
    ["a cross-site fetch", { "sec-fetch-site": "cross-site" }, 403],
    ["a same-site fetch from another port", { "sec-fetch-site": "same-site" }, 403],
  ])("rejects %s without reading or changing anything", async (_, headers, status) => {
    await browse("PUT", "/storage-check", save);
    const denied = await browse("PUT", "/storage-check", { baseRevision: 1, marker: "attack" }, headers);
    expect(denied.status).toBe(status);
    const read = await browse("GET", "/storage-check", undefined, headers);
    expect(read.status).toBe(status);
    expect(denied.text + read.text).not.toContain("private-marker");
    expect(getStorageCheck(app)).toMatchObject({ revision: 1, marker: "private-marker" });
  });

  it("proves itself only to the tab it opened, so the page can check before it sends anything", async () => {
    const nonce = "ab".repeat(16);
    const { session, key, unsent } = app.sessions.redeem(app.sessions.issueTicket())!;
    const mine = { cookie: `${app.sessions.cookie}=${session}`, "x-essaynauts-key": "" };
    const expected = createHmac("sha256", unsent).update(`server ${nonce}`).digest("hex");
    expect((await browse("GET", `/proof?nonce=${nonce}`, undefined, mine)).body).toEqual({
      proof: expected,
      library: app.library.generation,
    });
    // The key travels with requests, so knowing it must not be enough to answer.
    expect(expected).not.toBe(createHmac("sha256", key).update(`server ${nonce}`).digest("hex"));
    expect((await browse("GET", "/proof?nonce=short", undefined, mine)).status).toBe(401);
    expect((await browse("GET", `/proof?nonce=${nonce}`, undefined, { cookie: "" })).status).toBe(401);
    for (const [name, value] of [
      ["origin", "http://127.0.0.1:4101"],
      ["sec-fetch-site", "same-site"],
    ] as const) {
      expect(
        (await browse("GET", `/proof?nonce=${nonce}`, undefined, { ...mine, [name]: value })).status,
      ).toBe(403);
    }
    expect(logged.join()).not.toContain(nonce);
  });

  it("refuses a body that ends before its promised length", async () => {
    const request = new Request(`http://${HOST}/api/imports`, {
      method: "POST",
      headers: { "content-length": "12" },
      body: "half",
    });
    await expect(readLimited(request, 100)).rejects.toMatchObject({ code: "incomplete" });
  });

  it("reports where an unexpected failure happened without its message", () => {
    const place = placeOf(new Error("private-marker\nsecond private-marker"));
    expect(place).toContain("request-boundary.test.ts");
    expect(place).not.toContain("private-marker");
  });

  it("finds the first record when a create is repeated after a lost reply", async () => {
    const id = crypto.randomUUID();
    const twice = async (path: string, body: object) => {
      const first = await browse("POST", path, { ...body, id });
      expect(first.status).toBe(200);
      // What it brought is told once.
      const record = { ...first.body };
      delete record.earned;
      expect((await browse("POST", path, { ...body, id })).body).toMatchObject(record);
      return first.body;
    };
    await twice("/books", { title: "Harbor" });
    expect((await browse("GET", "/books")).body.books).toHaveLength(1);
    const edition = await twice(`/books/${id}/editions`, { publisher: "Tern" });
    expect(edition.editions).toHaveLength(2);
    await twice("/notes", { kind: "quote", text: "I left the gate open." });
    const noted = await twice(`/notes/${id}/highlights`, { revision: 1, start: 0, end: 6 });
    expect(noted.highlights).toHaveLength(1);
    await twice("/essays", { title: "Gate" });
    expect((await browse("GET", "/essays")).body.essays).toHaveLength(1);
  });

  it("leaves a trace of a removed highlight, tag and link without their words", async () => {
    const { body: quote } = await browse("POST", "/notes", {
      kind: "quote",
      text: "private-marker",
      tags: ["hush"],
    });
    const { body: marked } = await browse("POST", `/notes/${quote.id}/highlights`, {
      revision: 1,
      start: 0,
      end: 7,
    });
    const { body: other } = await browse("POST", "/notes", { kind: "thought", text: "Trust" });
    const links = `/linked/note/${quote.id}`;
    const { body: linked } = await browse("POST", links, { kind: "note", id: other.id });
    for (const path of [
      `/highlights/${marked.highlights[0].id}`,
      `/tags/${quote.tags[0].id}`,
      `${links}/${linked.links[0].id}`,
    ]) {
      expect((await browse("DELETE", path)).status).toBe(200);
    }
    const trail = app.db.select().from(auditEvent).all();
    expect(trail.map((event) => event.action)).toEqual(["highlight.remove", "tag.remove", "link.remove"]);
    expect(JSON.stringify(trail)).not.toMatch(/private|hush|Trust/);
  });

  it("rejects a write that carries no origin", async () => {
    const response = await browse("PUT", "/storage-check", save, { origin: "" });
    expect(response.status).toBe(403);
    expect(getStorageCheck(app)).toBeNull();
  });

  it("rejects owner and path overrides and malformed input before the adapter runs", async () => {
    const write = jest.spyOn(app, "write");
    for (const extra of [
      { ownerId: "someone" },
      { database: "C:/other.sqlite" },
      { marker: "" },
      { baseRevision: -1 },
    ]) {
      const response = await browse("PUT", "/storage-check", { ...save, ...extra });
      expect(response).toMatchObject({ status: 400, body: { error: { code: "invalid_input" } } });
    }
    expect(write).not.toHaveBeenCalled();
  });

  it("bounds the request body", async () => {
    const response = await browse("PUT", "/storage-check", { baseRevision: 0, marker: "x".repeat(300_000) });
    expect(response.status).toBe(413);
  });

  it("keeps writing and credentials out of diagnostics", async () => {
    await browse("PUT", "/storage-check", save);
    await browse("PUT", "/storage-check", { ...save, marker: "" });
    await browse("PUT", "/storage-check", save, { cookie: "essaynauts-x=stolen-cookie" });
    const output = logged.join("\n");
    expect(output).toContain("PUT /storage-check");
    expect(output).toContain("no_session");
    for (const secret of ["private-marker", "stolen-cookie", LAUNCHER_KEY, app.root])
      expect(output).not.toContain(secret);
  });
});

describe("LOCAL-03 sessions", () => {
  it("rejects a session from a sibling profile", async () => {
    const other = openTestApp();
    const { session, key } = other.sessions.redeem(other.sessions.issueTicket())!;
    expect(other.sessions.cookie).not.toBe(app.sessions.cookie);
    const response = await browse("GET", "/settings", undefined, {
      cookie: `${other.sessions.cookie}=${session}; ${app.sessions.cookie}=${session}`,
      "x-essaynauts-key": key,
    });
    expect(response.status).toBe(401);
    other.close();
  });

  it("accepts each ticket once and only before it expires", () => {
    let now = 1_000_000;
    const sessions = new Sessions(LAUNCHER_KEY, "p", () => now);
    const ticket = sessions.issueTicket();
    expect(sessions.redeem(`${ticket}0`)).toBeNull();
    expect(sessions.redeem(ticket)).not.toBeNull();
    expect(sessions.redeem(ticket)).toBeNull();
    const late = sessions.issueTicket();
    now += 60_001;
    expect(sessions.redeem(late)).toBeNull();
    expect(
      new Sessions(LAUNCHER_KEY.replace("s", "z"), "p", () => now).redeem(sessions.issueTicket()),
    ).toBeNull();
  });

  it("stores settings per profile", async () => {
    const other = openTestApp();
    expect(getSettings(app)).toEqual({
      theme: "night",
      motion: "system",
      completionMinimum: 500,
      welcomed: false,
      railCollapsed: false,
      sidebarStartsOpen: true,
      bookSearch: true,
      imageSearch: "google",
      quoteCovers: true,
      noteCovers: true,
      autoSources: true,
      lookupContact: null,
      worlds: BALANCED,
      worksPerPlanet: 5,
      notesPerPlant: 5,
      planetCapacity: 12,
      planetLife: "normal",
      evolves: true,
    });
    await browse("PATCH", "/settings", { theme: "day" });
    expect(getSettings(other).theme).toBe("night");
    app.close();
    app = openTestApp(app.root);
    expect(getSettings(app).theme).toBe("day");
    other.close();
  });
});

describe("launcher control", () => {
  const ask = (action: string, headers: Record<string, string> = {}) => {
    const startup: Startup = { status: "ready", app, sessions: app.sessions, profile: app.profile };
    (globalThis as { __essaynauts?: Startup }).__essaynauts = startup;
    const path = `/api/control/${action}`;
    const at = Date.now();
    const nonce = Math.random().toString(16).slice(2);
    const signature = controlClient(LAUNCHER_KEY, 0).sign(`control POST ${path} ${at} ${nonce}`);
    return control(
      new Request(`http://${HOST}${path}`, {
        method: "POST",
        headers: {
          host: HOST,
          "x-essaynauts-control": `${at}.${nonce}.${signature}`,
          ...headers,
        },
      }),
      action,
      HOST,
    );
  };

  it("refuses unsigned and browser requests, and accepts the launcher", async () => {
    expect((await ask("ready")).status).toBe(200);
    expect((await ask("ready", { "x-essaynauts-control": "1.2.3" })).status).toBe(403);
    expect((await ask("ready", { origin: `http://${HOST}` })).status).toBe(403);
    expect((await ask("ready", { "sec-fetch-site": "same-origin" })).status).toBe(403);
    expect((await ask("ready", { host: "localhost:4100" })).status).toBe(403);
  });

  it("DESK-02: refuses to stop while a save is held or an editor reports unsaved text", async () => {
    jest.useFakeTimers({ doNotFake: ["setImmediate", "queueMicrotask"] });
    try {
      app.writers.report("essay", "tab-one-1", true);
      const refused = ask("stop");
      await jest.advanceTimersByTimeAsync(9_000);
      expect((await refused).status).toBe(409);
      expect(await (await refused).json()).toEqual({ stopped: false, reason: "unsaved" });
      expect(app.writers.quitting).toBe(false);

      app.writers.release("essay", "tab-one-1");
      let release = () => {};
      app.faults.hold = new Promise((resolve) => (release = resolve));
      const held = browse("PUT", "/storage-check", { baseRevision: 0, marker: "held" });
      await jest.advanceTimersByTimeAsync(10);
      const busy = ask("stop");
      await jest.advanceTimersByTimeAsync(9_000);
      expect(await (await busy).json()).toEqual({ stopped: false, reason: "saving" });
      app.faults.hold = null;
      release();
      expect((await held).status).toBe(200);
    } finally {
      jest.useRealTimers();
    }
  });

  it("DESK-02: finishes a pending save before it lets the process stop, and refuses later ones", async () => {
    let release = () => {};
    app.faults.hold = new Promise((resolve) => (release = resolve));
    const pending = browse("PUT", "/storage-check", { baseRevision: 0, marker: "last words" });
    await new Promise((resolve) => setTimeout(resolve, 20));
    const drained = app.drain(5_000);
    expect(await browse("PATCH", "/settings", { theme: "day" })).toMatchObject({
      status: 503,
      body: { error: { code: "closing" } },
    });
    release();
    expect(await pending).toMatchObject({ status: 200, body: { revision: 1 } });
    expect(await drained).toBe(true);
  });

  it("DESK-02: accepts saves again when a pending one cannot finish", async () => {
    let release = () => {};
    app.faults.hold = new Promise((resolve) => (release = resolve));
    const pending = browse("PUT", "/storage-check", { baseRevision: 0, marker: "slow" });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(await app.drain(30)).toBe(false);
    app.faults.hold = null;
    release();
    expect((await pending).status).toBe(200);
    expect((await browse("PATCH", "/settings", { theme: "day" })).status).toBe(200);
  });

  it("rejects a replay of a signed request", () => {
    const at = Date.now();
    const signature = controlClient(LAUNCHER_KEY, 0).sign(`control POST /x ${at} once`);
    expect(app.sessions.verifyControl(`${at}.once.${signature}`, "POST", "/x")).toHaveLength(64);
    expect(app.sessions.verifyControl(`${at}.once.${signature}`, "POST", "/x")).toBeNull();
    expect(app.sessions.verifyControl(`${at}.twice.${signature}`, "POST", "/x")).toBeNull();
  });
});

it("recognizes an expected failure thrown by another bundle's copy of the module", async () => {
  let copy: typeof import("@/server/errors") | undefined;
  jest.isolateModules(() => {
    copy = jest.requireActual("@/server/errors");
  });
  jest.spyOn(app, "write").mockRejectedValue(new copy!.AppError("storage_full", 507, "Out of space."));
  expect(await browse("PATCH", "/settings", { theme: "day" })).toMatchObject({
    status: 507,
    body: { error: { code: "storage_full" } },
  });
});
