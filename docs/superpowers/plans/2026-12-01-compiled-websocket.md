# Compiled assets and WebSocket parity implementation plan

> Execute inline with the executing-plans skill; do not delegate implementation.

**Goal:** Port the shared behavior in Rust #22 and Go #41 while retaining current URLs, APIs and opt-in defaults.

**Architecture:** Keep authored browser code in runtime/styles. Build only compiled browser assets into an explicit hash inventory, embed that inventory, and verify a deterministic compiled-only ZIP. An optional WS core bundles the official extension with the existing private HTMX singleton; the default core remains independent.

**Tech stack:** Rust/Maud, Rust 1.99.1 Windows MSVC default features, existing Node 24.22.1/esbuild 0.28.2, official htmx-ext-ws 2.0.4. Native browser qualification uses a local ws fixture, never a replacement browser WebSocket.

**Spec:** https://github.com/marcuoli/rust-htmx-ui/issues/22 and https://github.com/marcuoli/go-htmx-ui/issues/41

## Constraints and review focus

- Preserve head/page entry points, local asset URLs, Standard/System/Comfortable defaults, CSP behavior and independent chart opt-in.
- Only the library owns framework installation, build and bootstrap. Do not expose raw framework globals.
- Official upstream packages remain unmodified. No source/maps/templates in embedded browser assets or compiled ZIP. Crate source access remains distinct.
- Keep private application data out. No shared Gitea runners or new release/tag publication authority inferred from this port.
- Test real offline startup, reconnect/send, seven OOB targets including native table sections, lifecycle/cleanup, native charts and no remote resources.
- Rust currently supports HTMX 2 only; record Go's HTMX 4 option as an existing difference rather than adding an unrelated port.

## Task 1: Explicit compiled assets and verified package

Files: runtime/*, styles/rust-ui.css, scripts/build-runtime.mjs, scripts/Build-Assets.ps1, scripts/Pack-Assets.ps1, assets/*, src/assets.rs, package.json/lock.

- [x] Move authored runtime/CSS inputs outside assets; compile/minify them at the same public filenames.
- [x] Build complete frontend.provenance.json with package pins, unmodified official inputs and every embedded asset hash.
- [x] Add a deterministic ZIP writer using standard ZipArchive, exact approved names, fixed entry timestamps and read-back SHA-256 validation. Reject missing, changed and unexpected payloads; never overwrite an existing package.
- [x] Check reproducibility from the locked graph and rejection of tampered/missing/extra package entries using disposable fixtures.

## Task 2: Opt-in WebSocket API and behavior

Files: runtime/frameworks-ws.js, src/assets.rs, src/layout.rs, tests/components.rs, runtime/ui-htmx-charts.js, examples/websocket.rs.

- [x] Add default-false HeadOptions.websocket/charts and nonce; preserve head(prefix, charts, nonce). Add head_with_options and page_with_options without breaking page.
- [x] Test default markup excludes WS/charts; explicit WS selects only its core, nonce/prefix are preserved, and charts remain a separate choice.
- [x] Bundle the official ESM extension against the existing private HTMX module. Record the difference from Go's separately served minified extension without claiming byte-identical bundles.
- [x] Reconcile chart replacements on wsAfterMessage and retain HTMX cleanup of owned sockets and charts.

## Task 3: Qualification and documentation

Files: scripts/websocket-fixture.mjs, scripts/check-websocket-browser.js, README.md, docs/ui-parity.md.

- [x] Generate browser documents/assets through the actual Rust public rendering/asset APIs; use a loopback-only server with authenticated fixture control.
- [x] Run a native browser against minimal and chart-enabled pages: offline error, real open/send/reconnect, three seven-target OOB batches, native thead/tbody, event order, actual ECharts update/disposal and HTMX subtree cleanup through the Rust navigation facade.
- [x] Run fmt, locked all-target Clippy -D warnings, locked Rust tests, frontend stable/advisory/build checks, package checks and relevant lifecycle regressions on the exact candidate.
- [ ] Record exact compared Go commit when supplied, tested Rust commit/configuration, browser limits and unreleased status. Coordinate the Go record with its owner.
- [ ] Obtain bounded independent review, follow normal PR integration gates within existing authority, synchronize canonical I: source and remove integrated temporary source/fixtures. Keep publication pending unless separately authorized.
