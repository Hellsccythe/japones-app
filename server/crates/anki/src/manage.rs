//! The cards of an Anki deck as a list to look through, fix, move and delete,
//! on a running Anki (AnkiConnect) or AnkiDroid.

use std::collections::HashMap;

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

use crate::droid::{AnkiDroid, Bridge};
use crate::{AnkiConnect, Error, Result, MODEL_NAME};

/// A note with every field, in the order of its note type. Its id is also when
/// it was made (milliseconds).
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct Note {
    pub id: i64,
    /// Made by this app.
    pub ours: bool,
    pub fields: Vec<Field>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct Field {
    pub name: String,
    pub value: String,
}

#[allow(async_fn_in_trait)] // only used with concrete types
pub trait Manager {
    /// The notes with a card in `deck` itself (subdecks have their own list).
    async fn deck_notes(&self, deck: &str) -> Result<Vec<Note>>;
    /// The note a card on the study screen was made from.
    async fn card_note(&self, card_id: i64) -> Result<Note>;
    /// Writes every field of a note, in order.
    async fn save_note(&self, id: i64, fields: &[Field]) -> Result<()>;
    /// Moves the cards these notes have in `from` to `to` (created if needed); progress goes along.
    async fn move_notes(&self, ids: &[i64], from: &str, to: &str) -> Result<()>;
    /// Deletes notes, with every card they made.
    async fn delete_notes(&self, ids: &[i64]) -> Result<()>;
}

/// An Anki search for the cards in `deck` but not in its subdecks.
/// `\`, `"`, `*` and `_` are special inside a search.
fn only_deck(deck: &str) -> String {
    let deck = deck.replace('\\', r"\\").replace('"', "\\\"").replace('*', r"\*").replace('_', r"\_");
    format!("deck:\"{deck}\" -deck:\"{deck}::*\"")
}

/// A note as AnkiConnect writes it in `notesInfo` and, with its id under another name, in `cardsInfo`.
fn note_in(row: &Value, id: &str) -> Option<Note> {
    let mut fields: Vec<(i64, Field)> = row["fields"]
        .as_object()?
        .iter()
        .map(|(name, f)| {
            let value = f["value"].as_str().unwrap_or_default().to_string();
            (f["order"].as_i64().unwrap_or(0), Field { name: name.clone(), value })
        })
        .collect();
    fields.sort_by_key(|(order, _)| *order);
    Some(Note {
        id: row[id].as_i64()?,
        ours: row["modelName"] == MODEL_NAME,
        fields: fields.into_iter().map(|(_, f)| f).collect(),
    })
}

impl Manager for AnkiConnect {
    async fn deck_notes(&self, deck: &str) -> Result<Vec<Note>> {
        self.check().await?;
        let ids = self.call("findNotes", json!({"query": only_deck(deck)})).await?;
        let notes = self.call("notesInfo", json!({"notes": ids})).await?;
        Ok(notes.as_array().into_iter().flatten().filter_map(|n| note_in(n, "noteId")).collect())
    }

    async fn card_note(&self, card_id: i64) -> Result<Note> {
        let info = self.call("cardsInfo", json!({"cards": [card_id]})).await?;
        note_in(&info[0], "note").ok_or_else(|| Error::Connect("o card não existe mais no Anki".into()))
    }

    async fn save_note(&self, id: i64, fields: &[Field]) -> Result<()> {
        let fields: serde_json::Map<String, Value> = fields.iter().map(|f| (f.name.clone(), json!(f.value))).collect();
        self.call("updateNoteFields", json!({"note": {"id": id, "fields": fields}})).await?;
        Ok(())
    }

    async fn move_notes(&self, ids: &[i64], from: &str, to: &str) -> Result<()> {
        if ids.is_empty() {
            return Ok(());
        }
        let nids = ids.iter().map(i64::to_string).collect::<Vec<_>>().join(",");
        let cards = self.call("findCards", json!({"query": format!("{} nid:{nids}", only_deck(from))})).await?;
        self.call("changeDeck", json!({"cards": cards, "deck": to})).await?;
        Ok(())
    }

    async fn delete_notes(&self, ids: &[i64]) -> Result<()> {
        self.call("deleteNotes", json!({"notes": ids})).await?;
        Ok(())
    }
}

/// Column `name` of a provider row, which always comes as text.
fn text<'a>(row: &'a Value, name: &str) -> &'a str {
    row[name].as_str().unwrap_or_default()
}

fn id_in(row: &Value, name: &str) -> Result<i64> {
    text(row, name).parse().map_err(|_| Error::Droid(format!("resposta sem {name}")))
}

/// A note type: whether it is ours and the names of its fields.
fn model_in(row: &Value) -> (bool, Vec<String>) {
    (text(row, "name") == MODEL_NAME, text(row, "field_names").split('\u{1f}').map(String::from).collect())
}

fn droid_note(id: i64, row: &Value, (ours, names): &(bool, Vec<String>)) -> Note {
    let fields = text(row, "flds")
        .split('\u{1f}')
        .enumerate()
        .map(|(i, v)| Field { name: names.get(i).cloned().unwrap_or_else(|| format!("Campo {}", i + 1)), value: v.into() })
        .collect();
    Note { id, ours: *ours, fields }
}

impl<B: Bridge> Manager for AnkiDroid<B> {
    async fn deck_notes(&self, deck: &str) -> Result<Vec<Note>> {
        self.check_access().await?;
        let models: HashMap<String, (bool, Vec<String>)> =
            self.query("models", None, &[]).await?.iter().map(|m| (text(m, "_id").to_string(), model_in(m))).collect();
        // A search with no match answers with no rows at all, which here only means "none".
        let args = json!({"path": "notes", "selection": only_deck(deck), "args": [], "projection": ["_id", "mid", "flds"]});
        let reply = self.call("query", args).await?;
        reply["rows"]
            .as_array()
            .into_iter()
            .flatten()
            .map(|row| {
                let model = models.get(text(row, "mid")).cloned().unwrap_or_default();
                Ok(droid_note(id_in(row, "_id")?, row, &model))
            })
            .collect()
    }

    async fn card_note(&self, card_id: i64) -> Result<Note> {
        let id = card_id / 1000; // see droid::card_id
        let gone = || Error::Droid("o card sumiu".into());
        let note = self.query(&format!("notes/{id}"), None, &[]).await?.into_iter().next().ok_or_else(gone)?;
        let models = self.query(&format!("models/{}", text(&note, "mid")), None, &[]).await?;
        Ok(droid_note(id, &note, &model_in(models.first().ok_or_else(gone)?)))
    }

    async fn save_note(&self, id: i64, fields: &[Field]) -> Result<()> {
        let flds = fields.iter().map(|f| f.value.as_str()).collect::<Vec<_>>().join("\u{1f}");
        self.call("update", json!({"path": format!("notes/{id}"), "values": {"flds": flds}})).await?;
        Ok(())
    }

    async fn move_notes(&self, ids: &[i64], from: &str, to: &str) -> Result<()> {
        let source = self.deck_id(from).await?;
        let target = self.deck_id(to).await?;
        for id in ids {
            for card in self.query(&format!("notes/{id}/cards"), None, &[]).await? {
                if id_in(&card, "deck_id")? == source {
                    let path = format!("notes/{id}/cards/{}", text(&card, "ord"));
                    self.call("update", json!({"path": path, "values": {"deck_id": target}})).await?;
                }
            }
        }
        Ok(())
    }

    async fn delete_notes(&self, ids: &[i64]) -> Result<()> {
        for id in ids {
            self.call("delete", json!({"path": format!("notes/{id}")})).await?;
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use std::sync::{Arc, Mutex};

    use super::*;
    use crate::testing::fake;

    type Log = Arc<Mutex<Vec<Value>>>;

    #[test]
    fn the_search_leaves_subdecks_out_and_escapes_the_name() {
        assert_eq!(only_deck("Japonês::A_1"), r#"deck:"Japonês::A\_1" -deck:"Japonês::A\_1::*""#);
    }

    async fn anki() -> (AnkiConnect, Log) {
        fake(|r| {
            let result = match r["action"].as_str().unwrap() {
                "version" => json!(6),
                "findNotes" => json!([10]),
                "findCards" => json!([100, 101]),
                "cardsInfo" => json!([{"cardId": 100, "note": 10, "modelName": "Japones App", "fields": {
                    "Sentence": {"value": "猫です。", "order": 1}, "Word": {"value": "猫", "order": 0}}}]),
                "notesInfo" => json!([{"noteId": 10, "modelName": "Básico", "fields": {
                    "Verso": {"value": "todo o país", "order": 1}, "Frente": {"value": "全国", "order": 0}}}]),
                _ => Value::Null,
            };
            json!({"result": result, "error": null})
        })
        .await
    }

    fn field(name: &str, value: &str) -> Field {
        Field { name: name.into(), value: value.into() }
    }

    #[tokio::test]
    async fn the_pc_lists_notes_with_fields_in_order() {
        let (client, _) = anki().await;
        let notes = client.deck_notes("Escrita").await.unwrap();
        assert_eq!(notes, [Note { id: 10, ours: false, fields: vec![field("Frente", "全国"), field("Verso", "todo o país")] }]);
    }

    #[tokio::test]
    async fn the_note_of_a_card_is_found_on_both() {
        let ours = Note { id: 10, ours: true, fields: vec![field("Word", "猫"), field("Sentence", "猫です。")] };
        assert_eq!(anki().await.0.card_note(100).await.unwrap(), ours);
        assert_eq!(phone().0.card_note(10_000).await.unwrap(), ours);
    }

    #[tokio::test]
    async fn the_pc_moves_only_the_cards_of_that_deck() {
        let (client, log) = anki().await;
        client.move_notes(&[10, 11], "Escrita", "Frases").await.unwrap();
        let log = log.lock().unwrap();
        assert_eq!(log[0]["params"]["query"], r#"deck:"Escrita" -deck:"Escrita::*" nid:10,11"#);
        assert_eq!(log[1]["params"], json!({"cards": [100, 101], "deck": "Frases"}));
    }

    #[derive(Clone)]
    struct Phone(Log);

    impl Bridge for Phone {
        async fn call(&self, command: &str, args: Value) -> std::result::Result<Value, String> {
            self.0.lock().unwrap().push(json!([command, args]));
            Ok(match (command, args["path"].as_str().unwrap_or_default()) {
                ("status", _) => json!({"installed": true, "granted": true}),
                ("query", "models") => json!({"rows": [
                    {"_id": "7", "name": MODEL_NAME, "field_names": "Word\u{1f}Sentence"},
                    {"_id": "8", "name": "Básico", "field_names": "Frente"}]}),
                ("query", "notes/10") => json!({"rows": [{"_id": "10", "mid": "7", "flds": "猫\u{1f}猫です。"}]}),
                ("query", "models/7") => json!({"rows": [{"_id": "7", "name": MODEL_NAME, "field_names": "Word\u{1f}Sentence"}]}),
                ("query", "notes") => json!({"rows": [
                    {"_id": "10", "mid": "7", "flds": "猫\u{1f}猫です。"}, {"_id": "11", "mid": "8", "flds": "全国\u{1f}extra"}]}),
                ("query", "decks") => json!({"rows": [
                    {"deck_name": "Escrita", "deck_id": "1"}, {"deck_name": "Frases", "deck_id": "2"}]}),
                ("query", _) => json!({"rows": [{"ord": "0", "deck_id": "1"}, {"ord": "1", "deck_id": "5"}]}),
                _ => json!({"updated": 1}),
            })
        }
    }

    fn phone() -> (AnkiDroid<Phone>, Log) {
        let log = Log::default();
        (AnkiDroid::new(Phone(log.clone())), log)
    }

    #[tokio::test]
    async fn the_phone_names_the_fields_by_note_type() {
        let notes = phone().0.deck_notes("Escrita").await.unwrap();
        assert_eq!(notes[0], Note { id: 10, ours: true, fields: vec![field("Word", "猫"), field("Sentence", "猫です。")] });
        assert_eq!(notes[1].fields, [field("Frente", "全国"), field("Campo 2", "extra")]);
    }

    #[tokio::test]
    async fn the_phone_moves_only_the_cards_of_that_deck() {
        let (droid, log) = phone();
        droid.move_notes(&[10], "Escrita", "Frases").await.unwrap();
        let updates: Vec<Value> = log.lock().unwrap().iter().filter(|c| c[0] == "update").map(|c| c[1].clone()).collect();
        assert_eq!(updates, [json!({"path": "notes/10/cards/0", "values": {"deck_id": 2}})]);
    }

    #[tokio::test]
    async fn the_phone_saves_and_deletes_by_note() {
        let (droid, log) = phone();
        droid.save_note(10, &[field("Word", "犬"), field("Sentence", "犬です。")]).await.unwrap();
        droid.delete_notes(&[10]).await.unwrap();
        let log = log.lock().unwrap();
        assert_eq!(log[0], json!(["update", {"path": "notes/10", "values": {"flds": "犬\u{1f}犬です。"}}]));
        assert_eq!(log[1], json!(["delete", {"path": "notes/10"}]));
    }
}
