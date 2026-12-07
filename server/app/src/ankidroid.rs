//! Android: the AnkiDroid plugin (AnkiDroidPlugin.kt) as the bridge of `anki::droid`.

use anki::droid::{AnkiDroid, Bridge};
use serde_json::Value;
use tauri::plugin::mobile::PluginInvokeError;
use tauri::plugin::{Builder, PluginHandle, TauriPlugin};
use tauri::{Manager, Wry};

pub struct PluginBridge(PluginHandle<Wry>);

impl Bridge for PluginBridge {
    async fn call(&self, command: &str, args: Value) -> Result<Value, String> {
        self.0.run_mobile_plugin_async(command, args).await.map_err(|e| match e {
            PluginInvokeError::InvokeRejected(r) => r.message.unwrap_or_default(),
            other => other.to_string(),
        })
    }
}

pub type Droid = AnkiDroid<PluginBridge>;

pub fn init() -> TauriPlugin<Wry> {
    Builder::new("ankidroid")
        .setup(|app, api| {
            let handle = api.register_android_plugin("com.japonesapp.desktop", "AnkiDroidPlugin")?;
            app.manage(AnkiDroid::new(PluginBridge(handle)));
            Ok(())
        })
        .build()
}
