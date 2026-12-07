# Estudo pelo AnkiDroid (fase 2) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** no celular, revisar os decks do AnkiDroid dentro do Japonês App, em **Estudar › No Anki**.

**Architecture:** um plugin Kotlin fino repassa consultas ao AnkiDroid; toda a regra fica em Rust (`anki::droid`), testável no PC com uma ponte falsa. `AnkiDroid` e `AnkiConnect` implementam o mesmo trait `Reviewer`, então o motor e a tela do PC são reaproveitados.

**Tech Stack:** Rust, Tauri 2.12 (plugin móvel), Kotlin, JavaScript sem framework.

**Spec:** `docs/superpowers/specs/2026-12-07-estudo-anki-design.md` (seção "Fase 2").

## Global Constraints

- Não incluir a biblioteca `api` do AnkiDroid (LGPL) nem código dele (GPL): só nomes de colunas e URIs. Dependências novas só com licença permissiva.
- Permissão `com.ichi2.anki.permission.READ_WRITE_DATABASE`; pacote `com.ichi2.anki`; base `content://com.ichi2.anki.flashcards/`.
- O app nunca vê a senha do AnkiWeb, não grava no `study.db` no modo Anki e não enfileira respostas.
- Nenhum acesso a "todos os arquivos".
- Intervalo mínimo entre pedidos de sincronização: 120 s.
- O modo "No Anki" do PC continua igual. Textos em pt-BR.
- Testes: `cargo test -q --workspace` e `node --test "client/js/*.test.js"`.

## Review Focus

1. Card respondido no AnkiDroid enquanto está na tela do app: não conta de novo (teste na Task 2).
2. AnkiDroid desinstalado ou desativado no meio da sessão: mensagem clara, nada contado (Task 2).
3. Permissão retirada nas configurações do Android: volta o botão de permitir (Task 2).
4. AnkiDroid instalado mas nunca aberto: pedir para abri-lo uma vez (Task 5).
5. APK de release (R8) mantém o plugin, que é carregado por reflexão (Task 5).

---

### Task 1: Trait `Reviewer`

**Files:**
- Modify: `server/crates/anki/src/review.rs`, `server/crates/engine/src/lib.rs`, `server/app/src/lib.rs`

**Interfaces:**
- Produces: em `anki::review`:

```rust
pub trait Reviewer {
    async fn review_decks(&self) -> Result<Vec<DeckStats>>;
    async fn start_review(&self, deck: &str) -> Result<()>;
    async fn current_card(&self) -> Result<Option<CurrentCard>>;
    async fn answer(&self, card_id: i64, ease: u8) -> Result<Answered>;
    async fn media(&self, filename: &str) -> Result<Option<Vec<u8>>>;
    async fn sync(&self) -> Result<()>;
}
```

- Produces: `impl Reviewer for AnkiConnect` (os métodos atuais passam para o impl); `Engine::anki_client()` público; cada `Engine::anki_{decks,review_start,review_current,review_answer,media,sync}` recebe `&impl Reviewer` como primeiro argumento.

- [ ] **Step 1:** mover os seis métodos para o trait e ajustar o motor e os comandos (no PC, passam `&engine.anki_client()`). É refatoração: os testes atuais são a rede.
- [ ] **Step 2:** `cargo test -q --workspace` — Expected: 91 passando, sem avisos novos.
- [ ] **Step 3:** commit `refactor(anki): trait Reviewer para o PC e o Android`.

### Task 2: `anki::droid`

**Files:**
- Create: `server/crates/anki/src/droid.rs`
- Modify: `server/crates/anki/src/lib.rs`, `server/crates/anki/Cargo.toml` (`tokio`, feature `sync`), `server/crates/engine/src/lib.rs` (`error_text`)

**Interfaces:**
- Consumes: `Reviewer`, `DeckStats`, `CurrentCard`, `Answered`.
- Produces:

```rust
pub trait Bridge {
    /// `Err` is the plugin's reject message ("permission" when access is denied).
    async fn call(&self, command: &str, args: Value) -> std::result::Result<Value, String>;
}
pub struct AnkiDroid<B: Bridge> { /* bridge, state: tokio::sync::Mutex */ }
impl<B: Bridge> AnkiDroid<B> {
    pub fn new(bridge: B) -> Self;
    pub async fn request_permission(&self) -> Result<bool>;
}
impl<B: Bridge> Reviewer for AnkiDroid<B>;
```

- `Error::DroidMissing`, `Error::DroidPermission`, `Error::SyncTooSoon`; `error_text` os traduz para `anki:droid_missing`, `anki:droid_permission`, `anki:sync_wait`.

Comandos da ponte (os valores das linhas chegam como texto):

| command | args | resposta |
|---|---|---|
| `status` | `{}` | `{installed, granted}` |
| `requestPermission` | `{}` | `{granted}` |
| `query` | `{path, selection, args}` | `{rows: [{coluna: texto}] \| null}` (`null` = AnkiDroid ausente) |
| `answer` | `{noteId, ord, ease, tookMs}` | `{updated}` |
| `sync` | `{}` | `{}` |

Regras:
- Decks: path `decks`; `deck_count` é `"[aprendendo,revisar,novos]"`; `total` = 0; ordenar por nome.
- Card: path `schedule`, selection `limit=?, deckID=?`, args `["1", id]`; depois `notes/{nid}`, `models/{mid}`, `notes/{nid}/cards/{ord}`. Zero linhas em `schedule` = fim do deck.
- Campos: `flds` e `field_names` separados por `\u{1f}`.
- `card_id = note_id * 1000 + ord` (cabe nos inteiros exatos do JavaScript).
- Botões `1..=button_count`; `next_reviews` é o texto JSON de `next_review_times`.
- `answer`: consulta `schedule` de novo; se o card da vez for outro ou nenhum, `Answered::CardChanged` sem gravar. `tookMs` = tempo desde que o card foi entregue. `updated == 0` é `Error::Connect`.
- `sync`: menos de 120 s desde o último pedido é `Error::SyncTooSoon`, sem chamar a ponte.
- `media`: `Ok(None)` (a tela então gera o áudio da frase).

- [ ] **Step 1: testes que falham**, com uma ponte falsa (fila de respostas por comando e registro das chamadas). Dados reais do teste: deck `Japonês::Amostra`, id `1796684614005`, contagem `[1,0,1]`; nota `1796684560700`, ord 0, intervalos `["\u{2068}1\u{2069}m","\u{2068}6\u{2069}m","\u{2068}10\u{2069}m","\u{2068}4\u{2069}d"]`, modelo `Japones App` com campos `Word|Sentence|Furigana|Translation|Note|Audio`.

```rust
// decks_read_ankidroid_counts
assert_eq!((d.name.as_str(), d.new, d.learn, d.review, d.total), ("Japonês::Amostra", 1, 1, 0, 0));
// current_card_joins_note_model_and_faces
assert_eq!(card.card_id, 1796684560700000);
assert_eq!(card.model_name, "Japones App");
assert_eq!(card.fields["Sentence"], "何を食べたい？");
assert_eq!(card.buttons, vec![1, 2, 3, 4]);
// a_finished_deck_has_no_card
assert!(d.current_card().await?.is_none());
// answer_records_the_card_on_turn
assert!(matches!(d.answer(1796684560700000, 3).await?, Answered::Counted));
assert_eq!(calls("answer")[0]["noteId"], 1796684560700_i64);
// answer_skips_a_card_that_left_the_turn
assert!(matches!(d.answer(1796684560700000, 3).await?, Answered::CardChanged));
assert!(calls("answer").is_empty());
// missing_app_and_revoked_permission_are_named
assert!(matches!(d.review_decks().await, Err(Error::DroidMissing)));     // status {installed:false}
assert!(matches!(d.current_card().await, Err(Error::DroidMissing)));     // rows: null
assert!(matches!(d.answer(1, 3).await, Err(Error::DroidPermission)));    // query rejeita "permission"
// a_second_sync_within_two_minutes_waits
assert!(d.sync().await.is_ok());
assert!(matches!(d.sync().await, Err(Error::SyncTooSoon)));
assert_eq!(calls("sync").len(), 1);
```

- [ ] **Step 2:** `cargo test -q -p anki droid` — Expected: FAIL (módulo não existe).
- [ ] **Step 3:** implementar.
- [ ] **Step 4:** `cargo test -q --workspace` — Expected: tudo passando.
- [ ] **Step 5:** commit `feat(anki): revisão pelo AnkiDroid`.

### Task 3: Plugin Kotlin e comandos

**Files:**
- Create: `server/app/gen/android/app/src/main/java/com/japonesapp/desktop/AnkiDroidPlugin.kt`, `server/app/src/ankidroid.rs` (só `target_os = "android"`)
- Modify: `server/app/src/lib.rs`, `server/app/gen/android/app/src/main/AndroidManifest.xml`

**Interfaces:**
- Consumes: `anki::droid::{Bridge, AnkiDroid}`.
- Produces: `ankidroid::init()` (plugin Tauri `ankidroid`, `register_android_plugin("com.japonesapp.desktop", "AnkiDroidPlugin")`, deixa `AnkiDroid<PluginBridge>` no estado); `PluginBridge` usa `run_mobile_plugin_async`; comando `anki_permission() -> bool` (no PC, sempre `true`).

- [ ] **Step 1:** `AnkiDroidPlugin` com `@TauriPlugin(permissions = [Permission(strings = [...], alias = "anki")])`, argumentos em classes `@InvokeArg` e os cinco comandos da Task 2. `requestPermission` usa `requestPermissionForAlias` + `@PermissionCallback`. `query` roda fora da thread principal, devolve `rows: null` para cursor nulo e rejeita com `"permission"` em `SecurityException`. `sync` abre `Intent("com.ichi2.anki.DO_SYNC").setPackage("com.ichi2.anki")`.
- [ ] **Step 2:** manifesto: `<uses-permission android:name="com.ichi2.anki.permission.READ_WRITE_DATABASE"/>` e `<queries><package android:name="com.ichi2.anki"/></queries>`.
- [ ] **Step 3:** comandos `anki_*` escolhem o backend por `cfg`: no Android, `&AnkiDroid` do estado.
- [ ] **Step 4:** `cargo test -q --workspace` e `scripts/build-apk.sh x86_64 debug` — Expected: testes passando e APK gerado.
- [ ] **Step 5:** commit `feat(android): ponte com o AnkiDroid`.

### Task 4: Tela no celular

**Files:**
- Modify: `client/js/anki-view.js`, `client/js/anki-view.test.js`, `client/js/anki.js`, `client/js/anki.test.js`, `client/js/estudar-anki.js`, `client/index.html`

**Interfaces:**
- Consumes: comando `anki_permission`; erros `anki:droid_missing`, `anki:droid_permission`, `anki:sync_wait`.
- Produces: `initialMode(stored) -> 'anki' | 'local'`; `texts(android) -> { hint, syncing, synced }`.

- [ ] **Step 1: testes que falham**

```js
assert.equal(initialMode('anki'), 'anki');
assert.equal(initialMode(null), 'local');
assert.match(texts(true).synced, /Pedi ao AnkiDroid/);
assert.doesNotMatch(texts(true).synced, /^Sincronizado/);
assert.equal(texts(false).synced, 'Sincronizado com o AnkiWeb.');
assert.match(texts(true).hint, /AnkiDroid/);
assert.match(ankiMessage('anki:droid_missing').text, /Instale o AnkiDroid e abra-o uma vez/);
assert.match(ankiMessage('anki:droid_permission').text, /permissão/);
assert.match(ankiMessage('anki:sync_wait').text, /2 minutos/);
```

- [ ] **Step 2:** `node --test "client/js/*.test.js"` — Expected: FAIL nos testes novos.
- [ ] **Step 3:** implementar. O seletor de modo aparece no Android (tirar o que o esconde). Com `anki:droid_permission`, a lista mostra o botão **Permitir acesso ao AnkiDroid**, que chama `anki_permission` e recarrega. Os `help` das mensagens do AnkiDroid ficam desligados (a ajuda atual é do add-on do PC).
- [ ] **Step 4:** `node --test "client/js/*.test.js"` — Expected: tudo passando.
- [ ] **Step 5:** commit `feat(ui): estudar pelo AnkiDroid`.

### Task 5: Emulador, release e documentação

**Files:**
- Modify: `README.md`, `CHANGELOG.md` ("Não lançado")

- [ ] **Step 1:** no AVD `teste`, com o APK x86_64 e o AnkiDroid 2.25.3 já instalado, conferir: botão de permissão; decks e contagens iguais aos do AnkiDroid; revisar até o fim e ver o mesmo total no histórico dele; toque duplo grava uma vez; responder no AnkiDroid no meio da sessão não conta duas vezes; nota "Basic" no quadro; áudio gerado (e a mensagem quando a voz não está instalada); sair pede a sincronização; nada saindo dos campos nem sob o notch.
- [ ] **Step 2:** `adb shell pm clear com.ichi2.anki` (AnkiDroid nunca aberto) — Expected: o app pede para abri-lo uma vez, sem travar. Se o erro vier diferente, mapeá-lo para `Error::DroidMissing` com teste.
- [ ] **Step 3:** `adb shell pm disable-user com.ichi2.anki` — Expected: mensagem para instalar o AnkiDroid. Depois, `pm enable`.
- [ ] **Step 4:** `scripts/build-apk.sh x86_64 release`, assinar com uma chave descartável (`apksigner`), instalar e repetir listar e responder — Expected: igual ao debug (o plugin sobreviveu ao R8).
- [ ] **Step 5:** conferir o PC de novo com o Anki no perfil `teste` (listar, responder).
- [ ] **Step 6:** README e CHANGELOG; commit `docs: estudo pelo AnkiDroid`.

Não coberto: sincronização com uma conta real do AnkiWeb e celular físico — ficam para o dono.
