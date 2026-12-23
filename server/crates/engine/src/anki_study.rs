//! Turns the card on Anki's review screen into what our study screen draws.

use anki::review::CurrentCard;
use anyhow::Result;
use jp_core::{Analyzer, Token};
use serde::Serialize;

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct AnkiButton {
    pub ease: u8,
    /// Interval Anki shows for this answer ("<10m", "4d").
    pub label: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(tag = "kind", rename_all = "lowercase")]
pub enum AnkiContent {
    /// Our note type: drawn like the app's own study.
    Ours {
        word: String,
        sentence: String,
        translation: String,
        note: String,
        tokens: Vec<Token>,
        furigana_html: String,
        audio_file: Option<String>,
    },
    /// Any other note type: Anki's own rendering of both sides.
    Other { question: String, answer: String, css: String, audio_file: Option<String> },
}

#[derive(Debug, Clone, Serialize)]
pub struct AnkiCardView {
    pub card_id: i64,
    pub buttons: Vec<AnkiButton>,
    #[serde(flatten)]
    pub content: AnkiContent,
}

#[derive(Debug, Clone, Serialize)]
pub struct AnkiAnswer {
    /// False when Anki was already showing another card.
    pub counted: bool,
    pub next: Option<AnkiCardView>,
    /// Why the next card could not be loaded, after a counted answer.
    pub next_error: Option<String>,
    /// Whether this answer can still be taken back.
    pub can_undo: bool,
}

/// A counted answer stays counted even if loading what comes next fails.
pub fn after_answer(counted: bool, next: Result<Option<AnkiCardView>>) -> Result<AnkiAnswer> {
    match next {
        Ok(next) => Ok(AnkiAnswer { counted, next, next_error: None, can_undo: false }),
        Err(e) if counted => Ok(AnkiAnswer { counted, next: None, next_error: Some(crate::error_text(&e)), can_undo: false }),
        Err(e) => Err(e),
    }
}

pub fn view_of(analyzer: &Analyzer, card: CurrentCard) -> Result<AnkiCardView> {
    let buttons = card
        .buttons
        .iter()
        .zip(&card.next_reviews)
        // Anki wraps numbers in invisible direction marks.
        .map(|(&ease, label)| AnkiButton { ease, label: label.replace(['\u{2068}', '\u{2069}'], "") })
        .collect();
    let field = |name: &str| card.fields.get(name).map(|v| plain_text(v)).unwrap_or_default();
    let content = if card.model_name == anki::MODEL_NAME && card.fields.contains_key("Sentence") {
        let sentence = field("Sentence");
        AnkiContent::Ours {
            word: field("Word"),
            translation: field("Translation"),
            note: field("Note"),
            tokens: analyzer.analyze(&sentence)?,
            furigana_html: analyzer.to_html(&sentence)?,
            audio_file: card.fields.get("Audio").and_then(|a| sound_file(a)),
            sentence,
        }
    } else {
        let audio_file = card.fields.values().find_map(|f| sound_file(f));
        AnkiContent::Other { question: card.question, answer: card.answer, css: card.css, audio_file }
    };
    Ok(AnkiCardView { card_id: card.card_id, buttons, content })
}

/// A field as plain text: fields edited in Anki carry HTML.
fn plain_text(html: &str) -> String {
    let mut text = String::new();
    let mut tag: Option<String> = None;
    for c in html.chars() {
        match (&mut tag, c) {
            (None, '<') => tag = Some(String::new()),
            (None, c) => text.push(c),
            (Some(name), '>') => {
                let name = name.trim_start_matches('/').to_ascii_lowercase();
                if name.starts_with("br") || name.starts_with("div") || name.starts_with('p') {
                    text.push(' ');
                }
                tag = None;
            }
            (Some(name), c) => name.push(c),
        }
    }
    let text = text
        .replace("&nbsp;", " ")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", "\"")
        .replace("&#39;", "'")
        .replace("&amp;", "&");
    text.split_whitespace().collect::<Vec<_>>().join(" ")
}

/// The file name in the first `[sound:…]` of a field.
fn sound_file(field: &str) -> Option<String> {
    let rest = &field[field.find("[sound:")? + "[sound:".len()..];
    Some(rest[..rest.find(']')?].to_string())
}

#[cfg(test)]
mod tests {
    use std::collections::HashMap;

    use anki::review::CurrentCard;
    use jp_core::Analyzer;

    use super::*;

    fn card(model: &str, fields: &[(&str, &str)]) -> CurrentCard {
        CurrentCard {
            card_id: 7,
            model_name: model.into(),
            fields: fields.iter().map(|(k, v)| (k.to_string(), v.to_string())).collect::<HashMap<_, _>>(),
            buttons: vec![1, 2, 3],
            next_reviews: vec!["<\u{2068}1\u{2069}m".into(), "\u{2068}3\u{2069}d".into(), "\u{2068}8\u{2069}d".into()],
            question: "<b>frente</b>".into(),
            answer: "verso".into(),
            css: ".card{}".into(),
        }
    }

    #[test]
    fn plain_text_cleans_edited_fields() {
        assert_eq!(plain_text("<b>食べる</b>&nbsp;&amp;<br>飲む<div></div>"), "食べる & 飲む");
        assert_eq!(plain_text("a &lt;b&gt; &quot;c&quot; &#39;d&#39;"), "a <b> \"c\" 'd'");
    }

    #[test]
    fn sound_file_reads_the_tag() {
        let field = r#"<div class="credit">x</div>[sound:japones_app_1.wav]"#;
        assert_eq!(sound_file(field).as_deref(), Some("japones_app_1.wav"));
        assert_eq!(sound_file("sem áudio"), None);
    }

    #[test]
    fn our_note_type_gets_tokens() {
        let analyzer = Analyzer::new().unwrap();
        let view = view_of(
            &analyzer,
            card(anki::MODEL_NAME, &[("Word", "食べる"), ("Sentence", "<b>パン</b>を食べる"), ("Translation", "comer pão"), ("Audio", "[sound:a.wav]")]),
        )
        .unwrap();
        assert_eq!(view.card_id, 7);
        assert_eq!(view.buttons[0], AnkiButton { ease: 1, label: "<1m".into() });
        assert_eq!(view.buttons.len(), 3);
        match view.content {
            AnkiContent::Ours { word, sentence, translation, note, tokens, furigana_html, audio_file } => {
                assert_eq!((word.as_str(), sentence.as_str(), translation.as_str(), note.as_str()), ("食べる", "パンを食べる", "comer pão", ""));
                assert!(!tokens.is_empty() && furigana_html.contains("<ruby>"));
                assert_eq!(audio_file.as_deref(), Some("a.wav"));
            }
            other => panic!("{other:?}"),
        }
    }

    #[test]
    fn other_note_types_keep_ankis_html() {
        let analyzer = Analyzer::new().unwrap();
        let view = view_of(&analyzer, card("Basic", &[("Front", "犬"), ("Back", "cachorro")])).unwrap();
        match view.content {
            AnkiContent::Other { question, answer, css, .. } => {
                assert_eq!((question.as_str(), answer.as_str(), css.as_str()), ("<b>frente</b>", "verso", ".card{}"));
            }
            other => panic!("{other:?}"),
        }
    }

    #[test]
    fn the_view_serializes_flat_with_a_kind() {
        let analyzer = Analyzer::new().unwrap();
        let json = serde_json::to_value(view_of(&analyzer, card("Basic", &[])).unwrap()).unwrap();
        assert_eq!(json["kind"], "other");
        assert_eq!(json["card_id"], 7);
        assert_eq!(json["buttons"][1]["label"], "3d");
    }

    #[test]
    fn a_counted_answer_survives_a_failed_next_card() {
        let r = after_answer(true, Err(anyhow::Error::new(anki::Error::Busy))).unwrap();
        assert!(r.counted && r.next.is_none());
        assert_eq!(r.next_error.as_deref(), Some("anki:busy"));
        assert!(after_answer(false, Err(anyhow::anyhow!("x"))).is_err());
        let r = after_answer(true, Ok(None)).unwrap();
        assert!(r.counted && r.next_error.is_none());
    }
}
