# Estudar os decks do Anki dentro do app e sincronizar com o AnkiWeb

Data: 2026-12-07 · Status: desenho aprovado no chat, aguardando revisão da spec

## Objetivo

Revisar dentro do Japonês App, no PC e no celular, e ver o progresso no AnkiWeb.

O AnkiWeb [não aceita clientes de terceiros](https://ankiweb.net/account/terms), então o app não fala
com ele. Quem sincroniza é o aplicativo oficial de cada aparelho: o **Anki** no PC e o **AnkiDroid**
no celular. O app lê deles os cards do dia e devolve cada resposta.

```
Japonês App ──resposta──► Anki / AnkiDroid ──sincronização deles──► AnkiWeb
```

Fora do escopo: login no AnkiWeb pelo app, protocolo de sincronização do Anki, guardar respostas
para enviar depois e converter automaticamente os decks locais.

## Decisões

| Tema | Decisão |
|---|---|
| Quem agenda | O Anki. No modo Anki o app não usa o FSRS próprio nem grava no `study.db`. |
| Estudo local | Continua como hoje, para quem não usa o Anki. |
| Onde aparece | Aba **Estudar** ganha a escolha **Neste app** / **No Anki**, lembrada no aparelho. |
| Senha do AnkiWeb | Digitada só no Anki e no AnkiDroid. O app nunca a vê. |
| Sem Anki disponível | Aviso claro e nenhuma resposta contada. Nada fica em fila. |
| Entrega | Fase 1: PC. Fase 2: Android, com plano próprio. |

## Fase 1: PC (AnkiConnect)

O app controla a tela de revisão do próprio Anki, para seguir a mesma ordem, os mesmos limites
diários e os mesmos intervalos. Buscar cards com `findCards` e responder com `answerCards` foi
descartado, porque ignora a fila e os limites do Anki.

| Passo | Ação do AnkiConnect (API v6, a que o app já usa) |
|---|---|
| Lista de decks e contadores | `deckNames`, `getDeckStats` |
| Começar | `guiDeckReview` |
| Card atual | `guiCurrentCard` (campos, botões e intervalos); `null` = acabou |
| Medir o tempo | `guiStartCardTimer` |
| Responder | `multi`: `guiShowAnswer`, `guiAnswerCard`, `guiCurrentCard` |
| Áudio | `retrieveMediaFile` |
| Sincronizar | `sync` |

A janela do Anki fica na tela de revisão enquanto se estuda pelo app.

**Como o card é mostrado**

- Notas do tipo "Japones App": mesmo visual do estudo local (cores por classe, furigana, tradução,
  observação, áudio).
- Outros tipos de nota: a frente e o verso que o Anki gera, num `iframe` isolado **sem JavaScript**,
  porque decks baixados da internet podem trazer código. Imagens e sons desses cards podem não
  aparecer.

**Botões**: os que o Anki oferecer para o card (2 a 4), com o intervalo que ele informa.

**Sincronização**: ao sair de uma sessão com pelo menos uma resposta, e num botão **Sincronizar**.
Se o Anki pedir sincronização completa, ele mesmo pergunta a direção; o app avisa para olhar a
janela do Anki.

**Erros**

| Situação | O que o app faz |
|---|---|
| Anki fechado, sem add-on ou antigo | Reaproveita as mensagens atuais do AnkiConnect. |
| Anki fechado no meio da sessão | Avisa que a última resposta não foi contada e volta à lista. |
| Alguém respondeu direto no Anki | Antes de responder, confere se o card atual é o mesmo; se não, mostra o novo sem contar. |
| Falha ao sincronizar (sem login, sem internet) | Mostra o erro; as respostas já estão salvas no Anki. |

**Onde fica no código**

- `server/crates/anki/src/connect.rs`: ações de revisão e sincronização.
- `server/crates/engine`: monta o card para a tela, usando a análise que o app já faz.
- `server/app/src/lib.rs`: comandos novos.
- `client/js/estudar.js` e um módulo novo `estudar-anki.js`: a escolha do modo e a sessão.

**Decks que já existem no app**: levar para o Anki continua sendo manual, por **Exportar .apkg**,
que já inclui o progresso. A tela do modo Anki explica isso.

## Fase 2: Android (AnkiDroid)

Mesma tela, trocando o AnkiConnect por uma ponte em Kotlin com a
[interface do AnkiDroid](https://github.com/ankidroid/Anki-Android/blob/main/api/src/main/java/com/ichi2/anki/FlashCardsContract.kt):

- permissão `com.ichi2.anki.permission.READ_WRITE_DATABASE`, pedida por um botão na primeira vez;
- cards agendados e respostas por `ReviewInfo` (`note_id`, `ord`, `answer_ease`, `time_taken`);
- sincronização pelo pedido `com.ichi2.anki.DO_SYNC`.

**Confirmado no emulador (AnkiDroid 2.25.3, 2026-12-07)**: leitura de decks e cards, resposta
gravada no histórico e o pedido de sincronização recebido. O que muda em relação ao PC:

| Limite do AnkiDroid | O que o app faz |
|---|---|
| A interface não lê arquivos de áudio. | Gera o áudio da frase com a voz do próprio app (decidido pelo dono). Outros tipos de nota ficam sem áudio. |
| Aceita duas respostas para o mesmo card. | Confere o card da vez antes de responder e envia uma resposta por vez. |
| O pedido de sincronização não devolve resultado. | Diz que pediu a sincronização, sem afirmar que sincronizou. |
| Recusa outro pedido em menos de 2 minutos. | Avisa para esperar. |

**Fica para depois**: enviar frases direto ao AnkiDroid. Até lá, **Exportar .apkg** e importar no
AnkiDroid, o que foi testado no emulador.

## Licenças

O AnkiConnect e o AnkiDroid não são incluídos no app: são instalados pelo usuário e conversam por
HTTP local ou pela interface do Android. A biblioteca `api` do AnkiDroid (LGPL) não é usada. O
arquivo que descreve a interface tem licença própria permissiva.

## Testes

- Automáticos: um AnkiConnect falso (como nos testes atuais) para fila vazia, 2 a 4 botões, card
  trocado antes da resposta, Anki fechado no meio e erro de sincronização; testes de JS para a
  escolha do modo e o desenho dos botões.
- Manuais: num **perfil separado do Anki**, para não gravar revisões de teste na coleção real. O
  add-on AnkiConnect (`2055492159`) precisa estar instalado.

## Critérios de sucesso

1. Com o Anki aberto, revisar um deck inteiro pelo app e ver as mesmas revisões no histórico do Anki.
2. Os contadores e a ordem batem com os do Anki.
3. Depois de **Sincronizar**, as revisões aparecem no AnkiWeb.
4. Sem o Anki, o estudo local funciona exatamente como hoje.
