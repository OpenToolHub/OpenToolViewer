# Releasing a new version

OpenToolViewer follows [semantic versioning](https://semver.org): `0.1.1` for fixes,
`0.2.0` for new features, `1.0.0` for the first stable release.

## Workflow

1. **Ticket**: every fix and feature has its own GitHub issue.
2. **Branch**: work happens on a branch named after the version, e.g. `v0.2.1`.
3. **Version**: bump `version` in `package.json` on that branch (`npm version 0.2.1 --no-git-tag-version`).
4. **Pull request**: open a PR from the version branch into `main` listing every fix and feature, linking the tickets (`Fixes #3`). CI builds and tests it. When the version is a major one (`2.0.0`), CI also checks that the macOS and Linux apps package.
5. **Merge** the PR into `main`.
6. **Tag** the merge commit with the plain version number and push the tag:

   ```bash
   git checkout main && git pull
   git tag 0.2.1
   git push origin 0.2.1
   ```

   Tags are plain numbers (`0.2.1`, not `v0.2.1`) so they never clash with the version branches.

7. The **Release** workflow builds the Windows installer (and, for a major version, the macOS and Linux apps) and publishes every file as a single GitHub Release.

## Which platforms each release has

| Version | Windows | macOS and Linux |
| --- | --- | --- |
| Major (`1.0.0`, `2.0.0`, ...) | yes | yes: two .dmg files, the AppImage, the .deb and `latest-linux.yml` |
| Minor and fix (`1.1.0`, `1.0.1`, ...) | yes | no |

The web app is updated with every version.

Installed macOS and Linux apps only look at releases that have their own files, so they never offer a minor release they can't install. They move straight from one major version to the next.

## How installed apps update

The Windows installer is set up with `electron-updater`. Every installed copy checks the
latest GitHub Release when it starts and every six hours. A newer version is
downloaded in the background, and a card offers **Restart now**. If the user
picks Later, the update installs the next time they close the app. People never
need to uninstall or download a new installer by hand. "Check for updates" in
the ⋯ menu checks right away.

The Linux AppImage updates itself the same way. The macOS app and the Linux .deb show a
card with a **Download** button that opens the new release.

## Building locally

```bash
npm run dist         # release/<version>/OpenToolViewer-Setup-<version>.exe, not published
npm run dist:mac     # macOS .dmg files (on a Mac)
npm run dist:linux   # Linux AppImage and .deb (on Linux or WSL)
```

The installer is not code signed yet, so Windows SmartScreen shows
"Windows protected your PC" the first time. Choose **More info → Run anyway**.
