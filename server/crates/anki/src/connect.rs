//! Client for the AnkiConnect add-on (https://ankiweb.net/shared/info/2055492159).

use std::collections::HashSet;
use std::time::Duration;

use base64::Engine;
use serde_json::{json, Value};

use crate::{Card, Error, Result, BACK, CSS, FIELDS, FRONT, MODEL_NAME};

pub const DEFAULT_URL: &str = "http://127.0.0.1:8765";

/// Nobody listening means Anki isn't open; connected but silent is a busy Anki
/// (syncing, a dialog open, still starting up).
fn request_error(e: reqwest::Error) -> Error {
    if e.is_connect() {
        Error::NotRunning
    } else if e.is_timeout() {
        Error::Busy
    } else {
        Error::Unreachable(e)
    }
}

pub struct AnkiConnect {
    http: reqwest::Client,
    url: String,
    /// How long a review call may take: Anki stops answering while a dialog is open.
    pub(crate) timeout: Duration,
    /// How long the "is Anki open?" check waits once connected.
    pub(crate) check_timeout: Duration,
}

impl AnkiConnect {
    pub fn new(url: Option<String>) -> Self {
        Self {
            // Windows takes about 2 s to refuse a closed local port, so connecting gets
            // longer than that; a connect that times out still counts as "not open".
            http: reqwest::Client::builder()
                .connect_timeout(Duration::from_secs(4))
                .build()
                .unwrap_or_default(),
            url: url.filter(|u| !u.is_empty()).unwrap_or_else(|| DEFAULT_URL.into()),
            timeout: Duration::from_secs(10),
            check_timeout: Duration::from_secs(6),
        }
    }

    /// Checks that Anki is open with a recent AnkiConnect. Returns its version.
    pub async fn check(&self) -> Result<u32> {
        let body = self
            .http
            .post(&self.url)
            .timeout(self.check_timeout)
            .json(&json!({"action": "version", "version": 6}))
            .send()
            .await
            .map_err(request_error)?
            .text()
            .await
            .map_err(request_error)?;
        // Something else answering on the port (or an old add-on) isn't AnkiConnect v6.
        let version = serde_json::from_str::<Value>(&body)
            .ok()
            .and_then(|v| v["result"].as_u64())
            .ok_or(Error::NoAddon)? as u32;
        if version < 6 {
            return Err(Error::Incompatible(version));
        }
        Ok(version)
    }

    /// Waits as long as Anki takes: exports with audio and syncs can be long.
    pub(crate) async fn call(&self, action: &str, params: Value) -> Result<Value> {
        self.call_within(action, params, None).await
    }

    /// For the review screen, where the person is waiting.
    pub(crate) async fn quick(&self, action: &str, params: Value) -> Result<Value> {
        self.call_within(action, params, Some(self.timeout)).await
    }

    async fn call_within(&self, action: &str, params: Value, limit: Option<Duration>) -> Result<Value> {
        let mut request = self.http.post(&self.url).json(&json!({"action": action, "version": 6, "params": params}));
        if let Some(limit) = limit {
            request = request.timeout(limit);
        }
        let resp: Value = request
            .send()
            .await
            .map_err(request_error)?
            .json()
            .await
            .map_err(request_error)?;
        match resp["error"].as_str() {
            Some(e) => Err(Error::Connect(e.to_string())),
            None => Ok(resp["result"].clone()),
        }
    }

    pub async fn deck_names(&self) -> Result<Vec<String>> {
        Ok(serde_json::from_value(self.call("deckNames", json!({})).await?).unwrap_or_default())
    }

    /// Creates the deck and the note type if they don't exist yet.
    async fn ensure_setup(&self, deck: &str) -> Result<()> {
        self.call("createDeck", json!({"deck": deck})).await?;
        let models: Vec<String> =
            serde_json::from_value(self.call("modelNames", json!({})).await?).unwrap_or_default();
        if !models.iter().any(|m| m == MODEL_NAME) {
            self.call(
                "createModel",
                json!({
                    "modelName": MODEL_NAME,
                    "inOrderFields": FIELDS,
                    "css": CSS,
                    "isCloze": false,
                    "cardTemplates": [{"Name": "Leitura", "Front": FRONT, "Back": BACK}]
                }),
            )
            .await?;
        } else {
            // Older versions put the word under the sentence on the front.
            self.call(
                "updateModelTemplates",
                json!({"model": {"name": MODEL_NAME, "templates": {"Leitura": {"Front": FRONT, "Back": BACK}}}}),
            )
            .await?;
        }
        Ok(())
    }

    /// Sentences already in `deck` (our note type only).
    async fn sentences_in(&self, deck: &str) -> Result<HashSet<String>> {
        // `\`, `"`, `*` and `_` are special inside an Anki search.
        let deck = deck.replace('\\', r"\\").replace('"', "\\\"").replace('*', r"\*").replace('_', r"\_");
        let query = format!("deck:\"{deck}\" note:\"{MODEL_NAME}\"");
        let ids = self.call("findNotes", json!({"query": query})).await?;
        let notes = self.call("notesInfo", json!({"notes": ids})).await?;
        Ok(notes
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(|n| n["fields"]["Sentence"]["value"].as_str().map(String::from))
            .collect())
    }

    /// Adds the cards to `deck`. Returns how many were added; a sentence that
    /// is already there is skipped. Anki's own duplicate check can't do this:
    /// it compares the first field, the word.
    pub async fn add_cards(&self, deck: &str, cards: &[Card], tags: &[String]) -> Result<usize> {
        self.check().await?;
        self.ensure_setup(deck).await?;
        let mut known = self.sentences_in(deck).await?;
        let notes: Vec<Value> = cards
            .iter()
            .filter(|c| known.insert(c.sentence.clone()))
            .map(|c| {
                // AnkiConnect appends the [sound:] tag to the Audio field, after the credit.
                let [word, sentence, furigana, translation, note, audio] = c.fields("");
                let mut n = json!({
                    "deckName": deck,
                    "modelName": MODEL_NAME,
                    "fields": {
                        "Word": word, "Sentence": sentence, "Furigana": furigana,
                        "Translation": translation, "Note": note, "Audio": audio,
                    },
                    "tags": tags,
                    "options": {"allowDuplicate": true}
                });
                if let Some(wav) = &c.audio {
                    n["audio"] = json!([{
                        "data": base64::engine::general_purpose::STANDARD.encode(wav),
                        "filename": c.audio_filename(),
                        "fields": ["Audio"]
                    }]);
                }
                n
            })
            .collect();

        if notes.is_empty() {
            return Ok(0);
        }
        // addNotes returns null for each note that failed.
        let ids = self.call("addNotes", json!({"notes": notes})).await;
        match ids {
            Ok(Value::Array(ids)) => Ok(ids.iter().filter(|id| !id.is_null()).count()),
            Ok(_) => Ok(0),
            Err(e) => Err(e),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use tokio::io::{AsyncReadExt, AsyncWriteExt};

    /// Serves one fixed HTTP response per connection and returns its URL.
    async fn serve(content_type: &'static str, body: &'static str) -> String {
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let url = format!("http://{}", listener.local_addr().unwrap());
        tokio::spawn(async move {
            while let Ok((mut sock, _)) = listener.accept().await {
                let mut buf = [0u8; 4096];
                let _ = sock.read(&mut buf).await;
                let resp = format!(
                    "HTTP/1.1 200 OK\r\nContent-Type: {content_type}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
                    body.len()
                );
                let _ = sock.write_all(resp.as_bytes()).await;
            }
        });
        url
    }

    #[tokio::test]
    async fn check_reads_version() {
        let client = AnkiConnect::new(Some(serve("application/json", r#"{"result":6,"error":null}"#).await));
        assert_eq!(client.check().await.unwrap(), 6);
    }

    #[tokio::test]
    async fn check_not_running() {
        // Bind and drop to get a port nobody listens on.
        let port = std::net::TcpListener::bind("127.0.0.1:0").unwrap().local_addr().unwrap().port();
        let client = AnkiConnect::new(Some(format!("http://127.0.0.1:{port}")));
        assert!(matches!(client.check().await, Err(Error::NotRunning)));
    }

    #[tokio::test]
    async fn check_busy_when_anki_accepts_but_does_not_answer() {
        // Anki busy (syncing, a dialog open, still starting) takes the connection but answers late.
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let url = format!("http://{}", listener.local_addr().unwrap());
        tokio::spawn(async move {
            let mut held = Vec::new();
            while let Ok((sock, _)) = listener.accept().await {
                held.push(sock);
            }
        });
        let mut client = AnkiConnect::new(Some(url));
        client.check_timeout = Duration::from_millis(200);
        assert!(matches!(client.check().await, Err(Error::Busy)));
    }

    #[tokio::test]
    async fn check_no_addon_on_html() {
        let client = AnkiConnect::new(Some(serve("text/html", "<html></html>").await));
        assert!(matches!(client.check().await, Err(Error::NoAddon)));
    }

    #[tokio::test]
    async fn check_incompatible() {
        let client = AnkiConnect::new(Some(serve("application/json", r#"{"result":5,"error":null}"#).await));
        assert!(matches!(client.check().await, Err(Error::Incompatible(5))));
    }

    fn card(sentence: &str) -> Card {
        serde_json::from_value(json!({"word": "食べる", "sentence": sentence, "sentence_furigana": sentence})).unwrap()
    }

    #[tokio::test]
    async fn same_word_adds_every_new_sentence_and_skips_repeated_ones() {
        // Anki's own duplicate check looks at the first field (the word), so it
        // must be off; we skip by sentence instead.
        let (client, seen) = crate::testing::fake(|r| {
            let result = match r["action"].as_str().unwrap() {
                "version" => json!(6),
                "modelNames" => json!([MODEL_NAME]),
                "findNotes" => json!([1]),
                "notesInfo" => json!([{"fields": {"Sentence": {"value": "パンを食べる"}}}]),
                "addNotes" => json!([2, 3]),
                _ => Value::Null,
            };
            json!({"result": result, "error": null})
        })
        .await;
        let cards = [card("パンを食べる"), card("魚を食べる"), card("肉を食べる"), card("魚を食べる")];
        assert_eq!(client.add_cards("Teste::日本", &cards, &[]).await.unwrap(), 2);
        let seen = seen.lock().unwrap();
        let add = seen.iter().find(|r| r["action"] == "addNotes").unwrap();
        let notes = add["params"]["notes"].as_array().unwrap();
        let sentences: Vec<&str> = notes.iter().map(|n| n["fields"]["Sentence"].as_str().unwrap()).collect();
        assert_eq!(sentences, ["魚を食べる", "肉を食べる"]);
        assert!(notes.iter().all(|n| n["options"]["allowDuplicate"] == true));
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn a_slow_export_is_not_cut_off() {
        let (mut client, _) = crate::testing::fake(|r| {
            let result = match r["action"].as_str().unwrap() {
                "version" => json!(6),
                "modelNames" => json!([MODEL_NAME]),
                "findNotes" | "notesInfo" => json!([]),
                "addNotes" => {
                    std::thread::sleep(Duration::from_millis(600));
                    json!([1])
                }
                _ => Value::Null,
            };
            json!({"result": result, "error": null})
        })
        .await;
        client.timeout = Duration::from_millis(200);
        assert_eq!(client.add_cards("D", &[card("a")], &[]).await.unwrap(), 1);
    }
}
