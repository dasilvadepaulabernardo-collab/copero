import React, { useState } from 'react';
import { CalendarClock, FastForward, Play, SkipForward, Users } from 'lucide-react';
import { getClubById, getLeagueMeta } from '../game/clubs';
import {
  calculatePlayerMarketValue,
  evaluateAttackingBreakdown,
  evaluateCreativityBreakdown,
  evaluateDefendingBreakdown,
  formatCurrencyCompact,
  getArchetypeLabel,
  getAttributeColorTier,
  getCareerPhase,
  getCompactManualMatchCount,
  getChronologicalTrajectory,
  getNextPlayableFixture,
  getPositionLabel,
  getSeasonProgress,
  COMPACT_SEASON_MANUAL_MATCH_TARGET,
  isCompactSeasonReady,
  sortStandings,
} from '../game/engine';
import { CareerState, PlayerStats, SpecialSkillId } from '../game/types';
import { AttributePentagon } from './AttributePentagon';
import { AttributeProgressionChart } from './AttributeProgressionChart';
import { OverallProgressionChart } from './OverallProgressionChart';
import { ClubCrest } from './ClubCrest';
import { PlayerProfileCard } from './PlayerProfileCard';
import { RatingSummaryChart } from './RatingSummaryChart';
import { SpecialSkillsPanel } from './SpecialSkillsPanel';

interface OverviewTabProps {
  career: CareerState;
  onStartMatch: () => void;
  onQuickSimMatch: () => void;
  onSimSeason: () => void;
  onToggleSeasonMode: () => void;
  onGoToMarket: () => void;
  onLearnSpecialSkill: (skillId: SpecialSkillId) => void;
}

export const OverviewTab: React.FC<OverviewTabProps> = ({
  career,
  onStartMatch,
  onQuickSimMatch,
  onSimSeason,
  onToggleSeasonMode,
  onGoToMarket,
  onLearnSpecialSkill,
}) => {
  const [bootImgError, setBootImgError] = useState(false);
  const [selectedPillar, setSelectedPillar] = useState<
    'attacking' | 'creativity' | 'defending'
  >('attacking');
  const [metricScope, setMetricScope] = useState<'season' | 'career'>('season');
  const currentClub = getClubById(career.clubId);
  const careerPhase = getCareerPhase(career.age);
  const seasonProgress = getSeasonProgress(career);
  const compactMode = career.seasonMode === 'COMPACT';
  const compactManualMatches = getCompactManualMatchCount(career);
  const compactReady = isCompactSeasonReady(career);
  const nextFixture = compactReady ? null : getNextPlayableFixture(career);
  const marketValue = calculatePlayerMarketValue(career);
  const sorted = sortStandings(career.standings);
  const leaguePos = sorted.findIndex((r) => r.clubId === career.clubId) + 1;
  const avgSeasonRating =
    career.seasonMatches > 0
      ? (career.seasonRatingSum / career.seasonMatches).toFixed(1)
      : '—';

  const homeClub = nextFixture ? getClubById(nextFixture.homeClubId) : null;
  const awayClub = nextFixture ? getClubById(nextFixture.awayClubId) : null;

  const statRows: Array<{
    key: keyof PlayerStats;
    label: string;
    value: number;
    subtitle: string;
    selectable?: boolean;
  }> = [
    {
      key: 'attacking',
      label: '1. Shooting',
      value: career.stats.attacking,
      subtitle: 'Gols, finalizações, precisão dos chutes e gols esperados (xG)',
      selectable: true,
    },
    {
      key: 'creativity',
      label: '2. Passing',
      value: career.stats.creativity,
      subtitle: 'Passes decisivos, Assistências, xA, Acerto %, Progressivos e Enfiadas',
      selectable: true,
    },
    {
      key: 'technical',
      label: '3. Dribbling',
      value: career.stats.technical,
      subtitle: 'Dribles completos, conduções e ações no um contra um',
    },
    {
      key: 'defending',
      label: '4. Defending',
      value: career.stats.defending,
      subtitle: 'Desarmes, Interceptações, Cortes, Duelos Aéreos e Bloqueios',
      selectable: true,
    },
    {
      key: 'stamina',
      label: '5. Stamina',
      value: career.stats.stamina,
      subtitle: 'Consumo de energia, recuperação e rendimento físico no fim da partida',
    },
    {
      key: 'tactical',
      label: '6. Intensity',
      value: career.stats.tactical,
      subtitle: 'Pressão, disputas e intensidade das ações sem bola',
    },
  ];

  const attackingSource =
    metricScope === 'season' ? career.seasonAttacking : career.careerAttacking;
  const creativitySource =
    metricScope === 'season' ? career.seasonCreativity : career.careerCreativity;
  const defendingSource =
    metricScope === 'season' ? career.seasonDefending : career.careerDefending;
  const matchesSource =
    metricScope === 'season' ? career.seasonMatches : career.careerMatches;

  const attackingBreakdown = evaluateAttackingBreakdown(
    career.stats.attacking,
    attackingSource,
    matchesSource
  );
  const creativityBreakdown = evaluateCreativityBreakdown(
    career.stats.creativity,
    creativitySource,
    matchesSource
  );
  const defendingBreakdown = evaluateDefendingBreakdown(
    career.stats.defending,
    defendingSource,
    matchesSource
  );

  return (
    <div className="space-y-6">
      {/* Focal Anchor: Next Match Card & Player Info Card */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-7 relative overflow-hidden rounded-xl border border-white/10 bg-[#121A21] flex flex-col justify-between p-6 md:p-7">
          {!bootImgError && (
            <img
              src="/src/assets/images/locker_room_boot_1795528825200.jpg"
              alt="Chuteiras e bola clássica no vestiário antes da partida"
              referrerPolicy="no-referrer"
              onError={() => setBootImgError(true)}
              className="absolute inset-0 w-full h-full object-cover opacity-20 pointer-events-none"
            />
          )}
          <div className="absolute inset-0 bg-gradient-to-r from-[#0B1115]/95 via-[#121A21]/90 to-[#121A21]/75 pointer-events-none" />

          {nextFixture && homeClub && awayClub ? (
            <div className="relative z-10 flex flex-col justify-between h-full space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-300">
                <div>
                  <span
                    className={
                      nextFixture.isKnockout
                        ? 'text-amber-400 font-semibold'
                        : 'text-emerald-400 font-semibold'
                    }
                  >
                    {nextFixture.competitionName}
                  </span>
                  <span className="mx-2 text-slate-500" aria-hidden="true">
                    ·
                  </span>
                  <span>{nextFixture.stageLabel}</span>
                  {nextFixture.isKnockout && (
                    <>
                      <span className="mx-2 text-slate-500" aria-hidden="true">
                        ·
                      </span>
                      <span className="text-amber-300">Jogo Eliminatório</span>
                    </>
                  )}
                </div>
                <span className="font-mono tabular-nums text-slate-400">
                  Temporada {career.season} · {nextFixture.stageLabel}
                </span>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-6">
                <div className="flex items-center gap-4">
                  <ClubCrest club={homeClub} size={52} className="shrink-0" />
                  <div>
                    <div className="text-lg md:text-xl font-bold text-white">
                      {homeClub.name}
                    </div>
                    <div className="text-xs text-slate-400">Mandante</div>
                  </div>
                </div>

                <div
                  className="text-2xl font-bold text-slate-500 font-mono"
                  aria-hidden="true"
                >
                  VS
                </div>

                <div className="flex items-center gap-4">
                  <ClubCrest club={awayClub} size={52} className="shrink-0" />
                  <div>
                    <div className="text-lg md:text-xl font-bold text-white">
                      {awayClub.name}
                    </div>
                    <div className="text-xs text-slate-400">Visitante</div>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-3 pt-2 border-t border-white/10">
                <div className="flex flex-wrap items-center gap-2">
                  {(!compactMode || !compactReady) && (
                    <button
                      type="button"
                      onClick={onQuickSimMatch}
                      data-testid="quick-sim-match"
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#18222B] hover:bg-[#22303C] border border-white/12 text-xs font-medium text-slate-200 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <SkipForward className="w-3.5 h-3.5 text-sky-400" />
                      <span>Simular Jogo</span>
                    </button>
                  )}
                  {!compactMode ? (
                    <button
                      type="button"
                      onClick={onSimSeason}
                      data-testid="sim-season-btn"
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#18222B] hover:bg-[#22303C] border border-amber-400/25 text-xs font-medium text-amber-300 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <FastForward className="w-3.5 h-3.5" />
                      <span>Avançar Temporada</span>
                    </button>
                  ) : compactReady ? (
                    <button
                      type="button"
                      onClick={onSimSeason}
                      data-testid="sim-season-btn"
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-950/45 hover:bg-emerald-900/55 border border-emerald-400/35 text-xs font-medium text-emerald-300 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <FastForward className="w-3.5 h-3.5" />
                      <span>Simular {seasonProgress.remaining} restantes</span>
                    </button>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-white/10 bg-[#18222B] text-xs font-medium text-slate-400 whitespace-nowrap">
                      <FastForward className="w-3.5 h-3.5" />
                      <span>Faltam {COMPACT_SEASON_MANUAL_MATCH_TARGET - compactManualMatches} partidas</span>
                    </span>
                  )}
                  {(!compactMode || !compactReady) && (
                    <button
                      type="button"
                      onClick={onStartMatch}
                      data-testid="play-next-match"
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold transition-colors whitespace-nowrap bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer"
                    >
                      <Play className="w-4 h-4 fill-current" />
                      <span>{compactMode ? `Jogar (${Math.min(compactManualMatches, COMPACT_SEASON_MANUAL_MATCH_TARGET)}/${COMPACT_SEASON_MANUAL_MATCH_TARGET})` : 'Jogar Partida'}</span>
                    </button>
                  )}
                </div>
              </div>
              {compactMode && (
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pt-2 text-xs">
                  <span className="text-slate-400">
                    {compactReady
                      ? `${seasonProgress.remaining} partidas restantes disponíveis para simulação pelo motor da carreira.`
                      : `Jogue manualmente ${COMPACT_SEASON_MANUAL_MATCH_TARGET} partidas antes de simular o restante.`}
                  </span>
                  <span className="font-mono tabular-nums text-emerald-300">
                    {Math.min(compactManualMatches, COMPACT_SEASON_MANUAL_MATCH_TARGET)}/{COMPACT_SEASON_MANUAL_MATCH_TARGET} jogadas
                  </span>
                </div>
              )}
            </div>
          ) : (
            <div className="relative z-10 py-6 space-y-3">
              <h2
                className="text-2xl font-bold text-white"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                {compactReady ? 'Cinco partidas concluídas' : 'Temporada Encerrada'}
              </h2>
              <p className="text-sm text-slate-300">
                {compactReady
                  ? `As ${COMPACT_SEASON_MANUAL_MATCH_TARGET} partidas escolhidas foram disputadas. O motor está pronto para simular as ${seasonProgress.remaining} restantes.`
                  : 'Confira o resumo histórico ou negocie no mercado da bola.'}
              </p>
              {compactReady && seasonProgress.remaining > 0 && (
                <button
                  type="button"
                  onClick={onSimSeason}
                  data-testid="sim-season-btn"
                  className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-500 cursor-pointer"
                >
                  <FastForward className="h-4 w-4" />
                  Simular {seasonProgress.remaining} restantes
                </button>
              )}
            </div>
          )}
        </div>

        {/* Player Profile & Status Card */}
        <div className="lg:col-span-5 flex flex-col">
          <PlayerProfileCard career={career} onGoToMarket={onGoToMarket} />
        </div>
      </div>

      <div className="rounded-xl border border-white/10 bg-[#121A21] px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className={`mt-0.5 rounded-lg p-2 ${compactMode ? 'bg-emerald-500/10 text-emerald-300' : 'bg-slate-700/60 text-slate-300'}`}>
            <CalendarClock className="w-4 h-4" />
          </div>
          <div>
            <div className="text-sm font-semibold text-white">
              {compactMode ? 'Temporada Compacta ativada' : 'Modo tradicional'}
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              {compactMode
                ? `Você joga até ${COMPACT_SEASON_MANUAL_MATCH_TARGET} partidas por temporada; o motor simula as demais.`
                : 'Jogue as partidas normalmente ou avance a temporada com a simulação completa.'}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onToggleSeasonMode}
          data-testid="toggle-season-mode"
          className={`shrink-0 rounded-lg border px-3.5 py-2 text-xs font-semibold transition-colors cursor-pointer ${
            compactMode
              ? 'border-emerald-400/30 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/15'
              : 'border-white/15 bg-[#18222B] text-slate-200 hover:bg-[#22303C]'
          }`}
        >
          {compactMode ? 'Voltar ao tradicional' : 'Ativar temporada compacta'}
        </button>
      </div>

      <section className="rounded-xl border border-[#D6BD83]/20 bg-[#121A21] px-4 py-4" data-testid="team-chemistry-overview">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-[#D6BD83]/20 bg-[#D6BD83]/10 text-[#D6BD83]">
              <Users className="h-5 w-5" />
            </div>
            <div>
              <div className="text-sm font-semibold text-white">Entrosamento da equipe</div>
              <p className="mt-0.5 text-xs text-slate-400">Familiaridade construída com continuidade e boas atuações coletivas.</p>
            </div>
          </div>
          <div className="flex min-w-[190px] items-center gap-3">
            <div className="h-2 flex-1 overflow-hidden rounded-full bg-white/8">
              <div className="h-full rounded-full bg-[#D6BD83] transition-all" style={{ width: `${career.teamChemistry ?? 52}%` }} />
            </div>
            <span className="min-w-[54px] text-right font-mono text-lg font-bold tabular-nums text-[#D6BD83]">{career.teamChemistry ?? 52}<span className="text-xs text-slate-500">/100</span></span>
          </div>
        </div>
        <div className="mt-2 text-[10px] uppercase tracking-wider text-slate-500">{(career.teamChemistry ?? 52) >= 78 ? 'Conexões bem estabelecidas' : (career.teamChemistry ?? 52) >= 55 ? 'Boa continuidade coletiva' : (career.teamChemistry ?? 52) >= 35 ? 'Elenco em adaptação' : 'Familiaridade baixa'}</div>
      </section>

      <SpecialSkillsPanel career={career} onLearn={onLearnSpecialSkill} />

      {/* 5-Column Season KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4 bg-[#121A21] border border-white/10 rounded-xl p-5">
        <div>
          <div className="text-xs text-slate-400">Posição na Liga</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-white mt-1">
            {leaguePos > 0 ? `${leaguePos}º` : '—'}
          </div>
          <div className="text-xs text-slate-400 mt-0.5">
            {career.seasonMatches} jogos na temp.
          </div>
        </div>
        <div>
          <div className="text-xs text-slate-400">Minutos em campo</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-[#D6BD83] mt-1">
            {(career.seasonMinutesPlayed ?? 0).toLocaleString('pt-BR')}'
          </div>
          <div className="text-xs text-slate-400 mt-0.5">
            Carreira: {(career.careerMinutesPlayed ?? 0).toLocaleString('pt-BR')}'
          </div>
        </div>
        <div>
          <div className="text-xs text-slate-400">Gols & Assistências</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-white mt-1">
            {career.seasonGoals}G · {career.seasonAssists}A
          </div>
          <div className="text-xs text-slate-400 mt-0.5">
            {career.knockoutGoals} gols em mata-mata
          </div>
        </div>
        <div>
          <div className="text-xs text-slate-400">Nota Média</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-emerald-400 mt-1">
            {avgSeasonRating}
          </div>
          <div className="text-xs text-slate-400 mt-0.5">
            {career.motmCount}x Craque do Jogo
          </div>
        </div>
        <div>
          <div className="text-xs text-slate-400">Sequência Recente</div>
          <div className="text-xl font-bold font-mono tabular-nums text-white mt-1.5 flex items-center gap-2">
            {career.recentForm.length > 0 ? (
              career.recentForm.map((res, idx) => (
                <span
                  key={idx}
                  className={
                    res === 'V'
                      ? 'text-emerald-400'
                      : res === 'E'
                      ? 'text-amber-300'
                      : 'text-red-400'
                  }
                >
                  {res}
                </span>
              ))
            ) : (
              <span className="text-sm font-sans font-normal text-slate-400">
                Sem jogos ainda
              </span>
            )}
          </div>
          <div className="text-xs text-slate-400 mt-0.5">
            {career.offers.length > 0 ? (
              <button
                type="button"
                onClick={onGoToMarket}
                className="text-amber-400 hover:underline cursor-pointer"
              >
                {career.offers.length} proposta(s) no mercado
              </button>
            ) : (
              `Seleção: ${career.selecaoCaps} jogos`
            )}
          </div>
        </div>
      </div>

      {/* 5 Player Attributes + Performance Factor Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 bg-[#121A21] border border-white/10 rounded-xl p-6 space-y-5">
          <div className="flex items-center justify-between">
            <div>
              <h3
                className="text-xl font-bold text-white"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                6 Atributos do Jogador
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Seis atributos de desempenho para {getPositionLabel(career.position)}
              </p>
            </div>
            <span className="text-xs font-mono tabular-nums text-slate-400">
              Progresso anual {career.xp}%
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-5 items-center">
            <div className="sm:col-span-6">
              <AttributePentagon stats={career.stats} highlightedKey={selectedPillar} />
            </div>

            <div className="sm:col-span-6 space-y-2.5" data-testid="player-6-attributes">
              {[...statRows].sort((a, b) => Number(a.label.match(/^\d+/)?.[0] ?? 0) - Number(b.label.match(/^\d+/)?.[0] ?? 0)).map((row) => {
                const isActive = row.key === selectedPillar;
                const tier = getAttributeColorTier(row.value);
                if (row.selectable) {
                  return (
                    <button
                      key={row.key}
                      type="button"
                      onClick={() =>
                        setSelectedPillar(
                          row.key as 'attacking' | 'creativity' | 'defending'
                        )
                      }
                      aria-pressed={isActive}
                      className={`w-full text-left space-y-1.5 p-2 -mx-2 rounded-lg transition-colors cursor-pointer ${
                        isActive ? 'bg-white/6' : 'hover:bg-white/4'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span
                          className={
                            isActive
                              ? 'text-white font-semibold'
                              : 'text-slate-200 font-medium'
                          }
                        >
                          {row.label}
                        </span>
                        <span
                          className="font-mono tabular-nums font-extrabold text-[11px] px-1.5 py-0.5 rounded-[4px] min-w-[26px] text-center shrink-0"
                          style={{ backgroundColor: tier.bg, color: tier.text }}
                        >
                          {row.value}
                        </span>
                      </div>
                      <div className="h-1.5 rounded-full bg-white/8 overflow-hidden">
                        <div
                          className="h-full transition-all"
                          style={{
                            width: `${row.value}%`,
                            backgroundColor: tier.barBg,
                          }}
                        />
                      </div>
                    </button>
                  );
                }

                return (
                  <div key={row.key} className="space-y-1.5 py-1">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="text-slate-200 font-medium">{row.label}</span>
                      <span
                        className="font-mono tabular-nums font-extrabold text-[11px] px-1.5 py-0.5 rounded-[4px] min-w-[26px] text-center shrink-0"
                        style={{ backgroundColor: tier.bg, color: tier.text }}
                      >
                        {row.value}
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-white/8 overflow-hidden">
                      <div
                        className="h-full transition-all"
                        style={{
                          width: `${row.value}%`,
                          backgroundColor: tier.barBg,
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Faixas de Cores dos Atributos do Jogador */}
          <div className="pt-3 border-t border-white/8 flex flex-wrap items-center gap-2 text-[10px]">
            <span className="text-slate-400 font-semibold uppercase tracking-wider">Cores:</span>
            <span className="inline-flex items-center gap-1 text-slate-300">
              <span className="w-2.5 h-2.5 rounded-[2px] bg-[#7C3AED]" /> 90-100 Roxo
            </span>
            <span className="inline-flex items-center gap-1 text-slate-300">
              <span className="w-2.5 h-2.5 rounded-[2px] bg-[#06B6D4]" /> 80-89 Ciano
            </span>
            <span className="inline-flex items-center gap-1 text-slate-300">
              <span className="w-2.5 h-2.5 rounded-[2px] bg-[#22C55E]" /> 70-79 Verde
            </span>
            <span className="inline-flex items-center gap-1 text-amber-300 font-medium">
              <span className="w-2.5 h-2.5 rounded-[2px] bg-[#DF9C00]" /> 60-69 Amarelo
            </span>
            <span className="inline-flex items-center gap-1 text-slate-300">
              <span className="w-2.5 h-2.5 rounded-[2px] bg-[#94A3B8]" /> &le;59 Cinza
            </span>
          </div>
        </div>

        {/* Active performance breakdown (Shooting, Passing or Defending) */}
        <div
          className="lg:col-span-6 bg-[#121A21] border border-amber-400/25 rounded-xl p-6 space-y-4"
          data-testid={
            selectedPillar === 'attacking'
              ? 'attacking-breakdown-panel'
              : selectedPillar === 'creativity'
              ? 'creativity-breakdown-panel'
              : 'defending-breakdown-panel'
          }
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="text-xs font-semibold text-amber-400">
                {selectedPillar === 'attacking'
                  ? '1. Shooting · Fatores de Desempenho'
                  : selectedPillar === 'creativity'
                  ? '2. Passing · Fatores de Desempenho'
                  : '4. Defending · Fatores de Desempenho'}
              </div>
              <h3
                className="text-xl font-bold text-white mt-0.5"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                {selectedPillar === 'attacking'
                  ? `Raio-X Ofensivo (${attackingBreakdown.effectiveAttacking} em campo)`
                  : selectedPillar === 'creativity'
                  ? `Raio-X de Armação (${creativityBreakdown.effectiveCreativity} em campo)`
                  : `Raio-X Defensivo (${defendingBreakdown.effectiveDefending} em campo)`}
              </h3>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div
                className="flex items-center gap-1 p-1 bg-[#0B1115] rounded-lg border border-white/8"
                role="group"
                aria-label="Selecionar pilar de análise"
              >
                <button
                  type="button"
                  onClick={() => setSelectedPillar('attacking')}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    selectedPillar === 'attacking'
                      ? 'bg-[#18222B] text-amber-300'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Shooting
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedPillar('creativity')}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    selectedPillar === 'creativity'
                      ? 'bg-[#18222B] text-amber-300'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Passing
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedPillar('defending')}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    selectedPillar === 'defending'
                      ? 'bg-[#18222B] text-amber-300'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Defending
                </button>
              </div>

              <div
                className="flex items-center gap-1 p-1 bg-[#0B1115] rounded-lg border border-white/8"
                role="group"
                aria-label="Selecionar recorte estatístico"
              >
                <button
                  type="button"
                  onClick={() => setMetricScope('season')}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    metricScope === 'season'
                      ? 'bg-[#18222B] text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Temporada
                </button>
                <button
                  type="button"
                  onClick={() => setMetricScope('career')}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    metricScope === 'career'
                      ? 'bg-[#18222B] text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Carreira
                </button>
              </div>
            </div>
          </div>

          {selectedPillar === 'attacking' ? (
            <div className="divide-y divide-white/8 text-sm">
              <div className="py-2.5 flex items-center justify-between gap-4">
                <div>
                  <div className="font-medium text-white">Gols Marcados</div>
                  <div className="text-xs text-slate-400">
                    Média de {attackingBreakdown.goalsPerMatch.toFixed(2)} por jogo
                  </div>
                </div>
                <div className="text-lg font-bold font-mono tabular-nums text-white">
                  {attackingBreakdown.goals}
                </div>
              </div>

              <div className="py-2.5 flex items-center justify-between gap-4">
                <div>
                  <div className="font-medium text-white">Chutes no Alvo</div>
                  <div className="text-xs text-slate-400">
                    Precisão ofensiva ·{' '}
                    {attackingBreakdown.shotsOnTargetPerMatch.toFixed(2)}/jogo
                  </div>
                </div>
                <div className="text-lg font-bold font-mono tabular-nums text-white">
                  {attackingBreakdown.shotsOnTarget}
                </div>
              </div>

              <div className="py-2.5 flex items-center justify-between gap-4">
                <div>
                  <div className="font-medium text-white">Gols Esperados (xG)</div>
                  <div className="text-xs text-slate-400">
                    Saldo Gols vs xG:{' '}
                    <span
                      className={
                        attackingBreakdown.goalsMinusXg >= 0
                          ? 'text-emerald-400 font-semibold'
                          : 'text-amber-300 font-semibold'
                      }
                    >
                      {attackingBreakdown.goalsMinusXg >= 0
                        ? `+${attackingBreakdown.goalsMinusXg.toFixed(2)} acima do xG`
                        : `${attackingBreakdown.goalsMinusXg.toFixed(2)} abaixo do xG`}
                    </span>
                  </div>
                </div>
                <div className="text-lg font-bold font-mono tabular-nums text-amber-300">
                  {attackingBreakdown.expectedGoals.toFixed(2)}
                </div>
              </div>

              <div className="py-2.5 flex items-center justify-between gap-4">
                <div>
                  <div className="font-medium text-white">Dribles Completos</div>
                  <div className="text-xs text-slate-400">
                    Superação no 1x1 ·{' '}
                    {attackingBreakdown.dribblesPerMatch.toFixed(2)}/jogo
                  </div>
                </div>
                <div className="text-lg font-bold font-mono tabular-nums text-white">
                  {attackingBreakdown.dribblesCompleted}
                </div>
              </div>

              <div className="py-2.5 flex items-center justify-between gap-4">
                <div>
                  <div className="font-medium text-white">Toques na Área</div>
                  <div className="text-xs text-slate-400">
                    Presença em zona de perigo ·{' '}
                    {attackingBreakdown.touchesInBoxPerMatch.toFixed(2)}/jogo
                  </div>
                </div>
                <div className="text-lg font-bold font-mono tabular-nums text-white">
                  {attackingBreakdown.touchesInBox}
                </div>
              </div>
            </div>
          ) : selectedPillar === 'creativity' ? (
            <div className="divide-y divide-white/8 text-sm">
              <div className="py-2 flex items-center justify-between gap-4">
                <div>
                  <div className="font-medium text-white">
                    Passes Decisivos (Key Passes)
                  </div>
                  <div className="text-xs text-slate-400">
                    Passes que geram finalização ·{' '}
                    {creativityBreakdown.keyPassesPerMatch.toFixed(2)}/jogo
                  </div>
                </div>
                <div className="text-lg font-bold font-mono tabular-nums text-white">
                  {creativityBreakdown.keyPasses}
                </div>
              </div>

              <div className="py-2 flex items-center justify-between gap-4">
                <div>
                  <div className="font-medium text-white">Assistências</div>
                  <div className="text-xs text-slate-400">
                    Passe final para gol ·{' '}
                    {creativityBreakdown.assistsPerMatch.toFixed(2)}/jogo
                  </div>
                </div>
                <div className="text-lg font-bold font-mono tabular-nums text-white">
                  {creativityBreakdown.assists}
                </div>
              </div>

              <div className="py-2 flex items-center justify-between gap-4">
                <div>
                  <div className="font-medium text-white">
                    Assistências Esperadas (xA)
                  </div>
                  <div className="text-xs text-slate-400">
                    Saldo Assistências vs xA:{' '}
                    <span
                      className={
                        creativityBreakdown.assistsMinusXa >= 0
                          ? 'text-emerald-400 font-semibold'
                          : 'text-amber-300 font-semibold'
                      }
                    >
                      {creativityBreakdown.assistsMinusXa >= 0
                        ? `+${creativityBreakdown.assistsMinusXa.toFixed(2)} acima do xA`
                        : `${creativityBreakdown.assistsMinusXa.toFixed(2)} abaixo do xA`}
                    </span>
                  </div>
                </div>
                <div className="text-lg font-bold font-mono tabular-nums text-amber-300">
                  {creativityBreakdown.expectedAssists.toFixed(2)}
                </div>
              </div>

              <div className="py-2 flex items-center justify-between gap-4">
                <div>
                  <div className="font-medium text-white">
                    Taxa de Acerto de Passe
                  </div>
                  <div className="text-xs text-slate-400 font-mono tabular-nums">
                    {creativityBreakdown.passesCompleted}/
                    {creativityBreakdown.passesAttempted} passes certos
                  </div>
                </div>
                <div className="text-lg font-bold font-mono tabular-nums text-emerald-400">
                  {creativityBreakdown.passCompletionRate.toFixed(1)}%
                </div>
              </div>

              <div className="py-2 flex items-center justify-between gap-4">
                <div>
                  <div className="font-medium text-white">Passes Progressivos</div>
                  <div className="text-xs text-slate-400">
                    Quebra de linhas para frente ·{' '}
                    {creativityBreakdown.progressivePassesPerMatch.toFixed(2)}/jogo
                  </div>
                </div>
                <div className="text-lg font-bold font-mono tabular-nums text-white">
                  {creativityBreakdown.progressivePasses}
                </div>
              </div>

              <div className="py-2 flex items-center justify-between gap-4">
                <div>
                  <div className="font-medium text-white">
                    Cruzamentos & Bolas Enfiadas
                  </div>
                  <div className="text-xs text-slate-400">
                    Ruptura aérea ou pelo chão ·{' '}
                    {creativityBreakdown.crossesPerMatch.toFixed(2)}/jogo
                  </div>
                </div>
                <div className="text-lg font-bold font-mono tabular-nums text-white">
                  {creativityBreakdown.crossesAndThroughBalls}
                </div>
              </div>
            </div>
          ) : (
            <div className="divide-y divide-white/8 text-sm">
              <div className="py-2.5 flex items-center justify-between gap-4">
                <div>
                  <div className="font-medium text-white">
                    Desarmes Ganhos (Tackles Won)
                  </div>
                  <div className="text-xs text-slate-400">
                    Retomada direta da posse ·{' '}
                    {defendingBreakdown.tacklesWonPerMatch.toFixed(2)}/jogo
                  </div>
                </div>
                <div className="text-lg font-bold font-mono tabular-nums text-white">
                  {defendingBreakdown.tacklesWon}
                </div>
              </div>

              <div className="py-2.5 flex items-center justify-between gap-4">
                <div>
                  <div className="font-medium text-white">
                    Interceptações (Interceptions)
                  </div>
                  <div className="text-xs text-slate-400">
                    Leitura antecipada de passe ·{' '}
                    {defendingBreakdown.interceptionsPerMatch.toFixed(2)}/jogo
                  </div>
                </div>
                <div className="text-lg font-bold font-mono tabular-nums text-white">
                  {defendingBreakdown.interceptions}
                </div>
              </div>

              <div className="py-2.5 flex items-center justify-between gap-4">
                <div>
                  <div className="font-medium text-white">
                    Cortes / Afastamentos (Clearances)
                  </div>
                  <div className="text-xs text-slate-400">
                    Alívio de pressão no setor defensivo ·{' '}
                    {defendingBreakdown.clearancesPerMatch.toFixed(2)}/jogo
                  </div>
                </div>
                <div className="text-lg font-bold font-mono tabular-nums text-white">
                  {defendingBreakdown.clearances}
                </div>
              </div>

              <div className="py-2.5 flex items-center justify-between gap-4">
                <div>
                  <div className="font-medium text-white">
                    Duelos Aéreos Ganhos
                  </div>
                  <div className="text-xs text-slate-400">
                    Imposição pelo alto e bolas paradas ·{' '}
                    {defendingBreakdown.aerialDuelsWonPerMatch.toFixed(2)}/jogo
                  </div>
                </div>
                <div className="text-lg font-bold font-mono tabular-nums text-sky-300">
                  {defendingBreakdown.aerialDuelsWon}
                </div>
              </div>

              <div className="py-2.5 flex items-center justify-between gap-4">
                <div>
                  <div className="font-medium text-white">
                    Bloqueios & Recuperações
                  </div>
                  <div className="text-xs text-slate-400">
                    Chutes bloqueados e transição defensiva ·{' '}
                    {defendingBreakdown.blocksAndRecoveriesPerMatch.toFixed(2)}/jogo
                  </div>
                </div>
                <div className="text-lg font-bold font-mono tabular-nums text-emerald-400">
                  {defendingBreakdown.blocksAndRecoveries}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      <OverallProgressionChart career={career} />


      <AttributeProgressionChart career={career} />

      {/* Match Rating Summary + Chronological Trajectory Strip */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-7">
          <RatingSummaryChart
            entries={career.recentRatings ?? []}
            seasonMatches={career.seasonMatches}
            seasonRatingSum={career.seasonRatingSum}
          />
        </div>

        <div
          className="lg:col-span-5 bg-[#121A21] border border-white/10 rounded-xl p-6 flex flex-col space-y-4"
          data-testid="overview-trajectory"
        >
          <div>
            <h3
              className="text-lg font-bold text-white"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Trajetória
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Ordem cronológica dos clubes defendidos
            </p>
          </div>

          <div className="space-y-2.5">
            {getChronologicalTrajectory(career).map((stint, index) => {
              const club = getClubById(stint.clubId);
              const seasonText =
                stint.startSeason === stint.endSeason
                  ? `Temp. ${stint.startSeason}`
                  : `Temp. ${stint.startSeason}–${stint.endSeason}`;
              return (
                <div
                  key={stint.id}
                  className="flex items-center justify-between gap-3 p-2.5 rounded-lg bg-[#0B1115] border border-white/8"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="text-[11px] font-mono tabular-nums text-slate-500 w-4 shrink-0">
                      {index + 1}º
                    </span>
                    <ClubCrest club={club} size={28} className="shrink-0" />
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-white truncate flex items-center gap-2">
                        <span className="truncate">{stint.clubName}</span>
                        {stint.isCurrent && (
                          <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded-[4px] bg-emerald-500/20 text-emerald-300 shrink-0">
                            Atual
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-400 truncate">
                        {stint.leagueName} · {seasonText}
                      </div>
                    </div>
                  </div>
                  <div className="text-right font-mono tabular-nums text-xs shrink-0">
                    <div className="font-bold text-white">{stint.matches}J</div>
                    <div className="text-[11px] text-slate-400">
                      {stint.goals}G · {stint.assists}A
                    </div>
                    <div className="text-[10px] text-[#D6BD83]">
                      {(stint.minutesPlayed ?? 0).toLocaleString('pt-BR')} min em campo
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Press & Locker Room Feed */}
      <div className="bg-[#121A21] border border-white/10 rounded-xl p-6 space-y-4">
        <h3
          className="text-xl font-bold text-white"
          style={{ fontFamily: 'var(--font-display)' }}
        >
          Imprensa e Bastidores
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 divide-y md:divide-y-0 divide-white/8">
          {career.news.slice(0, 4).map((item) => (
            <article
              key={item.id}
              className="pt-3 md:pt-0 md:pr-4 space-y-1 border-b border-white/8 md:border-b-0 pb-3 md:pb-0"
            >
              <div className="flex items-center gap-2 text-xs text-slate-400">
                <span className="font-semibold text-emerald-400">
                  {item.category}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">
                  Temp. {item.season} · Rodada {item.round}
                </span>
              </div>
              <h4 className="text-sm font-semibold text-white">{item.title}</h4>
              <p className="text-xs text-slate-300 leading-relaxed">{item.body}</p>
            </article>
          ))}
        </div>
      </div>
    </div>
  );
};
