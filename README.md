# rust-htmx-ui

Composable Maud UI components and library-owned frontend resources for Rust apps.

This adapter serves embedded assets from the pinned
[htmx-ui-assets](https://github.com/marcuoli/htmx-ui-assets) toolchain. The shared
repository owns frontend dependencies, framework initialization, licenses and
build tools. Rust applications need only Cargo to use the adapter.

## Release and Cargo source access

Version 0.7.0 gets the private core bundles, frontend libraries and compiled
presentation scripts from one immutable shared toolchain revision.
Use the immutable Git source coordinate.

~~~toml
rust-htmx-ui = { git = "https://github.com/marcuoli/rust-htmx-ui", tag = "v0.7.0" }
~~~

The configured Gitea Git mirror carries the same tag. crates.io publication is
not configured for this project; the Git dependency is the supported Cargo
coordinate. Cargo source access and forge-generated source links are separate
from release distribution assets.

GitHub/Gitea release assets are rust-htmx-ui-assets.zip plus SHA256SUMS. The ZIP
contains only the 21 approved compiled browser assets, licenses/notices and
metadata. Source .crate archives, originals, templates, source maps, tool caches
and repository trees are excluded. Older immutable releases remain unchanged.
See [issue #29](https://github.com/marcuoli/rust-htmx-ui/issues/29) for release
identity, download hashes and qualification.

Library identity follows Cargo.toml semantic versions and matching immutable
v<version> tags. This library has no application VERSION/build-counter
authority; release work must not initialize or alter a consumer's counter.

## Consumer integration

Use page/head once per document and serve asset(filename) at the matching
application-owned local prefix (default /assets/ui/). The shared head loads the
library CSS/runtime before your extra head's deferred domain script.

~~~rust
use maud::html;
use rust_htmx_ui as ui;
let document=ui::page("Monitor",html! {
    script defer src="/assets/domain.js" {}
},html!{
    div x-data="monitor" {
        (ui::view_host("content",ui::widget("Status","",html!{},html!{})))
    }
});
~~~

Your plain domain script registers its controller through the library:

~~~js
RustHTMXUI.register('monitor', () => ({
  message: 'Ready',
  async showDetails() {
    await RustHTMXUI.navigate('/views/details', {target:'#content'});
  }
}));
~~~

Do not import/load/configure/start Alpine, HTMX, Tailwind or other frontend
framework resources in a consumer. They are private to the shared runtime.
Deferred domain scripts register before DOMContentLoaded; the library then starts
Alpine once. The facade exposes register, navigate and immutable versions.
There are no raw Alpine/HTMX globals. Domain API calls, application state,
credentials, server routes, native SSE and security policy remain app-owned.

navigate performs same-origin GETs into a shared view_host. Link nav_item and
programmatic navigation share target-owned request replacement. The library emits
bubbling lifecycle events: rusthtmxui:before-navigation (cancelable, target/source),
rusthtmxui:navigation (target) and rusthtmxui:navigation-error (target/status).
Consumers handle these events through the library contract rather than framework
events. HTMX eval, script injection, indicator style injection, external requests
and history snapshots are disabled centrally.

Plain domain CSS may style application-specific layout using shared tokens.
It must not import/build Tailwind or carry framework setup. Shared frontend.css
supplies current Tailwind base/utilities; reusable component styles belong here.
Local assets only: no runtime CDN or floating package version resolution.

## Components

page, head, AssetPrefix, asset, app_shell, theme_switcher, view_host, stack, grid,
widget, metric, Button/Field/FieldKind, nav_item, Status/Tone, alert, modal and
native ECharts chart hosts compose as escaped Maud Markup. The optional chart
engine is loaded only by head(..., true, ...). Standard/Ocean/Forest support
light/dark/system appearance and persistent preferences. theme_switcher combines a
theme selector with appearance_toggle, a keyboard-accessible sun/moon button.
The default is a plain icon with a transparent border/background and no shadow;
it retains native button semantics, its hit area and a visible keyboard focus ring.
It shows the next action, follows the OS until clicked, then persists light/dark.
Use appearance_toggle_with_style, theme_switcher_with_style or app_shell_with_style
with AppearanceToggleStyle::Button to opt into the boxed presentation. The zero/default
style is AppearanceToggleStyle::Plain. Both variants share behavior and dimensions.
The showcase uses the default; pass --button-appearance to demonstrate the opt-in.
System mode remains available through the scoped appearance API/root default.

Status labels use neutral text; only the dot/ring carries the semantic tone.
For a stable label such as Live updates, supply description/description_binding
with the full state for the tooltip and accessible name.

The API is not source-compatible with Go templ props. Go numeric compact/unit
formatting and separate compact/exact accessible metric values remain unported
under [issue #16](https://github.com/marcuoli/rust-htmx-ui/issues/16), independently
of closed policy issue #7. The v0.4.0 metric function renders the supplied exact
string directly; optional bindings update both visible text and title. Supply
the exact value rather than assuming a separate formatter/accessibility API.
The pending port must preserve exact integer/duration names once, using valid
non-live naming semantics rather than aria-label alone on a paragraph. See the
[metric parity record](docs/ui-parity.md#metric-values-and-pending-compactunit-formatting)
for the published Go v0.13.1+20261117.37 correction and pending Rust qualification.
Tables remain a separate concern. The reviewed
first-party presentation runtime keeps its existing GoHTMXUI namespace/data-ui-*
contract for themes, feedback and optional charts; consumers use RustHTMXUI for
frontend dependency/runtime operations.

## Optional WebSocket resources

Existing page/head APIs leave WebSocket support disabled. Enable it through
head_with_options or page_with_options:

~~~rust
let options = ui::HeadOptions { websocket: true, ..Default::default() };
let document = ui::page_with_options("Updates", html! {}, html! {
    div hx-ext="ws" ws-connect="/updates" { /* application-owned fragments */ }
}, options);
~~~

Official htmx-ext-ws 2.0.4 ESM shares the private HTMX 2.0.11 singleton inside
ui-core-ws.js. Only this opt-in selects the alternative core; existing URLs remain
available. There are no raw HTMX/Alpine globals. Charts stay independently opt-in
through charts: true. The chart controller reconciles OOB targets across the
document after wsAfterMessage, including targets outside the socket root.

Applications own the socket server, trusted endpoint, authentication, origin
checks, TLS, limits and domain fragments. Official WS attributes and lifecycle
events are available when enabled. Send native thead/tbody OOB fragments as
top-level message siblings; the extension supplies their parsing context.
Use actual HTMX navigation/swaps for subtree cleanup of sockets and charts.
Raw DOM removal does not provide that lifecycle. Rust supports HTMX 2; Go's
separate HTMX 4 selection is not a Rust API.

## Compiled asset packages

Run the maintainer PowerShell scripts from PowerShell Core 7.7 or later.

The Rust style inputs live in styles/. Regeneration uses the toolchain at the
commit in runtime/shared-assets.pin.json, verifies both upstream manifests and
each Rust-selected file, then assembles the approved compiled assets in assets/.
Cargo embeds those snapshots at the existing asset URLs. The served
frontend.provenance.json records the complete inventory, shared commit and lock
hash, chosen direct dependency versions and adapter style inputs.

Run scripts/Pack-Assets.ps1 with an OutputDirectory under the owning V:
artifacts/build/<build-id> or artifacts/releases/<full-version>. It writes
rust-htmx-ui-assets.zip and SHA256SUMS, refusing overwrites and unexpected,
missing or changed inputs. ZIP order/time are fixed; every finished entry is
read back and checked for name, size and SHA-256. -VerifyOnly inspects an existing
ZIP against the same approved asset directory. Normal repository/Cargo source
access is separate from this compiled-only distribution.

Maintainers: run scripts/Test-AssetPackage.ps1 with a new scoped FixtureRoot.
Export browser inputs with cargo run --locked --example websocket -- <V-tmp-path>,
then start scripts/websocket-fixture.mjs with that path and the pinned shared
toolchain's node_modules. Use scripts/Get-SharedToolchain.ps1 to stage the same
commit under the owning V: tmp directory, then run `npm ci --ignore-scripts`
from that checkout.
Run scripts/check-websocket-browser.js through Playwright CLI in a fresh native
Edge session for each minimal/chart page. Keep logs, profiles and fixtures on V:.
The loopback-only development fixture begins offline and uses token-protected
controls; it does not define application authentication or socket policy.

## Trust boundaries

Maud escapes text, values and chart JSON attributes. Markup, Alpine expressions,
URLs and extra head content are trusted developer code. Never use raw
PreEscaped markup for user values. The asset API selects exact embedded filenames;
AssetPrefix rejects remote/encoded paths and dot segments. The library registers
no routes or auth policy. Apply your app's middleware to all local asset/view
routes and preserve CSP/session/origin controls.

## Go/Rust UI parity

Keep shared features, UI patterns, defaults and accessibility synchronized with
[go-htmx-ui](https://github.com/marcuoli/go-htmx-ui). Every shared change checks
counterpart impact and records a matching implementation or linked owner gap.
See [the parity contract](docs/ui-parity.md) for defaults, appearance/status
patterns, public API mapping, behavior checks and exact release evidence.

## Maintenance

Update frontend dependencies in htmx-ui-assets. Put the shared toolchain's
supported Node and npm on PATH, then run scripts/Build-Assets.ps1
with a scoped ProjectStorage/TaskName. It checks out the pinned shared commit,
installs its locked graph, runs the shared version and advisory gates, and calls
the shared style tools. It verifies and copies shared runtime and framework
outputs and their notices. Builds are staged on V: before snapshot promotion.
After successful asset copying and hash recording, only the invocation's temporary
stage is removed. Logs and output assets remain in the scoped run folder. Failed
builds retain their stage for diagnosis and report its path; cleanup errors also
fail the command. Redirected stages are retained for explicit review.
Run scripts/Test-AssetStageLifecycle.ps1 with scoped ProjectStorage/TaskName to
check this lifecycle with simulated Git/npm/Node operations.
Run `node --test tests/shared-runtime.test.mjs` to exercise the shared manifest,
license and script verification.

The shared repository preserves the official Alpine CSP license. The adapter
serves frontend-versions.json, frontend.provenance.json and frontend-LICENSES.txt.
See NOTICE.md for upstream and distribution details.

Rust/Clippy1.99.1, edition2024, Windows x86_64 MSVC, default features:

~~~text
cargo fmt --all -- --check
cargo clippy --all-targets --locked -- -D warnings
cargo test --locked
cargo package --locked
~~~

The synthetic showcase exercises the same embedded runtime and components.
