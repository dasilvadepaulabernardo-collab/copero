# Pacote local de retratos do Copero

O diretório `public/assets/players/` contém um PNG com o identificador de cada jogador real cadastrado em `REAL_WORLD_PLAYERS_2026_27`.

- Atualmente são **302 jogadores cadastrados**, distribuídos por 55 clubes nas ligas e competições representadas no banco de dados.
- Os PNGs iniciais são **avatares provisórios com as cores do clube**, não fotografias reais. Eles garantem que nenhum desses jogadores fique sem imagem enquanto o pacote de fotos reais é preenchido.
- Jogadores de academia/reserva gerados proceduralmente não têm uma identidade real e, portanto, não recebem fotografia de uma pessoa existente.

## Preencher o diretório com fotos reais

1. Instale as dependências do jogo (`npm install`).
2. Instale Pillow: `python -m pip install -r requirements-portraits.txt`.
3. Inicie o servidor do Copero: `npm run dev`.
4. Em outro terminal, na pasta do projeto, execute: `python scripts/download-player-portraits.py`.

O script percorre os 302 jogadores, usa os provedores já configurados em `/api/player-portrait`, baixa a imagem pelo proxy seguro do próprio servidor e converte para PNG de até 512 px. O intervalo padrão respeita o limite de requisições do servidor. Fotos encontradas substituem os avatares provisórios; quando o provedor não encontra uma imagem inequívoca, o avatar fica no lugar.

Opções úteis:

- `python scripts/download-player-portraits.py --limit 10` testa os primeiros 10 jogadores.
- `python scripts/download-player-portraits.py --base-url https://SEU-SERVIDOR` usa uma instância já publicada.
- `python scripts/download-player-portraits.py --force` tenta atualizar também as fotos já baixadas.

Ao terminar, execute `npm run build` e publique novamente. O módulo `src/game/playerPortraitAssets.ts` é atualizado automaticamente para que os retratos reais sejam carregados localmente, sem uma nova busca em tempo real.

As imagens permanecem sujeitas aos termos e direitos dos provedores de origem. O pacote não declara que as fotografias de terceiros são livres de direitos.
