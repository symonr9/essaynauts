// Entry point of the packaged server. Node.js normally looks for modules in every folder above the program, up to
// the drive root, where another account may be able to add files. Load packaged modules only.
"use strict";
const Module = require("node:module");
const path = require("node:path");

const inside = __dirname + path.sep;
const searchPaths = Module._nodeModulePaths;
Module._nodeModulePaths = (from) => searchPaths(from).filter((folder) => folder.startsWith(inside));
Module.globalPaths.length = 0;

require("./server.js");
