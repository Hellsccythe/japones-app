//! Finding a newer official release on GitHub. The PC updates through Tauri's
//! signed updater; this is what the phone uses (Android itself refuses an APK
//! signed with another key).

use std::path::Path;

use anyhow::{Context, Result};
use serde_json::Value;

pub const LATEST_RELEASE: &str = "https://api.github.com/repos/Hellsccythe/japones-app/releases/latest";

#[derive(Debug, Clone)]
pub struct Apk {
    pub url: String,
    pub size: u64,
    pub sha256: String,
}

#[derive(Debug, Clone)]
pub struct Update {
    pub version: String,
    pub notes: String,
    /// Missing when the release has no APK we can check.
    pub apk: Option<Apk>,
}

/// `v1.2.3` as numbers; anything else is not a version.
fn numbers(version: &str) -> Option<[u64; 3]> {
    let mut parts = version.strip_prefix('v').unwrap_or(version).split('.');
    let mut next = || parts.next()?.parse().ok();
    let v = [next()?, next()?, next()?];
    parts.next().is_none().then_some(v)
}

/// The release, if it is an official one newer than `current`.
pub fn newer_than(current: &str, release: &Value) -> Option<Update> {
    if release["draft"] == true || release["prerelease"] == true {
        return None;
    }
    let version = numbers(release["tag_name"].as_str()?)?;
    if version <= numbers(current)? {
        return None;
    }
    let apk = release["assets"].as_array().into_iter().flatten().find_map(|a| {
        if !a["name"].as_str()?.ends_with("_android-arm64.apk") {
            return None;
        }
        Some(Apk {
            url: a["browser_download_url"].as_str()?.into(),
            size: a["size"].as_u64()?,
            sha256: a["digest"].as_str()?.strip_prefix("sha256:")?.into(),
        })
    });
    Some(Update {
        version: version.map(|n| n.to_string()).join("."),
        notes: release["body"].as_str().unwrap_or_default().into(),
        apk,
    })
}

/// Asks GitHub; `None` when there is nothing newer (or no release at all).
pub async fn check(url: &str, current: &str) -> Result<Option<Update>> {
    let client = reqwest::Client::builder()
        .user_agent("japones-app")
        .timeout(std::time::Duration::from_secs(20))
        .build()?;
    let reply = client.get(url).send().await.context("sem conexão para procurar atualização")?;
    if reply.status() == reqwest::StatusCode::NOT_FOUND {
        return Ok(None);
    }
    Ok(newer_than(current, &reply.error_for_status()?.json().await?))
}

/// Downloads the APK (resuming, and verifying its checksum).
pub async fn download(apk: &Apk, dest: &Path) -> Result<()> {
    let asset = assets::Asset { url: &apk.url, size: apk.size, sha256: &apk.sha256 };
    assets::download(&asset, dest, |_, _| {}).await
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    fn release(tag: &str) -> serde_json::Value {
        json!({
            "tag_name": tag, "draft": false, "prerelease": false, "body": "- novidades",
            "assets": [
                {"name": "Japones-App_0.3.0_windows-x64-setup.exe", "size": 9, "digest": "sha256:11", "browser_download_url": "https://x/setup.exe"},
                {"name": "Japones-App_0.3.0_android-arm64.apk", "size": 40, "digest": "sha256:ab12", "browser_download_url": "https://x/app.apk"},
            ],
        })
    }

    #[test]
    fn a_newer_release_is_offered_with_its_apk() {
        let u = newer_than("0.2.0", &release("v0.3.0")).unwrap();
        assert_eq!((u.version.as_str(), u.notes.as_str()), ("0.3.0", "- novidades"));
        let apk = u.apk.unwrap();
        assert_eq!((apk.url.as_str(), apk.size, apk.sha256.as_str()), ("https://x/app.apk", 40, "ab12"));
    }

    #[test]
    fn the_same_or_an_older_release_is_not() {
        for tag in ["v0.3.0", "v0.2.9", "teste-android-ankidroid", ""] {
            assert!(newer_than("0.3.0", &release(tag)).is_none(), "{tag}");
        }
        assert!(newer_than("0.9.0", &release("v0.10.0")).is_some(), "numbers, not text");
    }

    #[test]
    fn drafts_and_test_releases_are_ignored() {
        for flag in ["draft", "prerelease"] {
            let mut r = release("v9.0.0");
            r[flag] = json!(true);
            assert!(newer_than("0.3.0", &r).is_none(), "{flag}");
        }
    }

    #[test]
    fn an_apk_without_a_checksum_is_not_downloaded() {
        let mut r = release("v0.3.0");
        r["assets"][1]["digest"] = json!(null);
        assert!(newer_than("0.2.0", &r).unwrap().apk.is_none());
    }
}
