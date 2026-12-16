use serde_json::{Map, Value, json};

fn main() {
    hc_types();
    tauri_build::build()
}

/// Generates Rust types for the herdr-core API from the vendored OpenRPC document
/// (`schema/hc.openrpc.json`, see `src/hc/mod.rs`) into `$OUT_DIR/hc_types.rs`.
///
/// OpenRPC keeps types in `components.schemas` and lists each method's params one by one, so
/// this folds both into one JSON Schema: every component, plus a `<Method>Params` struct per
/// method (`terminal.run` → `TerminalRunParams`). Results are already component types.
fn hc_types() {
    const SCHEMA: &str = "schema/hc.openrpc.json";
    println!("cargo:rerun-if-changed={SCHEMA}");
    let text = std::fs::read_to_string(SCHEMA).expect("read the hc schema");
    // OpenRPC refs point at `#/components/schemas/X`; a JSON Schema root keeps them in `definitions`.
    let text = text.replace("#/components/schemas/", "#/definitions/");
    let doc: Value = serde_json::from_str(&text).expect("parse the hc schema");

    let mut defs: Map<String, Value> = doc["components"]["schemas"].as_object().cloned().unwrap_or_default();
    for method in doc["methods"].as_array().expect("methods") {
        let name = method["name"].as_str().expect("method name");
        let mut props = Map::new();
        let mut required = Vec::new();
        for p in method["params"].as_array().into_iter().flatten() {
            let pname = p["name"].as_str().expect("param name").to_string();
            if p["required"].as_bool().unwrap_or(false) {
                required.push(json!(pname));
            }
            props.insert(pname, p["schema"].clone());
        }
        defs.insert(
            params_type(name),
            json!({ "type": "object", "properties": props, "required": required }),
        );
    }

    let root: schemars::schema::RootSchema =
        serde_json::from_value(json!({ "definitions": defs })).expect("hc schema as a JSON Schema root");
    let mut space = typify::TypeSpace::new(&typify::TypeSpaceSettings::default());
    space.add_root_schema(root).expect("typify the hc schema");
    let file = syn::parse2::<syn::File>(space.to_stream().expect("hc types")).expect("hc types parse");
    let out = std::path::Path::new(&std::env::var("OUT_DIR").unwrap()).join("hc_types.rs");
    std::fs::write(out, prettyplease::unparse(&file)).expect("write hc types");
}

/// `terminal.run` → `TerminalRunParams`.
fn params_type(method: &str) -> String {
    let mut out = String::new();
    for word in method.split(['.', '_']) {
        let mut chars = word.chars();
        if let Some(c) = chars.next() {
            out.extend(c.to_uppercase());
            out.push_str(chars.as_str());
        }
    }
    out + "Params"
}
