# Notices and provenance

Rust components and library-authored runtime changes: copyright 2026 marcuoli,
MIT; see LICENSE.

Shared first-party presentation sources originate from go-htmx-ui
v0.11.0+20261106.31, commit c60517495bac85c28d23e4ffb0b5276eeecf5cb5, MIT.
Source: https://github.com/marcuoli/go-htmx-ui/tree/c60517495bac85c28d23e4ffb0b5276eeecf5cb5/web/assets
The v0.6.0 tag preserves the original migration hashes. The current compiled
JavaScript, framework bundles, notices and build tools come from
[htmx-ui-assets](https://github.com/marcuoli/htmx-ui-assets). The Rust adapter
styles live in styles/. frontend.provenance.json records served asset hashes,
direct dependency versions, the shared commit and manifests, and the style
inputs.

Official HTMX, htmx-ext-ws, Alpine CSP and their frontend dependencies are
compiled in the shared repository from locked unmodified npm inputs. The
optional WebSocket core bundles the official ESM extension with the private
HTMX singleton. frontend-LICENSES.txt retains upstream license text, including
the official Alpine release license omitted from its npm CSP package.

The official ECharts 6.1.0 minified engine remains byte-for-byte unmodified.
Its package provenance and ECharts/zrender/d3/tslib licenses/notices remain
beside it and are part of the compiled asset package. Chart opt-in does not
remove those distribution obligations.

Maud and serde_json are official released Cargo dependencies with their own
licenses. esbuild/Tailwind and the Node ws development fixture are build/test
tools, not separately embedded source. Repository/Cargo source access is
distinct from the verified compiled-only browser asset ZIP.
