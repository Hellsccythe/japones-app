//! Reviewing AnkiDroid's decks. The Android plugin only relays calls to
//! AnkiDroid's content provider; the rules live here.

use std::collections::HashMap;
use std::time::{Duration, Instant};

use base64::Engine;
use serde_json::{json, Value};
use tokio::sync::Mutex;

use crate::review::{Answered, CurrentCard, DeckStats, Reviewer};
use crate::{Card, Error, Result, BACK, CSS, FIELDS, FRONT, MODEL_NAME};

const TEMPLATE_NAME: &str = "Leitura";

/// The way to the Android plugin.
#[allow(async_fn_in_trait)] // only used with concrete types
pub trait Bridge {
    /// `Err` is the plugin's reject message ("permission" when access is denied).
    async fn call(&self, command: &str, args: Value) -> std::result::Result<Value, String>;
}

/// The card on screen, when it was handed over and its review count then.
#[derive(Clone, Copy)]
struct Shown {
    card: i64,
    since: Instant,
    reps: Option<i64>,
    kind: Option<Kind>,
}

/// Which of the deck's counts a card is in.
#[derive(Clone, Copy, PartialEq)]
enum Kind {
    New,
    Learn,
    Review,
}

/// An answer not sent yet. AnkiDroid's provider has no undo, so the last answer
/// is held back until the next one, the end of the review or the app being left.
struct Waiting {
    shown: Shown,
    ease: u8,
    took: u64,
    /// The card's row of the schedule, to show it again.
    turn: Value,
}

impl Waiting {
    /// Whether this answer brings the card back today, by the interval on the button.
    fn learns(&self) -> bool {
        let intervals: Vec<String> = serde_json::from_str(text(&self.turn, "next_review_times")).unwrap_or_default();
        let label = intervals.get(self.ease as usize - 1).cloned().unwrap_or_default();
        // "10m", "<10min", "2h" are today; "4d", "1mo" and "1mês" are not.
        let unit: String = label.chars().filter(|c| c.is_alphabetic()).collect::<String>().to_lowercase();
        self.ease == 1 || unit.starts_with('h') || (unit.starts_with('m') && !["mo", "me", "mê"].iter().any(|m| unit.starts_with(m)))
    }
}

#[derive(Default)]
struct State {
    deck: Option<i64>,
    shown: Option<Shown>,
    /// The schedule row of the card on screen.
    turn: Option<Value>,
    waiting: Option<Waiting>,
    /// A card whose answer was taken back: it goes on screen before the queue.
    back: Option<Value>,
}

pub struct AnkiDroid<B: Bridge> {
    bridge: B,
    state: Mutex<State>,
    timeout: Duration,
}

/// Provider values all arrive as text.
fn text<'a>(row: &'a Value, column: &str) -> &'a str {
    row[column].as_str().unwrap_or_default()
}

fn number(row: &Value, column: &str) -> Result<i64> {
    text(row, column).parse().map_err(|_| Error::Droid(format!("resposta sem {column}")))
}

fn failure(message: String) -> Error {
    match message.as_str() {
        "permission" => Error::DroidPermission,
        // Installed but never opened: it has no collection yet.
        m if m.contains("storage is not configured") => Error::DroidMissing,
        _ => Error::Droid(message),
    }
}

/// A card is a note plus a template position; this still fits JavaScript's integers.
fn card_id(note: i64, ord: i64) -> i64 {
    note * 1000 + ord
}

impl<B: Bridge> AnkiDroid<B> {
    pub fn new(bridge: B) -> Self {
        Self { bridge, state: Mutex::default(), timeout: Duration::from_secs(20) }
    }

    /// Shows Android's permission dialog if needed.
    pub async fn request_permission(&self) -> Result<bool> {
        // No time limit: it waits for the person to answer the dialog.
        let reply = self.bridge.call("requestPermission", json!({})).await.map_err(failure)?;
        Ok(reply["granted"] == true)
    }

    /// AnkiDroid is installed and this app may use it.
    pub(crate) async fn check_access(&self) -> Result<()> {
        let status = self.call("status", json!({})).await?;
        if status["installed"] != true {
            return Err(Error::DroidMissing);
        }
        if status["granted"] != true {
            return Err(Error::DroidPermission);
        }
        Ok(())
    }

    /// The id at the end of the address a provider insert answers with.
    fn id_of(reply: &Value) -> Result<i64> {
        reply["uri"]
            .as_str()
            .and_then(|u| u.rsplit('/').next())
            .and_then(|id| id.parse().ok())
            .ok_or_else(|| Error::Droid("resposta sem id".into()))
    }

    /// The id of our note type, creating it (fields, template, style) on first use.
    async fn note_type(&self) -> Result<i64> {
        let rows = self.query("models", None, &[]).await?;
        if let Some(row) = rows.iter().find(|r| text(r, "name") == MODEL_NAME) {
            let id = number(row, "_id")?;
            // Older versions put the word under the sentence on the front.
            self.set_template(id).await?;
            return Ok(id);
        }
        let made = self
            .call(
                "insert",
                json!({"path": "models", "values": {
                    "name": MODEL_NAME, "field_names": FIELDS.join("\u{1f}"), "num_cards": 1,
                    "css": CSS, "sort_field_index": 0,
                }}),
            )
            .await?;
        let id = Self::id_of(&made)?;
        // The provider makes a plain template; ours has the furigana.
        self.set_template(id).await?;
        Ok(id)
    }

    async fn set_template(&self, id: i64) -> Result<()> {
        self.call(
            "update",
            json!({"path": format!("models/{id}/templates/0"), "values": {
                "card_template_name": TEMPLATE_NAME, "question_format": FRONT, "answer_format": BACK,
                "browser_question_format": "", "browser_answer_format": "",
            }}),
        )
        .await?;
        Ok(())
    }

    /// The id of `name`, creating the deck if it doesn't exist.
    pub(crate) async fn deck_id(&self, name: &str) -> Result<i64> {
        let rows = self.query("decks", None, &[]).await?;
        if let Some(row) = rows.iter().find(|r| text(r, "deck_name") == name) {
            return number(row, "deck_id");
        }
        let made = self.call("insert", json!({"path": "decks", "values": {"deck_name": name}})).await?;
        Self::id_of(&made)
    }

    /// Sentences of our note type already in the collection. A search with no
    /// match answers with no cursor at all, which here only means "none".
    async fn known_sentences(&self) -> Result<std::collections::HashSet<String>> {
        let query = json!({"path": "notes", "selection": format!("note:\"{MODEL_NAME}\""), "args": [], "projection": ["flds"]});
        let reply = self.call("query", query).await?;
        Ok(reply["rows"]
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(|row| text(row, "flds").split('\u{1f}').nth(1).map(String::from))
            .collect())
    }

    /// Adds the cards to `deck` (created if needed), skipping a sentence that
    /// is already there. Returns how many were added.
    pub async fn add_cards(&self, deck: &str, cards: &[Card], tags: &[String]) -> Result<usize> {
        self.check_access().await?;
        let model = self.note_type().await?;
        let deck_id = self.deck_id(deck).await?;
        let mut known = self.known_sentences().await?;
        let mut added = 0;
        for card in cards {
            if !known.insert(card.sentence.clone()) {
                continue;
            }
            let sound = match &card.audio {
                Some(wav) => {
                    let data = base64::engine::general_purpose::STANDARD.encode(wav);
                    let stored = self.call("addMedia", json!({"name": card.audio_filename(), "data": data})).await?;
                    format!("[sound:{}]", stored["name"].as_str().unwrap_or_default())
                }
                None => String::new(),
            };
            let values = json!({"mid": model, "flds": card.fields(&sound).join("\u{1f}"), "tags": tags.join(" ")});
            let note = Self::id_of(&self.call("insert", json!({"path": "notes", "values": values})).await?)?;
            // The provider files the note under the note type's own deck.
            self.call("update", json!({"path": format!("notes/{note}/cards/0"), "values": {"deck_id": deck_id}})).await?;
            added += 1;
        }
        Ok(added)
    }

    pub(crate) async fn call(&self, command: &str, args: Value) -> Result<Value> {
        // A provider stuck behind AnkiDroid's own work must not freeze the screen.
        match tokio::time::timeout(self.timeout, self.bridge.call(command, args)).await {
            Ok(reply) => reply.map_err(failure),
            Err(_) => Err(Error::Droid("não respondeu a tempo".into())),
        }
    }

    /// How many times the card was reviewed; `None` where AnkiDroid doesn't say.
    async fn reps(&self, note: i64, ord: i64) -> Result<Option<i64>> {
        let args = json!({"path": format!("notes/{note}/cards/{ord}"), "selection": null, "args": [], "projection": ["reps"]});
        match self.call("query", args).await {
            Ok(reply) => Ok(reply["rows"][0]["reps"].as_str().and_then(|n| n.parse().ok())),
            Err(Error::Droid(_)) => Ok(None), // an older version without the column
            Err(e) => Err(e),
        }
    }

    pub(crate) async fn query(&self, path: &str, selection: Option<&str>, args: &[String]) -> Result<Vec<Value>> {
        let mut reply = self.call("query", json!({"path": path, "selection": selection, "args": args})).await?;
        match reply["rows"].take() {
            Value::Array(rows) => Ok(rows),
            // A null cursor: there is no AnkiDroid to answer.
            _ => Err(Error::DroidMissing),
        }
    }

    async fn first(&self, path: &str) -> Result<Value> {
        let rows = self.query(path, None, &[]).await?;
        rows.into_iter().next().ok_or_else(|| Error::Droid("o card sumiu".into()))
    }

    /// The next card of the deck, if any is left.
    async fn turn(&self, state: &mut State) -> Result<Option<Value>> {
        if let Some(row) = state.back.take() {
            return Ok(Some(row));
        }
        let Some(deck) = state.deck else { return Ok(None) };
        // AnkiDroid still has the card of a held answer in the queue, and its
        // siblings, which the answer may put off to tomorrow: look past them.
        let limit = if state.waiting.is_some() { 5 } else { 1 };
        let queue = async || self.query("schedule", Some("limit=?, deckID=?"), &[limit.to_string(), deck.to_string()]).await;
        let held = state.waiting.as_ref().map(|w| (w.shown.card / 1000).to_string());
        if let Some(row) = queue().await?.into_iter().find(|r| held.as_deref() != Some(text(r, "note_id"))) {
            return Ok(Some(row));
        }
        if held.is_none() {
            return Ok(None);
        }
        // Nothing else to show: only AnkiDroid knows what comes after this answer.
        self.send_waiting(state).await?;
        Ok(queue().await?.into_iter().next())
    }

    /// Sends the held answer, if any.
    async fn send_waiting(&self, state: &mut State) -> Result<Answered> {
        let Some(&Waiting { shown, ease, took, .. }) = state.waiting.as_ref() else { return Ok(Answered::Counted) };
        let (note_id, ord) = (shown.card / 1000, shown.card % 1000);
        if let Some(before) = shown.reps {
            // Answered in AnkiDroid itself since it was shown here.
            if self.reps(note_id, ord).await?.is_some_and(|now| now != before) {
                state.waiting = None;
                return Ok(Answered::CardChanged);
            }
        }
        // From here on it may have been recorded: never sent twice.
        state.waiting = None;
        let done = self.call("answer", json!({"noteId": note_id, "ord": ord, "ease": ease, "tookMs": took})).await?;
        // The provider says "updated" even when its scheduler refused the answer;
        // a recorded one always adds a review to the card.
        let recorded = match shown.reps {
            Some(before) => self.reps(note_id, ord).await?.is_none_or(|now| now != before),
            None => true,
        };
        if done["updated"].as_u64().unwrap_or(0) == 0 || !recorded {
            return Err(Error::Droid("não gravou a resposta".into()));
        }
        Ok(Answered::Counted)
    }

    /// Which count the card is in; `None` where AnkiDroid doesn't say.
    async fn kind(&self, note: i64, ord: i64) -> Option<Kind> {
        let args = json!({"path": format!("notes/{note}/cards/{ord}"), "selection": null, "args": [], "projection": ["type"]});
        match self.call("query", args).await.ok()?["rows"][0]["type"].as_str()? {
            "0" => Some(Kind::New),
            "2" => Some(Kind::Review),
            "1" | "3" => Some(Kind::Learn),
            _ => None,
        }
    }
}

impl<B: Bridge> Reviewer for AnkiDroid<B> {
    async fn review_decks(&self) -> Result<Vec<DeckStats>> {
        self.check_access().await?;
        let state = self.state.lock().await;
        let mut decks: Vec<DeckStats> = self
            .query("decks", None, &[])
            .await?
            .iter()
            .map(|row| {
                // "[learning, review, new]"
                let counts: Vec<u32> = serde_json::from_str(text(row, "deck_count")).unwrap_or_default();
                let n = |i: usize| counts.get(i).copied().unwrap_or(0);
                DeckStats {
                    id: number(row, "deck_id").unwrap_or(0),
                    name: text(row, "deck_name").into(),
                    new: n(2),
                    learn: n(0),
                    review: n(1),
                    total: 0,
                }
            })
            .collect();
        // AnkiDroid doesn't know the held answer yet, but the person already gave it.
        let held = state.waiting.as_ref().and_then(|w| Some((w.shown.kind?, w.learns())));
        let deck = decks.iter_mut().find(|d| Some(d.id) == state.deck);
        if let (Some((kind, learns)), Some(d)) = (held, deck) {
            let count = match kind {
                Kind::New => &mut d.new,
                Kind::Learn => &mut d.learn,
                Kind::Review => &mut d.review,
            };
            *count = count.saturating_sub(1);
            d.learn += u32::from(learns);
        }
        decks.sort_by(|a, b| a.name.cmp(&b.name));
        Ok(decks)
    }

    async fn start_review(&self, deck: &str) -> Result<()> {
        let rows = self.query("decks", None, &[]).await?;
        let row = rows
            .iter()
            .find(|row| text(row, "deck_name") == deck)
            .ok_or_else(|| Error::Droid(format!("não encontrei o deck {deck}")))?;
        let mut state = self.state.lock().await;
        self.send_waiting(&mut state).await?;
        *state = State { deck: Some(number(row, "deck_id")?), ..State::default() };
        Ok(())
    }

    async fn current_card(&self) -> Result<Option<CurrentCard>> {
        let mut state = self.state.lock().await;
        let Some(turn) = self.turn(&mut state).await? else { return Ok(None) };
        let (note_id, ord) = (number(&turn, "note_id")?, number(&turn, "ord")?);
        let note = self.first(&format!("notes/{note_id}")).await?;
        let model = self.first(&format!("models/{}", number(&note, "mid")?)).await?;
        let faces = self.first(&format!("notes/{note_id}/cards/{ord}")).await?;
        let fields: HashMap<String, String> = text(&model, "field_names")
            .split('\u{1f}')
            .zip(text(&note, "flds").split('\u{1f}'))
            .map(|(name, value)| (name.into(), value.into()))
            .collect();
        let card = CurrentCard {
            card_id: card_id(note_id, ord),
            model_name: text(&model, "name").into(),
            fields,
            buttons: (1..=number(&turn, "button_count")? as u8).collect(),
            next_reviews: serde_json::from_str(text(&turn, "next_review_times")).unwrap_or_default(),
            question: text(&faces, "question").into(),
            answer: text(&faces, "answer").into(),
            css: text(&model, "css").into(),
        };
        let reps = self.reps(note_id, ord).await?;
        let kind = self.kind(note_id, ord).await;
        state.shown = Some(Shown { card: card.card_id, since: Instant::now(), reps, kind });
        state.turn = Some(turn);
        Ok(Some(card))
    }

    /// The same turn again: the front of AnkiDroid's queue may have changed meanwhile.
    async fn reload_card(&self) -> Result<Option<CurrentCard>> {
        {
            let mut state = self.state.lock().await;
            state.back = state.turn.clone();
        }
        self.current_card().await
    }

    /// Holds the answer (see [`Waiting`]) and sends the one before it. What
    /// counts is the card on screen, not the next one in AnkiDroid's queue: a
    /// learning card that comes due meanwhile takes the front of it.
    async fn answer(&self, id: i64, ease: u8) -> Result<Answered> {
        let mut state = self.state.lock().await;
        let Some(shown) = state.shown.take_if(|s| s.card == id) else { return Ok(Answered::CardChanged) };
        let took = shown.since.elapsed().as_millis() as u64;
        let turn = state.turn.take().unwrap_or_default();
        let before = self.send_waiting(&mut state).await;
        // Held even if the one before failed: this one is still good.
        state.waiting = Some(Waiting { shown, ease, took, turn });
        before
    }

    /// AnkiDroid's provider only adds media, so the screen speaks the sentence.
    async fn media(&self, _filename: &str) -> Result<Option<Vec<u8>>> {
        Ok(None)
    }

    async fn can_undo(&self) -> bool {
        self.state.lock().await.waiting.is_some()
    }

    async fn undo(&self, _deck: &str, id: i64) -> Result<bool> {
        let mut state = self.state.lock().await;
        let Some(w) = state.waiting.take_if(|w| w.shown.card == id) else { return Ok(false) };
        state.back = Some(w.turn);
        Ok(true)
    }

    async fn flush(&self) -> Result<()> {
        let mut state = self.state.lock().await;
        self.send_waiting(&mut state).await.map(drop)
    }

    /// Only asks, every time: AnkiDroid reports no result (and itself waits 2 minutes
    /// between syncs, telling the person in a notification).
    async fn sync(&self) -> Result<()> {
        self.flush().await?;
        self.call("sync", json!({})).await?;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use std::sync::{Arc, Mutex};

    use serde_json::{json, Value};

    use super::*;
    use crate::review::{Answered, Reviewer};
    use crate::Error;

    const NOTE: i64 = 1796684560700;
    const CARD: i64 = NOTE * 1000;

    type Log = Arc<Mutex<Vec<(String, Value)>>>;
    type Reply = std::result::Result<Value, String>;

    struct Fake {
        log: Log,
        /// A command AnkiDroid never answers.
        hang: Option<&'static str>,
        reply: Box<dyn Fn(&str, &Value) -> Option<Reply> + Send + Sync>,
    }

    impl Bridge for Fake {
        async fn call(&self, command: &str, args: Value) -> Reply {
            self.log.lock().unwrap().push((command.into(), args.clone()));
            if self.hang == Some(command) {
                std::future::pending::<()>().await;
            }
            // Each answer counts one more review of its card.
            let note = args["path"].as_str().and_then(|p| p.split('/').nth(1)).unwrap_or_default().to_string();
            let mine = |(c, a): &&(String, Value)| c == "answer" && a["noteId"].to_string() == note;
            let answers = self.log.lock().unwrap().iter().filter(mine).count();
            (self.reply)(command, &args).unwrap_or_else(|| Ok(usual(command, &args, 1 + answers)))
        }
    }

    /// What AnkiDroid 2.25.3 answered in the emulator.
    fn usual(command: &str, args: &Value, reps: usize) -> Value {
        let path = args["path"].as_str().unwrap_or_default();
        if args["projection"].is_array() {
            return json!({"rows": [{"reps": reps.to_string()}]});
        }
        match (command, path) {
            ("status", _) => json!({"installed": true, "granted": true}),
            ("requestPermission", _) => json!({"granted": true}),
            ("query", "decks") => json!({"rows": [
                {"deck_name": "Japonês::Amostra", "deck_id": "1796684614005", "deck_count": "[1,0,1]"},
                {"deck_name": "Japonês", "deck_id": "1796684614004", "deck_count": "[1,0,1]"},
            ]}),
            ("query", "schedule") => json!({"rows": [{
                "note_id": NOTE.to_string(), "ord": "0", "button_count": "4",
                "next_review_times": "[\"\u{2068}1\u{2069}m\",\"\u{2068}6\u{2069}m\",\"\u{2068}10\u{2069}m\",\"\u{2068}4\u{2069}d\"]",
            }]}),
            ("query", p) if p.ends_with("/cards/0") => json!({"rows": [{"question": "<div>q</div>", "answer": "<div>a</div>"}]}),
            ("query", p) if p.starts_with("notes/") => json!({"rows": [{
                "mid": "1730000000001",
                "flds": "食べる\u{1f}何を食べたい？\u{1f}\u{1f}Tradução.\u{1f}Nota.\u{1f}[sound:a.wav]",
            }]}),
            ("query", p) if p.starts_with("models/") => json!({"rows": [{
                "name": "Japones App", "css": ".card{}",
                "field_names": "Word\u{1f}Sentence\u{1f}Furigana\u{1f}Translation\u{1f}Note\u{1f}Audio",
            }]}),
            ("answer", _) => json!({"updated": 1}),
            ("sync", _) => json!({}),
            other => panic!("unexpected {other:?}"),
        }
    }

    fn droid_with(reply: impl Fn(&str, &Value) -> Option<Reply> + Send + Sync + 'static) -> (AnkiDroid<Fake>, Log) {
        let log = Log::default();
        (AnkiDroid::new(Fake { log: log.clone(), hang: None, reply: Box::new(reply) }), log)
    }

    fn droid() -> (AnkiDroid<Fake>, Log) {
        droid_with(|_, _| None)
    }

    /// Answers a card and has the answer sent right away.
    async fn sent(d: &AnkiDroid<Fake>, id: i64) -> crate::Result<Answered> {
        match d.answer(id, 3).await? {
            Answered::Counted => d.send_waiting(&mut *d.state.lock().await).await,
            changed => Ok(changed),
        }
    }

    fn calls(log: &Log, command: &str) -> Vec<Value> {
        log.lock().unwrap().iter().filter(|(c, _)| c == command).map(|(_, a)| a.clone()).collect()
    }

    #[tokio::test]
    async fn decks_read_ankidroid_counts() {
        let (d, _) = droid();
        let decks = d.review_decks().await.unwrap();
        let names: Vec<&str> = decks.iter().map(|d| d.name.as_str()).collect();
        assert_eq!(names, ["Japonês", "Japonês::Amostra"]);
        let d = &decks[1];
        assert_eq!((d.new, d.learn, d.review, d.total), (1, 1, 0, 0));
        assert_eq!(d.id, 1796684614005);
    }

    #[tokio::test]
    async fn current_card_joins_note_model_and_faces() {
        let (d, log) = droid();
        d.start_review("Japonês::Amostra").await.unwrap();
        let card = d.current_card().await.unwrap().unwrap();
        assert_eq!(card.card_id, CARD);
        assert_eq!(card.model_name, "Japones App");
        assert_eq!(card.fields["Sentence"], "何を食べたい？");
        assert_eq!(card.fields["Audio"], "[sound:a.wav]");
        assert_eq!(card.buttons, vec![1, 2, 3, 4]);
        assert_eq!(card.next_reviews.len(), 4);
        assert_eq!((card.question.as_str(), card.answer.as_str(), card.css.as_str()), ("<div>q</div>", "<div>a</div>", ".card{}"));
        let schedule = calls(&log, "query").into_iter().find(|a| a["path"] == "schedule").unwrap();
        assert_eq!(schedule["selection"], "limit=?, deckID=?");
        assert_eq!(schedule["args"], json!(["1", "1796684614005"]));
    }

    #[tokio::test]
    async fn the_card_on_screen_is_reloaded_even_if_the_queue_changed() {
        let moved = Arc::new(Mutex::new(false));
        let flag = moved.clone();
        let (d, _) = droid_with(move |_, a| {
            (a["path"] == "schedule" && *flag.lock().unwrap())
                .then(|| Ok(json!({"rows": [{"note_id": "5", "ord": "0", "button_count": "4", "next_review_times": "[]"}]})))
        });
        d.start_review("Japonês").await.unwrap();
        d.current_card().await.unwrap();
        *moved.lock().unwrap() = true;
        assert_eq!(d.reload_card().await.unwrap().unwrap().card_id, CARD);
        assert!(matches!(d.answer(CARD, 3).await.unwrap(), Answered::Counted));
    }

    #[tokio::test]
    async fn a_finished_deck_has_no_card() {
        let (d, _) = droid_with(|_, a| (a["path"] == "schedule").then(|| Ok(json!({"rows": []}))));
        d.start_review("Japonês").await.unwrap();
        assert!(d.current_card().await.unwrap().is_none());
    }

    #[tokio::test]
    async fn answer_records_the_card_on_turn() {
        let (d, log) = droid();
        d.start_review("Japonês").await.unwrap();
        d.current_card().await.unwrap();
        assert!(matches!(sent(&d, CARD).await.unwrap(), Answered::Counted));
        let sent = calls(&log, "answer");
        assert_eq!((sent[0]["noteId"].as_i64(), sent[0]["ord"].as_i64(), sent[0]["ease"].as_i64()), (Some(NOTE), Some(0), Some(3)));
        assert!(sent[0]["tookMs"].as_u64().is_some());
    }

    #[tokio::test]
    async fn a_learning_card_that_comes_due_meanwhile_does_not_lose_the_answer() {
        // The card on screen is a review; a 1-minute card comes due and takes the front of the queue.
        let due = Arc::new(Mutex::new(false));
        let flag = due.clone();
        let (d, log) = droid_with(move |_, a| {
            (a["path"] == "schedule" && *flag.lock().unwrap())
                .then(|| Ok(json!({"rows": [{"note_id": "99", "ord": "0", "button_count": "4", "next_review_times": "[]"}]})))
        });
        d.start_review("Japonês").await.unwrap();
        d.current_card().await.unwrap();
        *due.lock().unwrap() = true;
        assert!(matches!(sent(&d, CARD).await.unwrap(), Answered::Counted));
        assert_eq!(calls(&log, "answer")[0]["noteId"].as_i64(), Some(NOTE));
    }

    /// A queue with two cards, the one of the fixtures (new) and a review.
    fn two_cards() -> (AnkiDroid<Fake>, Log) {
        droid_with(|c, a| {
            let row = |note: i64| json!({"note_id": note.to_string(), "ord": "0", "button_count": "4", "next_review_times": "[\"\u{2068}1\u{2069}m\",\"6m\",\"10m\",\"\u{2068}4\u{2069}d\"]"});
            match (c, a["path"].as_str()?) {
                ("query", "schedule") => Some(Ok(json!({"rows": [row(NOTE), row(99)]}))),
                _ if a["projection"] == json!(["type"]) => Some(Ok(json!({"rows": [{"type": "0"}]}))),
                _ => None,
            }
        })
    }

    #[tokio::test]
    async fn the_last_answer_is_held_and_can_be_taken_back() {
        let (d, log) = two_cards();
        d.start_review("Japonês").await.unwrap();
        d.current_card().await.unwrap();
        assert!(!d.can_undo().await);
        d.answer(CARD, 3).await.unwrap();
        assert_eq!(d.current_card().await.unwrap().unwrap().card_id, 99_000, "goes on as if it had been sent");
        assert!(d.can_undo().await && calls(&log, "answer").is_empty());

        assert!(!d.undo("Japonês", 99_000).await.unwrap(), "not the last one");
        assert!(d.undo("Japonês", CARD).await.unwrap());
        assert_eq!(d.current_card().await.unwrap().unwrap().card_id, CARD);
        d.answer(CARD, 2).await.unwrap();
        d.current_card().await.unwrap();
        d.answer(99_000, 4).await.unwrap();
        let answers: Vec<_> = calls(&log, "answer").iter().map(|a| (a["noteId"].as_i64(), a["ease"].as_i64())).collect();
        assert_eq!(answers, [(Some(NOTE), Some(2))], "only the corrected answer, once the next one came");
        assert!(!d.undo("Japonês", CARD).await.unwrap(), "too late");
        d.flush().await.unwrap();
        d.flush().await.unwrap();
        assert_eq!(calls(&log, "answer").len(), 2);
    }

    #[tokio::test]
    async fn the_held_answer_already_shows_in_the_counts() {
        let (d, _) = two_cards();
        d.start_review("Japonês").await.unwrap();
        d.current_card().await.unwrap();
        d.answer(CARD, 3).await.unwrap(); // "10m": it becomes a learning card
        let deck = d.review_decks().await.unwrap().remove(0);
        assert_eq!((deck.new, deck.learn, deck.review), (0, 2, 0));
        d.undo("Japonês", CARD).await.unwrap();
        let deck = d.review_decks().await.unwrap().remove(0);
        assert_eq!((deck.new, deck.learn, deck.review), (1, 1, 0));
        d.current_card().await.unwrap();
        d.answer(CARD, 4).await.unwrap(); // "4d": done for today
        let deck = d.review_decks().await.unwrap().remove(0);
        assert_eq!((deck.new, deck.learn, deck.review), (0, 1, 0));
    }

    #[tokio::test]
    async fn the_only_card_left_is_sent_at_once() {
        let (d, log) = droid();
        d.start_review("Japonês").await.unwrap();
        d.current_card().await.unwrap();
        d.answer(CARD, 1).await.unwrap();
        d.current_card().await.unwrap();
        assert_eq!(calls(&log, "answer").len(), 1);
        assert!(!d.can_undo().await);
    }

    #[tokio::test]
    async fn an_answer_that_ankidroid_only_says_it_recorded_is_an_error() {
        // Its provider answers "updated" even when the scheduler refused.
        let (d, _) = droid_with(|_, a| a["projection"].is_array().then(|| Ok(json!({"rows": [{"reps": "4"}]}))));
        d.start_review("Japonês").await.unwrap();
        d.current_card().await.unwrap();
        assert_eq!(sent(&d, CARD).await.unwrap_err().to_string(), "AnkiDroid: não gravou a resposta");
    }

    #[tokio::test]
    async fn answer_skips_a_card_that_is_not_on_screen() {
        let (d, log) = droid();
        d.start_review("Japonês").await.unwrap();
        d.current_card().await.unwrap();
        assert!(matches!(sent(&d, CARD + 1).await.unwrap(), Answered::CardChanged));
        assert!(calls(&log, "answer").is_empty());
    }

    #[tokio::test]
    async fn an_answer_ankidroid_ignores_is_an_error() {
        let (d, _) = droid_with(|c, _| (c == "answer").then(|| Ok(json!({"updated": 0}))));
        d.start_review("Japonês").await.unwrap();
        d.current_card().await.unwrap();
        let err = sent(&d, CARD).await.unwrap_err();
        assert_eq!(err.to_string(), "AnkiDroid: não gravou a resposta");
    }

    #[tokio::test]
    async fn missing_app_and_revoked_permission_are_named() {
        let (d, _) = droid_with(|c, _| (c == "status").then(|| Ok(json!({"installed": false, "granted": false}))));
        assert!(matches!(d.review_decks().await, Err(Error::DroidMissing)));
        let (d, _) = droid_with(|c, _| (c == "status").then(|| Ok(json!({"installed": true, "granted": false}))));
        assert!(matches!(d.review_decks().await, Err(Error::DroidPermission)));

        // Uninstalled in the middle of a session: the cursor comes back null.
        let gone = Arc::new(Mutex::new(false));
        let flag = gone.clone();
        let (d, _) = droid_with(move |c, _| (c == "query" && *flag.lock().unwrap()).then(|| Ok(json!({"rows": null}))));
        d.start_review("Japonês").await.unwrap();
        *gone.lock().unwrap() = true;
        assert!(matches!(d.current_card().await, Err(Error::DroidMissing)));

        let revoked = Arc::new(Mutex::new(false));
        let flag = revoked.clone();
        let (d, log) = droid_with(move |c, _| (c == "query" && *flag.lock().unwrap()).then(|| Err("permission".into())));
        d.start_review("Japonês").await.unwrap();
        d.current_card().await.unwrap();
        *revoked.lock().unwrap() = true;
        assert!(matches!(sent(&d, CARD).await, Err(Error::DroidPermission)));
        assert!(calls(&log, "answer").is_empty());
    }

    #[tokio::test]
    async fn a_never_opened_ankidroid_asks_to_open_it() {
        // What 2.25.3 answers before its first start.
        let (d, _) = droid_with(|c, _| (c == "query").then(|| Err("AnkiDroid storage is not configured".into())));
        assert!(matches!(d.review_decks().await, Err(Error::DroidMissing)));
    }

    #[tokio::test]
    async fn every_sync_request_goes_to_ankidroid() {
        let (d, log) = droid();
        assert!(d.sync().await.is_ok());
        assert!(d.sync().await.is_ok());
        assert_eq!(calls(&log, "sync").len(), 2);
    }

    #[tokio::test]
    async fn media_cannot_be_read_and_permission_can_be_asked() {
        let (d, _) = droid();
        assert!(d.media("a.wav").await.unwrap().is_none());
        assert!(d.request_permission().await.unwrap());
    }

    #[tokio::test]
    async fn a_card_answered_elsewhere_that_comes_back_is_not_counted() {
        // "Again" in AnkiDroid with nothing else due: the same card is next, reviewed once more.
        let reps = Arc::new(Mutex::new(1));
        let now = reps.clone();
        let (d, log) = droid_with(move |c, a| {
            *now.lock().unwrap() += i32::from(c == "answer");
            a["projection"].is_array().then(|| Ok(json!({"rows": [{"reps": now.lock().unwrap().to_string()}]})))
        });
        d.start_review("Japonês").await.unwrap();
        d.current_card().await.unwrap();
        *reps.lock().unwrap() = 2;
        assert!(matches!(sent(&d, CARD).await.unwrap(), Answered::CardChanged));
        assert!(calls(&log, "answer").is_empty());
        // Once shown again, it can be answered.
        d.current_card().await.unwrap();
        assert!(matches!(sent(&d, CARD).await.unwrap(), Answered::Counted));
    }

    #[tokio::test]
    async fn an_older_ankidroid_without_the_review_count_still_answers() {
        let (d, _) = droid_with(|_, a| a["projection"].is_array().then(|| Err("Queue \"reps\" is unknown".into())));
        d.start_review("Japonês").await.unwrap();
        d.current_card().await.unwrap();
        assert!(matches!(sent(&d, CARD).await.unwrap(), Answered::Counted));
    }

    #[tokio::test]
    async fn a_silent_ankidroid_does_not_hang_the_screen() {
        let (mut d, _) = droid();
        d.bridge.hang = Some("query");
        d.timeout = std::time::Duration::from_millis(20);
        let reply = tokio::time::timeout(std::time::Duration::from_secs(2), d.review_decks()).await.expect("hung");
        assert_eq!(reply.unwrap_err().to_string(), "AnkiDroid: não respondeu a tempo");
    }

    // ---- sending cards to AnkiDroid ----

    fn card(sentence: &str) -> crate::Card {
        crate::Card {
            word: "食べる".into(),
            sentence: sentence.into(),
            sentence_furigana: " 食[た]べる".into(),
            translation: "comer".into(),
            note: String::new(),
            audio: None,
            audio_credit: None,
            schedule: None,
        }
    }

    /// What the provider answers when the deck and the note type already exist.
    fn known(path: &str) -> Option<Reply> {
        match path {
            "models" => Some(Ok(json!({"rows": [{"_id": "55", "name": "Japones App"}, {"_id": "3", "name": "Basic"}]}))),
            "decks" => Some(Ok(json!({"rows": [{"deck_name": "Japonês::Frases", "deck_id": "9", "deck_count": "[0,0,0]"}]}))),
            _ => None,
        }
    }

    fn inserts(log: &Log) -> Vec<Value> {
        calls(log, "insert")
    }

    #[tokio::test]
    async fn cards_are_added_to_the_chosen_deck() {
        let (d, log) = droid_with(|c, a| match (c, a["path"].as_str().unwrap_or_default()) {
            ("query", p) if known(p).is_some() => known(p),
            ("query", "notes") => Some(Ok(json!({}))),
            ("insert", "notes") => Some(Ok(json!({"uri": "content://com.ichi2.anki.flashcards/notes/777"}))),
            ("update", _) => Some(Ok(json!({"updated": 1}))),
            _ => None,
        });
        let added = d.add_cards("Japonês::Frases", &[card("パンを食べる。")], &["japones-app".into()]).await.unwrap();
        assert_eq!(added, 1);
        let note = &inserts(&log)[0];
        assert_eq!(note["values"]["mid"], 55);
        assert_eq!(note["values"]["tags"], "japones-app");
        let flds = note["values"]["flds"].as_str().unwrap();
        assert_eq!(flds.split('\u{1f}').collect::<Vec<_>>(), ["食べる", "パンを食べる。", " 食[た]べる", "comer", "", ""]);
        // The provider files a note under the note type's own deck: move it.
        let moved = calls(&log, "update").into_iter().find(|a| a["path"] == "notes/777/cards/0").unwrap();
        assert_eq!(moved["values"]["deck_id"], 9);
    }

    #[tokio::test]
    async fn the_note_type_and_the_deck_are_created_when_missing() {
        let (d, log) = droid_with(|c, a| match (c, a["path"].as_str().unwrap_or_default()) {
            ("query", "models") => Some(Ok(json!({"rows": [{"_id": "3", "name": "Basic"}]}))),
            ("query", "decks") => Some(Ok(json!({"rows": []}))),
            ("query", "notes") => Some(Ok(json!({}))),
            ("insert", "models") => Some(Ok(json!({"uri": "content://com.ichi2.anki.flashcards/models/66"}))),
            ("insert", "decks") => Some(Ok(json!({"uri": "content://com.ichi2.anki.flashcards/decks/12"}))),
            ("insert", "notes") => Some(Ok(json!({"uri": "content://com.ichi2.anki.flashcards/notes/777"}))),
            ("update", _) => Some(Ok(json!({"updated": 1}))),
            _ => None,
        });
        assert_eq!(d.add_cards("Novo deck", &[card("a")], &[]).await.unwrap(), 1);
        let all = inserts(&log);
        let model = all.iter().find(|a| a["path"] == "models").unwrap();
        assert_eq!(model["values"]["name"], "Japones App");
        assert_eq!(model["values"]["num_cards"], 1);
        assert_eq!(model["values"]["field_names"].as_str().unwrap().split('\u{1f}').count(), 6);
        let template = calls(&log, "update").into_iter().find(|a| a["path"] == "models/66/templates/0").unwrap();
        assert!(template["values"]["question_format"].as_str().unwrap().contains("{{Sentence}}"));
        assert!(template["values"]["answer_format"].as_str().unwrap().contains("furigana:Furigana"));
        assert_eq!(all.iter().find(|a| a["path"] == "decks").unwrap()["values"]["deck_name"], "Novo deck");
        let note = all.iter().find(|a| a["path"] == "notes").unwrap();
        assert_eq!(note["values"]["mid"], 66);
        let moved = calls(&log, "update").into_iter().find(|a| a["path"] == "notes/777/cards/0").unwrap();
        assert_eq!(moved["values"]["deck_id"], 12);
    }

    #[tokio::test]
    async fn a_sentence_already_in_the_note_type_is_skipped() {
        let there = format!("食べる\u{1f}パンを食べる。\u{1f}x\u{1f}y\u{1f}\u{1f}");
        let (d, log) = droid_with(move |c, a| match (c, a["path"].as_str().unwrap_or_default()) {
            ("query", p) if known(p).is_some() => known(p),
            ("query", "notes") => Some(Ok(json!({"rows": [{"flds": there}]}))),
            ("insert", "notes") => Some(Ok(json!({"uri": "content://x/notes/778"}))),
            ("update", _) => Some(Ok(json!({"updated": 1}))),
            _ => None,
        });
        let both = [card("パンを食べる。"), card("水を飲む。")];
        assert_eq!(d.add_cards("Japonês::Frases", &both, &[]).await.unwrap(), 1);
        assert_eq!(inserts(&log).len(), 1);
        assert!(inserts(&log)[0]["values"]["flds"].as_str().unwrap().contains("水を飲む。"));
    }

    #[tokio::test]
    async fn audio_goes_through_the_media_command() {
        let (d, log) = droid_with(|c, a| match (c, a["path"].as_str().unwrap_or_default()) {
            ("query", p) if known(p).is_some() => known(p),
            ("query", "notes") => Some(Ok(json!({}))),
            ("addMedia", _) => Some(Ok(json!({"name": "japones_app_1_x.wav"}))),
            ("insert", "notes") => Some(Ok(json!({"uri": "content://x/notes/779"}))),
            ("update", _) => Some(Ok(json!({"updated": 1}))),
            _ => None,
        });
        let mut c = card("a");
        c.audio = Some(vec![1, 2, 3]);
        c.audio_credit = Some("VOICEVOX:ずんだもん".into());
        d.add_cards("Japonês::Frases", &[c.clone()], &[]).await.unwrap();
        let media = &calls(&log, "addMedia")[0];
        assert_eq!(media["name"], c.audio_filename());
        assert_eq!(media["data"], "AQID");
        let flds = inserts(&log)[0]["values"]["flds"].as_str().unwrap().to_string();
        let audio = flds.split('\u{1f}').nth(5).unwrap();
        assert!(audio.starts_with("[sound:japones_app_1_x.wav]") && audio.contains("ずんだもん"), "{audio}");
    }

    #[tokio::test]
    async fn without_access_nothing_is_written() {
        let (d, log) = droid_with(|c, _| (c == "status").then(|| Ok(json!({"installed": true, "granted": false}))));
        assert!(matches!(d.add_cards("X", &[card("a")], &[]).await, Err(Error::DroidPermission)));
        assert!(inserts(&log).is_empty());
        let (d, _) = droid_with(|c, _| (c == "status").then(|| Ok(json!({"installed": false, "granted": false}))));
        assert!(matches!(d.add_cards("X", &[card("a")], &[]).await, Err(Error::DroidMissing)));
    }
}
