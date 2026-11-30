import test from 'node:test';
import assert from 'node:assert/strict';
import { generateDecisionOutcomeNarration, generateDecisionSuccessNarration } from './decisionNarration';

test('successful decisions produce deterministic attribute-voiced commentary instead of a fixed broadcast line', () => {
  const input = {
    actionKey: 'hold-up',
    actionLabel: 'Proteger a posse e esperar o apoio',
    statKey: 'creativity' as const,
    minute: 25,
    margin: 2,
    ownGoals: 0,
    opponentGoals: 0,
  };

  const first = generateDecisionSuccessNarration(input);
  const second = generateDecisionSuccessNarration(input);

  assert.equal(first, second, 'the same match state should reproduce the same line');
  assert.match(first, /^VISÃO — /);
  assert.doesNotMatch(first, /AÇÃO BEM EXECUTADA|vence o duelo e ajuda/i);
  assert.ok(first.length > 70);
});

test('different skills and action families produce distinct inner commentary', () => {
  const creative = generateDecisionSuccessNarration({
    actionKey: 'through-pass',
    actionLabel: 'Enfiar um passe entre linhas',
    statKey: 'creativity',
    minute: 49,
    margin: 5,
    ownGoals: 0,
    opponentGoals: 0,
  });
  const defensive = generateDecisionSuccessNarration({
    actionKey: 'intercept',
    actionLabel: 'Antecipar a linha de passe',
    statKey: 'defending',
    minute: 61,
    margin: 1,
    ownGoals: 1,
    opponentGoals: 0,
  });

  assert.match(creative, /^VISÃO — /);
  assert.match(defensive, /^LEITURA DEFENSIVA — /);
  assert.notEqual(creative, defensive);
});

test('late match context can influence the generated reaction without changing the test result', () => {
  const chasing = generateDecisionSuccessNarration({
    actionKey: 'carry',
    actionLabel: 'Carregar a bola até o espaço livre',
    statKey: 'technical',
    minute: 82,
    margin: 3,
    ownGoals: 0,
    opponentGoals: 1,
  });
  const neutral = generateDecisionSuccessNarration({
    actionKey: 'carry',
    actionLabel: 'Carregar a bola até o espaço livre',
    statKey: 'technical',
    minute: 48,
    margin: 3,
    ownGoals: 0,
    opponentGoals: 0,
  });

  assert.match(chasing, /O relógio já cobrava uma resposta/i);
  assert.doesNotMatch(neutral, /O relógio já cobrava uma resposta/i);
  assert.notEqual(chasing, neutral);
});


test('failed decisions use an attribute voice and action-specific local consequences', () => {
  const throughPass = generateDecisionOutcomeNarration({
    actionKey: 'through-pass',
    actionLabel: 'Procurar um passe vertical',
    statKey: 'creativity',
    minute: 84,
    margin: -2,
    ownGoals: 0,
    opponentGoals: 1,
    result: 'FAILURE',
  });
  const press = generateDecisionOutcomeNarration({
    actionKey: 'press',
    actionLabel: 'Pressionar o primeiro toque do zagueiro',
    statKey: 'defending',
    minute: 32,
    margin: -5,
    ownGoals: 0,
    opponentGoals: 0,
    result: 'FAILURE',
  });

  assert.match(throughPass, /^VISÃO — /);
  assert.match(throughPass, /passe|corredor|defensor|espaço|linha|bola/i);
  assert.match(throughPass, /linha fechou|espaço nas costas/i);
  assert.match(press, /^LEITURA DEFENSIVA — /);
  assert.match(press, /pressão|adversário|rival/i);
  assert.notEqual(throughPass, press);
  assert.doesNotMatch(throughPass, /A tentativa não encontrou|Quase!|goleiro\/zaga/i);
});

test('partial outcomes also receive a deterministic attribute voice', () => {
  const first = generateDecisionOutcomeNarration({
    actionKey: 'dribble',
    actionLabel: 'Atacar o espaço e sofrer a falta',
    statKey: 'technical',
    minute: 78,
    margin: 3,
    ownGoals: 1,
    opponentGoals: 1,
    result: 'PARTIAL',
  });
  const second = generateDecisionOutcomeNarration({
    actionKey: 'dribble',
    actionLabel: 'Atacar o espaço e sofrer a falta',
    statKey: 'technical',
    minute: 78,
    margin: 3,
    ownGoals: 1,
    opponentGoals: 1,
    result: 'PARTIAL',
  });

  assert.match(first, /^TÉCNICA — /);
  assert.match(first, /goleiro|cobrança|penalidade|pênalti|gol/i);
  assert.equal(first, second);
});

test('every player attribute has its own voice for both success and failure', () => {
  const cases = [
    ['attacking', 'INSTINTO'],
    ['creativity', 'VISÃO'],
    ['defending', 'LEITURA DEFENSIVA'],
    ['technical', 'TÉCNICA'],
    ['tactical', 'LEITURA DE JOGO'],
  ] as const;

  for (const [statKey, voice] of cases) {
    const text = generateDecisionOutcomeNarration({
      actionKey: 'generic-choice',
      actionLabel: 'Resolver a jogada',
      statKey,
      minute: 45,
      margin: -3,
      ownGoals: 0,
      opponentGoals: 0,
      result: 'FAILURE',
    });
    assert.ok(text.startsWith(`${voice} — `), `expected ${voice} for ${statKey}`);
  }
});


test('failed shots, conceded goals and goalkeeper distributions narrate the actual consequence', () => {
  const base = {
    actionKey: 'through-pass',
    actionLabel: 'Buscar a transição com um passe vertical',
    statKey: 'creativity' as const,
    minute: 84,
    margin: -2,
    ownGoals: 0,
    opponentGoals: 1,
    result: 'FAILURE' as const,
  };
  const shotSaved = generateDecisionOutcomeNarration({ ...base, failureContext: 'SHOT_SAVED' });
  const opponentScored = generateDecisionOutcomeNarration({ ...base, failureContext: 'OPPONENT_SCORED' });
  const distributionLost = generateDecisionOutcomeNarration({ ...base, failureContext: 'DISTRIBUTION_LOST' });

  assert.match(shotSaved, /VISÃO —/);
  assert.match(shotSaved, /goleiro|zaga|arqueiro/i);
  assert.match(opponentScored, /adversário|rival|rede/i);
  assert.match(distributionLost, /adversário|rival|ataque|pressão/i);
  assert.notEqual(shotSaved, opponentScored);
  assert.notEqual(opponentScored, distributionLost);
});


test('shot misses, missed penalty-winning attempts and goalkeeper saves describe different outcomes', () => {
  const base = {
    actionKey: 'finish',
    actionLabel: 'Finalizar buscando o canto',
    statKey: 'attacking' as const,
    minute: 83,
    margin: -3,
    ownGoals: 0,
    opponentGoals: 1,
    result: 'FAILURE' as const,
  };
  const saved = generateDecisionOutcomeNarration({ ...base, failureContext: 'SHOT_SAVED' });
  const wide = generateDecisionOutcomeNarration({ ...base, failureContext: 'SHOT_OFF_TARGET' });
  const penaltyNotWon = generateDecisionOutcomeNarration({
    ...base,
    actionKey: 'dribble-keeper',
    actionLabel: 'Driblar o goleiro e conquistar o pênalti',
    failureContext: 'PENALTY_NOT_WON',
  });

  assert.match(saved, /goleiro|zaga|arqueiro/i);
  assert.match(wide, /trave|meta|direção|por cima|linha de fundo/i);
  assert.match(penaltyNotWon, /penalidade|infração|defesa|falta|jogada/i);
  assert.doesNotMatch(penaltyNotWon, /goleiro leu a batida|chute|finalização/i);
  assert.notEqual(saved, wide);
  assert.notEqual(wide, penaltyNotWon);
});

test('goalkeeper-specific actions use the goalkeeper inner voice grammar', () => {
  const text = generateDecisionOutcomeNarration({
    actionKey: 'gk-penalty-read',
    actionLabel: 'Ler o olhar do batedor e saltar no canto certo',
    statKey: 'defending',
    minute: 88,
    margin: 4,
    ownGoals: 1,
    opponentGoals: 1,
    result: 'SUCCESS',
  });

  assert.match(text, /^LEITURA DEFENSIVA — /);
  assert.match(text, /goleiro|canto|bola|cobrança/i);
});
