# Correções do pacote Copero V12

Este ZIP é um PATCH para aplicar sobre a pasta `copero-git` que já contém o projeto V12 e os retratos locais. Ele contém somente seis arquivos de código corrigidos; não apaga nem substitui a pasta `public/assets/players`, o `manifest.json`, `src/game/playerPortraitAssets.ts` ou os demais arquivos já existentes.

## Como aplicar no Windows

1. Extraia o conteúdo deste ZIP diretamente em `C:\Users\Lenovo\Downloads\copero-git`.
2. Quando o Windows perguntar, escolha substituir os arquivos existentes.
3. Abra o CMD e execute:

```cmd
cd /d C:\Users\Lenovo\Downloads\copero-git
npm run lint
npm test
npm run build
```

Deixe `npm test` terminar por completo; não pressione Ctrl+C. Se os três comandos terminarem corretamente, confira as alterações:

```cmd
git status --short
```

Se ainda existir um arquivo vazio chamado `python` na raiz (ele apareceu como arquivo de 0 bytes na cópia anterior), remova-o para não adicioná-lo ao repositório:

```cmd
if exist python del python
```

Depois prepare e envie a versão V12 completa. A pasta de retratos já foi enviada no commit anterior; `git add -A` inclui as demais alterações do projeto e respeita o `.gitignore` para `node_modules`, `dist` e arquivos secretos:

```cmd
git add -A
git status
git commit -m "Publica código completo do Copero V12"
git push origin main
```

O Render está configurado para publicar automaticamente commits enviados à branch `main`.

## O que foi corrigido

- `PlayerPerformancePanel.tsx`: removidas referências a estatísticas de corrida, heatmap e eventos detalhados que não são armazenadas no modelo atual. O painel passa a exibir somente métricas que o motor realmente registra, sem inventar valores.
- `PlayerProfileModal.tsx`: removida uma ramificação `stats` que não fazia parte do tipo de abas permitido.
- Testes: completado o objeto de goleiro exigido, incluída a posição nos candidatos de seleção e tratados nomes de cenário opcionais.
- `src/server/api.ts`: removido um parâmetro `thinkingLevel: 'MEDIUM'` incompatível com a tipagem do SDK Gemini presente no projeto; a chamada continua usando as outras configurações válidas.

## Validação realizada

- Os arquivos TypeScript de `src/game` (incluindo os testes) passaram por verificação TypeScript independente.
- Os 223 testes de `src/game/*.test.ts` passaram: 223 aprovados, 0 falhas e 0 cancelamentos.
- `PlayerPerformancePanel.tsx` passou por verificação de tipos isolada, usando declarações mínimas para React e Lucide.
- Os seis arquivos alterados passaram por verificação de sintaxe TypeScript.

A instalação das dependências completas e o `npm run lint`/build integral não puderam ser repetidos neste ambiente porque o acesso ao registro npm falhou por DNS. Por isso, rode os três comandos de validação acima no seu `copero-git`, onde as dependências já estão instaladas, antes de fazer o push.
