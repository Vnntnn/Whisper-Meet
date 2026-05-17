Release CI instructions
=======================

This file documents how the automated release workflow works and how to trigger it.

1. The workflow is at `.github/workflows/release.yml` and runs on tag pushes and manual dispatch.
2. To trigger a release build, create and push a tag, for example:

```bash
git tag v1.0.0
git push origin v1.0.0
```

3. The workflow will run matrix builds on `ubuntu-latest`, `macos-latest`, and `windows-latest`.
4. Artifacts are uploaded as `desktop-bundles-<os>` and can be downloaded from the Actions UI.

Notes:
- The workflow uses `pnpm dlx @tauri-apps/cli@2 tauri build --ci` inside `app/desktop/src-tauri`.
- If your frontend requires a build step, ensure `app/desktop/package.json` exposes a `build` script.
