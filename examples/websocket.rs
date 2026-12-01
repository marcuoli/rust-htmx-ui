//! Synthetic documents/assets for the loopback-only WebSocket browser fixture.
use maud::{Markup, html};
use rust_htmx_ui as ui;
use std::{env, fs, io, path::PathBuf};

fn chart(sequence: u8) -> Markup {
    ui::chart(
        "socket-chart",
        "Socket updates",
        &serde_json::json!({"xAxis":{"type":"category","data":["Update"]},"yAxis":{"type":"value"},"series":[{"type":"bar","data":[sequence]}]}),
        &serde_json::json!({}),
    )
}

fn table_head(sequence: u8, oob: bool) -> Markup {
    html! {thead id="events-head" data-sequence=(sequence) hx-swap-oob=[oob.then_some("outerHTML")] {
        tr {th {"Item"} th {"Value"}}
    }}
}

fn table_body(sequence: u8, oob: bool) -> Markup {
    html! {tbody id="events-body" data-sequence=(sequence) hx-swap-oob=[oob.then_some("outerHTML")] {
        tr {td {"Sequence"} td {(sequence)}}
        tr {td {"Zero"} td {"0"}}
    }}
}

fn panels(sequence: u8, oob: bool, charts: bool) -> Markup {
    html! {
        @for index in 1..=5 {
            section id=(format!("panel-{index}")) data-sequence=(sequence) hx-swap-oob=[oob.then_some("outerHTML")] {
                h2 {(format!("Panel {index}"))}
                @if index == 5 && charts { (chart(sequence)) } @else { p {(sequence)} }
            }
        }
    }
}

fn document(charts: bool) -> Markup {
    ui::page_with_options(
        "WebSocket fixture",
        html! {meta name="ui-fixture-control" content="FIXTURE_CONTROL"; script defer src="/lexical.js" {}},
        ui::view_host(
            "socket-view",
            html! {
                div id="socket-root" hx-ext="ws" ws-connect=(if charts {"/ws?charts=1"} else {"/ws"}) {
                    h1 {"Synthetic socket updates"}
                    form id="socket-send" ws-send {
                        input name="message" value="client";
                        button type="submit" {"Send"}
                    }
                    table id="events" {(table_head(0, false))(table_body(0, false))}
                }
                // OOB targets outside the connection root require document-wide reconciliation.
                (panels(0, false, charts))
            },
        ),
        ui::HeadOptions {
            websocket: true,
            charts,
            ..Default::default()
        },
    )
}

fn main() -> io::Result<()> {
    let output = PathBuf::from(
        env::args_os()
            .nth(1)
            .ok_or_else(|| io::Error::other("Pass the scoped V: fixture output directory"))?,
    );
    if !output.is_absolute()
        || !output
            .to_string_lossy()
            .to_ascii_lowercase()
            .starts_with("v:\\development\\rust-htmx-ui\\tmp\\")
    {
        return Err(io::Error::other(
            "Use the owning V: temporary fixture directory",
        ));
    }
    let assets = output.join("assets");
    fs::create_dir_all(&assets)?;
    let provenance = ui::asset("frontend.provenance.json")
        .ok_or_else(|| io::Error::other("Missing embedded provenance"))?;
    let manifest: serde_json::Value = serde_json::from_slice(provenance.bytes)?;
    let names = manifest["assets"]
        .as_object()
        .ok_or_else(|| io::Error::other("Invalid embedded inventory"))?;
    for name in names
        .keys()
        .map(String::as_str)
        .chain(["frontend.provenance.json"])
    {
        let asset = ui::asset(name)
            .ok_or_else(|| io::Error::other(format!("Unserved embedded asset: {name}")))?;
        fs::write(assets.join(name), asset.bytes)?;
    }
    fs::write(output.join("minimal.html"), document(false).into_string())?;
    fs::write(output.join("charts.html"), document(true).into_string())?;
    fs::write(
        output.join("default.html"),
        ui::page(
            "Default resources",
            html! {script defer src="/lexical.js" {}},
            html! {(ui::theme_switcher())(ui::view_host("default-view", html! {p {"Ready"}}))},
        )
        .into_string(),
    )?;
    for sequence in 1..=3 {
        for charts in [false, true] {
            // The official extension expects native table sections as top-level siblings.
            let body = html! {
                (table_head(sequence, true))
                (table_body(sequence, true))
                (panels(sequence, true, charts))
            };
            fs::write(
                output.join(format!(
                    "batch-{sequence}-{}.html",
                    if charts { "charts" } else { "minimal" }
                )),
                body.into_string(),
            )?;
        }
    }
    Ok(())
}
