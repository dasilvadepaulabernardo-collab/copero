import React from 'react';
import {
  ArrowUpRight,
  Brain,
  CheckCircle2,
  CircleDot,
  Crosshair,
  Dumbbell,
  Footprints,
  Shield,
  Sparkles,
  Target,
  Goal,
} from 'lucide-react';
import type { CareerState, PlayerStats, Position, TrainingFocusId } from '../game/types';
import {
  getTrainingFocus,
  getTrainingFociForPosition,
  getTrainingRoleProgress,
  normalizeTrainingState,
  TRAINING_MATCHES_PER_CYCLE,
} from '../game/training';

interface TrainingTabProps {
  career: CareerState;
  onStartFocus: (focusId: TrainingFocusId) => void;
}

const ICONS: Partial<Record<TrainingFocusId, React.ComponentType<{ className?: string }>>> = {
  GOL_GOLEIRO: Goal,
  GOL_LIBERO: Footprints,
  GOL_LINHA: Sparkles,
  ZAG_DEFESA: Shield,
  ZAG_MARCADOR: Crosshair,
  ZAG_SAI_JOGANDO: ArrowUpRight,
  ZAG_ABERTO: Footprints,
  VOL_CONTENCAO: Shield,
  VOL_ZAGA: Shield,
  VOL_ARMADOR_RECUADO: Brain,
  VOL_OPORTUNISTA: Target,
  MEI_ARMADOR: Brain,
  MEI_PELAS_PONTAS: Footprints,
  MEI_ATACANTE_SOMBRA: Crosshair,
  MEI_CAMISA_10: Sparkles,
  ATA_CENTROAVANTE: Goal,
  ATA_OPORTUNISTA: Target,
  ATA_FALSO_9: Brain,
  ATA_PIVO: CircleDot,
  // Icons for old saves that may still have an active training cycle.
  FINISHER: Crosshair,
  PLAYMAKER: Sparkles,
  DRIBBLER: Footprints,
  BALL_WINNER: Shield,
  TACTICIAN: Brain,
  SHOT_STOPPER: Goal,
};
const POSITION_LABELS: Record<Position, string> = {
  GOL: 'Goleiro',
  ZAG: 'Zagueiro',
  VOL: 'Volante',
  MEI: 'Meia ofensivo',
  ATA: 'Atacante',
};


const ATTRIBUTE_LABELS: Record<keyof PlayerStats, string> = {
  attacking: 'Shooting',
  creativity: 'Passing',
  defending: 'Defending',
  technical: 'Dribbling',
  tactical: 'Intensity',
  stamina: 'Stamina',
};

function formatReward(amount: number): string {
  return `+${amount.toFixed(1)}`;
}

export const TrainingTab: React.FC<TrainingTabProps> = ({ career, onStartFocus }) => {
  const training = normalizeTrainingState(career.training);
  const activeFocus = training.activeFocusId
    ? getTrainingFocus(training.activeFocusId)
    : null;
  const activeMastery = activeFocus
    ? getTrainingRoleProgress(activeFocus.id, training.completionsByFocus[activeFocus.id] ?? 0)
    : null;
  const averageScore = training.matchesInCycle > 0
    ? Math.round(training.totalScore / training.matchesInCycle)
    : 0;
  const cycleProgress = (training.matchesInCycle / TRAINING_MATCHES_PER_CYCLE) * 100;
  const lastFocus = training.lastResult
    ? getTrainingFocus(training.lastResult.focusId)
    : null;
  const availableFoci = getTrainingFociForPosition(career.position);

  return (
    <div className="space-y-6" data-testid="training-tab">
      <section className="relative overflow-hidden rounded-xl border border-white/10 bg-[#121A21] p-6 md:p-7">
        <div className="absolute -right-12 -top-16 h-56 w-56 rounded-full bg-emerald-500/10 blur-3xl pointer-events-none" />
        <div className="relative z-10 flex flex-col md:flex-row md:items-end md:justify-between gap-5">
          <div className="max-w-2xl">
            <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.22em] text-emerald-400">
              <Dumbbell className="h-3.5 w-3.5" />
              Desenvolvimento do atleta
            </div>
            <h1 className="mt-2 text-3xl md:text-4xl font-extrabold tracking-tight text-white" style={{ fontFamily: 'var(--font-display)' }}>
              Centro de Treinamento
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-slate-400">
              Escolha uma função tática compatível com sua posição. Cada ciclo equivale a três partidas oficiais, e o desempenho nessas partidas determina quais atributos evoluem.
            </p>
          </div>
          <div className="grid grid-cols-3 gap-2 w-full md:min-w-[270px] md:w-auto">
            <div className="rounded-lg border border-white/8 bg-black/15 px-3 py-2.5">
              <div className="text-[10px] uppercase tracking-wider text-slate-500">Ciclos concluídos</div>
              <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-white">{training.completedCycles}</div>
            </div>
            <div className="rounded-lg border border-[#D6BD83]/20 bg-[#D6BD83]/[0.06] px-3 py-2.5">
              <div className="text-[10px] uppercase tracking-wider text-[#D6BD83]">Pontos especiais</div>
              <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-[#E8D7AA]">{career.specialSkillPoints ?? 0}</div>
            </div>
            <div className="rounded-lg border border-white/8 bg-black/15 px-3 py-2.5">
              <div className="text-[10px] uppercase tracking-wider text-slate-500">Partidas por ciclo</div>
              <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-white">{TRAINING_MATCHES_PER_CYCLE}</div>
            </div>
          </div>
        </div>
      </section>

      {activeFocus && (
        <section className="rounded-xl border border-emerald-400/30 bg-emerald-950/20 p-5 md:p-6" data-testid="active-training-cycle">
          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
            <div>
              <div className="inline-flex items-center gap-2 text-[10px] uppercase tracking-[0.18em] font-bold text-emerald-300">
                <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
                Função em andamento
              </div>
              <h2 className="mt-2 text-2xl font-bold text-white" style={{ fontFamily: 'var(--font-display)' }}>
                {activeFocus.name}
                <span className="ml-2 text-sm font-medium text-emerald-300">· {activeFocus.role}</span>
              </h2>
              <p className="mt-1 max-w-2xl text-sm text-slate-300">{activeFocus.matchObjective}</p>
              <p className="mt-1 text-[11px] text-slate-500">Avalia: {activeFocus.trackedMetrics}</p>
              {activeMastery && activeMastery.maxCompletions !== null && (
                <div className="mt-2 inline-flex flex-wrap items-center gap-2 rounded-lg border border-white/8 bg-black/15 px-2.5 py-1.5 text-[10px]">
                  <span className="text-slate-500">Familiaridade</span>
                  <span className={`font-bold ${activeMastery.isMaxed ? 'text-amber-300' : activeMastery.level === 'ROLE_PLUS' ? 'text-sky-300' : 'text-slate-300'}`}>
                    {activeMastery.label}
                  </span>
                  <span className="text-slate-600">·</span>
                  <span className="font-mono text-slate-400">{Math.min(activeMastery.completedCycles, activeMastery.maxCompletions)}/{activeMastery.maxCompletions} ciclos</span>
                </div>
              )}
            </div>
            <div className="rounded-lg border border-emerald-400/20 bg-black/20 px-3 py-2 text-right shrink-0">
              <div className="text-[10px] uppercase tracking-wider text-slate-500">Média atual</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-emerald-300">{averageScore}<span className="text-xs text-slate-500">/100</span></div>
            </div>
          </div>

          <div className="mt-5">
            <div className="flex items-center justify-between text-xs mb-2">
              <span className="text-slate-300">Progresso do ciclo</span>
              <span className="font-mono tabular-nums text-emerald-300">{training.matchesInCycle}/{TRAINING_MATCHES_PER_CYCLE} partidas</span>
            </div>
            <div className="h-2.5 rounded-full bg-black/35 overflow-hidden">
              <div className="h-full rounded-full bg-emerald-400 transition-all duration-500" style={{ width: `${cycleProgress}%` }} />
            </div>
            <div className="mt-2 flex items-center justify-between gap-3 text-[11px] text-slate-500">
              <span>{training.lastMatchScore === null ? 'Aguardando a primeira partida do ciclo' : `Última partida: ${training.lastMatchScore}/100`}</span>
              <span>Meta para concluir: média 60</span>
            </div>
          </div>

          <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="rounded-lg border border-white/8 bg-black/15 p-3">
              <div className="text-[10px] uppercase tracking-wider text-slate-500">Foco principal</div>
              <div className="mt-1 text-sm font-semibold text-white">{activeFocus.primaryLabel}</div>
              <div className="text-xs text-emerald-300">+0,6 aprovado · +1,0 destaque</div>
            </div>
            <div className="rounded-lg border border-white/8 bg-black/15 p-3">
              <div className="text-[10px] uppercase tracking-wider text-slate-500">Foco complementar</div>
              <div className="mt-1 text-sm font-semibold text-white">{activeFocus.secondaryLabel}</div>
              <div className="text-xs text-emerald-300">+0,1 aprovado · +0,3 destaque</div>
            </div>
          </div>
          <p className="mt-4 text-[11px] leading-relaxed text-slate-500">
            A função permanece ativa até o fim das três partidas. Cada função avalia ações específicas do seu papel tático, usando estatísticas reais e decisões registradas no jogo.
          </p>
        </section>
      )}

      {lastFocus && training.lastResult && (
        <section className={`rounded-xl border p-4 md:p-5 ${training.lastResult.completed ? 'border-emerald-400/25 bg-emerald-950/15' : 'border-amber-400/20 bg-amber-950/10'}`} data-testid="last-training-result">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className={`mt-0.5 rounded-lg p-2 ${training.lastResult.completed ? 'bg-emerald-400/10 text-emerald-300' : 'bg-amber-400/10 text-amber-300'}`}>
                {training.lastResult.completed ? <CheckCircle2 className="h-5 w-5" /> : <CircleDot className="h-5 w-5" />}
              </div>
              <div>
                <div className={`text-[10px] font-bold uppercase tracking-[0.16em] ${training.lastResult.completed ? 'text-emerald-300' : 'text-amber-300'}`}>
                  {training.lastResult.grade === 'EXCELLENT' ? 'Treino concluído · desempenho de destaque' : training.lastResult.completed ? 'Treino concluído' : 'Ciclo concluído · meta não atingida'}
                </div>
                <h3 className="mt-1 font-bold text-white">{lastFocus.name}</h3>
                <p className="mt-0.5 text-xs text-slate-400">Média de {training.lastResult.averageScore}/100 em três partidas.</p>
              </div>
            </div>
            {training.lastResult.completed ? (
              <div className="flex flex-wrap gap-2 sm:justify-end">
                {training.lastResult.rewards.length > 0 ? training.lastResult.rewards.map((reward) => (
                  <span key={reward.attributeKey} className="rounded-md border border-emerald-400/20 bg-emerald-400/8 px-2.5 py-1.5 text-xs font-semibold text-emerald-200">
                    {formatReward(reward.amount)} {ATTRIBUTE_LABELS[reward.attributeKey]}
                  </span>
                )) : <span className="text-xs text-slate-400">Atributos já estavam no limite.</span>}
              </div>
            ) : (
              <span className="text-xs text-amber-200">Nenhum atributo recebido desta vez.</span>
            )}
          </div>
          {training.lastResult.completed ? (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#D6BD83]/25 bg-[#D6BD83]/[0.08] px-3 py-2.5" data-testid="training-special-skill-point-award">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#E8D7AA]">
                <Sparkles className="h-4 w-4" />
                +{training.lastResult.specialSkillPointsEarned ?? 1} ponto de especialidade recebido
              </div>
              <span className="text-xs text-slate-300">Saldo atual: <strong className="text-white">{career.specialSkillPoints ?? 0}</strong></span>
            </div>
          ) : (
            <div className="mt-4 rounded-lg border border-amber-400/20 bg-amber-400/[0.05] px-3 py-2.5 text-xs text-amber-100" data-testid="training-special-skill-point-not-awarded">
              Ciclo não aprovado: média abaixo de 60. Nenhum ponto de especialidade foi concedido.
            </div>
          )}
        </section>
      )}

      <section className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <div className="text-[10px] font-bold uppercase tracking-[0.18em] text-slate-500">Funções táticas individuais</div>
            <h2 className="mt-1 text-xl font-bold text-white" style={{ fontFamily: 'var(--font-display)' }}>
              {activeFocus ? 'Função selecionada' : `Funções para ${POSITION_LABELS[career.position]}`}
            </h2>
          </div>
          <span className="text-[11px] text-slate-500">Uma função por ciclo · somente posições disponíveis</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {availableFoci.map((focus) => {
            const Icon = ICONS[focus.id] ?? Dumbbell;
            const isActive = training.activeFocusId === focus.id;
            const isLocked = Boolean(training.activeFocusId && !isActive);
            const completions = training.completionsByFocus[focus.id] ?? 0;
            const mastery = getTrainingRoleProgress(focus.id, completions);
            const displayedCompletions = mastery.maxCompletions === null
              ? completions
              : Math.min(completions, mastery.maxCompletions);
            const masteryColor = mastery.isMaxed
              ? 'text-amber-300 border-amber-300/20 bg-amber-300/8'
              : mastery.level === 'ROLE_PLUS'
                ? 'text-sky-300 border-sky-300/20 bg-sky-300/8'
                : 'text-slate-300 border-white/10 bg-white/5';
            return (
              <article
                key={focus.id}
                className={`rounded-xl border p-4 flex flex-col min-h-[220px] transition-colors ${
                  isActive
                    ? 'border-emerald-400/35 bg-emerald-950/15'
                    : isLocked
                      ? 'border-white/6 bg-[#101820] opacity-55'
                      : 'border-white/10 bg-[#121A21] hover:border-white/20'
                }`}
                data-testid={`training-focus-${focus.id.toLowerCase()}`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className={`rounded-lg p-2.5 ${isActive ? 'bg-emerald-400/10 text-emerald-300' : 'bg-white/5 text-slate-300'}`}>
                    <Icon className="h-5 w-5" />
                  </div>
                  <div className="text-right">
                    <div className="text-[10px] uppercase tracking-wider text-slate-500">Concluído</div>
                    <div className="font-mono tabular-nums text-sm font-bold text-white">
                      {mastery.maxCompletions === null ? `${completions}x` : `${displayedCompletions}/${mastery.maxCompletions}x`}
                    </div>
                  </div>
                </div>
                <div className="mt-3">
                  <div className="text-[10px] font-bold uppercase tracking-[0.16em] text-emerald-400">{focus.role}</div>
                  <h3 className="mt-1 text-lg font-bold text-white">{focus.name}</h3>
                  <p className="mt-1 text-xs leading-relaxed text-slate-400">{focus.description}</p>
                  <p className="mt-2 text-[10px] leading-relaxed text-slate-500">Avalia: {focus.trackedMetrics}</p>
                  {mastery.maxCompletions !== null && (
                    <div className="mt-3 rounded-lg border border-white/8 bg-black/20 px-3 py-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] uppercase tracking-wider text-slate-500">Familiaridade</span>
                        <span className={`rounded-md border px-2 py-0.5 text-[10px] font-bold ${masteryColor}`}>{mastery.label}</span>
                      </div>
                      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/8">
                        <div className={`h-full rounded-full transition-all ${mastery.isMaxed ? 'bg-amber-300' : mastery.level === 'ROLE_PLUS' ? 'bg-sky-300' : 'bg-emerald-400'}`} style={{ width: `${mastery.progressPercent}%` }} />
                      </div>
                      <div className="mt-1.5 text-[10px] text-slate-500">
                        {mastery.isMaxed
                          ? 'Role++ alcançado · limite de treino atingido'
                          : `Mais ${mastery.cyclesToNextMilestone} ${mastery.cyclesToNextMilestone === 1 ? 'ciclo aprovado' : 'ciclos aprovados'} para ${mastery.nextMilestone}`}
                      </div>
                    </div>
                  )}
                </div>
                <div className="mt-auto pt-4">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="text-slate-400">Atributos desenvolvidos</span>
                    <span className="text-emerald-300 font-semibold">{focus.primaryLabel} + {focus.secondaryLabel}</span>
                  </div>
                  <div className="mt-2 flex items-center justify-between gap-2">
                    <div className="text-[10px] text-slate-500">3 partidas · média mínima 60</div>
                    {isActive ? (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-300">
                        <CheckCircle2 className="h-3.5 w-3.5" /> Em andamento
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onStartFocus(focus.id)}
                        disabled={isLocked || mastery.isMaxed}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        {mastery.isMaxed ? 'Role++ atingido' : <>Iniciar função <ArrowUpRight className="h-3.5 w-3.5" /></>}
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      <section className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        <div className="rounded-xl border border-white/10 bg-[#121A21] p-5">
          <div className="flex items-center gap-2 text-slate-200">
            <Target className="h-4 w-4 text-emerald-400" />
            <h2 className="font-bold">Como o desenvolvimento funciona</h2>
          </div>
          <div className="mt-4 space-y-3 text-xs leading-relaxed text-slate-400">
            <div className="flex gap-3"><span className="font-mono text-emerald-300">01</span><p>Escolha uma função disponível para sua posição e mantenha esse foco durante três partidas.</p></div>
            <div className="flex gap-3"><span className="font-mono text-emerald-300">02</span><p>O Copero calcula uma nota de treino de 0 a 100 usando os dados individuais de cada partida.</p></div>
            <div className="flex gap-3"><span className="font-mono text-emerald-300">03</span><p>Com média 60, o ciclo é aprovado e conta para a familiaridade. Com média 82, você recebe a recompensa máxima.</p></div>
            <div className="flex gap-3"><span className="font-mono text-emerald-300">04</span><p>Cada função tem um limite próprio de ciclos aprovados. Ao atingir Role++, não é mais possível treinar aquela função.</p></div>
          </div>
        </div>
        <div className="rounded-xl border border-white/10 bg-[#121A21] p-5">
          <div className="flex items-center gap-2 text-slate-200">
            <Sparkles className="h-4 w-4 text-amber-300" />
            <h2 className="font-bold">Recompensas por desempenho</h2>
          </div>
          <div className="mt-4 space-y-3">
            <div className="flex items-center justify-between gap-3 rounded-lg bg-black/15 px-3 py-2.5">
              <div><div className="text-sm font-semibold text-white">Ciclo aprovado</div><div className="text-[11px] text-slate-500">Média entre 60 e 81</div></div>
              <div className="text-right text-xs font-semibold text-emerald-300">+0,6 principal<br />+0,1 complementar</div>
            </div>
            <div className="flex items-center justify-between gap-3 rounded-lg bg-black/15 px-3 py-2.5">
              <div><div className="text-sm font-semibold text-white">Desempenho de destaque</div><div className="text-[11px] text-slate-500">Média a partir de 82</div></div>
              <div className="text-right text-xs font-semibold text-emerald-300">+1,0 principal<br />+0,3 complementar</div>
            </div>
            <div className="rounded-lg border border-white/8 bg-black/15 px-3 py-2.5">
              <div className="text-xs font-semibold text-white">Familiaridade da função</div>
              <div className="mt-1 text-[11px] text-slate-400">Base → Role+ → Role++</div>
              <div className="mt-1 text-[11px] leading-relaxed text-slate-500">As funções exigem de 4 a 6 ciclos aprovados para chegar ao Role++. Abaixo de 60, o ciclo não aumenta a familiaridade. Os atributos continuam limitados a 100.</div>
            </div>
          </div>
        </div>
      </section>

      {training.history.length > 0 && (
        <section className="rounded-xl border border-white/10 bg-[#121A21] p-5">
          <div className="flex items-center gap-2">
            <CircleDot className="h-4 w-4 text-slate-400" />
            <h2 className="font-bold text-white">Histórico de treinamento</h2>
          </div>
          <div className="mt-3 divide-y divide-white/6">
            {[...training.history].reverse().slice(0, 5).map((entry) => {
              const focus = getTrainingFocus(entry.focusId);
              return (
                <div key={entry.id} className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 py-3 first:pt-0 last:pb-0">
                  <div>
                    <div className="text-sm font-semibold text-white">{focus.name} <span className="text-xs font-normal text-slate-500">· Temporada {entry.season}</span></div>
                    <div className="text-[11px] text-slate-500">Média {entry.averageScore}/100 · Partida {entry.careerMatch}</div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {entry.completed ? entry.rewards.map((reward) => (
                      <span key={reward.attributeKey} className="text-[11px] text-emerald-300">{formatReward(reward.amount)} {ATTRIBUTE_LABELS[reward.attributeKey]}</span>
                    )) : <span className="text-[11px] text-amber-300">Sem bônus</span>}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
};
