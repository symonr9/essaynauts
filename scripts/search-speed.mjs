// Time three ways to compare a search with every passage: the reference loop, a sqlite-vec query over the stored
// numbers, and a sqlite-vec table made for finding the closest ones.
// Usage: node scripts/search-speed.mjs [passages...]
import Database from "better-sqlite3";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import * as sqliteVec from "sqlite-vec";
import { likeness } from "../src/features/search/shared/ranking.ts";

const SIZE = 384;
const SAMPLES = 40;
const WARM = 5;
const CLOSEST = 80;
const sizes = process.argv.slice(2).map(Number);
if (!sizes.length) sizes.push(12_000, 100_000);
if (sizes.some((size) => !Number.isInteger(size) || size < CLOSEST))
  throw new Error("Name whole numbers from 80.");

// The same numbers in every run, so two runs can be compared.
let seed = 20261228;
const random = () => {
  seed = (Math.imul(seed, 1664525) + 1013904223) | 0;
  return (seed >>> 8) / 2 ** 24;
};
const numbers = () => Int8Array.from({ length: SIZE }, () => Math.round(random() * 254 - 127));
const bytes = (vector) => Buffer.from(vector.buffer);
const at = (sorted, share) =>
  sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * share))].toFixed(1);

const folder = fs.mkdtempSync(path.join(os.tmpdir(), "essaynauts-speed-"));
try {
  for (const size of sizes) {
    const db = new Database(path.join(folder, `${size}.sqlite`));
    db.pragma("journal_mode = WAL");
    sqliteVec.load(db);
    // The columns of the real index, so its rows take as long to read.
    db.exec(
      `CREATE TABLE unit (id INTEGER PRIMARY KEY, kind TEXT NOT NULL, record TEXT NOT NULL, place INTEGER NOT NULL, hash TEXT NOT NULL, vector BLOB);
       CREATE VIRTUAL TABLE near USING vec0(vector int8[${SIZE}] distance_metric=cosine)`,
    );
    const vectors = Array.from({ length: size }, numbers);
    const addUnit = db.prepare(
      "INSERT INTO unit (kind, record, place, hash, vector) VALUES ('note', ?, 0, ?, ?)",
    );
    const addNear = db.prepare("INSERT INTO near (rowid, vector) VALUES (?, vec_int8(?))");
    db.transaction(() => {
      for (const [index, vector] of vectors.entries()) {
        addUnit.run(`record-${index}-0000-0000-000000000000`.slice(0, 36), "h".repeat(22), bytes(vector));
        addNear.run(BigInt(index + 1), bytes(vector));
      }
    })();
    const everyRow = db
      .prepare(
        "SELECT id, 1 - vec_distance_cosine(vec_int8(vector), vec_int8(?)) FROM unit WHERE vector IS NOT NULL",
      )
      .raw();
    const closest = db.prepare(
      "SELECT rowid AS id, 1 - distance AS alike FROM near WHERE vector MATCH vec_int8(?) AND k = ? ORDER BY distance",
    );
    const ways = {
      "loop in JavaScript": (query) => {
        const alike = new Map();
        for (const [index, vector] of vectors.entries()) alike.set(index + 1, likeness(query, vector));
        return alike;
      },
      "query over the stored numbers": (query) => new Map(everyRow.all(bytes(query))),
      "table of the closest": (query) =>
        new Map(closest.all(bytes(query), CLOSEST).map(({ id, alike }) => [id, alike])),
    };
    const times = Object.fromEntries(Object.keys(ways).map((name) => [name, []]));
    let furthest = 0;
    for (let sample = 0; sample < SAMPLES + WARM; sample++) {
      const query = numbers();
      const found = {};
      for (const [name, look] of Object.entries(ways)) {
        const began = performance.now();
        found[name] = look(query);
        if (sample >= WARM) times[name].push(performance.now() - began);
      }
      const [reference, ...others] = Object.values(found);
      for (const other of others) {
        for (const [id, alike] of other) furthest = Math.max(furthest, Math.abs(alike - reference.get(id)));
      }
    }
    console.log(`\n${size.toLocaleString("en")} passages, ${SAMPLES} searches`);
    for (const [name, taken] of Object.entries(times)) {
      taken.sort((one, other) => one - other);
      console.log(`  ${name.padEnd(30)} median ${at(taken, 0.5)} ms, p95 ${at(taken, 0.95)} ms`);
    }
    console.log(`  Largest difference in likeness ${furthest.toExponential(1)}`);
    db.close();
  }
} finally {
  fs.rmSync(folder, { recursive: true, force: true });
}
