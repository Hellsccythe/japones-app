#[cfg(target_os = "android")]
mod ankidroid;
mod update;

use std::path::{Path, PathBuf};

use base64::Engine as _;
use engine::{CardInput, Engine, ExampleView, ImportReport, ModelView, RecommendedSetup, Settings, Status, StudyView, VocabEntry, VoiceStatus, WordInfo};
use jp_core::{Segment, Token};
use serde::Serialize;
use tauri::{Emitter, Manager, State};
use tauri_plugin_fs::{FilePath, FsExt, OpenOptions};

type CmdResult<T> = Result<T, String>;

fn err(e: impl std::fmt::Display) -> String {
    e.to_string()
}

#[derive(Serialize)]
struct Furigana {
    segments: Vec<Segment>,
    html: String,
    /// Morphemes with word class, to color the text.
    tokens: Vec<Token>,
}

/// The page background of each style, as in client/themes.css and style.css.
#[cfg(desktop)]
fn background(style: &str, dark: bool) -> (u8, u8, u8) {
    match (style, dark) {
        ("violeta", _) => (0x0e, 0x0e, 0x11),
        ("washi", _) => (0xf6, 0xf1, 0xe7),
        ("sakura", _) => (0x10, 0x14, 0x2b),
        ("colorido", _) => (0xff, 0xff, 0xff),
        (_, true) => (0x11, 0x12, 0x14),
        (_, false) => (0xf7, 0xf6, 0xf3),
    }
}

/// "Sair" in the exit question (Android's back button): closes the app's activity.
#[tauri::command]
fn exit_app(app: tauri::AppHandle) {
    app.exit(0);
}

#[tauri::command]
fn status(engine: State<'_, Engine>) -> CmdResult<Status> {
    engine.status().map_err(err)
}

#[tauri::command]
fn get_settings(engine: State<'_, Engine>) -> Settings {
    engine.settings()
}

#[tauri::command]
fn save_settings(engine: State<'_, Engine>, settings: Settings) -> CmdResult<()> {
    engine.save_settings(settings).map_err(err)
}

#[tauri::command]
fn furigana(engine: State<'_, Engine>, text: String) -> CmdResult<Furigana> {
    let segments = engine.furigana(&text).map_err(err)?;
    let tokens = engine.analyze(&text).map_err(err)?;
    Ok(Furigana { html: jp_core::render_html(&segments), segments, tokens })
}

#[tauri::command]
fn analyze(engine: State<'_, Engine>, text: String) -> CmdResult<Vec<Token>> {
    engine.analyze(&text).map_err(err)
}

#[tauri::command]
fn vocabulary(engine: State<'_, Engine>, text: String) -> CmdResult<Vec<VocabEntry>> {
    engine.vocabulary(&text).map_err(err)
}

#[tauri::command]
async fn translate_vocabulary(engine: State<'_, Engine>, entries: Vec<VocabEntry>) -> CmdResult<Vec<VocabEntry>> {
    engine.translate_vocabulary(entries).await.map_err(err)
}

#[tauri::command]
async fn translate_sentence(engine: State<'_, Engine>, text: String, fresh: Option<bool>) -> CmdResult<String> {
    engine.translate_sentence(&text, fresh.unwrap_or(false)).await.map_err(err)
}

#[tauri::command]
async fn are_sentences(app: tauri::AppHandle, texts: Vec<String>) -> CmdResult<Vec<bool>> {
    blocking(app, move |e| e.are_sentences(&texts)).await
}

/// The words of a sentence as they stand in it, for the "Texto" tab.
#[tauri::command]
fn phrases(engine: State<'_, Engine>, text: String) -> CmdResult<Vec<engine::Phrase>> {
    engine.phrases(&text).map_err(err)
}

/// Which words of `translation` stand for each phrase of `text`.
#[tauri::command]
async fn link_translation(engine: State<'_, Engine>, text: String, translation: String) -> CmdResult<engine::LinkedTranslation> {
    engine.link_translation(&text, &translation).await.map_err(err)
}

#[tauri::command]
fn word_info(engine: State<'_, Engine>, word: String) -> CmdResult<WordInfo> {
    engine.word_info(&word).map_err(err)
}

#[tauri::command]
fn corpus_examples(engine: State<'_, Engine>, word: String, count: usize) -> CmdResult<Vec<ExampleView>> {
    engine.corpus_examples(&word, count).map_err(err)
}

#[tauri::command]
async fn generated_examples(engine: State<'_, Engine>, word: String, count: usize) -> CmdResult<Vec<ExampleView>> {
    engine.generated_examples(&word, count).await.map_err(err)
}

/// WAV audio as base64, played by the frontend through a data URL.
#[tauri::command]
async fn speak(engine: State<'_, Engine>, text: String) -> CmdResult<String> {
    let wav = engine.speak(&text).await.map_err(err)?;
    Ok(base64::engine::general_purpose::STANDARD.encode(wav))
}

#[tauri::command]
async fn speakers(engine: State<'_, Engine>) -> CmdResult<Vec<tts::Speaker>> {
    engine.speakers().await.map_err(err)
}

// ---- files picked in the dialog ----
//
// On Android the file picker returns `content://` URIs, which `std::fs` can't
// open. The engine works on real paths, so those files go through a temporary
// copy in the cache dir.

/// A real path for a picked file; the temporary copy is removed on drop.
struct Local {
    path: PathBuf,
    temp: bool,
}

impl Drop for Local {
    fn drop(&mut self) {
        if self.temp {
            let _ = std::fs::remove_file(&self.path);
        }
    }
}

fn local_path(path: &FilePath) -> Option<PathBuf> {
    match path {
        FilePath::Path(p) => Some(p.clone()),
        FilePath::Url(u) if u.scheme() == "file" => u.to_file_path().ok(),
        FilePath::Url(_) => None,
    }
}

fn temp_file(app: &tauri::AppHandle) -> anyhow::Result<Local> {
    let dir = app.path().app_cache_dir()?.join("picked");
    std::fs::create_dir_all(&dir)?;
    let nanos = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH)?.as_nanos();
    Ok(Local { path: dir.join(format!("{nanos}.tmp")), temp: true })
}

/// A file to read from.
fn input(app: &tauri::AppHandle, path: &FilePath) -> anyhow::Result<Local> {
    if let Some(p) = local_path(path) {
        return Ok(Local { path: p, temp: false });
    }
    let local = temp_file(app)?;
    let mut opts = OpenOptions::new();
    opts.read(true);
    let mut src = app.fs().open(path.clone(), opts)?;
    std::io::copy(&mut src, &mut std::fs::File::create(&local.path)?)?;
    Ok(local)
}

/// Runs `write` on a real path, then copies the result to `path` if it's a URI.
async fn output<T, F>(app: &tauri::AppHandle, path: &FilePath, write: impl FnOnce(PathBuf) -> F) -> CmdResult<T>
where
    F: std::future::Future<Output = CmdResult<T>>,
{
    let local = match local_path(path) {
        Some(p) => Local { path: p, temp: false },
        None => temp_file(app).map_err(err)?,
    };
    let out = write(local.path.clone()).await?;
    if local.temp {
        copy_to(app, &local.path, path).map_err(err)?;
    }
    Ok(out)
}

fn copy_to(app: &tauri::AppHandle, from: &Path, to: &FilePath) -> anyhow::Result<()> {
    let mut opts = OpenOptions::new();
    opts.write(true).create(true).truncate(true);
    let mut dst = app.fs().open(to.clone(), opts)?;
    std::io::copy(&mut std::fs::File::open(from)?, &mut dst)?;
    Ok(())
}

/// Sends cards to a deck of the Anki on this device: the running Anki on the
/// PC, AnkiDroid on the phone. Returns how many were added.
#[tauri::command]
async fn send_to_anki(app: tauri::AppHandle, engine: State<'_, Engine>, deck: String, cards: Vec<CardInput>, with_audio: bool) -> CmdResult<usize> {
    #[cfg(target_os = "android")]
    let sent = engine.send_to_ankidroid(app.state::<ankidroid::Droid>().inner(), &deck, &cards, with_audio).await;
    #[cfg(not(target_os = "android"))]
    let sent = {
        let _ = &app;
        engine.export_anki_connect(&deck, &cards, with_audio).await
    };
    sent.map_err(|e| engine::error_text(&e))
}

#[tauri::command]
async fn anki_test(engine: State<'_, Engine>) -> CmdResult<u32> {
    engine.anki_test().await.map_err(|e| engine::error_text(&e))
}

/// Runs `$body` with this platform's source of Anki cards: AnkiDroid on the
/// phone, a running Anki on the PC.
macro_rules! with_cards {
    ($app:ident, $engine:ident, $from:ident => $body:expr) => {{
        #[cfg(target_os = "android")]
        let $from = $app.state::<ankidroid::Droid>().inner();
        #[cfg(not(target_os = "android"))]
        let $from = {
            let _ = &$app;
            &$engine.anki_client()
        };
        $body.map_err(|e| engine::error_text(&e))
    }};
}

#[tauri::command]
async fn anki_decks(app: tauri::AppHandle, engine: State<'_, Engine>) -> CmdResult<Vec<engine::AnkiDeck>> {
    with_cards!(app, engine, from => engine.anki_decks(from).await)
}

#[tauri::command]
async fn anki_review_start(app: tauri::AppHandle, engine: State<'_, Engine>, deck: String) -> CmdResult<Option<engine::AnkiCardView>> {
    with_cards!(app, engine, from => engine.anki_review_start(from, &deck).await)
}

/// The card on screen again, after an edit.
#[tauri::command]
async fn anki_review_reload(app: tauri::AppHandle, engine: State<'_, Engine>) -> CmdResult<Option<engine::AnkiCardView>> {
    with_cards!(app, engine, from => engine.anki_review_reload(from).await)
}

#[tauri::command]
async fn anki_review_answer(app: tauri::AppHandle, engine: State<'_, Engine>, card_id: i64, ease: u8) -> CmdResult<engine::AnkiAnswer> {
    with_cards!(app, engine, from => engine.anki_review_answer(from, card_id, ease).await)
}

#[tauri::command]
async fn anki_review_undo(app: tauri::AppHandle, engine: State<'_, Engine>, deck: String, card_id: i64) -> CmdResult<Option<engine::AnkiCardView>> {
    with_cards!(app, engine, from => engine.anki_review_undo(from, &deck, card_id).await)
}

#[tauri::command]
async fn anki_review_flush(app: tauri::AppHandle, engine: State<'_, Engine>) -> CmdResult<()> {
    with_cards!(app, engine, from => engine.anki_review_flush(from).await)
}

#[tauri::command]
async fn anki_media(app: tauri::AppHandle, engine: State<'_, Engine>, filename: String) -> CmdResult<Option<String>> {
    let file = with_cards!(app, engine, from => engine.anki_media(from, &filename).await)?;
    Ok(file.map(|bytes| base64::engine::general_purpose::STANDARD.encode(bytes)))
}

#[tauri::command]
async fn anki_sync(app: tauri::AppHandle, engine: State<'_, Engine>) -> CmdResult<()> {
    with_cards!(app, engine, from => engine.anki_sync(from).await)
}

/// Android asks before we may touch AnkiDroid; the PC needs nothing.
#[tauri::command]
async fn anki_permission(app: tauri::AppHandle) -> CmdResult<bool> {
    #[cfg(target_os = "android")]
    return app.state::<ankidroid::Droid>().request_permission().await.map_err(|e| engine::error_text(&e.into()));
    #[cfg(not(target_os = "android"))]
    {
        let _ = app;
        Ok(true)
    }
}

#[tauri::command]
async fn export_apkg(app: tauri::AppHandle, engine: State<'_, Engine>, path: FilePath, cards: Vec<CardInput>, with_audio: bool) -> CmdResult<()> {
    output(&app, &path, |p| async move { engine.export_apkg(&p, &cards, with_audio).await.map_err(err) }).await
}

/// Typst compilation is CPU-bound (and scans system fonts), so it runs on a
/// blocking thread instead of the UI or async runtime threads.
async fn blocking<T: Send + 'static>(
    app: tauri::AppHandle,
    f: impl FnOnce(&Engine) -> anyhow::Result<T> + Send + 'static,
) -> CmdResult<T> {
    tauri::async_runtime::spawn_blocking(move || f(&app.state::<Engine>()))
        .await
        .map_err(err)?
        .map_err(err)
}

#[tauri::command]
async fn export_pdf(app: tauri::AppHandle, path: FilePath, title: String, cards: Vec<CardInput>, furigana: bool) -> CmdResult<()> {
    let handle = app.clone();
    output(&app, &path, |p| blocking(handle, move |e| e.export_pdf(&p, &title, &cards, furigana))).await
}

#[tauri::command]
async fn export_text_pdf(app: tauri::AppHandle, path: FilePath, title: String, text: String, furigana: bool) -> CmdResult<()> {
    let handle = app.clone();
    output(&app, &path, |p| blocking(handle, move |e| e.export_text_pdf(&p, &title, &text, furigana))).await
}

#[tauri::command]
async fn import_tatoeba(app: tauri::AppHandle, engine: State<'_, Engine>) -> CmdResult<()> {
    engine
        .import_tatoeba(move |msg| {
            let _ = app.emit("import-log", msg);
        })
        .await
        .map_err(err)
}

#[tauri::command]
async fn import_dictionary(engine: State<'_, Engine>) -> CmdResult<usize> {
    engine.import_dictionary().await.map_err(err)
}

#[tauri::command]
fn recommended_setup(engine: State<'_, Engine>) -> CmdResult<RecommendedSetup> {
    engine.recommended_setup().map_err(err)
}

#[tauri::command]
async fn test_claude(engine: State<'_, Engine>, key: String) -> CmdResult<()> {
    engine.test_claude(&key).await.map_err(err)
}

#[tauri::command]
async fn test_openrouter(engine: State<'_, Engine>, key: String) -> CmdResult<()> {
    engine.test_openrouter(&key).await.map_err(err)
}

/// Pauses the model/voice downloads in progress (they resume from the partial file).
#[tauri::command]
fn cancel_downloads(engine: State<'_, Engine>) {
    engine.cancel_downloads();
}

#[tauri::command]
fn models(engine: State<'_, Engine>) -> Vec<ModelView> {
    engine.models()
}

#[derive(Clone, Serialize)]
struct DownloadProgress {
    id: String,
    done: u64,
    total: u64,
}

/// Progress arrives as `model-progress` events.
#[tauri::command]
async fn download_model(app: tauri::AppHandle, engine: State<'_, Engine>, id: String) -> CmdResult<()> {
    let event_id = id.clone();
    engine
        .download_model(&id, move |done, total| {
            let _ = app.emit("model-progress", DownloadProgress { id: event_id.clone(), done, total });
        })
        .await
        .map_err(err)
}

/// The name of a picked file. An Android URI often ends in its path
/// (`primary%3ADownload%2Fmodelo.gguf`), but may be just a number.
fn file_name(path: &FilePath) -> String {
    let text = match path {
        FilePath::Path(p) => p.to_string_lossy().into_owned(),
        FilePath::Url(u) => u.as_str().replace("%2F", "/").replace("%3A", ":").replace("%20", " "),
    };
    text.rsplit(['/', '\\', ':']).next().unwrap_or_default().to_string()
}

/// Registers an AI file (GGUF) the person already has and returns its id. `copy`
/// brings it into the app, with `model-progress` events under the id "own"; a
/// file Android only lends as a URI is always copied.
#[tauri::command]
async fn add_model(app: tauri::AppHandle, path: FilePath, copy: bool) -> CmdResult<String> {
    let handle = app.clone();
    blocking(app, move |engine| {
        let local = local_path(&path);
        if let (Some(p), false) = (&local, copy) {
            return engine.add_model_in_place(p);
        }
        let mut opts = OpenOptions::new();
        opts.read(true);
        let name = file_name(&path);
        let file = handle.fs().open(path, opts)?;
        let total = file.metadata().map_or(0, |m| m.len());
        engine.add_model_copy(file, &name, |done| {
            let _ = handle.emit("model-progress", DownloadProgress { id: "own".into(), done, total });
        })
    })
    .await
}

#[tauri::command]
fn delete_model(engine: State<'_, Engine>, id: String) -> CmdResult<()> {
    engine.delete_model(&id).map_err(err)
}

#[tauri::command]
fn voice_status(engine: State<'_, Engine>) -> VoiceStatus {
    engine.voice_status()
}

#[derive(Clone, Serialize)]
struct VoiceProgress {
    pack: String,
    /// What's downloading: "onnxruntime", "dicionário" or the pack file.
    item: String,
    done: u64,
    total: u64,
}

/// Progress arrives as `voice-progress` events.
#[tauri::command]
async fn download_voice_pack(app: tauri::AppHandle, engine: State<'_, Engine>, file: String) -> CmdResult<()> {
    let pack = file.clone();
    engine
        .download_voice_pack(&file, move |item, done, total| {
            let _ = app.emit("voice-progress", VoiceProgress { pack: pack.clone(), item: item.to_string(), done, total });
        })
        .await
        .map_err(err)
}

#[tauri::command]
fn delete_voice_pack(engine: State<'_, Engine>, file: String) -> CmdResult<()> {
    engine.delete_voice_pack(&file).map_err(err)
}

// ---- study ----

#[tauri::command]
fn decks(engine: State<'_, Engine>) -> CmdResult<Vec<srs::DeckView>> {
    engine.decks().map_err(err)
}

#[tauri::command]
fn create_deck(engine: State<'_, Engine>, name: String) -> CmdResult<i64> {
    engine.create_deck(&name).map_err(err)
}

#[tauri::command]
fn update_deck(engine: State<'_, Engine>, deck: srs::Deck) -> CmdResult<()> {
    engine.update_deck(&deck).map_err(err)
}

#[tauri::command]
fn delete_deck(engine: State<'_, Engine>, id: i64) -> CmdResult<()> {
    engine.delete_deck(id).map_err(err)
}

#[tauri::command]
fn deck_notes(engine: State<'_, Engine>, deck_id: i64) -> CmdResult<Vec<srs::DeckNote>> {
    engine.deck_notes(deck_id).map_err(err)
}

#[tauri::command]
fn save_note(engine: State<'_, Engine>, id: i64, note: srs::NoteInput) -> CmdResult<()> {
    engine.save_note(id, &note).map_err(err)
}

#[tauri::command]
fn move_notes(engine: State<'_, Engine>, ids: Vec<i64>, deck: String) -> CmdResult<usize> {
    engine.move_notes(&ids, &deck).map_err(err)
}

#[tauri::command]
fn delete_notes(engine: State<'_, Engine>, ids: Vec<i64>) -> CmdResult<()> {
    engine.delete_notes(&ids).map_err(err)
}

#[tauri::command]
async fn anki_notes(app: tauri::AppHandle, engine: State<'_, Engine>, deck: String) -> CmdResult<Vec<engine::AnkiNote>> {
    with_cards!(app, engine, from => engine.anki_notes(from, &deck).await)
}

#[tauri::command]
async fn anki_card_note(app: tauri::AppHandle, engine: State<'_, Engine>, card_id: i64) -> CmdResult<engine::AnkiNote> {
    with_cards!(app, engine, from => engine.anki_card_note(from, card_id).await)
}

#[tauri::command]
async fn anki_save_note(app: tauri::AppHandle, engine: State<'_, Engine>, id: i64, fields: Vec<engine::AnkiField>, new_sentence: bool) -> CmdResult<()> {
    with_cards!(app, engine, to => engine.anki_save_note(to, id, fields, new_sentence).await)
}

#[tauri::command]
async fn anki_move_notes(app: tauri::AppHandle, engine: State<'_, Engine>, ids: Vec<i64>, from: String, to: String) -> CmdResult<()> {
    with_cards!(app, engine, at => engine.anki_move_notes(at, &ids, &from, &to).await)
}

#[tauri::command]
async fn anki_delete_notes(app: tauri::AppHandle, engine: State<'_, Engine>, ids: Vec<i64>) -> CmdResult<()> {
    with_cards!(app, engine, at => engine.anki_delete_notes(at, &ids).await)
}

#[tauri::command]
fn deck_covers(engine: State<'_, Engine>) -> CmdResult<std::collections::HashMap<String, String>> {
    engine.deck_covers().map_err(err)
}

#[tauri::command]
fn set_deck_cover(engine: State<'_, Engine>, key: String, image: String) -> CmdResult<()> {
    engine.set_deck_cover(&key, &image).map_err(err)
}

#[tauri::command]
fn remove_deck_cover(engine: State<'_, Engine>, key: String) -> CmdResult<()> {
    engine.remove_deck_cover(&key).map_err(err)
}

#[tauri::command]
fn add_to_deck(engine: State<'_, Engine>, deck: String, cards: Vec<CardInput>) -> CmdResult<usize> {
    engine.add_to_deck(&deck, &cards).map_err(err)
}

#[tauri::command]
fn next_card(engine: State<'_, Engine>, deck_id: i64) -> CmdResult<Option<StudyView>> {
    engine.next_card(deck_id).map_err(err)
}

#[tauri::command]
fn reload_card(engine: State<'_, Engine>, deck_id: i64, card_id: i64) -> CmdResult<Option<StudyView>> {
    engine.reload_card(deck_id, card_id).map_err(err)
}

#[tauri::command]
fn answer_card(engine: State<'_, Engine>, card_id: i64, rating: u8, took_ms: i64) -> CmdResult<()> {
    engine.answer_card(card_id, rating, took_ms).map_err(err)
}

#[tauri::command]
fn undo_answer(engine: State<'_, Engine>, card_id: i64) -> CmdResult<Option<StudyView>> {
    engine.undo_answer(card_id).map_err(err)
}

#[tauri::command]
async fn backup_study(app: tauri::AppHandle, engine: State<'_, Engine>, path: FilePath) -> CmdResult<()> {
    output(&app, &path, |p| async move { engine.backup_study(&p).map_err(err) }).await
}

#[tauri::command]
fn restore_study(app: tauri::AppHandle, engine: State<'_, Engine>, path: FilePath) -> CmdResult<()> {
    let local = input(&app, &path).map_err(err)?;
    engine.restore_study(&local.path).map_err(err)
}

#[tauri::command]
fn import_apkg(app: tauri::AppHandle, engine: State<'_, Engine>, path: FilePath, deck: String) -> CmdResult<ImportReport> {
    let local = input(&app, &path).map_err(err)?;
    engine.import_apkg(&local.path, &deck).map_err(err)
}

#[tauri::command]
async fn export_deck_apkg(app: tauri::AppHandle, engine: State<'_, Engine>, deck_id: i64, path: FilePath, with_audio: bool) -> CmdResult<usize> {
    output(&app, &path, |p| async move { engine.export_deck_apkg(deck_id, &p, with_audio).await.map_err(err) }).await
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let context = tauri::generate_context!();
    let builder = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_opener::init());
    #[cfg(target_os = "android")]
    let builder = builder.plugin(ankidroid::init()).plugin(update::installer());
    #[cfg(not(target_os = "android"))]
    let builder = if update::configured(context.config()) {
        builder.plugin(tauri_plugin_updater::Builder::new().build())
    } else {
        builder
    };
    builder
        .setup(|app| {
            let data_dir = std::env::var_os("JAPONES_APP_DATA")
                .map(PathBuf::from)
                .unwrap_or(app.path().app_data_dir()?);
            let engine = Engine::open(&data_dir)?;
            // What shows until the page draws (the page does its part in first-paint.js).
            #[cfg(desktop)]
            if let Some(window) = app.get_webview_window("main") {
                let s = engine.settings();
                let dark = s.theme == "dark" || (s.theme != "light" && window.theme().is_ok_and(|t| t == tauri::Theme::Dark));
                let _ = window.set_background_color(Some(background(&s.ui_style, dark).into()));
            }
            app.manage(engine);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            status,
            get_settings,
            save_settings,
            furigana,
            analyze,
            vocabulary,
            translate_vocabulary,
            translate_sentence,
            phrases,
            are_sentences,
            link_translation,
            word_info,
            corpus_examples,
            generated_examples,
            speak,
            speakers,
            send_to_anki,
            anki_test,
            anki_decks,
            anki_review_start,
            anki_review_reload,
            anki_card_note,
            anki_review_answer,
            anki_review_undo,
            anki_review_flush,
            anki_media,
            anki_sync,
            anki_permission,
            update::update_check,
            update::update_install,
            exit_app,
            export_apkg,
            export_pdf,
            export_text_pdf,
            import_tatoeba,
            import_dictionary,
            recommended_setup,
            test_claude,
            test_openrouter,
            cancel_downloads,
            models,
            download_model,
            add_model,
            delete_model,
            voice_status,
            download_voice_pack,
            delete_voice_pack,
            decks,
            create_deck,
            update_deck,
            delete_deck,
            deck_covers,
            deck_notes,
            save_note,
            move_notes,
            delete_notes,
            anki_notes,
            anki_save_note,
            anki_move_notes,
            anki_delete_notes,
            set_deck_cover,
            remove_deck_cover,
            add_to_deck,
            next_card,
            reload_card,
            answer_card,
            undo_answer,
            backup_study,
            restore_study,
            import_apkg,
            export_deck_apkg,
        ])
        .run(context)
        .expect("error while running tauri application");
}
