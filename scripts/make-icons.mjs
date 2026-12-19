// Renders public/icon.svg and icon-maskable.svg to the PNG sizes the app,
// installers and the web app manifest need. Uses Playwright's Chromium.
import { chromium } from '@playwright/test';
import { readFileSync, mkdirSync } from 'node:fs';

const jobs = [
  ['public/icon.svg', 'public/icon.png', 1024],
  ['public/icon.svg', 'public/icons/icon-192.png', 192],
  ['public/icon.svg', 'public/icons/icon-512.png', 512],
  ['public/icon.svg', 'public/icons/apple-touch-icon.png', 180],
  ['public/icon-maskable.svg', 'public/icons/maskable-192.png', 192],
  ['public/icon-maskable.svg', 'public/icons/maskable-512.png', 512],
];
mkdirSync('public/icons', { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined });
const page = await browser.newPage();
for (const [src, out, size] of jobs) {
  await page.setViewportSize({ width: size, height: size });
  const svg = readFileSync(src, 'utf8');
  await page.setContent(`<style>html,body{margin:0;background:transparent}</style><img src="data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}" width="${size}" height="${size}">`);
  await page.screenshot({ path: out, omitBackground: true });
  console.log(out);
}
await browser.close();
