// Collect the production server, static files and migrations into dist/app. Nothing else from the checkout is copied.
import fs from "node:fs";
import path from "node:path";
import { getLoadablePath } from "sqlite-vec";
import { writeWords } from "./words.mjs";

const build = process.env.ESSAYNAUTS_DIST_DIR ?? ".next";
const target = path.resolve("dist/app");
fs.rmSync(target, { recursive: true, force: true, maxRetries: 5 });
fs.mkdirSync(target, { recursive: true });
const standalone = path.join(build, "standalone");
for (const entry of ["server.js", "package.json", "node_modules", build]) {
  fs.cpSync(path.join(standalone, entry), path.join(target, entry), { recursive: true, dereference: true });
}
fs.cpSync(path.join(build, "static"), path.join(target, build, "static"), { recursive: true });
fs.cpSync("drizzle", path.join(target, "drizzle"), { recursive: true });
writeWords(path.join(target, "words"));
// The thread that reads passages for meaning, with its runtime. The model itself is downloaded by the reader.
const search = path.join(target, "search");
fs.mkdirSync(search);
for (const file of ["worker.mjs", "LICENSE.txt", "SQLITE-VEC-LICENSE.txt"]) {
  fs.copyFileSync(path.join("packaging/search", file), path.join(search, file));
}
for (const file of ["ort.node.min.mjs", "ort-wasm-simd-threaded.mjs", "ort-wasm-simd-threaded.wasm"]) {
  fs.copyFileSync(path.join("node_modules/onnxruntime-web/dist", file), path.join(search, file));
}
// SQLite's way to compare numbers, for this platform only. Search looks for exactly this name.
const vectors = getLoadablePath();
fs.copyFileSync(vectors, path.join(search, path.basename(vectors)));
if (fs.existsSync("public")) fs.cpSync("public", path.join(target, "public"), { recursive: true });

fs.copyFileSync("packaging/start.cjs", path.join(target, "start.cjs"));

// Next.js records the checkout's location. The package does not need it and it can contain an account name.
const here = process.cwd();
const spellings = [here.replaceAll("\\", "\\\\"), here, here.replaceAll("\\", "/")];
for (const entry of fs.readdirSync(target, { recursive: true, withFileTypes: true })) {
  if (!entry.isFile() || /\.(node|wasm)$/.test(entry.name) || entry.name === path.basename(vectors)) continue;
  const file = path.join(entry.parentPath, entry.name);
  // These lists name the files a build looked at. Nothing reads them after the build.
  if (entry.name.endsWith(".nft.json")) {
    fs.rmSync(file);
    continue;
  }
  const text = fs.readFileSync(file, "latin1");
  const named = ["brainstorming/", "brainstorming\\", "prototype/app", ".agents/local"].find((name) =>
    text.includes(name),
  );
  if (named) throw new Error(`A packaged file names a private folder: ${path.relative(target, file)}`);
  if (!spellings.some((place) => text.includes(place))) continue;
  fs.writeFileSync(
    file,
    spellings.reduce((result, place) => result.replaceAll(place, "."), text),
    "latin1",
  );
}

// Essaynauts never asks Next.js to resize images, so leave its optional image library out.
for (const name of ["@img", "sharp", "detect-libc", "semver"]) {
  fs.rmSync(path.join(target, "node_modules", name), { recursive: true, force: true });
}

// Keep only this platform's database binary.
const prebuilds = path.join(target, "node_modules/better-sqlite3/prebuilds");
const wanted = `${process.platform}-${process.arch}.node`;
if (!fs.existsSync(path.join(prebuilds, wanted))) {
  fs.mkdirSync(prebuilds, { recursive: true });
  fs.copyFileSync(path.join("node_modules/better-sqlite3/prebuilds", wanted), path.join(prebuilds, wanted));
}
for (const file of fs.readdirSync(prebuilds)) if (file !== wanted) fs.rmSync(path.join(prebuilds, file));

const unexpected = fs
  .readdirSync(target)
  .filter(
    (name) =>
      ![
        "start.cjs",
        "server.js",
        "package.json",
        "node_modules",
        "drizzle",
        "words",
        "search",
        "public",
        build,
      ].includes(name),
  );
if (unexpected.length) throw new Error(`Unexpected files in the package: ${unexpected.join(", ")}`);
console.log("Assembled dist/app");
