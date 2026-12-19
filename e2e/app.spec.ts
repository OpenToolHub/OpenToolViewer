import { expect, test, type Page } from '@playwright/test';

type Fixture = { name: string; mimeType: string; buffer: Buffer };

/** A picture drawn in the browser, as PNG or JPEG. */
async function picture(page: Page, name: string, type: 'image/png' | 'image/jpeg', w = 900, h = 600): Promise<Fixture> {
  const base64 = await page.evaluate(
    ([type, w, h]) => {
      const c = document.createElement('canvas');
      c.width = w as number;
      c.height = h as number;
      const g = c.getContext('2d')!;
      const grad = g.createLinearGradient(0, 0, 0, c.height);
      grad.addColorStop(0, '#3a7bd5');
      grad.addColorStop(1, '#f4a261');
      g.fillStyle = grad;
      g.fillRect(0, 0, c.width, c.height);
      return c.toDataURL(type as string, 0.9).split(',')[1];
    },
    [type, w, h] as const,
  );
  return { name, mimeType: type, buffer: Buffer.from(base64, 'base64') };
}

/** A tiny uncompressed Targa file (bottom-up rows), 4×2 pixels. */
function tga(): Fixture {
  const w = 4, h = 2;
  const head = Buffer.alloc(18);
  head[2] = 2; // true colour
  head.writeUInt16LE(w, 12);
  head.writeUInt16LE(h, 14);
  head[16] = 24;
  const px = Buffer.alloc(w * h * 3, 0x80);
  return { name: 'tiny.tga', mimeType: 'image/x-tga', buffer: Buffer.concat([head, px]) };
}

/** A binary Netpbm picture (P6), 3×3 pixels. */
function ppm(): Fixture {
  return { name: 'tiny.ppm', mimeType: 'image/x-portable-pixmap', buffer: Buffer.concat([Buffer.from('P6\n3 3\n255\n'), Buffer.alloc(27, 200)]) };
}

/** A two second WebM video recorded from a canvas in the browser. */
async function webm(page: Page): Promise<Fixture> {
  const base64 = await page.evaluate(async () => {
    const c = document.createElement('canvas');
    c.width = 320;
    c.height = 180;
    const g = c.getContext('2d')!;
    const stream = c.captureStream(25);
    const rec = new MediaRecorder(stream, { mimeType: 'video/webm' });
    const chunks: Blob[] = [];
    rec.ondataavailable = (e) => chunks.push(e.data);
    const done = new Promise((r) => (rec.onstop = r));
    rec.start(100);
    const start = performance.now();
    await new Promise<void>((resolve) => {
      const draw = () => {
        const t = performance.now() - start;
        g.fillStyle = `hsl(${(t / 10) % 360} 70% 50%)`;
        g.fillRect(0, 0, c.width, c.height);
        if (t < 2000) requestAnimationFrame(draw);
        else resolve();
      };
      draw();
    });
    rec.stop();
    await done;
    const buf = await new Blob(chunks, { type: 'video/webm' }).arrayBuffer();
    let s = '';
    new Uint8Array(buf).forEach((b) => (s += String.fromCharCode(b)));
    return btoa(s);
  });
  return { name: 'clip.webm', mimeType: 'video/webm', buffer: Buffer.from(base64, 'base64') };
}

async function open(page: Page, files: Fixture[]) {
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Open files' }).click();
  await (await chooser).setFiles(files);
}

const shownWidth = (page: Page) => page.evaluate(() => document.querySelector<HTMLImageElement>('.image-stage img.ready')?.naturalWidth ?? 0);

test('opens pictures in browser and decoded formats and steps through them', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'OpenToolViewer' })).toBeVisible();
  const files = [await picture(page, 'a-photo.jpg', 'image/jpeg'), await picture(page, 'b-shape.png', 'image/png', 400, 400), tga(), ppm()];
  await open(page, files);
  await expect(page).toHaveTitle(/a-photo\.jpg/);
  await expect.poll(() => shownWidth(page)).toBe(900);

  await page.keyboard.press('ArrowRight');
  await expect(page).toHaveTitle(/b-shape\.png/);
  await expect.poll(() => shownWidth(page)).toBe(400);

  await page.keyboard.press('ArrowRight');
  await expect(page).toHaveTitle(/tiny\.ppm/);
  await expect.poll(() => shownWidth(page)).toBe(3);

  await page.keyboard.press('ArrowRight');
  await expect(page).toHaveTitle(/tiny\.tga/);
  await expect.poll(() => shownWidth(page)).toBe(4);

  // Wraps around to the first file.
  await page.keyboard.press('ArrowRight');
  await expect(page).toHaveTitle(/a-photo\.jpg/);
  await expect(page.getByText('1 of 4')).toBeVisible();
});

test('zooms, shows information and the gallery', async ({ page }) => {
  await page.goto('/');
  await open(page, [await picture(page, 'one.jpg', 'image/jpeg', 2400, 1600), await picture(page, 'two.png', 'image/png')]);
  await expect.poll(() => shownWidth(page)).toBe(2400);
  await expect(page.getByRole('button', { name: 'Fit' })).toBeVisible();
  await page.keyboard.press('1');
  await expect(page.locator('.zoom-pct')).toHaveText('100%');
  await page.keyboard.press('0');
  await expect(page.locator('.zoom-pct')).toHaveText('Fit');

  await page.keyboard.press('i');
  await expect(page.getByRole('complementary', { name: 'Information' })).toContainText('2400 × 1600');

  await page.keyboard.press('g');
  await expect(page.locator('.gi')).toHaveCount(2);
  await page.locator('.gi', { hasText: 'two.png' }).click();
  await expect(page).toHaveTitle(/two\.png/);
});

test('edits a picture and saves a copy', async ({ page }) => {
  await page.goto('/');
  await open(page, [await picture(page, 'edit-me.jpg', 'image/jpeg')]);
  await expect.poll(() => shownWidth(page)).toBe(900);
  await page.keyboard.press('e');
  const panel = page.getByRole('complementary', { name: 'Edit' });
  await expect(panel).toBeVisible();
  await panel.getByRole('button', { name: 'Mono' }).click();
  await panel.getByRole('button', { name: '1:1' }).click();
  await expect(panel).toContainText('600 × 600 pixels');
  const download = page.waitForEvent('download');
  await panel.getByRole('button', { name: 'Save a copy' }).click();
  expect((await download).suggestedFilename()).toBe('edit-me (edited).jpg');
});

test('plays a video with subtitles from the same folder', async ({ page }) => {
  await page.goto('/');
  const video = await webm(page);
  const srt = { name: 'clip.srt', mimeType: 'text/plain', buffer: Buffer.from('1\n00:00:00,000 --> 00:00:05,000\nHello there\n') };
  await open(page, [video, srt]);
  await expect(page).toHaveTitle(/clip\.webm/);
  await expect.poll(() => page.evaluate(() => document.querySelector('video')?.videoWidth ?? 0)).toBe(320);
  await expect
    .poll(() => page.evaluate(() => [...document.querySelector('video')!.textTracks].map((t) => `${t.label}:${t.mode}`).join()))
    .toBe('Subtitles:showing');
  // Space pauses, M mutes.
  await page.keyboard.press('Space');
  await expect.poll(() => page.evaluate(() => document.querySelector('video')!.paused)).toBe(true);
  await page.keyboard.press('m');
  await expect.poll(() => page.evaluate(() => document.querySelector('video')!.muted)).toBe(true);
  await page.keyboard.press('m');
});
