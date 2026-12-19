# Contributing to OpenToolViewer

Thanks for helping! Small fixes and big features are both welcome.

1. Fork the repository and create a branch from `main`.
2. `npm install`, then `npm run dev` for the web app or `npm run desktop:dev` for the desktop app.
3. Keep the UI platform neutral: anything that needs Electron goes in `src/platform/` and `electron/`.
4. A new file format goes in `formats.json` (shared by the app and the installer's "Open with" list) and, if the browser can't show it, gets a decoder in `src/media/decode.ts`.
5. Run `npm run typecheck`, `npm run build` and `npm test` before opening a pull request.
6. Describe what changed and, for UI changes, add a screenshot.

## Useful scripts

| Script | What it does |
| --- | --- |
| `npm run icons` | renders `public/icon.png` and the web app icons from the SVGs |
| `npm test` | end-to-end tests against the production build |

## Code style

- TypeScript, React function components and hooks.
- Colours, spacing and radii come from the CSS variables at the top of `src/styles.css`.
- Prefer clear names over comments; comment the "why", not the "what".

By contributing you agree that your work is released under the MIT license.
