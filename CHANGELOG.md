# Changelog

As notas de cada versão saem daqui para a página de releases do GitHub
(a seção `## [x.y.z]` que bate com a tag `vx.y.z`).

## [Não lançado]

## [0.5.2]

- **Editar o card na revisão**: o lápis no alto da tela (ou a tecla E) abre o card para corrigir a frase, a tradução ou a nota, nos decks do app e nos do Anki. Ao salvar, a revisão continua no mesmo card, já com o texto novo.
- **O deck inteiro a partir da edição**: **Ver todos os cards do deck** abre a lista para procurar e editar qualquer outro card, e voltar traz você para a revisão.
- **Mais frases com uma palavra**: clique (ou toque) numa palavra da frase para ver o que ela significa e abrir outras frases com ela. Cada uma entra no deck que você está estudando com um toque, sem copiar nem digitar. Antes da resposta, o significado fica escondido até você pedir.
- **Selecionar o texto do card com o mouse** não vira mais o card, e o trecho selecionado também serve para procurar frases. Vale para os cards do Anki criados fora do app.
- **Esc fecha as janelas dos cards do deck**, sem jogar fora o que foi digitado.

## [0.5.1]

- **Corrigido: a atualização no Windows podia parar em "Falha ao fechar Japonês App"**. O instalador tentava fechar o app enquanto ele ainda estava saindo e desistia na hora. Agora ele espera o app sair, insiste e, se mesmo assim não der, deixa tentar de novo.

## [0.5.0]

- **Instalador novo no Windows**: uma janela com a cara do app e um botão só. Enquanto instala, mostra uma palavra em japonês com a tradução, e o app abre no final. Sempre em português, também nas atualizações.

## [0.4.10]

- **Botão Anterior na revisão** (ou a tecla Z): volta ao card que você acabou de responder, já com a resposta aberta, para trocar por exemplo de Bom para Difícil. A resposta antiga é desfeita. Nos decks do app e no Anki do PC dá para voltar vários cards; no AnkiDroid, só o último.
- **Som em qualquer card do Anki**: um ícone no canto do card toca o áudio dele ou, se não tiver, fala o japonês com a voz do app.
- **Zoom**: Ctrl + roda do mouse, Ctrl + e Ctrl − (Ctrl 0 volta a 100%), ou os botões no canto da janela. No celular, em Ajustes › Aparência.
- **Sincronizar sem aviso no AnkiDroid**: toque quando quiser. O ícone gira e, se o AnkiDroid ainda não aceitar, o app espera e pede sozinho. A lista de decks se atualiza quando a sincronização termina.
- **O app abre direto no seu estilo**, sem aparecer escuro primeiro e trocar depois.
- **Celular deitado e com notch**: nada fica atrás do recorte da câmera nem por cima do texto.

## [0.4.9]

- **Corrigido: "O card mudou no Anki; essa resposta não foi contada"**. Quando um card que você estava aprendendo vencia enquanto outro estava na tela, o app descartava a sua resposta. Agora ela é gravada, e o app confere se o AnkiDroid gravou mesmo.
- **Lista de decks nova**: o total de hoje com o botão **Estudar**, os decks com cards em destaque e os que estão em dia embaixo.
- **Cards do deck**: nos três pontinhos do deck, veja todos os cards, busque, filtre (só frases, só palavras, criados neste app), adicione, edite, mova para outro deck com o progresso ou apague. Funciona nos decks deste app e nos do Anki/AnkiDroid.
- **Fim de deck com o próximo**: ao terminar um deck, o app mostra qual é o próximo e você escolhe continuar ou parar.
- **Tela de estudo limpa**: só o deck, o card e as respostas. O card ocupa a tela, com a frase no centro, e no celular o menu de baixo some durante a revisão.
- **Quanto falta**: uma barra e "Faltam 9 de 20", com novos, aprendendo e revisão, também nos decks do Anki/AnkiDroid.
- **Botão de furigana na revisão** (ou a tecla F): desliga a leitura em todos os cards, na pergunta e na resposta, até você ligar de novo.
- **Respostas longas do Anki agora rolam** no celular. O "áudio automático" foi para Ajustes › Voz.
- **Aba Texto com a tradução ligada às palavras**: cada frase mostra a tradução completa logo embaixo, com as mesmas cores do japonês. Toque numa palavra (ou passe o mouse) para ver o par dela na outra língua.
- **Palavras inteiras nos Detalhes**: 決まっていない aparece como está na frase, com o que significa ali, de onde vem (決まる), o que cada terminação faz e o significado do dicionário em inglês. A tradução fica guardada: abrir o mesmo texto de novo não chama a IA outra vez.
- **Usar uma IA que você já baixou**: em Ajustes › IA, escolha um arquivo .gguf do aparelho. No PC dá para usar de onde está ou copiar para o app; no celular ele é copiado.
- **Leitura de 行って**: agora sai como いって (ir) quando não é おこなって (fazer).

## [0.4.8]

- **Capa nos decks**: toque no ícone do deck (a letra) para escolher uma foto, neste app e nos decks do Anki/AnkiDroid. A capa fica guardada pelo número do deck, então continua mesmo se você renomear o deck, e entra no backup dos decks.

## [0.4.7]

- **Sincronizar sem bloqueio de 2 minutos**: o app não mostra mais erro ao sincronizar com o AnkiDroid. Se o AnkiDroid ainda estiver no intervalo dele de 2 minutos, o app pede de novo sozinho na hora certa.
- **Barra do deck organizada**: **Decks** e **Adicionar** agora são botões de verdade, com o nome do deck centralizado entre eles.
- **Configurações com cara de menu**: o menu virou um cartão com a seção aberta destacada (no celular, uma lista com setas), o **Avançado** virou um painel que abre e fecha, e tocar em qualquer parte de um modelo de IA o escolhe.
- **Destaque ao passar o mouse** (PC) no menu lateral, no menu de Configurações, nos modelos, nas vozes e nos decks; no celular, um efeito ao tocar.
- **Anki no PC: menos falso "não está aberto"**: quando o Anki está ocupado (sincronizando, abrindo ou com uma janela aberta), o app agora diz que ele não respondeu a tempo, em vez de dizer que está fechado. A lista de decks se atualiza depois de **Sincronizar** e quando você volta para o app com o aviso na tela.

## [0.4.6]

- **Tradução no verso ao adicionar cards**: na janela **Adicionar**, as frases sem tradução agora levam o significado das palavras pelo dicionário (em inglês) ou, se você escolher, uma tradução feita pela IA. Se a IA não traduzir, fica o dicionário. A escolha fica salva.

## [0.4.5]

- **Deck abre ao tocar na linha toda**: na lista de decks (neste app e no Anki), tocar em qualquer parte da linha abre o estudo, não só no nome. A engrenagem continua abrindo as opções.

## [0.4.4]

- **Adicionar cards dentro do deck**: ao abrir um deck para estudar (neste app ou no Anki/AnkiDroid), o botão **Adicionar** recebe frases (uma por linha) e, se quiser, a tradução; a furigana e o vocabulário saem sozinhos.
- O aviso depois de **Sincronizar** no AnkiDroid explica o "esperar 2 minutos": o AnkiDroid conta 2 minutos desde a última sincronização, inclusive a automática que ele faz ao abrir.

## [0.4.3]

- **Frente do card só com a frase**: a palavra pequena embaixo saiu do card, no app e no Anki/AnkiDroid. Os cards já enviados também mudam: o modelo "Japones App" é atualizado no próximo envio.
- **Card inteiro tocável**: no estudo, tocar em qualquer parte do card mostra a resposta, não só no texto.
- **Teclado no PC**: espaço mostra a resposta e, com ela aberta, marca **Bom**. Agora funciona também com cards do Anki, porque clicar no card não tira mais o foco do app.
- **Aba Texto**: no celular, a frase usa a largura toda, e **Detalhes** e **+** ficam na linha de baixo.

## [0.4.2]

- **Botão voltar do Android**: agora volta para a tela anterior em vez de fechar o app. Ele fecha uma coisa de cada vez (um passo da janela Enviar, a janela aberta, a seleção, o estudo, a seção dos Ajustes, os resultados da busca) e volta para a aba Frases. No fim, pergunta **Sair do Japonês App?** antes de fechar.
- **Tela inicial com furigana**: a palavra do dia, o título 今日の言葉 e as palavras das listas mostram a leitura sobre os kanji.
- **Título 今日の言葉 tocável**: abre os detalhes, com a tradução e a estrutura (cada palavra com leitura e significado), e os botões **Mais frases assim** e **Enviar** (para o app, Anki/AnkiDroid, .apkg ou PDF).
- A palavra do dia mostra **Ver frases com esta palavra**, para ficar claro que dá para tocar nela.

## [0.4.1]

- **Ícone novo**: um あ claro sobre vermelho, no lugar do ícone padrão do Tauri. No Android é um ícone adaptável, que segue o formato do seu celular.

## [0.4.0]

- **Nova janela “Enviar”** nas frases selecionadas: primeiro o destino (**Neste app**, **Anki**/**AnkiDroid**, arquivo **.apkg** ou **PDF**), depois o deck, mostrado em cartões, com **Novo deck** para criar outro. Depois de enviar ao Anki, dá para tocar em **Sincronizar com o AnkiWeb**.
- **Aba Texto**: cada linha tem um **+** (como nas Frases) e uma barra com **Enviar** para mandar só as escolhidas. O botão **Enviar frases** abre uma lista com todas as linhas marcadas, para desmarcar as que não quiser. A palavra do card é a primeira palavra de conteúdo da linha (não uma partícula), e a tradução vai junto se você já tiver usado **Traduzir com IA**.
- **No Android, enviar direto ao AnkiDroid** (antes só dava para salvar o `.apkg`): o app cria o tipo de nota “Japones App” e o deck se faltarem, não repete uma frase que já está lá e leva o áudio junto, se você ligar **Incluir áudio**.
- **Atualização**: no celular, depois de permitir que o app instale atualizações, ao voltar ao app a instalação continua sozinha (antes era preciso tocar em Atualizar de novo). O app também procura versão nova quando volta para a frente, a cada 6 horas, e não só ao abrir. A instalação sempre pede a sua confirmação.
- **Celular deitado**: o menu lateral e o título não ficam mais embaixo da barra de status e do notch.
- Textos corrigidos: o aviso de voz agora aponta para Configurações › Voz, e a seção Anki explica que no celular as frases vão direto para o AnkiDroid.

## [0.3.0]

Primeira versão com APK para Android. A partir desta, o app avisa quando há versão nova e se atualiza com um toque; para chegar nela, instale à mão uma última vez.

- **O app avisa quando há versão nova** e atualiza com um toque (também em Configurações › Sobre). No PC a atualização é assinada e conferida antes de instalar; no celular o app baixa o APK, confere e abre o instalador do Android, que pede a sua confirmação. Vale a partir desta versão: para chegar nela, instale à mão uma última vez.
- **Estilos de visual**: na primeira vez, o app pergunta qual você prefere (Clássico, Violeta, Washi, Sakura ou Colorido), e dá para trocar em Configurações › Aparência. Os quatro novos mudam as cores, a tela inicial, os decks e os cards.
- **Android**: o relógio e os ícones da barra de status continuam legíveis quando o app está escuro e o celular claro (ou o contrário).
- **Estudar os decks do Anki dentro do app**: na aba Estudar, escolha **No Anki**. A ordem, os limites do dia e os intervalos são os do Anki, que grava as respostas e sincroniza com o AnkiWeb. No PC, precisa do Anki aberto com o add-on AnkiConnect; no Android, do AnkiDroid instalado. No celular o áudio é gerado pela voz do app, e a sincronização é pedida ao AnkiDroid, que não informa o resultado.
- **Enviar ao Anki** agora adiciona várias frases da mesma palavra (antes o Anki as tratava como duplicadas e recusava o envio).
- **Primeiros passos perguntam como usar a IA**: baixar a IA local, usar o OpenRouter ou o Claude com a sua chave, ou “Agora não”. No PC a IA local vem sugerida; no celular nada vem marcado e a instalação espera a resposta. Dá para mudar depois em Configurações › IA.
- A barra de frases selecionadas tem um **X** para fechar e some depois de **Adicionar ao deck**.
- A escolha do deck virou uma lista com todos os decks e um campo para criar outro (a anterior desenhava por cima dos botões no celular).
- Botões ocupados mostram um indicador girando, e **Traduzir com IA** avisa “Traduzindo…”.
- **Android**: o texto não passa mais por baixo da barra de status ao rolar a tela.
- Tamanhos abaixo de 1 GB aparecem em MB (antes, “0,0 GB”).
- **Android**: o app respeita a barra de status, o notch e a barra de gestos (as janelas e a busca não ficam mais por baixo deles), e as opções de Configurações › IA cabem na tela do celular.

## [0.2.0]

Interface nova (v2). Esta versão sai só para Windows; o Android continua em preparação.

- **Visual novo** com tema claro e escuro (ou o do sistema), ícones de linha e navegação lateral no PC / barra inferior no celular. Um indicador mostra se falta configurar algo e leva à seção certa.
- **Configurações em seções** (Aparência, IA, Frases e dicionário, Voz, Anki, Backup e Sobre), salvas automaticamente.
- **Aba Frases**: busca em uma linha, dicionário resumido com `+N` sentidos, cartões com **cores por classe de palavra** e **Detalhes** com o vocabulário da frase (forma de dicionário, leitura e significado). **Copiar** gera texto simples, sem colchetes.
- **Traduzir com IA** os significados do vocabulário para o idioma das traduções, com cache no aparelho.
- **Cores personalizáveis**: clique numa bolinha da legenda (ou em Aparência) para trocar a cor, com 8 sugestões, cor livre e **Restaurar padrão**; claro e escuro guardam cores separadas.
- **Barra de seleção** no rodapé: deck, **Exportar ▾** (Anki, `.apkg`, PDF) e **Adicionar ao deck**.
- **Anki**: **Testar conexão** e mensagens claras ("O Anki não está aberto", "Falta o add-on AnkiConnect") com o passo a passo e a opção de salvar `.apkg`.
- **Primeiros passos**: **Instalar o recomendado** (frases, dicionário, voz e o modelo de IA certo para a memória do aparelho) com uma barra só, pausar e continuar; ou **Usar o Claude** com teste da chave. Quando falta algo (IA, voz, frases), abre uma **configuração rápida** daquele item.
- **Instalador do Windows** agora leva o runtime do Visual C++: o app abre em um Windows que não tem o Redistributable.
- **Downloads** continuam sozinhos quando a conexão cai; se ela não voltar, uma mensagem clara explica que o que já baixou está salvo.
- **Estudar** e **Texto** com as cores por classe e a fonte do japonês; botões de resposta nas cores de estado.

## [0.1.0]

Primeira versão, para Windows (instalador `.exe`) e Android (`.apk`).

- **Frases de exemplo** para qualquer palavra: frases reais do Tatoeba (acha todas as conjugações) e frases geradas por IA local (Gemma 4, offline) ou pelo Claude (online, opcional).
- **Furigana** automática, com PDF das frases ou de um texto livre (fonte Noto Serif JP embutida).
- **Áudio** com vozes VOICEVOX embutidas, offline, com o crédito de cada voz nos cards.
- **Estudo dentro do app**: decks com revisão espaçada FSRS, limites diários, atalhos de teclado e layout de celular.
- **Anki**: envio pelo AnkiConnect (PC), exportação `.apkg` com progresso e histórico de revisões, e importação de `.apkg`.
- **Backup** dos decks num arquivo, para levar o estudo entre PC e celular.
- **Primeiros passos** guiados, mostrando o tamanho de cada download.
- Dicionário JMdict com significados e tipo do verbo.
