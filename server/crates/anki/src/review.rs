//! Reviewing inside a running Anki through AnkiConnect: we drive its own
//! review screen, so the queue, the daily limits and the intervals are Anki's.

use std::collections::HashMap;

use base64::Engine;
use serde::Serialize;
use serde_json::{json, Value};

use crate::{AnkiConnect, Error, Result};

/// A deck of the Anki collection with what is due today.
#[derive(Debug, Clone, Serialize)]
pub struct DeckStats {
    /// Anki's id, which stays when the deck is renamed.
    pub id: i64,
    /// Full name, `Pai::Filho`.
    pub name: String,
    pub new: u32,
    pub learn: u32,
    pub review: u32,
    pub total: u32,
}

/// The card on Anki's review screen.
#[derive(Debug, Clone)]
pub struct CurrentCard {
    pub card_id: i64,
    pub model_name: String,
    pub fields: HashMap<String, String>,
    /// Answer buttons Anki offers (1 = Again) and their intervals, same order.
    pub buttons: Vec<u8>,
    pub next_reviews: Vec<String>,
    /// Both sides as Anki renders them.
    pub question: String,
    pub answer: String,
    pub css: String,
}

#[derive(Debug)]
pub enum Answered {
    Counted,
    /// Anki is showing another card (answered there, or left the review).
    CardChanged,
}

fn text(v: &Value) -> String {
    v.as_str().unwrap_or_default().to_string()
}

/// Where the study screen takes its cards from: a running Anki on the PC,
/// AnkiDroid on the phone.
#[allow(async_fn_in_trait)] // only used with concrete types
pub trait Reviewer {
    async fn review_decks(&self) -> Result<Vec<DeckStats>>;
    async fn start_review(&self, deck: &str) -> Result<()>;
    /// `None` when there is nothing left to review.
    async fn current_card(&self) -> Result<Option<CurrentCard>>;
    /// The card on screen again, with its text as it is now (after an edit).
    async fn reload_card(&self) -> Result<Option<CurrentCard>>;
    async fn answer(&self, card_id: i64, ease: u8) -> Result<Answered>;
    /// Whether the last answer can still be taken back.
    async fn can_undo(&self) -> bool;
    /// Takes back the last answer, given to `card_id` of `deck`, which becomes
    /// the current card again. `false` when it's too late.
    async fn undo(&self, deck: &str, card_id: i64) -> Result<bool>;
    /// Records an answer still held back so it could be undone.
    async fn flush(&self) -> Result<()>;
    async fn media(&self, filename: &str) -> Result<Option<Vec<u8>>>;
    async fn sync(&self) -> Result<()>;
}

impl AnkiConnect {
    async fn times_reviewed(&self, card_id: i64) -> Result<i64> {
        let info = self.quick("cardsInfo", json!({"cards": [card_id]})).await?;
        info[0]["reps"].as_i64().ok_or_else(|| Error::Connect("o card não existe mais no Anki".into()))
    }

    /// The card Anki is showing; `None` when there is nothing left to review.
    async fn shown_card(&self) -> Result<Option<CurrentCard>> {
        let card = match self.quick("guiCurrentCard", json!({})).await {
            Ok(card) => card,
            // How the add-on says "no card" outside the review screen.
            Err(Error::Connect(e)) if e.contains("review is not currently active") => return Ok(None),
            Err(e) => return Err(e),
        };
        let Some(card_id) = card["cardId"].as_i64() else { return Ok(None) };
        let list = |key: &str| card[key].as_array().cloned().unwrap_or_default();
        Ok(Some(CurrentCard {
            card_id,
            model_name: text(&card["modelName"]),
            fields: card["fields"]
                .as_object()
                .map(|f| f.iter().map(|(name, v)| (name.clone(), text(&v["value"]))).collect())
                .unwrap_or_default(),
            buttons: list("buttons").iter().filter_map(|b| b.as_u64()).map(|b| b as u8).collect(),
            next_reviews: list("nextReviews").iter().map(text).collect(),
            question: text(&card["question"]),
            answer: text(&card["answer"]),
            css: text(&card["css"]),
        }))
    }
}

impl Reviewer for AnkiConnect {
    /// Every deck, sorted by full name.
    async fn review_decks(&self) -> Result<Vec<DeckStats>> {
        self.check().await?;
        let ids: HashMap<String, i64> = serde_json::from_value(self.quick("deckNamesAndIds", json!({})).await?)?;
        let names: Vec<&String> = ids.keys().collect();
        let stats = self.quick("getDeckStats", json!({"decks": names})).await?;
        let mut decks: Vec<DeckStats> = ids
            .iter()
            .filter_map(|(name, id)| {
                // The stats' own `name` is only the last level.
                let s = stats.get(id.to_string())?;
                let n = |key: &str| s[key].as_u64().unwrap_or(0) as u32;
                Some(DeckStats {
                    id: *id,
                    name: name.clone(),
                    new: n("new_count"),
                    learn: n("learn_count"),
                    review: n("review_count"),
                    total: n("total_in_deck"),
                })
            })
            .collect();
        decks.sort_by(|a, b| a.name.cmp(&b.name));
        Ok(decks)
    }

    /// Opens Anki's review screen for `deck`.
    async fn start_review(&self, deck: &str) -> Result<()> {
        self.check().await?;
        match self.quick("guiDeckReview", json!({"name": deck})).await?.as_bool() {
            Some(true) => Ok(()),
            _ => Err(Error::Connect(format!("não consegui abrir o deck {deck}"))),
        }
    }

    /// The card on screen, starting Anki's timer for it.
    async fn current_card(&self) -> Result<Option<CurrentCard>> {
        let card = self.shown_card().await?;
        if card.is_some() {
            self.quick("guiStartCardTimer", json!({})).await?;
        }
        Ok(card)
    }

    /// Anki reads the note again by itself.
    async fn reload_card(&self) -> Result<Option<CurrentCard>> {
        self.current_card().await
    }

    /// Answers `card_id` with `ease`, if it is still the card on screen.
    async fn answer(&self, card_id: i64, ease: u8) -> Result<Answered> {
        if self.shown_card().await?.map(|c| c.card_id) != Some(card_id) {
            return Ok(Answered::CardChanged);
        }
        // In a `multi`, Anki only replies after the answer is really recorded.
        let done = self
            .quick(
                "multi",
                json!({"actions": [
                    {"action": "guiShowAnswer", "version": 6},
                    {"action": "guiAnswerCard", "version": 6, "params": {"ease": ease}},
                ]}),
            )
            .await?;
        if done[1]["result"].as_bool() == Some(true) {
            Ok(Answered::Counted)
        } else {
            let why = done[1]["error"].as_str().unwrap_or("o Anki recusou a resposta");
            Err(Error::Connect(why.to_string()))
        }
    }

    async fn can_undo(&self) -> bool {
        true
    }

    /// Anki's own undo. It works in the background and says nothing, so the
    /// card's review count tells when it's done. Anki only redraws its review
    /// when its window has the focus, so the deck is opened again.
    async fn undo(&self, deck: &str, card_id: i64) -> Result<bool> {
        let before = self.times_reviewed(card_id).await?;
        self.quick("guiUndo", json!({})).await?;
        for _ in 0..30 {
            if self.times_reviewed(card_id).await? < before {
                self.start_review(deck).await?;
                return Ok(true);
            }
            tokio::time::sleep(std::time::Duration::from_millis(100)).await;
        }
        Err(Error::Connect("o Anki não desfez a resposta".into()))
    }

    /// Anki records every answer at once.
    async fn flush(&self) -> Result<()> {
        Ok(())
    }

    /// A file of the collection's media folder.
    async fn media(&self, filename: &str) -> Result<Option<Vec<u8>>> {
        let data = self.quick("retrieveMediaFile", json!({"filename": filename})).await?;
        match data.as_str() {
            Some(b64) => base64::engine::general_purpose::STANDARD
                .decode(b64)
                .map(Some)
                .map_err(|e| Error::Connect(e.to_string())),
            None => Ok(None),
        }
    }

    /// Anki syncs with AnkiWeb using its own login.
    async fn sync(&self) -> Result<()> {
        self.call("sync", json!({})).await.map(drop)
    }
}

#[cfg(test)]
mod tests {
    use std::sync::{Arc, Mutex};

    use serde_json::{json, Value};

    use super::*;
    use crate::testing::fake;
    use crate::Error;

    fn fixture(name: &str) -> Value {
        let text = match name {
            "current_card" => include_str!("../tests/fixtures/current_card.json"),
            "no_review" => include_str!("../tests/fixtures/no_review.json"),
            "deck_names_and_ids" => include_str!("../tests/fixtures/deck_names_and_ids.json"),
            "deck_stats" => include_str!("../tests/fixtures/deck_stats.json"),
            "multi_answer" => include_str!("../tests/fixtures/multi_answer.json"),
            _ => panic!("fixture {name}"),
        };
        serde_json::from_str(text).unwrap()
    }

    fn ok(result: Value) -> Value {
        json!({"result": result, "error": null})
    }

    const CARD: i64 = 1796663270433;

    /// Answers like Anki on its review screen, showing the recorded card.
    fn reviewing(r: &Value) -> Value {
        match r["action"].as_str().unwrap() {
            "guiCurrentCard" => fixture("current_card"),
            "multi" => fixture("multi_answer"),
            _ => ok(json!(true)),
        }
    }

    #[tokio::test]
    async fn undo_waits_until_it_is_done_then_reopens_the_deck() {
        // Still 5 reviews on the first look after the undo.
        let looks = Arc::new(Mutex::new(0));
        let count = looks.clone();
        let (client, seen) = fake(move |r| match r["action"].as_str().unwrap() {
            "cardsInfo" => {
                *count.lock().unwrap() += 1;
                ok(json!([{"reps": if *count.lock().unwrap() < 3 { 5 } else { 4 }}]))
            }
            "version" => ok(json!(6)),
            _ => reviewing(r),
        })
        .await;
        assert!(client.undo("Deck", CARD).await.unwrap());
        let actions: Vec<String> = seen.lock().unwrap().iter().map(|r| r["action"].as_str().unwrap().into()).collect();
        assert_eq!(actions, ["cardsInfo", "guiUndo", "cardsInfo", "cardsInfo", "version", "guiDeckReview"]);
    }

    #[tokio::test]
    async fn decks_use_full_names() {
        let (client, _) = fake(|r| match r["action"].as_str().unwrap() {
            "version" => ok(json!(6)),
            "deckNamesAndIds" => fixture("deck_names_and_ids"),
            "getDeckStats" => fixture("deck_stats"),
            _ => ok(Value::Null),
        })
        .await;
        let decks = client.review_decks().await.unwrap();
        let japan = decks.iter().find(|d| d.name == "Teste::日本").expect("nome completo");
        assert_eq!((japan.new, japan.learn, japan.review, japan.total), (4, 0, 0, 4));
        // The id stays when the deck is renamed, so the app files its cover under it.
        assert_eq!(japan.id, 1796663183954);
        assert!(decks.windows(2).all(|w| w[0].name <= w[1].name));
    }

    #[tokio::test]
    async fn current_card_reads_fields_and_buttons() {
        let (client, seen) = fake(reviewing).await;
        let card = client.current_card().await.unwrap().unwrap();
        assert_eq!(card.card_id, CARD);
        assert_eq!(card.model_name, "Japones App");
        assert_eq!(card.fields["Sentence"], "いつご飯食べるの？お腹空いたよ。");
        assert_eq!(card.buttons, [1, 2, 3, 4]);
        assert_eq!(card.next_reviews.len(), 4);
        assert!(card.question.contains("いつ") && !card.css.is_empty());
        assert!(seen.lock().unwrap().iter().any(|r| r["action"] == "guiStartCardTimer"));
    }

    #[tokio::test]
    async fn no_card_when_result_is_null() {
        let (client, _) = fake(|_| ok(Value::Null)).await;
        assert!(client.current_card().await.unwrap().is_none());
    }

    #[tokio::test]
    async fn no_card_when_review_not_active() {
        let (client, _) = fake(|_| fixture("no_review")).await;
        assert!(client.current_card().await.unwrap().is_none());
    }

    #[tokio::test]
    async fn answer_shows_then_answers() {
        let (client, seen) = fake(reviewing).await;
        assert!(matches!(client.answer(CARD, 3).await.unwrap(), Answered::Counted));
        let seen = seen.lock().unwrap();
        let multi = seen.iter().find(|r| r["action"] == "multi").unwrap();
        let actions = &multi["params"]["actions"];
        assert_eq!(actions[0]["action"], "guiShowAnswer");
        assert_eq!(actions[1]["action"], "guiAnswerCard");
        assert_eq!(actions[1]["params"]["ease"], 3);
    }

    #[tokio::test]
    async fn answer_skips_when_card_changed() {
        let (client, seen) = fake(reviewing).await;
        assert!(matches!(client.answer(CARD + 1, 3).await.unwrap(), Answered::CardChanged));
        assert!(!seen.lock().unwrap().iter().any(|r| r["action"] == "multi"));
    }

    #[tokio::test]
    async fn answer_rejected_is_an_error() {
        let (client, _) = fake(|r| match r["action"].as_str().unwrap() {
            "multi" => ok(json!([ok(json!(true)), ok(json!(false))])),
            _ => reviewing(r),
        })
        .await;
        assert!(matches!(client.answer(CARD, 3).await, Err(Error::Connect(_))));
    }

    #[tokio::test]
    async fn start_review_of_a_missing_deck_is_an_error() {
        let (client, _) = fake(|r| match r["action"].as_str().unwrap() {
            "version" => ok(json!(6)),
            _ => ok(json!(false)),
        })
        .await;
        assert!(matches!(client.start_review("Nada").await, Err(Error::Connect(_))));
    }

    #[tokio::test]
    async fn media_missing_or_decoded() {
        let (client, _) = fake(|r| ok(if r["params"]["filename"] == "a.wav" { json!("b2k=") } else { json!(false) })).await;
        assert_eq!(client.media("a.wav").await.unwrap().as_deref(), Some(&b"oi"[..]));
        assert!(client.media("b.wav").await.unwrap().is_none());
    }

    #[tokio::test]
    async fn hung_anki_times_out() {
        // Accepts the connection and never answers (Anki stuck on a dialog).
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let url = format!("http://{}", listener.local_addr().unwrap());
        tokio::spawn(async move {
            let mut open = Vec::new();
            while let Ok((sock, _)) = listener.accept().await {
                open.push(sock);
            }
        });
        let mut client = AnkiConnect::new(Some(url));
        client.timeout = std::time::Duration::from_millis(200);
        assert!(matches!(client.current_card().await, Err(Error::Busy)));
    }

    #[tokio::test]
    async fn sync_error_is_reported() {
        let (client, _) = fake(|_| json!({"result": null, "error": "sync: auth not configured"})).await;
        match client.sync().await {
            Err(Error::Connect(m)) => assert!(m.contains("auth")),
            other => panic!("{other:?}"),
        }
    }
}
