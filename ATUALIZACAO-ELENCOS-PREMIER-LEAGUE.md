# Atualização de elencos da Premier League 2026/27

Este patch atualiza os 20 elencos usando os nomes e as posições publicados nas páginas oficiais de cada clube pela Premier League (temporada 2026/27, consulta em 21/12/2026).

## O que muda
- Cadastra os jogadores oficiais do Sunderland e dos outros 19 clubes da liga.
- Corrige a alocação por clube segundo a lista oficial (ex.: jogadores que mudaram de clube).
- Mantém IDs, idade, Overall interno e nacionalidade já existentes para jogadores que o Copero já conhecia.
- Para atletas novos, usa idade neutra 24 e Overall interno estimado a partir da força do clube. Esses dois valores são parâmetros de jogo, não dados oficiais.
- Não inventa nacionalidade quando não havia um dado no cadastro anterior; o campo fica vazio até ser conferido.
- Desativa os reservas fictícios gerados automaticamente apenas para a Premier League. Os demais campeonatos mantêm o sistema anterior.

## Aplicação
Extraia o ZIP por cima da pasta `copero-git`, substituindo os arquivos. O patch contém somente `src/game/worldFootball.ts`, `src/game/premierLeagueSquads2026_27.ts`, `src/game/worldFootball.test.ts` e este documento. Não apaga seus retratos locais nem a pasta `.git`.

Na pasta do projeto, atualize primeiro o manifesto de retratos para que todos os nomes do elenco atualizado tenham um PNG local (foto existente ou placeholder neutro), sem apagar as fotos já baixadas:

```cmd
python scripts\sync-premier-league-portrait-manifest.py
```

Depois, execute as verificações:

```cmd
npm run lint
npm test
npm run build
```

Depois de tudo passar:

```cmd
git add src/game/worldFootball.ts src/game/premierLeagueSquads2026_27.ts src/game/worldFootball.test.ts scripts/sync-premier-league-portrait-manifest.py src/game/playerPortraitAssets.ts public/assets/players ATUALIZACAO-ELENCOS-PREMIER-LEAGUE.md
git commit -m "Atualiza elencos reais da Premier League 2026/27"
git push origin main
```

Depois da publicação, para tentar baixar fotos reais dos novos jogadores, ligue o servidor local com `npm run dev` em outro CMD e execute `python -u scripts\download-player-portraits.py`. As fotos reais existentes são preservadas; placeholders só são substituídos quando uma imagem válida é encontrada.

O Render está configurado para publicar automaticamente após o push.

## Fontes oficiais
- Premier League, Sunderland: https://www.premierleague.com/en/clubs/56/sunderland/squad
- Premier League, Manchester City: https://www.premierleague.com/en/clubs/43/manchester-city/squad
- As demais páginas oficiais seguem o padrão `https://www.premierleague.com/en/clubs/<club-id>/<club-slug>/squad`.
