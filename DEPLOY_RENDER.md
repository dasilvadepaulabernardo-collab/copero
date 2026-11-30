# Publicar o Copero no navegador (Render)

Este projeto precisa de um serviço Node/Express (não publique apenas `dist` como site estático). O arquivo `render.yaml` já configura o serviço.

## 1. Coloque o projeto em um repositório GitHub

1. Entre no GitHub e crie um repositório chamado `copero`.
2. Envie **o conteúdo desta pasta** para a raiz do repositório (não envie a pasta `copero_deploy_ready` como uma subpasta).
3. Não envie `.env.local`, chaves de API ou outros segredos. O `.gitignore` do projeto já ignora arquivos `.env*`, mantendo `.env.example` como modelo.

## 2. Criar o site no Render

1. Entre no painel do Render: https://dashboard.render.com/ .
2. Escolha **New + → Blueprint** e conecte o repositório `copero`.
3. O Render detectará `render.yaml`. Confirme a criação do serviço `copero-browser` no plano Free.
4. Aguarde o deploy terminar. Quando o estado ficar **Live**, abra a URL `https://...onrender.com` mostrada no painel e compartilhe-a com seu amigo.

Se preferir criar como Web Service manualmente, use:

- Runtime: `Node`
- Build Command: `npm install --include=dev && npm run build`
- Start Command: `npm start`
- Health Check Path: `/api/health`
- Plan: `Free`

## 3. Gemini é opcional

O jogo funciona sem chave Gemini. A chave só é necessária para a geração opcional da origem narrativa inicial. Se decidir habilitá-la, configure `GEMINI_API_KEY` em **Environment** no painel do Render. Nunca coloque a chave no código, no GitHub ou em variáveis `VITE_*`.

## 4. O que avisar ao amigo

- Na primeira visita, o serviço gratuito pode levar cerca de um minuto para acordar após ficar 15 minutos sem acessos.
- O progresso da carreira é salvo no navegador do próprio jogador. Seu amigo terá um save separado do seu.
- Se o navegador apagar os dados locais do site, o save local também poderá ser perdido. Para o teste, evite limpar os dados do site.

## 5. Atualizar o site depois

Depois de publicar, envie novas alterações para a mesma branch do GitHub conectada ao Render. O Render fará um novo deploy automaticamente.
