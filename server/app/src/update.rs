//! "There is a new version": Tauri's signed updater on the PC, the APK of the
//! latest GitHub release on the phone.

use serde::Serialize;

#[derive(Serialize)]
pub struct Available {
    version: String,
    notes: String,
}

#[cfg(not(target_os = "android"))]
mod platform {
    use tauri::AppHandle;
    use tauri_plugin_updater::{Update, UpdaterExt};

    use super::Available;

    /// Without the signing key in tauri.conf.json there is nothing to offer.
    pub fn configured(config: &tauri::Config) -> bool {
        config.plugins.0.contains_key("updater")
    }

    async fn find(app: &AppHandle) -> Result<Option<Update>, String> {
        if !configured(app.config()) {
            return Ok(None);
        }
        let updater = app.updater().map_err(|e| e.to_string())?;
        updater.check().await.map_err(|e| e.to_string())
    }

    pub async fn check(app: &AppHandle) -> Result<Option<Available>, String> {
        Ok(find(app).await?.map(|u| Available { version: u.version.clone(), notes: u.body.clone().unwrap_or_default() }))
    }

    pub async fn install(app: &AppHandle, _ask: bool) -> Result<String, String> {
        let update = find(app).await?.ok_or("não há atualização")?;
        // The signature is checked before anything runs.
        update.download_and_install(|_, _| {}, || {}).await.map_err(|e| e.to_string())?;
        app.restart()
    }
}

#[cfg(target_os = "android")]
mod platform {
    use engine::update::{self, Update};
    use serde_json::{json, Value};
    use tauri::plugin::{Builder, PluginHandle, TauriPlugin};
    use tauri::{AppHandle, Manager, Wry};

    use super::Available;

    /// The test builds point this at a fake release.
    const LATEST: &str = match option_env!("JAPONES_UPDATE_API") {
        Some(url) => url,
        None => update::LATEST_RELEASE,
    };

    struct Installer(PluginHandle<Wry>);

    pub fn installer() -> TauriPlugin<Wry> {
        Builder::new("apkinstaller")
            .setup(|app, api| {
                app.manage(Installer(api.register_android_plugin("com.japonesapp.desktop", "ApkInstallerPlugin")?));
                Ok(())
            })
            .build()
    }

    async fn find(app: &AppHandle) -> Result<Option<Update>, String> {
        let current = app.package_info().version.to_string();
        let found = update::check(LATEST, &current).await.map_err(|e| e.to_string())?;
        Ok(found.filter(|u| u.apk.is_some()))
    }

    pub async fn check(app: &AppHandle) -> Result<Option<Available>, String> {
        Ok(find(app).await?.map(|u| Available { version: u.version, notes: u.notes }))
    }

    /// "installing" (Android's installer is on screen) or "permission" (the
    /// person must first allow this app to install). `ask`: open Android's
    /// page for that permission; without it, only report that it is missing.
    pub async fn install(app: &AppHandle, ask: bool) -> Result<String, String> {
        let found = find(app).await?.ok_or("não há atualização")?;
        let apk = found.apk.ok_or("a versão nova não tem APK")?;
        let cache = app.path().app_cache_dir().map_err(|e| e.to_string())?;
        let dest = cache.join("update").join(format!("japones-{}.apk", found.version));
        update::download(&apk, &dest).await.map_err(|e| e.to_string())?;
        let reply: Value = app
            .state::<Installer>()
            .0
            .run_mobile_plugin_async("install", json!({"path": dest, "ask": ask}))
            .await
            .map_err(|e| e.to_string())?;
        Ok(reply["status"].as_str().unwrap_or_default().to_string())
    }
}

#[cfg(target_os = "android")]
pub use platform::installer;
#[cfg(not(target_os = "android"))]
pub use platform::configured;

#[tauri::command]
pub async fn update_check(app: tauri::AppHandle) -> Result<Option<Available>, String> {
    platform::check(&app).await
}

#[tauri::command]
pub async fn update_install(app: tauri::AppHandle, ask: Option<bool>) -> Result<String, String> {
    platform::install(&app, ask.unwrap_or(true)).await
}
