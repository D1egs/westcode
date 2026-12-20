// The browser-extension web-AI bridge was removed. This only cleans its old provider out of the engine config.
use serde_json::Value;

pub fn ensure_provider(c: &mut Value) -> bool {
    c.as_object_mut().and_then(|o| o.get_mut("provider")).and_then(|p| p.as_object_mut()).map(|p| p.remove("webai").is_some()).unwrap_or(false)
}
