//! A sentence cut into the words a learner sees (決まっていない, パソコンは),
//! instead of the analyzer's pieces (決まっ|て|い|ない), and the pairing of each
//! one with the words of the translation.

use std::ops::Range;

use jp_core::{has_kanji, word_class, Morph, WordClass};
use serde::{Deserialize, Serialize};

/// One word of the sentence with the endings and particles glued to it.
#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct Phrase {
    /// Range of analyzer tokens it covers.
    pub start: usize,
    pub end: usize,
    pub surface: String,
    /// Hiragana, only when there is kanji.
    pub reading: Option<String>,
    /// Class of its main word, which gives the color.
    pub class: WordClass,
    /// Dictionary form of the main word; "" when it is only grammar (のですが).
    pub base: String,
    pub base_reading: Option<String>,
    /// The main word is conjugated here (決まっていない, from 決まる).
    pub inflected: bool,
    /// Dictionary meaning in English; "" when unknown.
    pub gloss: String,
    /// What the endings and particles do, in Portuguese.
    pub notes: Vec<Note>,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct Note {
    pub text: String,
    pub meaning: String,
}

/// What the AI says about one phrase.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Default)]
pub struct Link {
    /// Meaning in this sentence.
    pub meaning: String,
    /// The words of the translation that stand for it; "" when none do.
    pub matched: String,
}

/// A stretch of the translation, and the phrase it stands for.
#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct Piece {
    pub text: String,
    pub phrase: Option<usize>,
}

fn is_filler(m: &Morph) -> bool {
    m.surface.chars().all(|c| !c.is_alphanumeric())
}

/// Whether `m` belongs to the word that ends in `last`.
fn sticks(last: &Morph, m: &Morph) -> bool {
    last.pos == "接頭詞"
        || matches!(m.pos.as_str(), "助詞" | "助動詞")
        || m.pos_detail == "接尾"
        || (m.pos == "動詞" && m.pos_detail == "非自立")
        || (m.pos == "動詞" && m.base == "する" && last.pos_detail == "サ変接続")
        || (m.base == "しれる" && last.surface == "かも")
        || (m.pos_detail == "数" && last.pos_detail == "数")
}

fn ranges(morphs: &[Morph]) -> Vec<Range<usize>> {
    let mut out: Vec<Range<usize>> = Vec::new();
    for (i, m) in morphs.iter().enumerate().filter(|(_, m)| !is_filler(m)) {
        match out.last_mut() {
            Some(r) if r.end == i && sticks(&morphs[i - 1], m) => r.end = i + 1,
            _ => out.push(i..i + 1),
        }
    }
    out
}

/// Whether a text says something (a sentence) or only names something (a word
/// or a compound): it ends like a sentence, or particles tie its words together.
pub fn is_sentence(morphs: &[Morph]) -> bool {
    if morphs.iter().any(|m| m.surface.contains(['。', '？', '！', '?', '!', '、'])) {
        return true;
    }
    let ties = |m: &Morph| matches!(m.pos_detail.as_str(), "格助詞" | "係助詞" | "接続助詞" | "終助詞") || m.pos == "助動詞";
    ranges(morphs).len() > 1 && morphs.iter().any(ties)
}

/// Cuts a sentence into phrases. `lookup` gives the dictionary meaning of a
/// word and `kana` the reading of a text.
pub fn phrases(
    morphs: &[Morph],
    lookup: impl Fn(&str, WordClass) -> Option<String>,
    kana: impl Fn(&str) -> Option<String>,
) -> Vec<Phrase> {
    let reading = |s: &str| if has_kanji(s) { kana(s) } else { None };
    ranges(morphs)
        .into_iter()
        .map(|r| {
            let ms = &morphs[r.clone()];
            let surface: String = ms.iter().map(|m| m.surface.as_str()).collect();
            // The main word comes after a prefix (お勧め).
            let prefix = ms.iter().take_while(|m| m.pos == "接頭詞").count().min(ms.len() - 1);
            let head = &ms[prefix];
            let class = word_class(&head.pos, &head.pos_detail);
            let grammar = matches!(class, WordClass::Particle | WordClass::Auxiliary) || is_explaining(ms, 0);
            let suru = ms.get(prefix + 1).is_some_and(|m| m.base == "する" && m.pos == "動詞");
            let conjugates = suru || class == WordClass::Verb || head.pos == "形容詞";

            let with_prefix: String = ms[..prefix].iter().map(|m| m.surface.as_str()).chain([head.base.as_str()]).collect();
            let gloss_of = |w: &str| lookup(w, class).filter(|g| !g.is_empty());
            let (word, gloss) = match gloss_of(&with_prefix) {
                Some(g) => (with_prefix, g),
                None => (head.base.clone(), gloss_of(&head.base).unwrap_or_default()),
            };
            let base = match (grammar, suru) {
                (true, _) => String::new(),
                (_, true) => format!("{word}する"),
                _ => word,
            };
            Phrase {
                start: r.start,
                end: r.end,
                reading: reading(&surface),
                base_reading: reading(&base),
                inflected: !grammar && conjugates && base != surface,
                gloss: if grammar { String::new() } else { gloss },
                notes: notes(ms, if grammar { 0 } else { prefix + 1 + usize::from(suru) }),
                class,
                base,
                surface,
            }
        })
        .collect()
}

/// のです / んです at `i`: it explains, it doesn't name a thing.
fn is_explaining(ms: &[Morph], i: usize) -> bool {
    matches!(ms[i].surface.as_str(), "の" | "ん")
        && ms[i].pos == "名詞"
        && ms.get(i + 1).is_some_and(|m| matches!(m.base.as_str(), "です" | "だ"))
}

/// Explains the endings from `i` on, joining the ones that work together (ている).
fn notes(ms: &[Morph], mut i: usize) -> Vec<Note> {
    let mut out: Vec<Note> = Vec::new();
    while i < ms.len() {
        let bases: Vec<&str> = ms[i..].iter().map(|m| m.base.as_str()).collect();
        let te = ms[i].pos_detail == "接続助詞" && matches!(bases[0], "て" | "で");
        let (len, meaning) = match bases.as_slice() {
            [_, "は", "いける" | "なる", ..] if te => (negated(ms, i + 3) - i, "não pode"),
            [_, "いる" | "る", ..] if te => (2, "está acontecendo ou continua assim"),
            [_, "しまう", ..] if te => (2, "acabou de vez, ou sem querer"),
            [_, "くださる", ..] if te => (2, "pedido: por favor"),
            [_, "みる", ..] if te => (2, "experimentar fazer"),
            [_, "おく", ..] if te => (2, "deixar feito"),
            [_, "ある", ..] if te => (2, "já está feito"),
            [_, "いく" | "行く", ..] if te => (2, "daqui para a frente"),
            [_, "くる" | "来る", ..] if te => (2, "veio vindo até agora"),
            ["ない", "ば", "なる" | "いける", ..] => (negated(ms, i + 3) - i, "tem que"),
            ["かも", "しれる", ..] => (negated(ms, i + 2) - i, "talvez"),
            _ if is_explaining(ms, i) => (2, "explica ou dá contexto"),
            _ => (1, single(ms, i)),
        };
        if !meaning.is_empty() {
            let text = ms[i..i + len].iter().map(|m| m.surface.as_str()).collect();
            out.push(Note { text, meaning: meaning.to_string() });
        }
        i += len;
    }
    out
}

/// End of the negative that closes a set expression (いけ|ませ|ん, しれ|ない).
fn negated(ms: &[Morph], from: usize) -> usize {
    from + ms[from..].iter().take_while(|m| matches!(m.base.as_str(), "ます" | "ない" | "ん" | "ぬ")).count()
}

fn single(ms: &[Morph], i: usize) -> &'static str {
    let m = &ms[i];
    let after_verb = i > 0 && ms[i - 1].pos == "動詞";
    let case = m.pos_detail == "格助詞";
    match (m.pos.as_str(), m.base.as_str()) {
        ("助詞", "は") => "marca o assunto",
        ("助詞", "が") if case => "marca quem faz ou o que é",
        ("助詞", "が" | "けど" | "けれど" | "けれども") => "mas; suaviza a fala",
        ("助詞", "を") => "marca o que recebe a ação",
        ("助詞", "に") => "para, em ou quando",
        ("助詞", "へ") => "em direção a",
        ("助詞", "で") if case => "onde, ou com o quê",
        ("助詞", "て" | "で") => "liga à próxima ação",
        ("助詞", "と") if m.pos_detail == "接続助詞" => "quando; se",
        ("助詞", "と") => "com; e",
        ("助詞", "も") => "também",
        ("助詞", "の") if m.pos_detail == "連体化" => "de (liga duas palavras)",
        ("助詞", "や") => "e (entre outros)",
        ("助詞", "か") => "pergunta",
        ("助詞", "から") if case => "desde; a partir de",
        ("助詞", "から" | "ので") => "porque",
        ("助詞", "のに") => "apesar de",
        ("助詞", "まで") => "até",
        ("助詞", "より") => "do que",
        ("助詞", "だけ") => "só",
        ("助詞", "ば") => "se",
        ("助詞", "ながら") => "enquanto",
        ("助詞", "ね") => "né?",
        ("助詞", "よ") => "dá ênfase",
        ("助動詞", "ます") => "forma educada",
        ("助動詞", "た") => "passado",
        ("助動詞", "だ") if after_verb => "passado",
        ("助動詞", "だ") if m.surface == "な" => "liga ao substantivo",
        ("助動詞", "です" | "だ") => "ser, estar",
        ("助動詞", "ない" | "ん" | "ぬ") => "negação",
        ("助動詞", "たい") => "querer",
        ("助動詞", "う" | "よう") => "vamos; intenção",
        ("助動詞", "らしい") => "parece que",
        ("動詞", "れる" | "られる") => "sofrer a ação, ou conseguir",
        ("動詞", "せる" | "させる") => "fazer ou deixar alguém fazer",
        ("動詞", "すぎる") => "demais",
        ("名詞", "さん") => "tratamento respeitoso",
        _ => "",
    }
}

/// Cuts the translation at the words that stand for each phrase. A match that
/// isn't in the translation, overlaps another or swallows nearly the whole
/// sentence is dropped: no color is better than a wrong one.
pub fn pieces(translation: &str, links: &[Link]) -> Vec<Piece> {
    let whole = translation.chars().filter(|c| c.is_alphanumeric()).count();
    let mut order: Vec<usize> = (0..links.len()).collect();
    // Longer matches first, so "não" can't take a piece of "não me decidi".
    order.sort_by_key(|&i| std::cmp::Reverse(links[i].matched.chars().count()));
    let mut taken: Vec<(Range<usize>, usize)> = Vec::new();
    for i in order {
        let word = links[i].matched.trim_matches(|c: char| !c.is_alphanumeric());
        let size = word.chars().filter(|c| c.is_alphanumeric()).count();
        if size == 0 || (links.len() > 2 && size * 10 > whole * 7) {
            continue;
        }
        let free = find_words(translation, word).find(|r| taken.iter().all(|(t, _)| r.end <= t.start || t.end <= r.start));
        if let Some(r) = free {
            taken.push((r, i));
        }
    }
    taken.sort_by_key(|(r, _)| r.start);
    let mut out = Vec::new();
    let mut at = 0;
    let plain = |from: usize, to: usize, out: &mut Vec<Piece>| {
        if from < to {
            out.push(Piece { text: translation[from..to].into(), phrase: None });
        }
    };
    for (r, i) in taken {
        plain(at, r.start, &mut out);
        out.push(Piece { text: translation[r.clone()].into(), phrase: Some(i) });
        at = r.end;
    }
    plain(at, translation.len(), &mut out);
    out
}

/// Every place where `word` stands as whole words in `text`, ignoring case.
fn find_words<'a>(text: &'a str, word: &'a str) -> impl Iterator<Item = Range<usize>> + 'a {
    text.char_indices().filter_map(move |(start, _)| {
        let mut rest = text[start..].char_indices();
        let mut end = start;
        for w in word.chars() {
            let (at, c) = rest.next()?;
            if !c.to_lowercase().eq(w.to_lowercase()) {
                return None;
            }
            end = start + at + c.len_utf8();
        }
        let joined = |c: Option<char>| c.is_some_and(char::is_alphanumeric);
        let inside = joined(text[..start].chars().next_back()) || joined(text[end..].chars().next());
        (!inside).then_some(start..end)
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn cut(text: &str) -> Vec<Phrase> {
        let a = jp_core::Analyzer::new().unwrap();
        phrases(&a.morphs(text).unwrap(), |w, _| (w == "決まる").then(|| "to be decided".into()), |s| a.to_kana(s).ok())
    }

    fn surfaces(text: &str) -> Vec<String> {
        cut(text).into_iter().map(|p| p.surface).collect()
    }

    fn explained(p: &Phrase) -> Vec<(&str, &str)> {
        p.notes.iter().map(|n| (n.text.as_str(), n.meaning.as_str())).collect()
    }

    #[test]
    fn words_come_whole_as_in_the_sentence() {
        assert_eq!(
            surfaces("客: そうですね、まだ決まっていないのですが…お勧めのパソコンはどれですか?"),
            ["客", "そうですね", "まだ", "決まっていない", "のですが", "お勧めの", "パソコンは", "どれですか"]
        );
        assert_eq!(surfaces("昨日は図書館で勉強していました。"), ["昨日は", "図書館で", "勉強していました"]);
        assert_eq!(surfaces("田中さんは来ないかもしれない。"), ["田中さんは", "来ないかもしれない"]);
        assert_eq!(surfaces("静かな部屋で本を読んでください。"), ["静かな", "部屋で", "本を", "読んでください"]);
        assert_eq!(surfaces("3人の友達と東京へ行きました。"), ["3人の", "友達と", "東京へ", "行きました"]);
        assert!(cut("…。").is_empty() && cut("").is_empty());
    }

    #[test]
    fn sentences_are_told_from_words_by_their_grammar() {
        let a = jp_core::Analyzer::new().unwrap();
        let is = |t: &str| is_sentence(&a.morphs(t).unwrap());
        for t in ["猫が好きです", "平日はカフェでバイトをしています。", "お元気ですか？", "本を読む"] {
            assert!(is(t), "{t}");
        }
        for t in ["全国", "食べます", "朝ご飯", "日本の文化", "懐中電灯", "静かな", ""] {
            assert!(!is(t), "{t}");
        }
    }

    #[test]
    fn a_conjugated_word_says_where_it_comes_from() {
        let p = &cut("まだ決まっていない")[1];
        assert_eq!((p.base.as_str(), p.base_reading.as_deref(), p.inflected), ("決まる", Some("きまる"), true));
        assert_eq!((p.reading.as_deref(), p.gloss.as_str()), (Some("きまっていない"), "to be decided"));
        assert_eq!(p.class, WordClass::Verb);
        assert_eq!((p.start, p.end), (1, 5));
        assert_eq!(cut("勉強していました")[0].base, "勉強する");
        assert!(!cut("パソコンは")[0].inflected);
    }

    #[test]
    fn grammar_alone_has_no_dictionary_word() {
        let p = &cut("決まっていないのですが")[1];
        assert_eq!((p.base.as_str(), p.gloss.as_str()), ("", ""));
        assert_eq!(explained(p), [("のです", "explica ou dá contexto"), ("が", "mas; suaviza a fala")]);
    }

    #[test]
    fn endings_that_work_together_are_explained_together() {
        assert_eq!(explained(&cut("決まっていない")[0]), [("てい", "está acontecendo ou continua assim"), ("ない", "negação")]);
        assert_eq!(explained(&cut("行かなければなりません")[0]), [("なければなりません", "tem que")]);
        assert_eq!(explained(&cut("食べてはいけません")[0]), [("てはいけません", "não pode")]);
        assert_eq!(explained(&cut("来ないかもしれない")[0]), [("ない", "negação"), ("かもしれない", "talvez")]);
        assert_eq!(explained(&cut("本を読んだ")[1]), [("だ", "passado")]);
    }

    fn links(m: &[&str]) -> Vec<Link> {
        m.iter().map(|s| Link { meaning: String::new(), matched: s.to_string() }).collect()
    }

    fn joined(p: &[Piece]) -> String {
        p.iter().map(|p| p.text.as_str()).collect()
    }

    #[test]
    fn the_translation_is_cut_at_the_matched_words() {
        let t = "Cliente: ainda não me decidi. Qual computador?";
        let p = pieces(t, &links(&["cliente", "ainda", "não me decidi", "", "Qual", "computador"]));
        assert_eq!(joined(&p), t);
        let of = |i| p.iter().filter(|x| x.phrase == Some(i)).map(|x| x.text.as_str()).collect::<Vec<_>>();
        assert_eq!((of(0), of(2), of(3)), (vec!["Cliente"], vec!["não me decidi"], vec![]));
    }

    #[test]
    fn a_wrong_match_is_dropped() {
        let t = "Não sei o que é nada.";
        // Not there, only part of a word, and a longer match that already took it.
        let p = pieces(t, &links(&["gato", "na", "Não sei", "não"]));
        assert_eq!(joined(&p), t);
        assert_eq!(p.iter().filter_map(|x| x.phrase).collect::<Vec<_>>(), [2]);
        // One phrase claiming everything says nothing.
        assert_eq!(pieces(t, &links(&["Não sei o que é nada", "", ""])), [Piece { text: t.into(), phrase: None }]);
    }

    #[test]
    fn repeated_words_go_one_to_each_phrase() {
        let p = pieces("casa e casa", &links(&["casa", "casa"]));
        assert_eq!(p.iter().map(|x| x.phrase).collect::<Vec<_>>(), [Some(0), None, Some(1)]);
    }
}
