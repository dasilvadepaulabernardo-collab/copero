# Corrigir os três retratos do Sunderland

Este patch configura fontes exatas para Dan Ballard, Archie Lightfoot e Jenson Jones. Ele não substitui arquivos do elenco, não altera atributos ou saves e não toca nos retratos já armazenados.

## Aplicar

1. Extraia o ZIP na raiz de `copero-git`, mesclando a pasta `scripts` e mantendo os arquivos existentes.
2. No CMD, dentro da pasta `copero-git`, execute:

```cmd
python scripts\apply-sunderland-portrait-fallbacks.py
```

3. Faça as verificações:

```cmd
npm run lint
npm test
npm run build
```

4. Se todas terminarem corretamente, publique:

```cmd
git add src/server/api.ts scripts/apply-sunderland-portrait-fallbacks.py PORTRAITS-SUNDERLAND-SOURCES.md LEIA-ME-FOTOS-SUNDERLAND.md
git commit -m "Corrige retratos de tres jogadores do Sunderland"
git push origin main
```

O Render deve iniciar o deploy automaticamente. Depois que estiver `Live`, atualize o Copero com `Ctrl + F5`. O primeiro carregamento baixa a imagem pela API e salva no cache local do navegador; nas próximas partidas, a foto deve aparecer mais rápido.

## Segurança da alteração

O script só altera `src/server/api.ts`, usando os nomes normalizados exatos. As URLs são de `upload.wikimedia.org`, domínio já permitido pelo validador atual de imagens do Copero. Se o bloco já existir, o script não duplica a alteração.
