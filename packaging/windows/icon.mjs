// Redraw essaynauts.ico from the brand mark. Needs the Playwright browser. The result is committed.
import { chromium } from "@playwright/test";
import fs from "node:fs";

const mark = fs.readFileSync("src/ui/icon.tsx", "utf8").match(/logo: "([^"]+)"/)[1];
const sizes = [16, 20, 24, 32, 48, 64, 256];
const browser = await chromium.launch();
const page = await browser.newPage();
const images = [];
for (const size of sizes) {
  await page.setViewportSize({ width: size, height: size });
  const stroke = size <= 24 ? 2.4 : 1.8;
  await page.setContent(`<style>*{margin:0}svg{display:block}</style>
    <svg width="${size}" height="${size}" viewBox="0 0 24 24"><rect width="24" height="24" rx="5" fill="#17131f"/>
    <g transform="translate(2.4 2.4) scale(.8)" fill="none" stroke="#c9b3ff" stroke-width="${stroke}" stroke-linecap="round" stroke-linejoin="round"><path d="${mark}"/></g></svg>`);
  images.push(await page.screenshot({ omitBackground: true }));
}
await browser.close();
const header = Buffer.alloc(6 + 16 * sizes.length);
header.writeUInt16LE(1, 2);
header.writeUInt16LE(sizes.length, 4);
let offset = header.length;
images.forEach((image, index) => {
  const at = 6 + 16 * index;
  header.writeUInt8(sizes[index] % 256, at);
  header.writeUInt8(sizes[index] % 256, at + 1);
  header.writeUInt16LE(1, at + 4);
  header.writeUInt16LE(32, at + 6);
  header.writeUInt32LE(image.length, at + 8);
  header.writeUInt32LE(offset, at + 12);
  offset += image.length;
});
fs.writeFileSync("packaging/windows/essaynauts.ico", Buffer.concat([header, ...images]));
