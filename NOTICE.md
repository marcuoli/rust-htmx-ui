# Notices and provenance

Rust components and library-authored runtime changes: copyright 2026 marcuoli,
MIT; see LICENSE.

Shared first-party presentation sources originate from go-htmx-ui
v0.11.0+20261106.31, commit c60517495bac85c28d23e4ffb0b5276eeecf5cb5, MIT.
Source: https://github.com/marcuoli/go-htmx-ui/tree/c60517495bac85c28d23e4ffb0b5276eeecf5cb5/web/assets
Original source hashes remain in runtime/provenance.json. Authored JavaScript
and the Rust adapter stylesheet now live in runtime/ and styles/; esbuild
compiles their browser outputs while preserving existing filenames. ui.css and
frontend.css are built with pinned Tailwind. Current compiled hashes, exact
packages, input provenance and build settings are in frontend.provenance.json.

Official HTMX, htmx-ext-ws, Alpine CSP and their frontend dependencies are
compiled from locked unmodified npm inputs. The default core excludes the WS
extension; the optional core bundles its official ESM entry with the private
HTMX singleton. frontend-LICENSES.txt retains their upstream license text.
licenses/ retains the exact official Alpine release license omitted from its
npm CSP package.

The official ECharts 6.1.0 minified engine remains byte-for-byte unmodified.
Its package provenance and ECharts/zrender/d3/tslib licenses/notices remain
beside it and are part of the compiled asset package. Chart opt-in does not
remove those distribution obligations.

Maud and serde_json are official released Cargo dependencies with their own
licenses. esbuild/Tailwind and the Node ws development fixture are build/test
tools, not separately embedded source. Repository/Cargo source access is
distinct from the verified compiled-only browser asset ZIP.
