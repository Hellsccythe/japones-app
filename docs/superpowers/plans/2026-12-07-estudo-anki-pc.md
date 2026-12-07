# Estudo pelo Anki (fase PC) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Revisar os decks do Anki dentro do app no PC, com as respostas gravadas no Anki e sincronizadas por ele.

**Architecture:** O crate `anki` ganha um módulo `review` que controla a tela de revisão do Anki pelo AnkiConnect (v6). O `engine` transforma o card atual em algo que a tela desenha. A aba Estudar ganha o modo "No Anki", separado do estudo local.

**Tech Stack:** Rust (reqwest, serde_json, tokio nos testes), Tauri 2, HTML/CSS/JS sem bundler, `node --test`.

**Spec:** `docs/superpowers/specs/2026-12-07-estudo-anki-design.md`

## Global Constraints

- Só dependências com licença permissiva; nenhuma dependência nova é necessária.
- O app nunca fala com o AnkiWeb nem vê a senha: só com o AnkiConnect na URL de `Settings::anki_connect_url`.
- AnkiConnect API `"version": 6`.
- No modo Anki, nada é gravado no `study.db` e nada fica em fila para depois.
- O estudo local não muda de comportamento.
- No Android o modo Anki não aparece nesta fase (classe `desktop-only`).
- Textos da interface em português do Brasil.
- Testes manuais só num perfil separado do Anki.
- Build no Git Bash: `export LIBCLANG_PATH=/e/dev/cmake-venv/Lib/site-packages/clang/native PATH=/e/dev/cmake-venv/Scripts:$PATH`.

## Review Focus

1. Tecla ou botão de resposta apertado duas vezes depressa: o card é respondido uma vez só (Task 4).
2. Nota editada no Anki, com `<br>`, `<b>` ou `&nbsp;` nos campos: aparece como texto limpo (Task 3).
3. Add-on antigo que responde erro "Gui review is not currently active" em vez de `null`: é fim de sessão, não erro (Task 2).
4. Anki parado numa janela de diálogo: a chamada desiste em 10 s com mensagem, sem travar a tela (Task 2).
5. AnkiConnect protegido por `apiKey`: mensagem que diz o que fazer (Task 4).

## File Structure

| Arquivo | Responsabilidade |
|---|---|
| `server/crates/anki/src/review.rs` (novo) | Ações de revisão e sincronização do AnkiConnect |
| `server/crates/anki/src/connect.rs` | Ganha tempo limite em `call` e `pub(crate)` |
| `server/crates/engine/src/anki_study.rs` (novo) | Card do Anki → o que a tela desenha |
| `server/app/src/lib.rs` | Comandos Tauri |
| `client/js/anki-view.js` (novo) | Regras puras: modo, botões, teclas, documento do `iframe` |
| `client/js/estudar-anki.js` (novo) | Lista de decks e sessão no modo Anki |
| `client/index.html`, `client/style.css`, `client/js/main.js`, `client/js/estudar.js`, `client/js/anki.js` | Escolha do modo e mensagens |

---

### Task 1: Conferir as respostas reais do AnkiConnect

A documentação não traz exemplos de resposta. Antes de escrever os parsers, gravar as respostas do Anki instalado.

**Files:**
- Create: `server/crates/anki/tests/fixtures/current_card.json`, `deck_stats.json`, `deck_names_and_ids.json`, `multi_answer.json`

**Interfaces:**
- Produces: os JSONs usados pelos testes das Tasks 2 e 3.

- [ ] **Step 1: Pedir ao dono** para criar no Anki um perfil "Teste" (Arquivo › Trocar perfil › Adicionar), instalar o add-on `2055492159`, reiniciar e deixar o perfil "Teste" aberto, sem login no AnkiWeb.
- [ ] **Step 2: Criar dados de teste** pelo próprio app (`export_anki_connect` / "Enviar ao Anki") com 3 frases no deck `Teste::日本`, mais 1 nota do tipo "Basic" criada à mão.
- [ ] **Step 3: Gravar as respostas** com `curl -s http://127.0.0.1:8765 -d '<json>'` para `deckNamesAndIds`, `getDeckStats`, `guiDeckReview` + `guiCurrentCard`, e `multi` (`guiShowAnswer`, `guiAnswerCard` com `ease` 3, cada ação com `"version": 6`).
Expected: `guiCurrentCard` com `cardId`, `modelName`, `fields.<Nome>.value`, `buttons`, `nextReviews`, `question`, `answer`, `css`; `multi` com um `{"result": true, "error": null}` por ação.
- [ ] **Step 4:** Também gravar a resposta de `guiCurrentCard` fora da revisão (tela inicial do Anki).
Expected: `result: null` ou `error` com "review is not currently active".
- [ ] **Step 5: Commit** `test: respostas reais do AnkiConnect para a revisão`

Se algum nome de campo for diferente do esperado, vale a resposta real: ajustar as Tasks 2 e 3 e anotar. Se o add-on não puder ser instalado agora, seguir com os nomes acima e fazer este passo antes da Task 5.

### Task 2: Cliente de revisão no crate `anki`

**Files:**
- Create: `server/crates/anki/src/review.rs`
- Modify: `server/crates/anki/src/connect.rs` (campo `timeout`, `call` vira `pub(crate)`), `server/crates/anki/src/lib.rs` (`pub mod review;` e reexports)

**Interfaces:**
- Produces:

```rust
pub struct DeckStats { pub name: String, pub new: u32, pub learn: u32, pub review: u32, pub total: u32 } // Serialize
pub struct CurrentCard {
    pub card_id: i64, pub model_name: String, pub fields: std::collections::HashMap<String, String>,
    pub buttons: Vec<u8>, pub next_reviews: Vec<String>,
    pub question: String, pub answer: String, pub css: String,
}
pub enum Answered { Counted, CardChanged }
impl AnkiConnect {
    pub async fn review_decks(&self) -> Result<Vec<DeckStats>>;      // nome completo (por id), ordenado
    pub async fn start_review(&self, deck: &str) -> Result<()>;      // guiDeckReview; false -> Error::Connect
    pub async fn current_card(&self) -> Result<Option<CurrentCard>>; // guiCurrentCard + guiStartCardTimer
    pub async fn answer(&self, card_id: i64, ease: u8) -> Result<Answered>;
    pub async fn media(&self, filename: &str) -> Result<Option<Vec<u8>>>; // retrieveMediaFile; false -> None
    pub async fn sync(&self) -> Result<()>;                          // sem tempo limite
}
```

Tempo limite de 10 s em `call` (campo `timeout` de `AnkiConnect`, alterável nos testes); `sync` sem limite.

- [ ] **Step 1: Escrever os testes** em `review.rs`, com um AnkiConnect falso `async fn fake(reply: impl Fn(&Value) -> Value + Send + 'static) -> (AnkiConnect, Arc<Mutex<Vec<Value>>>)`, que lê o pedido inteiro (pelo `Content-Length`), guarda-o e responde `reply(&pedido)`.

| Teste | Preparação | Assertivas |
|---|---|---|
| `decks_use_full_names` | `getDeckStats` devolve `name: "日本"` para o id de `Teste::日本` | `review_decks()[0].name == "Teste::日本"`, contadores iguais aos do fixture |
| `current_card_reads_fields_and_buttons` | fixture `current_card.json` | `fields["Sentence"]`, `buttons == [1,2,3,4]`, `next_reviews.len() == 4`; houve `guiStartCardTimer` |
| `no_card_when_result_is_null` | `{"result":null,"error":null}` | `Ok(None)` |
| `no_card_when_review_not_active` | `{"result":null,"error":"Gui review is not currently active."}` | `Ok(None)` |
| `answer_shows_then_answers` | card atual com id 42 | `Answered::Counted`; o `multi` tem `guiShowAnswer` e depois `guiAnswerCard` com `ease: 3` |
| `answer_skips_when_card_changed` | card atual id 43, `answer(42, 3)` | `Answered::CardChanged` e nenhum `multi` enviado |
| `answer_rejected_is_an_error` | `guiAnswerCard` devolve `false` | `Err(Error::Connect(_))` |
| `hung_anki_times_out` | servidor aceita e não responde, `timeout` de 200 ms | `Err(Error::NotRunning)` |
| `sync_error_is_reported` | `{"result":null,"error":"sync: auth not configured"}` | `Err(Error::Connect(m))` com `m` contendo "auth" |

- [ ] **Step 2:** `cargo test -p anki review` — Expected: FAIL de compilação (módulo e métodos não existem).
- [ ] **Step 3:** Implementar conforme as assinaturas.
- [ ] **Step 4:** `cargo test -p anki` — Expected: PASS.
- [ ] **Step 5: Commit** `feat(anki): revisão e sincronização pelo AnkiConnect`

### Task 3: Card para a tela e comandos Tauri

**Files:**
- Create: `server/crates/engine/src/anki_study.rs`
- Modify: `server/crates/engine/src/lib.rs`, `server/app/src/lib.rs`

**Interfaces:**
- Consumes: Task 2.
- Produces:

```rust
pub struct AnkiButton { pub ease: u8, pub label: String }
#[derive(Serialize)] #[serde(tag = "kind", rename_all = "lowercase")]
pub enum AnkiContent {
    Ours { word: String, sentence: String, translation: String, note: String,
           tokens: Vec<Token>, furigana_html: String, audio_file: Option<String> },
    Other { question: String, answer: String, css: String },
}
pub struct AnkiCardView { pub card_id: i64, pub buttons: Vec<AnkiButton>, #[serde(flatten)] pub content: AnkiContent }
pub struct AnkiAnswer { pub counted: bool, pub next: Option<AnkiCardView> }

pub fn view_of(analyzer: &Analyzer, card: anki::review::CurrentCard) -> anyhow::Result<AnkiCardView>;
fn plain_text(html: &str) -> String;
fn sound_file(field: &str) -> Option<String>;

impl Engine {
    pub async fn anki_decks(&self) -> Result<Vec<anki::review::DeckStats>>;
    pub async fn anki_review_start(&self, deck: &str) -> Result<Option<AnkiCardView>>;
    pub async fn anki_review_current(&self) -> Result<Option<AnkiCardView>>;
    pub async fn anki_review_answer(&self, card_id: i64, ease: u8) -> Result<AnkiAnswer>;
    pub async fn anki_media(&self, filename: &str) -> Result<Option<Vec<u8>>>;
    pub async fn anki_sync(&self) -> Result<()>;
}
```

Comandos Tauri com os mesmos nomes dos métodos; `anki_media` devolve `Option<String>` em base64; erros por `engine::error_text`.

`Ours` quando `model_name == anki::MODEL_NAME` e há o campo `Sentence`; senão `Other`.

- [ ] **Step 1: Testes** em `anki_study.rs`:

```rust
#[test]
fn plain_text_cleans_edited_fields() {
    assert_eq!(plain_text("<b>食べる</b>&nbsp;&amp;<br>飲む<div></div>"), "食べる & 飲む");
}
#[test]
fn sound_file_reads_the_tag() {
    assert_eq!(sound_file(r#"[sound:japones_app_1.wav]<div class="credit">x</div>"#).as_deref(), Some("japones_app_1.wav"));
    assert_eq!(sound_file("sem áudio"), None);
}
```

Mais `our_note_type_gets_tokens` (card com `modelName` "Japones App" → `Ours`, `tokens` não vazio, `buttons[0] == {ease:1, label: next_reviews[0]}`) e `other_note_types_keep_ankis_html` (`modelName` "Basic" → `Other` com `question` e `answer` iguais aos recebidos).

- [ ] **Step 2:** `cargo test -p engine anki_study` — Expected: FAIL de compilação.
- [ ] **Step 3:** Implementar; registrar os 6 comandos em `generate_handler!`.
- [ ] **Step 4:** `cargo test --workspace` — Expected: PASS.
- [ ] **Step 5: Commit** `feat(engine): cards do Anki para a tela de estudo`

### Task 4: Regras da tela (JS puro)

**Files:**
- Create: `client/js/anki-view.js`, `client/js/anki-view.test.js`
- Modify: `client/js/anki.js`, `client/js/anki.test.js`

**Interfaces:**
- Produces:
  - `initialMode(stored: string|null, android: boolean): 'local'|'anki'`
  - `rateButtons(buttons: {ease,label}[]): {ease, name, label, cls}[]`
  - `easeForKey(key: string, buttons): number|null`
  - `frameDoc(css: string, html: string): string`
  - `oneAtATime(fn): (...args) => Promise` — ignora chamadas enquanto a anterior não termina

- [ ] **Step 1: Testes**

```js
test('mode is remembered, and the phone stays local', () => {
  assert.equal(initialMode(null, false), 'local');
  assert.equal(initialMode('anki', false), 'anki');
  assert.equal(initialMode('anki', true), 'local');
});
test('button names follow how many Anki offers', () => {
  const b = (n) => rateButtons(Array.from({ length: n }, (_, i) => ({ ease: i + 1, label: 'x' }))).map((r) => r.name);
  assert.deepEqual(b(2), ['Errei', 'Bom']);
  assert.deepEqual(b(3), ['Errei', 'Bom', 'Fácil']);
  assert.deepEqual(b(4), ['Errei', 'Difícil', 'Bom', 'Fácil']);
});
test('space answers "Bom" and digits only what is offered', () => {
  const two = [{ ease: 1 }, { ease: 2 }], four = [1, 2, 3, 4].map((ease) => ({ ease }));
  assert.equal(easeForKey(' ', two), 2);
  assert.equal(easeForKey('Enter', four), 3);
  assert.equal(easeForKey('4', two), null);
  assert.equal(easeForKey('x', four), null);
});
test('the frame blocks scripts and remote loads and drops sound tags', () => {
  const doc = frameDoc('.card{}', 'oi [sound:a.mp3][anki:play:q:0]<script>alert(1)</script>');
  assert.match(doc, /Content-Security-Policy[^>]*default-src 'none'/);
  assert.doesNotMatch(doc, /\[sound:|\[anki:play/);
});
test('a double press answers once', async () => {
  let calls = 0, release;
  const f = oneAtATime(() => { calls++; return new Promise((r) => (release = r)); });
  const first = f(); f();
  release(); await first;
  assert.equal(calls, 1);
});
```

E em `anki.test.js`: `ankiMessage('AnkiConnect: valid api key must be provided')` devolve texto com "apiKey" e `help: true`.

O `iframe` usa `sandbox=""` (Task 5), que é o que impede o script; o CSP do `frameDoc` impede cargas externas.

- [ ] **Step 2:** `node --test "client/js/*.test.js"` — Expected: FAIL (módulo não existe).
- [ ] **Step 3:** Implementar. Mensagem da chave: "O AnkiConnect pede uma chave (apiKey). Apague o valor de apiKey nas opções do add-on e reinicie o Anki."
- [ ] **Step 4:** `node --test "client/js/*.test.js"` — Expected: PASS.
- [ ] **Step 5: Commit** `feat(ui): regras da revisão pelo Anki`

### Task 5: Modo "No Anki" na aba Estudar

**Files:**
- Create: `client/js/estudar-anki.js`
- Modify: `client/index.html` (seção `tab-estudar`), `client/style.css`, `client/js/main.js`, `client/js/estudar.js` (exportar `leaveStudy`), `README.md`, `CHANGELOG.md`

**Interfaces:**
- Consumes: comandos da Task 3, funções da Task 4, `tokensHtml`, `ankiMessage`, `play`, `stopAudio`.
- Produces: `init()` e `showMode()`.

- [ ] **Step 1: Marcação.** `#studyMode` (`.seg desktop-only`, botões `data-v="local"` "Neste app" e `data-v="anki"` "No Anki"); `#localStudy` envolvendo `#deckView` e `#studyView`; `#ankiStudy` com `#ankiDecks` (tabela com Novos/Aprendendo/Revisão, botão `#ankiSync` "Sincronizar", dica: "Para levar um deck deste app ao Anki, use Exportar .apkg e importe no Anki.") e `#ankiSession` (mesmas classes da sessão local, ids próprios; `<iframe id="ankiFrame" sandbox="">` para `kind: "other"`).
- [ ] **Step 2: Sessão** em `estudar-anki.js`:
  - escolher deck → `anki_review_start`; `null` → "Parabéns! Você terminou este deck por hoje.";
  - resposta via `oneAtATime` → `anki_review_answer`; `counted: false` → aviso "O card mudou no Anki; essa resposta não foi contada." e mostra `next`;
  - erro na resposta → "A última resposta pode não ter sido contada." + `ankiMessage`, volta à lista;
  - áudio: `audio_file` por `anki_media` (data URL); sem arquivo, `play(sentence)`;
  - sair com ao menos uma resposta contada → `anki_sync`; erro do sync mostra a mensagem e "As revisões já estão salvas no Anki.";
  - `#ankiSync` → `anki_sync`, avisando para olhar a janela do Anki se ela pedir sincronização completa;
  - teclas: as mesmas do estudo local, só com a sessão Anki aberta e a aba Estudar ativa.
- [ ] **Step 3: Modo.** Guardado em `localStorage.studyMode` (com try/catch); trocar de modo sai da sessão aberta do outro.
- [ ] **Step 4:** `node --test "client/js/*.test.js"` e `cargo test --workspace` — Expected: PASS.
- [ ] **Step 5: README e CHANGELOG** (seção "Não lançado"): estudar os decks do Anki pelo app no PC, com sincronização pelo Anki.
- [ ] **Step 6: Commit** `feat: estudar os decks do Anki dentro do app`

### Task 6: Verificação no app com o Anki real (perfil "Teste")

- [ ] **Step 1:** Rodar o app com `JAPONES_APP_DATA` numa pasta limpa.
- [ ] **Step 2:** Revisar o deck `Teste::日本` inteiro. Expected: contadores e ordem iguais aos do Anki; cada resposta em "Estatísticas" do Anki.
- [ ] **Step 3:** Conferir a nota "Basic" no `iframe`, o áudio, e o Anki fechado no meio da sessão. Expected: mensagem clara, volta à lista.
- [ ] **Step 4:** Conferir que o estudo "Neste app" continua igual, no tema claro e no escuro, sem texto saindo dos campos.
- [ ] **Step 5:** Sincronização com o AnkiWeb (critério 3 da spec): pedir ao dono para fazer login no Anki e confirmar; o agente não digita a senha. Sem isso, registrar como não verificado.
