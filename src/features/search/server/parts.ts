import "server-only";
import fs from "node:fs";
import path from "node:path";

const SYSTEMS: Partial<Record<NodeJS.Platform, [name: string, ending: string]>> = {
  win32: ["windows", "dll"],
  darwin: ["darwin", "dylib"],
  linux: ["linux", "so"],
};

interface Parts {
  worker: string;
  runtime: string;
  /** The SQLite extension that compares numbers. Null on a system it is not made for. */
  vectors: string | null;
}

/** The files search runs on, copied beside the server by the build. A checkout uses its own packages. */
export function parts(): Parts {
  const [system, ending] = SYSTEMS[process.platform] ?? [];
  const folder = path.resolve(/* turbopackIgnore: true */ process.env.ESSAYNAUTS_SEARCH ?? "search");
  const worker = path.join(folder, "worker.mjs");
  if (fs.existsSync(worker)) {
    return {
      worker,
      runtime: path.join(folder, "ort.node.min.mjs"),
      vectors: system ? path.join(folder, `vec0.${ending}`) : null,
    };
  }
  const here = path.resolve(/* turbopackIgnore: true */ ".");
  return {
    worker: path.join(here, "packaging/search/worker.mjs"),
    runtime: path.join(here, "node_modules/onnxruntime-web/dist/ort.node.min.mjs"),
    vectors: system
      ? path.join(here, `node_modules/sqlite-vec-${system}-${process.arch}`, `vec0.${ending}`)
      : null,
  };
}
