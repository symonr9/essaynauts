// Get the pinned WebView2 SDK and the files the Windows launcher needs from it.
import fs from "node:fs";
import path from "node:path";
import { pinned } from "./pinned.mjs";

export const WEBVIEW2_VERSION = "1.0.4402.50";
const FILES = [
  "lib/net462/Microsoft.Web.WebView2.Core.dll",
  "lib/net462/Microsoft.Web.WebView2.WinForms.dll",
  "runtimes/win-x64/native/WebView2Loader.dll",
];
const TERMS = ["LICENSE.txt", "NOTICE.txt"];

export async function webview2() {
  const name = "microsoft.web.webview2";
  const unpacked = await pinned({
    name: "webview2",
    version: WEBVIEW2_VERSION,
    url: `https://api.nuget.org/v3-flatcontainer/${name}/${WEBVIEW2_VERSION}/${name}.${WEBVIEW2_VERSION}.nupkg`,
    sha256: "ce932a5fc2e49a050839434eec3d31f8ff0b7cb8e2ffcc79cb541b256f4b1f2b",
    files: [...FILES, ...TERMS],
  });
  return {
    files: FILES.map((file) => path.join(unpacked, file)),
    terms: TERMS.map((file) => fs.readFileSync(path.join(unpacked, file), "utf8").trim()).join("\n\n"),
  };
}
