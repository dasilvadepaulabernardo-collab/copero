import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeGeneratedScenario } from './realtimeScenarioAI';
import type { DecisionMoment } from './types';

const decision: DecisionMoment = {
  id: 'decision-1',
  minute: 16,
  scenarioLabel: 'Falta Perigosa',
  title: 'Cobrança perto da área',
  context: 'O time tem uma chance de bola parada.',
  options: [
    {
      id: 'shoot', label: 'Bater direto', detail: 'Finalize buscando o canto.',
      statKey: 'attacking', statValue: 70, targetValue: 80, requiredRoll: 10,
      successRate: 8, rewardType: 'GOAL', riskLevel: 'OUSADA', xpGain: 4,
    },
    {
      id: 'pass', label: 'Cruzar na área', detail: 'Procure um companheiro livre.',
      statKey: 'creativity', statValue: 70, targetValue: 75, requiredRoll: 5,
      successRate: 72, rewardType: 'ASSIST', riskLevel: 'EQUILIBRADA', xpGain: 3,
    },
    {
      id: 'layoff', label: 'Tocar curto', detail: 'Prepare uma jogada ensaiada.',
      statKey: 'tactical', statValue: 70, targetValue: 72, requiredRoll: 2,
      successRate: 100, rewardType: 'KEY_PLAY', riskLevel: 'SEGURA', xpGain: 2,
    },
  ],
};

test('normalizes a complete scenario while preserving the game action IDs', () => {
  const result = normalizeGeneratedScenario({
    scenarioLabel: 'Bola parada decisiva',
    title: 'A barreira se abre',
    context: 'O goleiro se posiciona e o estádio prende a respiração.',
    options: [
      { id: 'shoot', label: 'Bater colocado', detail: 'Busque o lado do goleiro.' },
      { id: 'pass', label: 'Cruzar fechado', detail: 'Ataque a primeira trave.' },
      { id: 'layoff', label: 'Tocar para trás', detail: 'Encontre o companheiro na entrada.' },
    ],
  }, decision);

  assert.ok(result);
  assert.equal(result.title, 'A barreira se abre');
  assert.deepEqual(result.options.map((option) => option.id), ['shoot', 'pass', 'layoff']);
  assert.equal(result.partial, false);
});

test('accepts wrapped data and renamed narrative/option fields', () => {
  const result = normalizeGeneratedScenario({
    data: {
      scenario: {
        label: 'Mano a mano',
        heading: 'O zagueiro dá o bote',
        narrative: 'Você recebe em velocidade e fica frente a frente com o marcador.',
        choices: [
          { actionId: 'shoot', action: 'Cortar para dentro', description: 'Mude a direção no último instante.' },
          { actionId: 'pass', action: 'Tocar de primeira', description: 'Ache a ultrapassagem.' },
          { actionId: 'layoff', action: 'Proteger a bola', description: 'Espere a aproximação.' },
        ],
      },
    },
  }, decision);

  assert.ok(result);
  assert.equal(result.title, 'O zagueiro dá o bote');
  assert.equal(result.options[0].label, 'Cortar para dentro');
  assert.equal(result.options[2].detail, 'Espere a aproximação.');
});

test('keeps generated narrative when some options are missing', () => {
  const result = normalizeGeneratedScenario({
    title: 'O goleiro hesita',
    context: 'A barreira salta e uma fresta aparece no canto esquerdo.',
    options: [{ label: 'Bater rasteiro', detail: 'Surpreenda o goleiro.' }],
  }, decision);

  assert.ok(result);
  assert.equal(result.title, 'O goleiro hesita');
  assert.equal(result.options.length, 3);
  assert.equal(result.options[1].label, 'Cruzar na área');
  assert.equal(result.partial, true);
});

test('extracts a JSON string forwarded inside a raw Gemini envelope', () => {
  const result = normalizeGeneratedScenario({
    candidates: [{
      content: {
        parts: [{ text: JSON.stringify({
          title: 'A defesa se adianta',
          context: 'O espaço aparece nas costas da última linha.',
        }) }],
      },
    }],
  }, decision);

  assert.ok(result);
  assert.equal(result.title, 'A defesa se adianta');
  assert.equal(result.partial, true);
});
