# Soccer Career Sim

Simulador de carreira de futebol com partidas interativas, geração procedural de lances em tempo real e narrativa de carreira assistida por IA.

## Requisitos

- Node.js 20 ou superior
- Uma chave Gemini é opcional para jogar; ela só é necessária para gerar a lore com IA.

## Instalação e execução

1. Instale as dependências: `npm install`.
2. (Opcional) Copie `.env.example` para `.env.local` e configure `GEMINI_API_KEY` para gerar a origem inicial do jogador por Gemini.
3. Inicie o jogo: `npm run dev`.
4. Para produção: `npm run build` e depois `npm start`.

Sem chave Gemini, o jogo continua funcionando: partidas, lances, decisões, dados, resultados, evolução e capítulos de carreira são processados localmente. Apenas a origem narrativa inicial pode vir do Gemini; se a API estiver indisponível, o jogo cria uma origem local.

## Partidas e decisões em tempo real

Os lances são criados localmente enquanto a partida acontece. Nenhuma chamada externa é necessária para gerar uma situação ou apresentar as decisões.

O jogo considera:

- minuto, placar, diferença de gols e contexto de mata-mata;
- posse, território da bola e Match Momentum (pressão exclusiva de um lado por vez);
- zona do campo e transição entre defesa, meio e ataque;
- posição do jogador, atributos e energia/fadiga;
- força relativa dos clubes e comportamento tático do adversário;
- gols, defesas, cartões e acontecimentos recentes;
- decisões escolhidas nas últimas jogadas e partidas.

As três decisões são construídas para o contexto atual. O jogo combina abordagens diferentes — por exemplo, finalizar, conduzir, passar, proteger a posse, pressionar ou recuperar a bola — e adapta os textos à zona do campo, à posição e à situação do placar. Cada alternativa é montada pela combinação de uma abordagem, uma instrução e um alvo tático. O jogo registra todas as opções exibidas, inclusive as que o jogador não escolheu, evita repetir o menu imediatamente anterior e reduz a frequência de ações e frases já apresentadas nas partidas recentes.

As ações usam os atributos do jogador, metas de jogada e rolagem real de 2d6. O atributo define o nível absoluto da meta; o risco da decisão define a margem necessária: ações seguras pedem 3–5, equilibradas 6–7 e ousadas 8–9 nos dados. Contexto, pressão, fadiga e força adversária ajustam essa margem dentro da faixa de risco, evitando que todas as opções terminem em 17% ou 3%. As chances são calculadas pelas combinações exatas de 2d6. Uma partida completa oferece pelo menos dois momentos de decisão e pode gerar até quatro, com intervalo mínimo de 12 minutos; aparições curtas recebem pelo menos um momento quando há tempo suficiente. A geração combina probabilidade contextual e janelas de segurança no primeiro e no segundo tempo, sem fixar os minutos exatos. Eventos de bola parada não aparecem aleatoriamente enquanto faltas e escanteios não forem simulados como eventos reais. O jogo calcula sucesso/falha, consequências, estatísticas, XP e Match Momentum. A criação e a resolução acontecem localmente, sem depender de `/api/realtime-scenario` ou `/api/interpret-decision`.

A geração acontece em segundo plano e não exibe identificadores técnicos na interface da partida.

## Os seis atributos do jogador

A simulação mantém **Attacking, Creativity e Defending** como os três pilares principais do Overall posicional. O perfil completo agora tem seis atributos: os três pilares, Technical, Tactical e Stamina (Resistência):

- **Attacking:** gols, chutes no alvo, xG, dribles completos e toques dentro da área.
- **Creativity:** passes decisivos, assistências, xA, precisão de passe, passes progressivos, cruzamentos e enfiadas.
- **Defending:** desarmes ganhos, interceptações, cortes, duelos aéreos e bloqueios/recuperações.

**Technical** e **Tactical** são atributos auxiliares: Técnica representa execução com a bola (como controle, condução e drible), enquanto Tática resume posicionamento e leitura geral. **Stamina (Resistência)** representa a capacidade física de sustentar intensidade: reduz o custo de energia por minutos disputados, acelera a recuperação entre jogos e ajuda nas decisões no fim da partida. Resistência não altera o Overall posicional, para manter a escala de nível anterior; o valor neutro 60 preserva o comportamento antigo.

Os três pilares principais somam 80% do cálculo do nível posicional em todas as posições. A simulação mantém a distribuição relativa de acordo com a posição: Ataque tem mais peso para atacantes, Criatividade para meias, e Defesa para volantes, zagueiros e goleiros.

## História do jogador

O Gemini é opcional e pode ser usado apenas para criar a origem inicial, personalidade e ambição do jogador (`/api/career-lore/origin`). Os capítulos seguintes são escritos localmente a partir dos acontecimentos e das decisões registradas nas partidas, sem rede, API ou cota.

Ao fim de partidas marcantes, o jogo transforma em narrativa os fatos registrados: placar, minutos, gols, assistências, nota, melhor em campo, cartões, eventos da partida, escolhas feitas, atributo testado, alvo, dados rolados e resultado de cada decisão. O capítulo é salvo junto da carreira e mantém a continuidade dos acontecimentos anteriores. A chave, quando usada para a origem, fica no servidor e nunca é enviada ao navegador.

Configuração opcional:

```env
GEMINI_API_KEY=sua_chave_aqui
GEMINI_MODEL=gemini-4-hydrogen
```

## Atributos e evolução dos jogadores

- Cada jogador do elenco recebe uma avaliação inicial coerente com sua posição, idade e nível. Jogadores de linha têm Attacking, Creativity, Defending, Technical, Tactical e Stamina; goleiros têm Saves, Anticipation, Ball distribution, Aerial, Tactical e Stamina.
- Os valores são estimativas internas para preencher o universo da carreira; não são estatísticas oficiais de atletas reais. A geração é estável por jogador, portanto abrir a ficha várias vezes não altera os números.
- Na virada de cada temporada, idade, desempenho e nível influenciam a evolução ou regressão dos atributos. A avaliação inicial fica preservada para comparação.
- Não é necessária chave externa, conta de terceiros ou consulta paga para visualizar os perfis.

## Escudos reais dos clubes

As telas usam imagens reais dos escudos: os clubes com IDs conhecidos usam URLs diretas no CDN público do football-data.org; clubes brasileiros e River Plate usam fontes explícitas ou busca no TheSportsDB. Barra-SC e Operário-PR têm URLs diretas no CDN de escudos do FootyLogos porque seus registros no TheSportsDB não fornecem imagem. A identidade atual do Barra também pode ser conferida no site oficial do clube. As URLs encontradas ficam em cache no `localStorage` para evitar buscas repetidas. Como essas imagens vêm de serviços externos, é necessária conexão com a internet para carregá-las; se a consulta falhar, a interface mantém um escudo de contingência com as cores e a sigla do clube. Fontes: [football-data.org Team API](https://docs.football-data.org/general/v4/team.html), [TheSportsDB API](https://www.thesportsdb.com/docs/api) e [limites da API gratuita](https://www.thesportsdb.com/API.php).

## Criação de jogadores

A tela inicial oferece dois caminhos:

- **Modo Carreira:** o jogador escolhe o arquétipo, naturalidade, pé preferido, número da camisa, liga, divisão e clube de estreia. A naturalidade é escolhida em uma lista de capitais acompanhadas do país.
- **Modo Aleatório:** o jogador define somente nome e posição. A simulação sorteia arquétipo, atributos, idade, clube entre os clubes jogáveis, pé preferido, altura, número da camisa, agente, naturalidade e nacionalidade. O valor de mercado parte dos atributos e da idade, com um modificador aleatório próprio do perfil; o salário inicial é estimado a partir do clube e do nível do atleta.

A geração aleatória é processada em `createRandomCareer` dentro da simulação e aceita um gerador RNG injetável para permitir testes reproduzíveis.

## Sistemas de carreira

- **Minutagem dinâmica:** a força do clube, nível do atleta, confiança do treinador e moral influenciam quantos minutos o jogador tende a disputar.
- **Desenvolvimento:** minutos disputados e ações da partida alimentam o XP e a evolução dos atributos.
- **Match Momentum exclusivo:** um único valor assinado representa a pressão do mandante ou visitante; não existem dois lados pressionando ao mesmo tempo.
- **Rolagem de habilidade:** a tela exibe atributo-base, alvo, dois dados, soma e resultado.
- **Story:** origem, personalidade, ambições, capítulos e ganchos narrativos ficam salvos junto da carreira.
- **Overview:** gráficos Recharts acompanham o Overall posicional e os seis atributos — Ataque, Criatividade, Defesa, Técnica, Tática e Resistência — por temporada, com valores atuais ao vivo. O Overall reutiliza os pesos oficiais do cálculo interno por posição; snapshots antigos de cinco atributos recebem Resistência neutra 60, enquanto temporadas sem qualquer snapshot continuam sem valores históricos inventados.

## Diagnóstico do serviço de lore

O backend continua disponível apenas para a integração Gemini da história:

- `GET /api/health`: verifica se o servidor está ativo.
- `GET /api/ai-status`: informa se a chave foi detectada, qual modelo está configurado e quais recursos usam IA. Não expõe a chave.

`npm run dev` inicia Express com Vite middleware. `npm start` inicia o servidor Express de produção e serve `dist/`. O processo usa `0.0.0.0` e a variável `PORT` (padrão 3000), quando fornecida pelo ambiente.

## Testes

- `npm test`: executa os testes das regras de partida e da geração de situações e decisões.
- `npm run lint`: executa a verificação de tipos.

## Ajustes visuais e tela inicial

- O Match Momentum usa verde-claro (`#86EFAC`) para o mandante e roxo-claro (`#C4B5FD`) para o visitante. A curva mantém um único valor assinado e troca de cor no cruzamento do eixo central.
- A tela inicial inicializa o clube escolhido antes de derivar o clube selecionado, evitando erro de variável ainda não inicializada. A imagem de fundo é importada como asset do Vite para funcionar também após o build.

## Evolução anual e decisões de contrato

Os seis atributos ficam congelados durante a temporada. Minutos, ações e notas acumulam progresso de desenvolvimento, mas não alteram os atributos partida a partida. Na virada do ano, a minutagem média também orienta a evolução da Resistência. A simulação avalia a média de rating e as estatísticas específicas da temporada: gols, xG, finalizações, criação, passes, dribles, desarmes, interceptações, cortes, recuperações e duelos. A média define quantos atributos podem evoluir; as estatísticas por posição ordenam quais atributos recebem os pontos. Uma temporada consistente na faixa de 7,0–7,5 já pode gerar evolução, especialmente para jogadores jovens, sem aumentar todos os atributos automaticamente. A idade e a quantidade de minutos também pesam; amostras insuficientes não provocam mudanças artificiais. Atributos podem evoluir, regredir ou permanecer iguais.

Quando o contrato chega a zero, a carreira fica bloqueada até o jogador escolher uma das três propostas: renovação com o clube atual e duas contratações de outros clubes. A tela de decisão não pode ser ignorada. Os dois interessados são selecionados aleatoriamente a partir da shortlist de scouting, preservando os critérios existentes de nível do jogador, posição, desempenho, divisão, prestígio e encaixe no elenco. Salários, papéis previstos e duração de 2 a 4 temporadas continuam usando o mesmo modelo de mercado. Aceitar uma proposta inicia o novo contrato e libera a continuação da carreira.

O mercado comum continua disponível durante a vigência do contrato para sondagens e mudanças voluntárias. A escolha obrigatória só aparece quando o período contratual termina.

## Elencos 2026/27, divisões e realismo de mercado

A base de futebol contém 246 jogadores identificados, distribuídos por 53 clubes. Ela reúne 154 nomes de listas oficiais de elencos europeus para 2026/27 e 92 nomes de listas da CBF de 2026. Isso é uma base curada para os clubes do jogo, não uma cópia integral de todos os atletas registrados nas ligas. Os elencos são completados com jogadores de profundidade gerados pelo jogo; esses registros são marcados internamente como `generated-reserve` e não são apresentados como atletas reais.

O mundo jogável contém 100 clubes: 20 na Série A, 20 na Série B e 20 na Série C do Brasil, além de oito clubes de cada uma destas ligas: Premier League, LaLiga, Serie A italiana, Bundesliga e Ligue 1. O jogador começa por padrão no Anápolis, na Série C, como atleta de 17 anos. A escolha de clube continua disponível na criação de carreira. A concorrência por vaga é calculada por posição: o jogo compara o nível do atleta com os dois principais jogadores daquela função no clube. Assim, um jovem de nível inicial não é tratado como titular automático de um gigante que já conta com atacantes de elite.

### Salários

O contrato é estimado em salário bruto semanal, armazenado em reais. O cálculo usa 43 referências salariais públicas de jogadores reais como pontos de calibração, medianas semanais por liga, posição, idade, nível interno/atributos estimados do jogador, prestígio do clube, média de atuação e papel projetado (estrela, titular, rotação ou poucas chances). Os atributos iniciais são estimados de forma coerente com o nível e a posição do jogador, sem consultas externas.

A mediana é usada como base, em vez da média simples, porque os salários de superestrelas distorcem a média de uma liga. Na página do SalarySport para o Brasileirão 2026, por exemplo, a média semanal informada é de R$107.066, enquanto a mediana entre os salários conhecidos de jogadores com 22 anos ou mais é de R$56.867. A mesma fonte apresenta médias diferentes por posição e faixa etária. Para as divisões brasileiras inferiores, o jogo aplica fatores reduzidos derivados da referência da Série A; esses valores são projeções de jogo, não dados salariais oficiais da Série B ou C.

Os valores individuais publicados por Capology e SalarySport são estimativas brutas, podem divergir entre fontes e não equivalem a contratos oficiais. As conversões para reais também são aproximações de calibração. O objetivo é produzir uma escala salarial coerente entre ligas e níveis de clube, não reproduzir exatamente a folha de pagamento de cada equipe.

### Mercado e movimentação de jogadores

Ao fim de cada temporada, o universo simula uma janela contida de transferências. A chance e o destino consideram idade, nível atual, excesso ou carência na posição, papel projetado, diferença entre ligas e clubes, continuidade geográfica, rivalidades e espaço real na equipe de destino. A simulação limita o volume de movimentações por janela e mantém continuidade salarial ao mudar de clube. Essas mudanças são simulações plausíveis para o universo da carreira, não previsões de transferências futuras no futebol real.

Durante os lances, o jogo usa nomes dos atletas cadastrados para identificar adversários e companheiros em situações compatíveis. Gols, defesas, chances e cartões também podem receber nomes de jogadores do elenco atual, considerando as transferências simuladas. Em clubes com poucos nomes reais cadastrados, a narrativa mantém a descrição tática sem inventar que um jogador gerado seja atleta profissional real.

### Referências gerais

- [Premier League — listas oficiais de números e elencos 2026/27](https://www.premierleague.com/en/news/4725682/all-20-premier-league-clubs-squad-numbers-for-202627-season) e [elencos oficiais](https://www.premierleague.com/clubs).
- [CBF — competições e registros dos clubes brasileiros](https://www.cbf.com.br/competicoes).
- [SalarySport — salários e estimativas do Brasileirão](https://salarysport.com/pt-br/football/brasileirão/).
- [Capology — salários estimados da Premier League 2026/27](https://www.capology.com/uk/premier-league/salaries).

Os registros representam o universo inicial da temporada 2026/27. Elencos, salários estimados e avaliações mudam conforme a carreira avança; a base não é uma licença oficial dos clubes, ligas ou EA SPORTS.

---

## Pós-jogo: escalações, notas e detalhe por jogador

- A tela de pós-jogo mostra as duas escalações em campo, no estilo Sofascore: mandante em cima, visitante embaixo (espelhado), com a **nota** de cada jogador, a **média do XI** ao lado do nome do time, a formação (por exemplo 4-2-1-3) e uma estrela no **melhor em campo**. Ícones indicam cartão amarelo/vermelho, gols (com contagem) e substituição. Quem entrou no relato sem estar no XI aparece numa lista abaixo do campo.
- Tocar em um jogador abre o painel do jogador, com minutos, gols/assistências, desarmes e interceptações (ou defesas, gols sofridos e bolas altas, para goleiros), cartões e a tabela **Rating breakdown**: quanto cada categoria do Sofascore — *Shooting, Passing, Dribbling, Defending* (e *Goalkeeping* para goleiros) — somou ou tirou da nota. Abas extras detalham finalização, passes, dribles e defesa. A faixa inferior troca de jogador sem fechar o painel.
- O breakdown sai do mesmo cálculo da nota (`computeMatchRating`), que continua dando exatamente o mesmo resultado de antes: finalizações perdidas e pênaltis desperdiçados pesam em Shooting; cartões, erros, faltas, gols contra e duelos perdidos pesam em Defending; dribles certos e errados pesam em Dribbling; passes decisivos, assistências e precisão pesam em Passing. A soma das categorias reproduz o impacto que gerou a nota (antes do pequeno bônus de vitória/jogo sem sofrer gols).
- Cores das notas: 8,0+ azul, 7,0+ verde, 6,5+ amarelo, 6,0+ laranja, abaixo disso vermelho.
- As notas dos jogadores são avaliações calculadas a partir do placar, dos eventos registrados e das ações registradas para cada jogador. Elas **não** são notas oficiais da EA SPORTS FC, do Sofascore ou de outra fonte externa; o Copero apenas reproduz o formato visual e as categorias de avaliação.
- A simulação ainda não armazena uma escalação NPC real nem a minutagem completa de cada reserva. Por isso, o campo mostra um XI de referência (4-2-1-3) construído a partir do elenco ativo e adiciona jogadores identificados nos eventos. Minutos NPC não registrados aparecem como indisponíveis, em vez de serem inventados. Números de camisa só aparecem para o jogador controlado; os NPCs mostram as iniciais, nunca um número inventado.
- O jogador controlado mantém exatamente a nota, os gols, as assistências e os minutos guardados em `LiveMatchState`. Seus atributos de carreira ficam num bloco recolhível no fim do painel.
- Jogadores fictícios criados para completar elencos aparecem identificados como **Gerado pela simulação**. Seus dados são tratados como parte do universo simulado.

## Avaliação de desempenho pós-jogo

A nota de cada jogador é calculada a partir das ações registradas na partida e de referências esperadas por posição, normalizadas pelo tempo em campo. O cálculo considera contribuições positivas e negativas: gols, xG, finalizações no alvo, dribles, passes decisivos, xA, passes progressivos, cruzamentos, desarmes, interceptações, cortes, duelos, bloqueios, recuperações, erros, cartões e ações específicas de goleiros. A ausência de uma ação que não faz parte da função normal do atleta não é tratada como erro.

As estatísticas são comparadas a referências de 90 minutos para ATA, MEI, VOL, ZAG e GOL. A eficiência de passe e de duelos depende das tentativas registradas; volume sem progressão não recebe o mesmo valor que uma ação que cria perigo. Grandes chances perdidas, pênaltis desperdiçados, cartões vermelhos, gols contra e erros que levam a finalizações ou gols reduzem a avaliação. A mesma ocorrência não deve ser descontada duas vezes. Desarmes de último homem e cortes em cima da linha só recebem o peso especial quando o evento correspondente é explicitamente registrado.

As linhas estatísticas dos jogadores não controlados variam por atleta e partida. Contagens de eventos usam distribuições de Poisson e resultados binomiais para representar variação natural entre partidas, em vez de atribuir a todos os atletas da mesma posição uma linha quase idêntica. A geração é reproduzível para o mesmo atleta e a mesma partida.

A escala foi calibrada em 10.500 avaliações de jogadores não controlados, distribuídas por 500 partidas simuladas com identificadores de partida distintos. Essa amostra apresentou média **6,863**, desvio-padrão **0,540** e mediana **6,8**. Como referência externa, um estudo publicado em *Journal of Sports Sciences* analisou 2.162 partidas e 2.190 jogadores das principais ligas europeias em 2022–24 e reportou média **6,87**, desvio-padrão **0,54** e mediana **6,80** para as notas analisadas. A proximidade serve como calibração da distribuição geral; não significa que cada nota individual reproduza uma nota externa.

A fórmula exata de fornecedores comerciais não é pública. Portanto, esta é uma aproximação estatística própria baseada em métricas de partidas, literatura publicada e exemplos públicos de avaliações reais. O objetivo é aproximar a escala e a lógica de avaliação sem afirmar acesso aos pesos proprietários. Referência acadêmica: [Ball, Huynh & Varley (2025), *Comparing player rating systems as a metric for assessing individual performance in soccer*](https://doi.org/10.1080/02640414.2025.2471208).

## Dados de perfil e evolução do elenco

- Jogadores de linha recebem Attacking, Creativity, Defending, Technical, Tactical e Stamina; goleiros recebem Saves, Anticipation, Ball distribution, Aerial, Tactical e Stamina.
- Os valores iniciais são estimativas estáveis, calculadas a partir do nível, idade e posição. O mesmo atleta mantém o mesmo perfil entre partidas e salvamentos.
- A cada virada de temporada, os atributos podem evoluir ou regredir conforme idade, nível e desempenho, preservando os valores iniciais como referência.
- Toda a avaliação funciona localmente. Não exige chave externa, conta de terceiros ou serviço pago.

## Centro de Treinamento (desenvolvimento por partidas)

A aba **Treino** adiciona funções táticas inspiradas nos *Player Roles* do EA SPORTS FC 27, adaptadas às posições que existem atualmente no Copero. Em vez de dias ou semanas, cada ciclo usa três partidas oficiais. O menu mostra apenas funções compatíveis com a posição do atleta:

- **GOL:** Goleiro, Goleiro-líbero e Goleiro-linha.
- **ZAG:** Defesa, Marcador, Sai jogando e Zagueiro Aberto.
- **VOL:** Contenção, Zaga, Armador recuado e Volante Oportunista.
- **MEI:** Armador, Meia pelas pontas, Atacante sombra e Camisa 10 clássico.
- **ATA:** Centroavante, Oportunista, Falso 9 e Pivô.

Cada função tem uma avaliação de partida própria, baseada nas ações que definem aquele papel, e direciona o desenvolvimento para dois atributos do Copero. A média do ciclo precisa chegar a 60/100 para liberar atributos. Uma média de 60–81 concede +0,6 no atributo principal e +0,1 no complementar; média 82 ou superior concede +1,0 e +0,3. Atributos não ultrapassam 100. Partidas jogadas, simuladas rapidamente ou avançadas na simulação da temporada usam o mesmo processamento, e o progresso fica salvo junto com a carreira. Identificadores do protótipo anterior continuam legíveis para preservar ciclos e históricos de carreiras antigas.

A familiaridade de cada função evolui separadamente em três níveis: **Base → Role+ → Role++**. Apenas ciclos aprovados (média mínima 60 em três partidas) contam para a familiaridade. O Copero usa limites próprios de 4 a 6 ciclos aprovados conforme a complexidade tática da função; ao atingir Role++, a função fica dominada e não aceita novos ciclos. Esses limites são uma regra de balanceamento do Copero, não valores numéricos divulgados pela EA. O sistema preserva os contadores de saves existentes; funções antigas sem o novo sistema de familiaridade continuam legíveis.

## Atualização visual — gráficos realistas da partida

A tela de partida recebeu uma apresentação tática mais detalhada, mantendo a interface escura original do Copero e sem alterar as regras da simulação:

- gramado com faixas de corte, variação de luz e textura sutil;
- marcações de campo, círculo central, áreas, meia-lua, pontos de pênalti e escanteios;
- gols com rede desenhada em perspectiva superior;
- jogadores representados por miniaturas de uniforme com sombra, cabeça, número e cores primária/secundária de cada clube;
- destaque visual para o jogador controlado e para a bola em momentos decisivos;
- placar e campo com acabamento de transmissão esportiva.

Essas melhorias são exclusivamente visuais: não modificam atributos, probabilidades, decisões, resultados, rating ou desenvolvimento da carreira.

## Alinhamento espacial dos lances ao vivo

A visão tática e a geração das decisões compartilham o mesmo cálculo de posicionamento estimado do jogador controlado, considerando sua posição (GOL, ZAG, VOL, MEI ou ATA), o lado da equipe e as coordenadas atuais da bola. O marcador do jogador deixa de ficar preso à posição de centroavante em todas as carreiras. Enquanto uma decisão estiver aberta, a bola permanece na coordenada que foi usada para gerar o lance; o simulador não a desloca aleatoriamente no mesmo avanço do relógio. Disputas aéreas imediatas só são elegíveis quando o jogador está a até 13 metros estimados do ponto da bola. A distância é uma aproximação tática baseada no campo de 105 x 68 metros e na posição relativa do jogador, não rastreamento individual real ou GPS.


## Escolhas ao vivo — participação espacial do jogador

A distância estimada entre o jogador controlado e a bola agora também filtra as decisões (não apenas as disputas aéreas). Quando o atleta de linha está a mais de 10 metros da bola, o motor não oferece ações que pressupõem domínio imediato — como driblar, finalizar, cruzar, conduzir ou passar. Em vez disso, as opções passam a representar ações sem bola compatíveis com a função: atacar profundidade, oferecer apoio, abrir linhas de passe ou proteger a estrutura. Quando o jogador está próximo, as ações diretas voltam a aparecer. Disputas e pressões imediatas continuam limitadas à proximidade adequada. O texto do lance também explicita quando o atleta está sem a bola, para que a narrativa corresponda às opções exibidas.

A mesma estimativa espacial é compartilhada pela visão tática e pelo motor de decisões. A distância é calculada aproximadamente a partir das dimensões de um campo de 105 × 68 metros; representa uma posição tática estimada, não rastreamento real de cada atleta.


## Realismo espacial v4

- A visão tática e o motor de decisões agora usam a mesma função de posicionamento para os jogadores das duas formações.
- O motor estima a distância até o adversário mais próximo a partir dos marcadores renderizados no campo; é uma aproximação tática, não rastreamento individual.
- Para jogadores sem a bola, as escolhas distinguem corrida em profundidade, apoio intermediário/curto e movimentação para deslocar um marcador.
- Corridas longas e ações sob marcação próxima aumentam a dificuldade de execução; criar um corredor deixa de ser quase garantido quando há um adversário junto ao jogador.
- Foram acrescentados testes de regressão para apoio distante e distância espelhada entre mandante e visitante.

## Atualização de futebol clássico

- **Matchday condition arrows:** every new match snapshots a temporary condition (`↑↑`, `↑`, `→`, `↓`, `↓↓`) based on energy, morale, recent ratings and recent form. Only the strongest positive/negative arrows apply a small 2D6 execution adjustment; permanent player attributes are never changed.
- **Team chemistry:** careers start at 52/100. Familiarity grows gradually through continuity, match involvement and collective results; it recovers slightly at a new season and partially resets on a club transfer. Older saves migrate to the neutral value automatically.
- **Gameplay effect:** chemistry affects coordinated actions (support runs, lay-offs, wall passes, through passes, switches and build-up) and has a small influence on simulated pass completion. It does not add permanent attribute points.
- **Classic matchday presentation:** manually played fixtures open on a pre-kickoff presentation screen with both club crests, competition information, the player's condition arrow and the team's chemistry. The match clock remains paused until “Entrar em campo” is selected.

## Calendário de temporada e recuperação física

As principais ligas agora usam calendários completos de ida e volta, com 38 rodadas para competições de 20 clubes (Brasileirão Série A, Premier League, Serie A e LaLiga) e 34 rodadas para competições de 18 clubes (Bundesliga e Ligue 1). Os elencos jogáveis foram ampliados para esses formatos; as divisões brasileiras inferiores mantêm seus 20 clubes. As partidas de liga ocupam datas semanais e as fases de copa/continental são distribuídas em janelas de meio de semana, quando a carreira se qualifica.

Cada partida registra um dia simulado no calendário. Antes da próxima partida, a energia recupera automaticamente 2 pontos por dia de descanso, limitada a 100, sem exigir que o jogador fique no banco ou perca uma partida. O desgaste da partida é proporcional aos minutos disputados: 90 minutos custam 14 pontos, 45 minutos custam 7 e uma participação sem minutos não gera custo. Assim, uma semana completa normalmente recupera o desgaste de uma partida integral, enquanto uma sequência de jogos no meio da semana acumula fadiga. O modo compacto continua avançando o calendário e usando o mesmo cálculo nos jogos controlados pelo usuário.

Saves antigos continuam carregando seus calendários existentes. Para eles, datas ausentes são estimadas a partir da rodada salva; o formato completo passa a ser aplicado quando uma nova temporada é criada. Na virada de temporada, a energia recebe a recuperação de pré-temporada já existente.


## Correção de escudos dos clubes adicionados

- A busca dinâmica agora converte os países cadastrados em português para os nomes retornados pela TheSportsDB (England, Italy, France, Spain e Germany, entre outros).
- Foram adicionados nomes de busca explícitos para clubes com grafia/alias mais sensível (Coventry City, Le Mans FC, 1. FC Köln, Paris FC etc.).
- Falhas temporárias da API não ficam mais presas no cache durante toda a sessão; uma nova tentativa pode resolver o escudo depois.
- O modo compacto permanece igual: até cinco partidas são jogadas manualmente por temporada; as demais são simuladas. Uma partida de copa pode ser uma das cinco se cair entre as próximas partidas escolhidas.


## Habilidades especiais

O perfil do jogador inclui especialidades passivas adaptadas às cinco posições do Copero. Novas carreiras recebem duas habilidades iniciais determinadas pela posição e pelo conjunto de atributos; saves anteriores recebem a mesma migração sem perder dados. O catálogo atual inclui Drible, Drible tático, Posicionamento, Reação, Organizador de jogo, Passe, Faro de gol, Finalização 1x1, Jogador-alvo, Ruptura nas costas, Chute de média distância, Especialista em pênaltis, Passe de primeira, Parte externa do pé, Marcação, Carrinho, Cobertura, Controle da linha defensiva e Goleiro no 1x1. Habilidades sem ação correspondente no motor atual — como jogo pelas laterais, lançamento longo e defesa de pênaltis em uma cobrança adversária — ficam de fora até que essas situações existam de fato.

Cada habilidade se aplica apenas a ações compatíveis no motor de decisões. Quando ativa, reduz em um nível o alvo de 2D6 da ação correspondente; o menu identifica opções compatíveis e o resultado informa se o alvo foi efetivamente reduzido ou se já estava no limite mínimo. Várias habilidades não acumulam bônus na mesma decisão. Especialista em pênaltis melhora discretamente a conversão de cobranças do jogador. As habilidades não aumentam os seis atributos nem o Overall. Cada ciclo de treinamento aprovado (três partidas com média mínima 60) concede um ponto para aprender uma habilidade compatível com sua posição. Saves antigos recebem duas especialidades iniciais e pontos retroativos proporcionais aos ciclos de treinamento já aprovados.


## Atributos e competições adicionais

A interface apresenta os seis atributos como Shooting, Passing, Dribbling, Defending, Stamina e Intensity. O armazenamento interno mantém compatibilidade com os saves anteriores, convertendo os nomes antigos e os campos equivalentes do Sofascore sem misturar os valores. O gráfico hexagonal segue a ordem Shooting no topo, Passing no alto à direita, Dribbling abaixo à direita, Defending na base, Intensity abaixo à esquerda e Stamina no alto à esquerda.

O catálogo de competições derivadas inclui Copa do Brasil, Supercopa do Brasil, Copa do Mundo, UEFA Champions League, Libertadores, Coupe de France, Copa del Rey, Coppa Italia, Mundial de Clubes, UEFA Europa League, UEFA Conference League, UEFA Super Cup, UEFA Nations League e International Friendly Games. Nesta versão elas estão registradas no catálogo de metadados; a agenda de temporada continua gerando os torneios domésticos e continentais primários já suportados pelo motor.


## Mapas individuais do pós-jogo e retratos

O detalhe de cada jogador na escalação inclui mapa de calor, finalizações, passes, dribles e ações defensivas. Os mapas usam o campo horizontal: passes certos/errados são linhas direcionais verdes/vermelhas; dribles usam pontos de sucesso/falha; defesa usa cores por categoria; finalizações distinguem chutes no alvo, para fora e gols. O heatmap destaca regiões de maior concentração de atividade.

O motor registra amostras de posição simuladas para cada atleta ativo ao longo dos intervalos da partida. Os marcadores de passes, dribles, finalizações e ações defensivas são materializados a partir da linha estatística final e ancorados nessas amostras espaciais. Assim, a quantidade e o resultado dos marcadores coincidem com os totais exibidos no pós-jogo (por exemplo, 55 passes certos em 62 tentativas geram exatamente 62 setas, 55 verdes e 7 vermelhas). A métrica 'bloqueios e recuperações' permanece uma categoria única porque o modelo estatístico não separa esses dois tipos. O tracking é produzido pelo simulador; não é captura óptica, GPS ou dado de uma transmissão real.

Retratos de atletas podem ser carregados sob demanda por busca de nome no SofaScore, TheSportsDB, ESPN e Wikimedia, com validação de correspondência e proxy de imagem no servidor para reduzir falhas de hotlink/CORS. O cliente respeita uma fila de até 27 consultas por minuto para permanecer abaixo do limite público de 30/min da TheSportsDB. O cache de resultados negativos expira em poucos minutos e usa `Cache-Control: no-store` para impedir que o navegador mantenha uma ausência de foto por 24 horas. Se o arquivo de imagem falhar, a nova busca exclui a URL que falhou e tenta outro provedor; atletas fictícios ou sem retrato público continuam usando iniciais como fallback. A nota e as estatísticas detalhadas continuam no perfil individual aberto ao tocar no jogador; o resumo textual compacto repetido abaixo do resultado da partida foi removido.

**Correção v9:** os mapas individuais agora usam os totais estatísticos como fonte de verdade para contagem e sucesso/falha. O marcador de bloqueios/recuperações mantém a categoria agregada sem inventar uma divisão que o dado de origem não oferece. Amostras aleatórias decorativas deixaram de ser registradas como se fossem eventos estatísticos. Também foi corrigido o cache HTTP de resultados sem fotografia e a busca tenta provedores alternativos quando uma URL de imagem falha.


## Balanceamento de atributos e seleção técnica (v8)

Os perfis de Rodrygo, Vinícius Júnior e Erling Haaland possuem calibração individual baseada em indicadores observáveis de finalização, criação e drible. Os valores são uma tradução interna para o sistema de seis atributos do Copero, não ratings oficiais do Sofascore. A seleção do onze inicial também considera estágio de desenvolvimento por idade, além do overall; excelente forma pode compensar parte da penalização de juventude.

### Mapas individuais e cache local de retratos (V12)

Os mapas individuais são apresentados sob uma perspectiva fixa do atleta: o próprio gol fica à esquerda e o gol adversário à direita. Isso evita que as finalizações pareçam mudar de metade apenas porque os times trocam de lado no intervalo.

Quando um provedor retorna uma fotografia validada, o navegador baixa a imagem pelo endpoint interno do Copero, converte-a para PNG (máximo de 512 px) e armazena o arquivo no IndexedDB local. O cache permanece entre partidas e recarregamentos no mesmo navegador/origem. Não é um pacote de fotos pré-instalado no ZIP: a primeira obtenção ainda depende de a API externa encontrar uma imagem confiável. Em caso de nome ambíguo ou sem retrato público, o jogo usa as iniciais do atleta.

## Retratos locais dos jogadores

Veja [`PORTRAITS.md`](./PORTRAITS.md) para o pacote `public/assets/players/`, a lista dos 302 jogadores reais cadastrados e o comando que substitui os avatares provisórios por fotos reais encontradas pelos provedores configurados.
