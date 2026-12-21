import React from 'react';
import { Check, Lock, Sparkles } from 'lucide-react';
import type { CareerState, SpecialSkillId } from '../game/types';
import { getSpecialSkillsForPosition, getSpecialSkillTriggerDescription } from '../game/specialSkills';
import { normalizeTrainingState, TRAINING_MATCHES_PER_CYCLE } from '../game/training';

interface SpecialSkillsPanelProps {
  career: CareerState;
  onLearn: (skillId: SpecialSkillId) => void;
}

export const SpecialSkillsPanel: React.FC<SpecialSkillsPanelProps> = ({ career, onLearn }) => {
  const catalog = getSpecialSkillsForPosition(career.position);
  const learned = new Set(career.specialSkills ?? []);
  const available = catalog.filter((skill) => !learned.has(skill.id));
  const points = career.specialSkillPoints ?? 0;
  const training = normalizeTrainingState(career.training);
  const matchesInCurrentCycle = training.activeFocusId ? training.matchesInCycle : 0;

  return (
    <section
      className="rounded-xl border border-[#D6BD83]/20 bg-[#121A21] p-4 sm:p-5 space-y-4"
      data-testid="special-skills-panel"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-[#D6BD83]/20 bg-[#D6BD83]/10 text-[#D6BD83]">
            <Sparkles className="h-5 w-5" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-white">Habilidades especiais</h3>
            <p className="mt-0.5 text-xs text-slate-400">Especialidades que diferenciam seu estilo de jogo.</p>
          </div>
        </div>
        <div className="rounded-lg border border-[#D6BD83]/20 bg-[#D6BD83]/8 px-3 py-2 text-right">
          <div className="text-[10px] uppercase tracking-wider text-slate-400">Pontos de especialidade</div>
          <div className="font-mono text-lg font-bold tabular-nums text-[#D6BD83]">{points}</div>
        </div>
      </div>

      <div className="rounded-lg border border-[#D6BD83]/25 bg-[#D6BD83]/[0.07] p-3 space-y-3" data-testid="special-skill-points-howto">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="text-xs font-bold uppercase tracking-wider text-[#E8D7AA]">Como ganhar pontos</h4>
            <p className="mt-1 text-[11px] leading-relaxed text-slate-300">
              Escolha uma função em <strong className="text-white">Treino</strong> e complete {TRAINING_MATCHES_PER_CYCLE} partidas oficiais. Com média mínima de <strong className="text-white">60/100</strong>, o ciclo é aprovado e concede imediatamente <strong className="text-[#E8D7AA]">+1 ponto de especialidade</strong>. A média de 82+ também dá a recompensa máxima de atributos.
            </p>
          </div>
          <div className="shrink-0 rounded-md border border-[#D6BD83]/25 bg-black/20 px-3 py-2 text-center">
            <div className="text-[9px] uppercase tracking-wider text-slate-400">Ciclos aprovados</div>
            <div className="font-mono text-xl font-bold text-[#E8D7AA]">{training.completedCycles}</div>
          </div>
        </div>
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2 text-[11px]">
            <span className="font-medium text-slate-200">Pontos disponíveis agora</span>
            <strong className="font-mono text-[#E8D7AA]">{points}</strong>
          </div>
          <p className="text-[10px] leading-relaxed text-slate-400">
            Cada ciclo aprovado concede 1 ponto, independentemente da função escolhida. Um ciclo com média abaixo de 60 não concede ponto. Cada habilidade custa 1 ponto e só pode ser aprendida se for compatível com sua posição.
          </p>
          {training.activeFocusId && (
            <p className="text-[10px] text-slate-400">
              Ciclo atual: <strong className="text-white">{matchesInCurrentCycle}/{TRAINING_MATCHES_PER_CYCLE} partidas concluídas</strong> — se a média final chegar a 60, você recebe +1 ponto.
            </p>
          )}
        </div>
      </div>

      <div>
        <div className="mb-2 flex items-center justify-between gap-2">
          <h4 className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Aprendidas</h4>
          <span className="text-[10px] text-slate-500">{learned.size}/{catalog.length} compatíveis com {career.position}</span>
        </div>
        {learned.size > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {catalog.filter((skill) => learned.has(skill.id)).map((skill) => (
              <div key={skill.id} className="rounded-lg border border-emerald-400/20 bg-emerald-400/5 p-3" data-testid={`special-skill-known-${skill.id}`}>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-white">{skill.name}</span>
                  <Check className="h-4 w-4 shrink-0 text-emerald-300" />
                </div>
                <p className="mt-1 text-xs leading-relaxed text-slate-400">{skill.description}</p>
                <div className="mt-1 text-[9px] uppercase tracking-wider text-slate-500">{skill.pesName}</div>
                <div className="mt-2 text-[10px] font-medium uppercase tracking-wide text-emerald-300/80">{skill.effect}</div>
                <div className="mt-1 text-[10px] leading-relaxed text-slate-500">Ativa em: {getSpecialSkillTriggerDescription(skill.id)}.</div>
              </div>
            ))}
          </div>
        ) : (
          <p className="rounded-lg border border-white/8 bg-black/10 px-3 py-3 text-xs text-slate-400">Nenhuma habilidade especial aprendida ainda.</p>
        )}
      </div>

      <div>
        <div className="mb-2 flex items-center justify-between gap-2">
          <h4 className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Disponíveis para aprender</h4>
          <span className="text-[10px] text-slate-500">Custo: 1 ponto</span>
        </div>
        {available.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {available.map((skill) => (
              <div key={skill.id} className="rounded-lg border border-white/8 bg-black/10 p-3" data-testid={`special-skill-available-${skill.id}`}>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-sm font-semibold text-slate-200">{skill.name}</div>
                    <p className="mt-1 text-xs leading-relaxed text-slate-400">{skill.description}</p>
                    <div className="mt-1 text-[9px] uppercase tracking-wider text-slate-500">{skill.pesName}</div>
                    <div className="mt-2 text-[10px] font-medium uppercase tracking-wide text-[#D6BD83]">{skill.effect}</div>
                    <div className="mt-1 text-[10px] leading-relaxed text-slate-500">Ativa em: {getSpecialSkillTriggerDescription(skill.id)}.</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onLearn(skill.id)}
                    disabled={points < 1}
                    aria-label={`Aprender ${skill.name}`}
                    data-testid={`learn-special-skill-${skill.id}`}
                    className="inline-flex shrink-0 items-center gap-1 rounded-md border border-[#D6BD83]/25 bg-[#D6BD83]/10 px-2 py-1.5 text-[10px] font-semibold text-[#E8D7AA] transition-colors hover:bg-[#D6BD83]/20 disabled:cursor-not-allowed disabled:border-white/8 disabled:bg-white/5 disabled:text-slate-500"
                  >
                    {points > 0 ? <Sparkles className="h-3 w-3" /> : <Lock className="h-3 w-3" />}
                    {points > 0 ? 'Aprender' : 'Sem pontos'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="rounded-lg border border-emerald-400/15 bg-emerald-400/5 px-3 py-3 text-xs text-emerald-200">Você já aprendeu todas as habilidades disponíveis para sua posição.</p>
        )}
      </div>

      <p className="text-[10px] leading-relaxed text-slate-500">
        Durante a partida, opções compatíveis são identificadas antes da escolha. Depois da rolagem, o resultado informa se a habilidade reduziu o alvo do 2D6 ou se já estava no limite mínimo. No máximo uma habilidade concede bônus por decisão; habilidades não aumentam atributos nem Overall.
      </p>
    </section>
  );
};
