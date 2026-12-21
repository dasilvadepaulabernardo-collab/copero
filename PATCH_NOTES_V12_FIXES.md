# Correções V12 — revisão

## Mapas individuais
- Resultados de passes, dribles e chutes agora permanecem associados à ação espacial gravada pelo motor.
- Quando uma ação antiga não possui flag de resultado, o mapa completa apenas os resultados ausentes usando os totais oficiais.
- Adicionado teste de regressão com passe errado antes de passes certos e chute para fora antes de gol.

## Retratos
- PNGs também passam pela conversão/redimensionamento para no máximo 512 px no maior lado.
- Cache IndexedDB limitado aos 200 retratos mais recentes e com expurgo por validade.

## Servidor
- Limitador por IP para consulta de retratos, proxy de imagens e geração de lore Gemini.
- Cache em memória de retratos limitado e com expurgo de entradas antigas.
- Proxy segue redirecionamentos manualmente e valida cada destino antes de buscar.
- Proxy aceita somente PNG, JPEG e WebP, limita o tamanho e envia `X-Content-Type-Options: nosniff`.

## Interface e tipagem
- Ordem numérica dos seis atributos na Visão Geral corrigida.
- Acesso opcional a `worldPlayerDevelopment` protegido na migração da carreira.

## Validação
- Sintaxe TypeScript/TSX dos arquivos alterados verificada.
- `npm test`, `npm run lint` e `npm run build` não foram executados nesta sessão porque o ZIP não inclui `node_modules` e não foi feita instalação de dependências.

## Elencos e retratos — Valencia x Athletic Bilbao
- Causa encontrada: os dois clubes não tinham jogadores reais no banco `worldFootball.ts`; a escalação era completada por atletas fictícios (`generated-reserve`), para os quais a interface intencionalmente não busca retrato. Nicolas Jackson só aparecia quando estava presente por transferência como jogador real.
- Cadastrados 26 jogadores do Valencia CF e 30 do Athletic Club, com nomes, posições, idades e níveis internos de jogo baseados nos elencos 2026/27 publicados pelos clubes. Os níveis gerais são estimativas internas do jogo.
- Com esses elencos, os titulares dos dois times passam a ser jogadores reais, habilitando a busca normal de retratos sem tentar associar fotos reais a nomes fictícios.
- Teste de regressão: Valencia x Athletic Bilbao gera 11 titulares por equipe e nenhum titular é placeholder gerado.
- Fonte Valencia: https://www.valenciacf.com/plantilla-primer-equipo
- Fonte Athletic Club: https://www.athletic-club.eus/en/teams/athletic-club/2026-27/squad/
- Validação desta revisão: 223 testes passaram. Build e lint não foram executados porque o ZIP não contém `node_modules` e o ambiente não tem as dependências do projeto instaladas.
