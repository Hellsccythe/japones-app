//! AI models (GGUF) the person already had: used from where the file is, or
//! copied into the app's folder. The list is `models/own.json`.

use std::io::{Read, Write};
use std::path::{Path, PathBuf};

use anyhow::{bail, Context, Result};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct OwnModel {
    pub id: String,
    pub name: String,
    pub path: PathBuf,
    /// The app made this copy, so removing the model deletes the file.
    pub copied: bool,
}

/// Every id of these starts like this, never one of the catalog.
const PREFIX: &str = "own-";

fn list_file(dir: &Path) -> PathBuf {
    dir.join("own.json")
}

pub fn list(dir: &Path) -> Vec<OwnModel> {
    std::fs::read(list_file(dir)).ok().and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default()
}

fn save(dir: &Path, models: &[OwnModel]) -> Result<()> {
    std::fs::create_dir_all(dir)?;
    Ok(std::fs::write(list_file(dir), serde_json::to_vec_pretty(models)?)?)
}

pub fn find(dir: &Path, id: &str) -> Option<OwnModel> {
    if !id.starts_with(PREFIX) {
        return None;
    }
    list(dir).into_iter().find(|m| m.id == id)
}

fn new_id() -> Result<String> {
    let nanos = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH)?.as_nanos();
    Ok(format!("{PREFIX}{nanos:x}"))
}

/// Registers a file without copying it. The same file twice stays one model.
pub fn add_in_place(dir: &Path, path: &Path) -> Result<OwnModel> {
    let name = check(std::fs::File::open(path).context("não consegui abrir o arquivo")?)?;
    let mut models = list(dir);
    if let Some(m) = models.iter().find(|m| m.path == path) {
        return Ok(m.clone());
    }
    let model = OwnModel { id: new_id()?, name: pick_name(path, name), path: path.into(), copied: false };
    models.push(model.clone());
    save(dir, &models)?;
    Ok(model)
}

/// Copies a model into the app's folder. `file_name` is "" when unknown; `progress` gets the bytes copied so far.
pub fn add_copy(dir: &Path, mut src: impl Read, file_name: &str, progress: impl Fn(u64)) -> Result<OwnModel> {
    std::fs::create_dir_all(dir)?;
    let id = new_id()?;
    let path = dir.join(format!("{id}.gguf"));
    let part = path.with_extension("part");
    let copied = (|| {
        let mut out = std::fs::File::create(&part)?;
        let mut buf = vec![0u8; 4 << 20];
        let mut done = 0;
        loop {
            let n = src.read(&mut buf)?;
            if n == 0 {
                break;
            }
            out.write_all(&buf[..n])?;
            // Anything that isn't a model is refused before copying gigabytes.
            if done == 0 && !buf[..n].starts_with(MAGIC) {
                bail!(NOT_A_MODEL);
            }
            done += n as u64;
            progress(done);
        }
        out.sync_all()?;
        let name = check(std::fs::File::open(&part)?)?;
        std::fs::rename(&part, &path)?;
        Ok(name)
    })();
    let name = match copied {
        Ok(name) => name,
        Err(e) => {
            let _ = std::fs::remove_file(&part);
            return Err(e);
        }
    };
    let model = OwnModel { id, name: pick_name(Path::new(file_name), name), path, copied: true };
    let mut models = list(dir);
    models.push(model.clone());
    save(dir, &models)?;
    Ok(model)
}

/// Takes a model off the list, deleting the file only if it's the app's copy.
pub fn remove(dir: &Path, id: &str) -> Result<()> {
    let mut models = list(dir);
    let i = models.iter().position(|m| m.id == id).context("modelo desconhecido")?;
    let model = models.remove(i);
    if model.copied && model.path.exists() {
        std::fs::remove_file(&model.path)?;
    }
    save(dir, &models)
}

/// The file's name, which the person knows; the one inside the file is often
/// junk ("Hf"), so it's for when Android doesn't tell the file's name.
fn pick_name(path: &Path, inside: Option<String>) -> String {
    let is_gguf = path.extension().is_some_and(|e| e.eq_ignore_ascii_case("gguf"));
    let stem = path.file_stem().filter(|_| is_gguf).map(|s| s.to_string_lossy().into_owned());
    stem.or(inside).unwrap_or_else(|| "IA sem nome".into())
}

const MAGIC: &[u8] = b"GGUF";
const NOT_A_MODEL: &str = "Este arquivo não é uma IA no formato GGUF.";

/// Checks the header of a GGUF file and returns the name written in it.
fn check(file: impl Read) -> Result<Option<String>> {
    let mut r = std::io::BufReader::new(file);
    let mut magic = [0u8; 4];
    if r.read_exact(&mut magic).is_err() || magic != MAGIC {
        bail!(NOT_A_MODEL);
    }
    let (name, architecture) = header(&mut r).unwrap_or_default();
    if architecture.as_deref() == Some("clip") {
        bail!("Este arquivo é só a parte de imagens de uma IA (mmproj). Escolha o arquivo principal do modelo.");
    }
    Ok(name.filter(|n| !n.trim().is_empty()))
}

/// `general.name` and `general.architecture`, which come before the big arrays.
fn header(r: &mut impl Read) -> Option<(Option<String>, Option<String>)> {
    fn u32_(r: &mut impl Read) -> Option<u32> {
        let mut b = [0; 4];
        r.read_exact(&mut b).ok()?;
        Some(u32::from_le_bytes(b))
    }
    fn u64_(r: &mut impl Read) -> Option<u64> {
        let mut b = [0; 8];
        r.read_exact(&mut b).ok()?;
        Some(u64::from_le_bytes(b))
    }
    fn string(r: &mut impl Read) -> Option<String> {
        let len = u64_(r).filter(|n| *n < 1 << 20)?;
        let mut b = vec![0; len as usize];
        r.read_exact(&mut b).ok()?;
        String::from_utf8(b).ok()
    }
    let _version = u32_(r)?;
    let _tensors = u64_(r)?;
    let count = u64_(r)?;
    let (mut name, mut architecture) = (None, None);
    for _ in 0..count {
        let Some(key) = string(r) else { break };
        let size = match u32_(r) {
            Some(8) => {
                let Some(value) = string(r) else { break };
                match key.as_str() {
                    "general.name" => name = Some(value),
                    "general.architecture" => architecture = Some(value),
                    _ => {}
                }
                0
            }
            Some(0 | 1 | 7) => 1,
            Some(2 | 3) => 2,
            Some(4..=6) => 4,
            Some(10..=12) => 8,
            // An array (the vocabulary) or something new: what matters came before.
            _ => break,
        };
        if r.read_exact(&mut [0u8; 8][..size]).is_err() || (name.is_some() && architecture.is_some()) {
            break;
        }
    }
    Some((name, architecture))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn gguf(pairs: &[(&str, &str)]) -> Vec<u8> {
        let mut b = MAGIC.to_vec();
        b.extend(3u32.to_le_bytes());
        b.extend(0u64.to_le_bytes());
        b.extend((pairs.len() as u64 + 1).to_le_bytes());
        let string = |b: &mut Vec<u8>, s: &str| {
            b.extend((s.len() as u64).to_le_bytes());
            b.extend(s.as_bytes());
        };
        // A number first: it has to be skipped, not read as text.
        string(&mut b, "general.version");
        b.extend(4u32.to_le_bytes());
        b.extend(7u32.to_le_bytes());
        for (k, v) in pairs {
            string(&mut b, k);
            b.extend(8u32.to_le_bytes());
            string(&mut b, v);
        }
        b
    }

    fn temp(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("own-models-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn a_file_used_in_place_is_never_deleted() {
        let dir = temp("place");
        let file = dir.join("minha-ia.gguf");
        std::fs::write(&file, gguf(&[("general.architecture", "gemma"), ("general.name", "Gemma 4")])).unwrap();
        let models = dir.join("models");
        let m = add_in_place(&models, &file).unwrap();
        assert_eq!((m.name.as_str(), m.copied), ("minha-ia", false));
        assert_eq!(add_in_place(&models, &file).unwrap(), m, "same file, same model");
        assert_eq!(find(&models, &m.id), Some(m.clone()));
        remove(&models, &m.id).unwrap();
        assert!(list(&models).is_empty() && file.exists());
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn a_copy_lives_in_the_app_and_goes_with_the_model() {
        let dir = temp("copy");
        let bytes = gguf(&[("general.architecture", "gemma")]);
        let seen = std::cell::Cell::new(0);
        let m = add_copy(&dir, &bytes[..], "Qwen-3.gguf", |n| seen.set(n)).unwrap();
        assert_eq!((m.name.as_str(), m.copied, seen.get()), ("Qwen-3", true, bytes.len() as u64));
        assert_eq!(std::fs::read(&m.path).unwrap(), bytes);
        remove(&dir, &m.id).unwrap();
        assert!(!m.path.exists());
        // Without a file name (Android), the one inside the file is used.
        let named = gguf(&[("general.architecture", "gemma"), ("general.name", "Gemma 4")]);
        assert_eq!(add_copy(&dir, &named[..], "", |_| {}).unwrap().name, "Gemma 4");
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn other_files_are_refused_and_leave_nothing_behind() {
        let dir = temp("refused");
        assert!(add_copy(&dir, &b"PK zip"[..], "a.zip", |_| {}).is_err());
        let vision = gguf(&[("general.architecture", "clip")]);
        assert!(add_copy(&dir, &vision[..], "mmproj.gguf", |_| {}).unwrap_err().to_string().contains("mmproj"));
        assert_eq!(std::fs::read_dir(&dir).unwrap().count(), 0);
        let _ = std::fs::remove_dir_all(dir);
    }
}
