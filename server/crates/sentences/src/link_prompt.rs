//! Prompt, schema and parsing for pairing each word of a Japanese sentence
//! with its translation (the "Texto" tab), shared by every AI provider.

use serde_json::{json, Value};

use crate::Result;

pub const SYSTEM: &str = "You are a Japanese teacher showing a learner which words of a translation stand for which Japanese words.";

/// `words` are `(as written in the sentence, English gloss or "")`.
pub fn user_prompt(sentence: &str, translation: &str, words: &[(String, String)], language: &str) -> String {
    let list: Vec<String> = words
        .iter()
        .enumerate()
        .map(|(i, (word, gloss))| match gloss.as_str() {
            "" => format!("{}. {word}", i + 1),
            g => format!("{}. {word} — {g}", i + 1),
        })
        .collect();
    format!(
        "Sentence: {sentence}\nTranslation: {translation}\n\n\
         The sentence was cut into the numbered pieces below, some with a dictionary meaning. \
         Give one item per piece, in order. `n` is its number. `meaning` is what that piece, with \
         its endings, means in this sentence: one to five words in {language}, no brackets. \
         `match` is the words of the translation that stand for that piece, copied exactly from \
         the translation, or \"\" when nothing in it does. Never give the same words of the \
         translation to two pieces.\n\n{}",
        list.join("\n")
    )
}

/// `{ "words": [{n, meaning, match}] }`. `count` pins the length, which only
/// the local grammar needs (the remote APIs may reject array limits).
pub fn schema(count: Option<usize>) -> Value {
    let mut list = json!({
        "type": "array",
        "items": {
            "type": "object",
            "properties": {"n": {"type": "integer"}, "meaning": {"type": "string"}, "match": {"type": "string"}},
            "required": ["n", "meaning", "match"],
            "additionalProperties": false
        }
    });
    if let Some(n) = count {
        list["minItems"] = json!(n);
        list["maxItems"] = json!(n);
    }
    json!({
        "type": "object",
        "properties": {"words": list},
        "required": ["words"],
        "additionalProperties": false
    })
}

#[derive(serde::Deserialize)]
struct Words {
    words: Vec<Item>,
}

#[derive(serde::Deserialize)]
struct Item {
    n: i64,
    meaning: String,
    #[serde(rename = "match")]
    matched: String,
}

/// `(meaning, match)` for each of the `count` pieces; what the AI left out is "".
pub fn parse(text: &str, count: usize) -> Result<Vec<(String, String)>> {
    let w: Words = serde_json::from_str(text.trim())?;
    let mut out = vec![(String::new(), String::new()); count];
    for item in w.words {
        let slot = usize::try_from(item.n - 1).ok().and_then(|i| out.get_mut(i));
        if let Some(slot) = slot.filter(|s| s.0.is_empty() && s.1.is_empty()) {
            *slot = (item.meaning.trim().to_string(), item.matched.trim().to_string());
        }
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn answers_go_to_their_own_piece() {
        let out = parse(
            r#"{"words":[{"n":3,"meaning":"computador ","match":"computador"},{"n":1,"meaning":"ainda","match":""},{"n":9,"meaning":"x","match":"x"},{"n":0,"meaning":"x","match":"x"},{"n":1,"meaning":"outra","match":"outra"}]}"#,
            3,
        )
        .unwrap();
        assert_eq!(out[0], ("ainda".into(), String::new()));
        assert_eq!(out[1], (String::new(), String::new()));
        assert_eq!(out[2], ("computador".into(), "computador".into()));
        assert!(parse("not json", 1).is_err());
    }

    #[test]
    fn prompt_has_the_pieces_and_the_translation() {
        let p = user_prompt("まだです。", "Ainda não.", &[("まだ".into(), "still".into()), ("です".into(), String::new())], "português");
        assert!(p.contains("Ainda não.") && p.contains("1. まだ — still") && p.ends_with("2. です") && p.contains("português"));
    }

    #[test]
    fn schema_pins_the_count_only_when_asked() {
        assert_eq!(schema(Some(3))["properties"]["words"]["minItems"], 3);
        assert!(schema(None)["properties"]["words"].get("minItems").is_none());
    }
}
