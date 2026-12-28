# Editor de revisão · Vídeo 2 · O Professor Dissidente

Página estática (sem instalação). Você e o Rodrigo assistem ao vídeo, marcam o que alterar e respondem as dúvidas da Isa.

## Jeito rápido (sem planilha)

1. Ponha `video.mp4` na mesma pasta de `index.html` (ou mude `VIDEO_URL` em `config.js` para um link do vídeo).
2. Abra `index.html` (ou publique a pasta no GitHub Pages).
3. As marcações ficam no navegador de cada pessoa. Para juntar o que cada um fez: **Exportar JSON**, mandar o arquivo, e o outro usa **Importar JSON**. **Copiar resumo** gera um texto para colar no chat com a Isa.

Obs.: o GitHub Pages aceita arquivos até 100 MB. O vídeo de 125 MB não sobe junto; use um link público do vídeo em `VIDEO_URL`.

## Jeito compartilhado (planilha Google, os dois veem tudo ao vivo)

1. Entre em sheets.google.com e crie uma planilha em branco (nome livre, por exemplo "Revisão Vídeo 2").
2. Menu **Extensões > Apps Script**. Apague o código que aparece e cole todo o conteúdo de `apps-script.gs`. Salve.
3. Clique em **Implantar > Nova implantação**. Em "Selecionar tipo", escolha **App da Web**.
   - Executar como: **Eu**
   - Quem pode acessar: **Qualquer pessoa**
4. Clique em **Implantar**, autorize o acesso quando o Google pedir e copie a **URL do app da Web** (termina em `/exec`).
5. Abra `config.js` e cole a URL: `SHEET_URL: 'https://script.google.com/macros/s/.../exec'`.
6. Publique a pasta de novo. O indicador no topo mostra "Sincronizando", "Salvo e sincronizado" ou "Offline". A página sincroniza ao abrir e a cada 20 segundos.

A aba `marcacoes` é criada sozinha na primeira vez. Se mudar o código do script depois, use **Implantar > Gerenciar implantações > Editar > Nova versão**.

## Como usar

- Espaço toca ou pausa. Setas voltam ou avançam 5 s. **J** e **L** voltam ou avançam 10 s. **M** marca o instante atual.
- Clique na linha do tempo para pular. Clique num pino para ir ao ponto e abrir o item.
- Pinos redondos têm a cor do estado. Os losangos rosa são as dúvidas da Isa.
- Clique num item da lista para ver a conversa, responder, mudar o estado, editar ou apagar.
- Ao responder uma dúvida da Isa, o estado muda para "Respondido".
- Dúvidas marcadas "sem tempo definido" aparecem na lista, mas não têm pino.

## Arquivos

`index.html`, `style.css`, `app.js`, `lib.js` (lógica), `config.js` (vídeo e planilha), `duvidas.json` (dúvidas da Isa), `apps-script.gs`, `teste-lib.js` (teste opcional: `node teste-lib.js`).
