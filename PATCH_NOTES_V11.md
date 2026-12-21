# Copero v11 — correções de finalizações e retratos

## Finalizações e mapas
- O motor registra a origem do chute usando a última posição simulada do atleta, não a posição atual da bola do cenário.
- Gols registrados no pós-jogo usam a posição de origem do finalizador; o marcador deixa de ser colocado diretamente sobre a linha do gol.
- Mapas de partidas já salvas normalizam finalizações antigas que ficaram no círculo central para uma zona ofensiva plausível, respeitando lado e inversão de campo no intervalo.
- O mapa usa a linha estatística detalhada como fonte canônica para o número de chutes. O campo-resumo legado `entry.shots` não cria marcadores fantasmas.

## Fotografias
- A fila de retratos agora permite até cinco buscas em paralelo, sem ultrapassar o limite de consultas por minuto.
- Os retratos da escalação usam carregamento eager para que todos os jogadores visíveis iniciem a busca na mesma abertura.
- A chave de cache local foi atualizada para invalidar resultados do carregador anterior.
- O sistema continua exigindo correspondência exata da identidade do jogador; quando não encontra uma foto confiável, mantém as iniciais em vez de mostrar uma pessoa errada.

## Validação
- 219 testes automatizados aprovados, sem falhas.
- 65 arquivos TypeScript/TSX passaram pela verificação sintática.
- O build completo do Vite não foi executado porque a instalação de dependências não concluiu no ambiente de trabalho.

## V12 — mapas orientados e retratos PNG locais

- Todos os mapas individuais usam perspectiva ofensiva estável: o gol do próprio time fica à esquerda e o gol adversário à direita, independentemente de mando ou troca de lado no intervalo.
- Coordenadas de origem e destino dos passes, dribles, ações defensivas e posições de calor são transformadas com o lado e minuto registrados em cada ação.
- Finalizações continuam limitadas a uma zona ofensiva coerente com a posição do atleta; mapas antigos que registraram coordenadas físicas de lados opostos deixam de parecer invertidos após o intervalo.
- Fotografias encontradas são baixadas pelo proxy do próprio Copero, convertidas para PNG de até 512 px e persistidas no IndexedDB do navegador. Depois do primeiro carregamento bem-sucedido, o retrato pode ser reutilizado entre partidas e recarregamentos sem nova consulta externa.
- A busca de retratos mantém correspondência exata para SofaScore, TheSportsDB e ESPN; foi acrescentado fallback de página exata da Wikipédia apenas quando a descrição identifica a pessoa como futebolista. O ESPN usa somente o campo de headshot, não imagens editoriais genéricas.
- Quando não existe retrato confiável ou há ambiguidade de identidade, o Copero mantém as iniciais em vez de exibir uma pessoa errada.
