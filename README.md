<p align="center">
  <img src="public/icon.svg" width="96" alt="OpenToolViewer logo" />
</p>

<h1 align="center">OpenToolViewer</h1>

<p align="center">
  A fast, private and simple viewer for pictures, videos and music, in almost any format.<br/>
  For the web, Windows, macOS and Linux. Free and open source.
</p>

<p align="center">
  <img src="docs/screenshots/viewer.png" alt="OpenToolViewer showing a photo with the information panel" width="900" />
</p>

OpenToolViewer is part of the **OpenTools** family, next to
[OpenToolPDF](https://github.com/OpenToolHub/OpenToolPDF): open source
replacements for the tools people use every day. Everything runs on your
device. Files are never uploaded anywhere.

## Contents

- [Features at a glance](#features-at-a-glance)
- [Supported formats](#supported-formats)
- [Install](#install)
- [User guide](#user-guide)
  - [Open files and folders](#open-files-and-folders)
  - [Pictures](#pictures)
  - [Videos and music](#videos-and-music)
  - [Gallery, film strip and slideshow](#gallery-film-strip-and-slideshow)
  - [Edit a picture](#edit-a-picture)
  - [Information](#information)
  - [Keyboard shortcuts](#keyboard-shortcuts)
  - [Updates](#updates)
- [For developers](#getting-started)

## Features at a glance

| Area | What you can do |
| --- | --- |
| **Pictures** | Zoom from 2% to 6400% around the pointer, pinch, pan, fit or 100%, rotate, flip, checkerboard behind see-through pictures, pixel-sharp zoom, copy to clipboard |
| **Videos** | Play, seek with a preview picture, frame by frame, speed 0.25× to 4×, A-B repeat, loop, subtitles (.srt and .vtt), picture in picture, save a frame as a picture, rotate, resume where you stopped |
| **Old formats** | AVI, WMV, FLV, MPEG, RealMedia, DivX and more are converted on your device so they play, nothing is uploaded |
| **Browse** | Opens the whole folder of a file, film strip, gallery with filters and sort, slideshow with shuffle, full screen, drag and drop, paste a picture |
| **Edit** | Crop with shapes (1:1, 4:3, 16:9...), rotate, flip, 9 filters, brightness, contrast, saturation, hue, warmth, black and white, blur, save a copy as JPEG, PNG, WebP or AVIF in any size |
| **Information** | Size, dimensions, dates, histogram, camera, lens, exposure, ISO and the place a photo was taken |
| **Everywhere** | Apps for Windows, macOS and Linux, an installable web app, light and dark themes, keyboard first |

## Supported formats

| Kind | Formats |
| --- | --- |
| Pictures | JPEG, PNG, APNG, GIF, WebP, AVIF, BMP, ICO, SVG, **HEIC/HEIF** (iPhone photos), **TIFF** (multi-page), **Photoshop PSD/PSB**, **camera raw** (DNG, CR2, CR3, NEF, ARW, ORF, RW2, RAF, PEF, SRW and more), Targa (TGA), Netpbm (PBM, PGM, PPM, PAM) |
| Videos | MP4, M4V, WebM, MKV, MOV, OGV and, converted on the fly, AVI, WMV, ASF, FLV, F4V, MPEG, MPG, VOB, TS, MTS, M2TS, 3GP, DivX, Xvid, RM, RMVB, DV, MXF |
| Music | MP3, M4A, AAC, WAV, FLAC, OGG, Opus, WebM audio and, converted, WMA, AIFF, AMR, AC3, APE |
| Subtitles | SRT, VTT |

Camera raw files show the full size picture the camera stores inside them. HEVC
(H.265) videos play where the computer supports it, and are converted otherwise.

## Install

| Platform | How |
| --- | --- |
| Windows | Download `OpenToolViewer-Setup-<version>.exe` from [Releases](https://github.com/OpenToolHub/OpenToolViewer/releases) and run it. It installs for you only, without an admin prompt, and updates itself. |
| macOS and Linux | With major versions (1.0.0, 2.0.0...): a `.dmg` for Apple silicon and Intel, an AppImage and a `.deb`. |
| Web | Host the `dist/` build on any static server. It can be installed as an app from the browser and works offline. |

The installer is not code signed yet, so Windows SmartScreen may show "Windows
protected your PC" the first time. Choose **More info → Run anyway**.

After installing, OpenToolViewer appears in **Open with** for every supported
format. To make it the default, right-click a file, **Open with → Choose another
app**, pick OpenToolViewer and tick "Always".

## User guide

### Open files and folders

- **Open files** (Ctrl+O) or **Open a folder** (Ctrl+Shift+O), or drop files and folders on the window.
- In the app, opening one file loads the rest of its folder, so the arrow keys step through every picture and video next to it.
- Paste a picture (Ctrl+V) to view it straight away.

<img src="docs/screenshots/welcome.png" alt="Welcome screen" width="700" />

### Pictures

- The mouse wheel zooms around the pointer; on a touchpad or touch screen, pinch. Drag to move around.
- Double-click switches between fit and 100%. **0** fits, **1** is actual size, **+** and **−** zoom.
- **R** rotates right, **Shift+R** left, **H** and **V** flip. These change only the view.
- Swipe left or right on a touch screen to move to the next picture.

### Videos and music

<img src="docs/screenshots/video.png" alt="Video player with timeline preview" width="700" />

- Hover the timeline for a preview of that moment. Click or drag to jump.
- **Space** plays and pauses, **←/→** jump 5 seconds, **J/L** 10 seconds, **,** and **.** step one frame.
- Speed, A-B repeat, loop, subtitles, picture in picture and **save frame** are in the controls.
- Subtitles named like the video (`Movie.srt`, `Movie.en.srt`) load automatically. Or choose **Load a subtitle file…**, or drop one on the window.
- Long videos remember where you stopped.
- A format the player can't play directly is converted on your device first. Most files only need repackaging, which takes seconds; older codecs take longer. Files up to 1.8 GB can be converted.

### Gallery, film strip and slideshow

<img src="docs/screenshots/gallery.png" alt="Gallery" width="700" />

- **G** opens the gallery of every file, with filters for pictures, videos and music and a tile size slider.
- **T** shows or hides the film strip under the picture.
- **F5** starts a slideshow in full screen. Choose the speed and shuffle in the ⋯ menu. Videos play to the end before the next file.
- Sort by name, date, size or type in the ⋯ menu.

### Edit a picture

<img src="docs/screenshots/edit.png" alt="Editor" width="700" />

Press **E**. Crop (free or with a fixed shape), rotate, flip, pick a filter
and fine tune with the sliders (double-click a slider to reset it). **Save a
copy** writes a new file as JPEG, PNG, WebP or AVIF, at the size you choose. The
original is never changed.

### Information

Press **I** for the file's details, a colour histogram and, for photos, the
camera, lens, exposure and the place it was taken (opens on OpenStreetMap). In
the app you can also **Show in folder** and **Move to the Recycle Bin**
(Delete).

### Keyboard shortcuts

Press **?** in the app for the full list.

| Keys | Action |
| --- | --- |
| → ← / Page Down Page Up | Next / previous file |
| F or F11 | Full screen |
| F5 | Slideshow |
| G / T / I / E | Gallery / film strip / information / edit |
| Space | Play or pause (next picture for pictures) |
| ← → (videos) | Back / forward 5 seconds |
| [ ] | Slower / faster |
| B | A-B repeat |
| S | Save the video frame as a picture |
| Delete | Move to the Recycle Bin (app) |

### Updates

The Windows app checks for a new version when it starts and every six hours,
downloads it in the background and installs it when you restart. **⋯ → Check
for updates** checks right away. The web app updates itself too.

## Getting started

You need [Node.js](https://nodejs.org) 22 or newer.

```bash
npm install          # installs dependencies and copies the video converter to public/ffmpeg
npm run dev          # web app at http://localhost:5173
npm run desktop:dev  # desktop app with live reload
```

### Build

```bash
npm run build        # production web build in dist/
npm run preview      # serve that build at http://localhost:4173
npm run desktop      # build and launch the desktop app
npm run dist         # Windows installer in release/ (not published)
npm run dist:mac     # macOS .dmg files (run on a Mac)
npm run dist:linux   # Linux AppImage and .deb (run on Linux or WSL)
```

### Test

```bash
npm run build
npx playwright install chromium   # once
npm test
```

On Windows you can use the installed Edge instead: `$env:PW_CHANNEL="msedge"; npm test`.

## How it is built

```
formats.json          every supported extension, shared by the app and the installer
src/                  React + TypeScript UI, the same on every platform
  media/              format list, decoders, thumbnails, video converter, EXIF, subtitles
  platform/           the only place that knows if we run on the web or the desktop
  components/         picture viewer, video player, gallery, film strip, panels, editor
electron/             desktop shell: window, dialogs, folder listing, file streaming, updates
pwa/                  service worker for the installable web app
e2e/                  end-to-end tests (Playwright)
```

- **Pictures**: the browser engine for common formats; [heic-to](https://github.com/hoppergee/heic-to) (libheif) for HEIC, [UTIF.js](https://github.com/photopea/UTIF.js) for TIFF and DNG, [ag-psd](https://github.com/Agamnentzar/ag-psd) for Photoshop, and small built-in decoders for Targa, Netpbm and camera raw previews. Each decoder loads only when a file needs it.
- **Videos**: the browser's player, and [FFmpeg](https://ffmpeg.org) compiled to WebAssembly ([ffmpeg.wasm](https://github.com/ffmpegwasm/ffmpeg.wasm)) for other formats, loaded only when needed.
- **Camera details**: [exifr](https://github.com/MikeKovarik/exifr).
- **Desktop**: Electron and electron-builder. Local files are streamed to the page through a private `media://` scheme with range requests, so a 4 GB video opens instantly and seeks smoothly. Only files and folders you opened can be read.

## How changes are made

- Work happens on a version branch (for example `v0.1.1`) in a personal fork, [bhavkushwaha/OpenToolViewer](https://github.com/bhavkushwaha/OpenToolViewer).
- A pull request goes from that branch into `main` of [OpenToolHub/OpenToolViewer](https://github.com/OpenToolHub/OpenToolViewer).
- CI builds the app and runs the tests on every pull request.
- After the merge, a version tag pushed to OpenToolHub builds the release, and installed apps update themselves.
- Found a problem? [Open an issue](https://github.com/OpenToolHub/OpenToolViewer/issues), or use **Report a problem** in the About dialog.

## Third-party licences

OpenToolViewer itself is MIT licensed. It ships these components under their own licences:

- FFmpeg core for WebAssembly (`@ffmpeg/core`): GPL-2.0-or-later. Source: https://github.com/ffmpegwasm/ffmpeg.wasm
- heic-to / libheif: LGPL-3.0. Source: https://github.com/hoppergee/heic-to

## License

[MIT](LICENSE)
