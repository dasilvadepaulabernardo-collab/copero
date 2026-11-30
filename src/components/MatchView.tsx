import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { FastForward, Pause, Play, Trophy } from 'lucide-react';
import { playActionTick, playGoalFanfare, playWhistle } from '../game/audio';
import { getClubById } from '../game/clubs';
import {
  advanceMatchMinute,
  calculateClubStrength,
  calculateMinutesDevelopmentXp,
  getPlayingTimeContext,
  getMatchRatingBreakdown,
  resolveDecisionMoment,
  simulateRemainderOfMatch,
} from '../game/engine';
import { cryptoRandom } from '../game/rng';
import { CareerState, LiveMatchState, PlayerStats, PlayerAttributeValues } from '../game/types';
import { buildPostMatchPlayerRatings } from '../game/matchPlayerProfiles';
import type { WorldPlayer } from '../game/worldFootball';
import { ClubCrest } from './ClubCrest';
import { MatchMomentumChart } from './MatchMomentumChart';
import { getTeamAttackingDirection } from '../game/tacticalPositioning';
import { PitchCanvas } from './PitchCanvas';
import { PlayerProfileModal } from './PlayerProfileModal';
import { getMatchConditionProfile } from '../game/classicFootball';
import classicMatchdayBackground from '../assets/images/classic-matchday-tunnel.webp';

const STAT_SHORT_LABELS: Record<keyof PlayerStats, string> = {
  attacking: 'Ataque',
  creativity: 'Criatividade',
  defending: 'Defesa',
  technical: 'Técnica',
  tactical: 'Tática',
};

interface MatchViewProps {
  career: CareerState;
  initialMatch: LiveMatchState;
  onFinishMatch: (finalMatch: LiveMatchState) => void;
  onMatchUpdate: (updatedMatch: LiveMatchState) => void;
  onPlayerAttributesGenerated: (playerId: string, attributes: PlayerAttributeValues, rosterPlayer: WorldPlayer) => void;
}

export const MatchView: React.FC<MatchViewProps> = ({
  career,
  initialMatch,
  onFinishMatch,
  onMatchUpdate,
  onPlayerAttributesGenerated,
}) => {
  const [match, setMatch] = useState<LiveMatchState>(initialMatch);
  const [paused, setPaused] = useState(true);
  const [showPreMatch, setShowPreMatch] = useState(true);
  const [speedMultiplier, setSpeedMultiplier] = useState<1 | 2>(1);
  const [recentGoalTeam, setRecentGoalTeam] = useState<'HOME' | 'AWAY' | null>(null);
  const [ratingTeam, setRatingTeam] = useState<'HOME' | 'AWAY'>(initialMatch.playerIsHome ? 'HOME' : 'AWAY');
  const [selectedProfileId, setSelectedProfileId] = useState<string | null>(null);
  const prevGoalsRef = useRef({
    home: initialMatch.homeGoals,
    away: initialMatch.awayGoals,
  });

  const homeClub = getClubById(match.homeClubId);
  const awayClub = getClubById(match.awayClubId);
  const postMatchPlayers = useMemo(
    () => match.finished ? buildPostMatchPlayerRatings(match, career) : [],
    [match, career]
  );
  const selectedProfile = postMatchPlayers.find((entry) => entry.id === selectedProfileId) ?? null;
  const playerClub = match.playerIsHome ? homeClub : awayClub;
  const playerMinutesTarget = match.playerMinutesTarget ?? 90;
  const conditionProfile = getMatchConditionProfile(match.preMatchCondition);
  const teamChemistry = match.teamChemistryAtKickoff ?? career.teamChemistry ?? 52;
  const energyAtKickoff = match.energyAtKickoff ?? career.energy;
  const recoveredEnergy = Math.max(0, energyAtKickoff - career.energy);
  const conditionColor = conditionProfile.tone === 'excellent' || conditionProfile.tone === 'positive'
    ? '#6EE7A8'
    : conditionProfile.tone === 'warning'
      ? '#F6C66A'
      : conditionProfile.tone === 'danger'
        ? '#F18D86'
        : '#CBD5E1';
  const minutesDevelopmentXp = calculateMinutesDevelopmentXp(match.minutesPlayed ?? 0);
  const playingTimeStatus = match.playerRedCard
    ? 'Expulso'
    : match.playerSubstituted
      ? `Substituído aos ${playerMinutesTarget}'`
      : match.finished
        ? 'Apito final'
        : 'Em campo';

  const handleKickoff = () => {
    playWhistle();
    setShowPreMatch(false);
    setPaused(false);
  };

  // Publish the actual completed match to App before the post-match UI can
  // navigate away. Without this, App only knows the stale initialMatch object.
  useLayoutEffect(() => {
    if (match.finished) onMatchUpdate(match);
  }, [match, onMatchUpdate]);

  useEffect(() => {
    if (
      match.homeGoals > prevGoalsRef.current.home ||
      match.awayGoals > prevGoalsRef.current.away
    ) {
      const scoringSide =
        match.homeGoals > prevGoalsRef.current.home ? 'HOME' : 'AWAY';
      setRecentGoalTeam(scoringSide);
      playGoalFanfare();
      const t = setTimeout(() => setRecentGoalTeam(null), 900);
      prevGoalsRef.current = { home: match.homeGoals, away: match.awayGoals };
      return () => clearTimeout(t);
    }
    prevGoalsRef.current = { home: match.homeGoals, away: match.awayGoals };
  }, [match.homeGoals, match.awayGoals]);

  useEffect(() => {
    if (paused || match.finished || match.pendingDecision) return;
    const intervalMs = speedMultiplier === 2 ? 105 : 210;
    const timer = window.setInterval(() => {
      setMatch((prev) => {
        if (prev.finished || prev.pendingDecision) return prev;
        return advanceMatchMinute(prev, career, cryptoRandom, 1.5);
      });
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [paused, speedMultiplier, match.finished, match.pendingDecision, career]);

  const handleDecisionChoice = (optionId: string) => {
    playActionTick();
    // A resolução, o veredito e a explicação são locais e determinísticos.
    // Gemini fica reservado à lore e aos grandes marcos da carreira.
    setMatch(resolveDecisionMoment(match, optionId, career));
  };

  const handleSimulateRest = () => {
    playWhistle();
    setMatch((prev) => simulateRemainderOfMatch(prev, career));
  };

  const playerWon =
    (match.playerIsHome && match.homeGoals > match.awayGoals) ||
    (!match.playerIsHome && match.awayGoals > match.homeGoals) ||
    match.penaltiesResult?.winnerId === career.clubId;

  const passAccuracy =
    match.playerCreativity.passesAttempted > 0
      ? Math.round(
          (match.playerCreativity.passesCompleted /
            match.playerCreativity.passesAttempted) *
            100
        )
      : 0;

  return (
    <section className="space-y-4" aria-label="Simulador de Partida ao Vivo">
      {showPreMatch && (
        <div className="fixed inset-0 z-[100] overflow-y-auto bg-[#070D0B]/95 px-3 py-5 backdrop-blur-sm md:px-6 md:py-8" data-testid="classic-matchday-intro">
          <div className="mx-auto flex min-h-full max-w-6xl items-center">
            <div className="w-full overflow-hidden rounded-2xl border border-[#D6BD83]/30 bg-[#101A19] shadow-[0_30px_100px_rgba(0,0,0,0.55)]">
              <div
                className="relative flex min-h-[370px] flex-col justify-between bg-cover bg-center p-5 md:min-h-[440px] md:p-9"
                style={{ backgroundImage: `linear-gradient(90deg, rgba(5,12,10,.94) 0%, rgba(5,12,10,.78) 48%, rgba(5,12,10,.38) 100%), linear-gradient(0deg, rgba(5,12,10,.72), transparent 55%), url(${classicMatchdayBackground})` }}
              >
                <div className="relative z-10 flex flex-wrap items-center justify-between gap-2 text-[10px] font-bold uppercase tracking-[0.24em] text-[#E2C88F]">
                  <span>Copero · Matchday</span>
                  <span>Temporada {career.season} · {match.stageLabel}</span>
                </div>
                <div className="relative z-10 space-y-7">
                  <div className="text-center text-xs font-semibold uppercase tracking-[0.34em] text-white/65">Apresentação da partida</div>
                  <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 md:gap-8">
                    <div className="flex flex-col items-center gap-3 text-center">
                      <div className="flex h-20 w-20 items-center justify-center rounded-2xl border border-white/15 bg-black/25 p-3 backdrop-blur-sm md:h-28 md:w-28">
                        <ClubCrest club={homeClub} size={88} className="max-h-full max-w-full" />
                      </div>
                      <div>
                        <div className="text-base font-black text-white md:text-2xl">{homeClub.name}</div>
                        <div className="mt-1 text-[10px] uppercase tracking-[0.2em] text-white/55">Mandante</div>
                      </div>
                    </div>
                    <div className="pb-8 text-center">
                      <div className="font-mono text-3xl font-black italic text-[#E6D3A5] md:text-5xl">VS</div>
                      <div className="mt-2 text-[9px] font-bold uppercase tracking-[0.2em] text-white/50">{match.isKnockout ? 'Mata-mata' : 'Partida oficial'}</div>
                    </div>
                    <div className="flex flex-col items-center gap-3 text-center">
                      <div className="flex h-20 w-20 items-center justify-center rounded-2xl border border-white/15 bg-black/25 p-3 backdrop-blur-sm md:h-28 md:w-28">
                        <ClubCrest club={awayClub} size={88} className="max-h-full max-w-full" />
                      </div>
                      <div>
                        <div className="text-base font-black text-white md:text-2xl">{awayClub.name}</div>
                        <div className="mt-1 text-[10px] uppercase tracking-[0.2em] text-white/55">Visitante</div>
                      </div>
                    </div>
                  </div>
                  <div className="text-center">
                    <div className="text-sm font-semibold text-white md:text-base">{match.competitionName}</div>
                    <div className="mt-1 text-xs text-white/55">{match.stageLabel} · {match.playerIsHome ? 'Você joga em casa' : 'Você joga fora'}</div>
                  </div>
                </div>
                <div className="absolute inset-0 bg-gradient-to-t from-[#07100E]/35 to-transparent" />
              </div>

              <div className="grid gap-0 border-t border-white/10 md:grid-cols-2">
                <div className="space-y-3 border-b border-white/10 p-5 md:border-b-0 md:border-r md:p-6">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <div className="text-[10px] font-bold uppercase tracking-[0.2em] text-slate-500">Condição do jogador</div>
                      <div className="mt-1 text-sm text-slate-300">{career.playerName} · {career.position}</div>
                    </div>
                    <div className="text-right">
                      <div className="font-mono text-3xl font-black leading-none" style={{ color: conditionColor }}>{conditionProfile.arrows}</div>
                      <div className="mt-1 text-[10px] font-bold uppercase tracking-wider" style={{ color: conditionColor }}>{conditionProfile.label}</div>
                    </div>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-white/8">
                    <div className="h-full rounded-full transition-all" style={{ width: `${energyAtKickoff}%`, background: conditionColor }} />
                  </div>
                  <p className="text-xs leading-relaxed text-slate-400">{conditionProfile.description} Energia no início: {energyAtKickoff}%{match.restDaysBeforeMatch ? ` · ${match.restDaysBeforeMatch} dias de descanso (+${recoveredEnergy})` : ''} · Moral: {career.morale}%.</p>
                </div>
                <div className="space-y-3 p-5 md:p-6">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <div className="text-[10px] font-bold uppercase tracking-[0.2em] text-slate-500">Entrosamento da equipe</div>
                      <div className="mt-1 text-sm font-semibold text-white">{teamChemistry >= 78 ? 'Conexões bem estabelecidas' : teamChemistry >= 55 ? 'Boa continuidade coletiva' : teamChemistry >= 35 ? 'Em adaptação' : 'Pouca familiaridade'}</div>
                    </div>
                    <div className="font-mono text-2xl font-bold text-[#D6BD83]">{teamChemistry}<span className="text-sm text-slate-500">/100</span></div>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-white/8">
                    <div className="h-full rounded-full bg-[#D6BD83]" style={{ width: `${teamChemistry}%` }} />
                  </div>
                  <p className="text-xs leading-relaxed text-slate-400">A familiaridade coletiva influencia discretamente tabelas, apoios, passes combinados e a circulação da bola.</p>
                </div>
              </div>

              <div className="flex flex-col gap-3 border-t border-white/10 bg-[#0B1211] p-5 md:flex-row md:items-center md:justify-between md:px-6">
                <p className="max-w-xl text-[11px] leading-relaxed text-slate-500">A condição é temporária e muda a cada partida. O entrosamento cresce com continuidade e desempenho coletivo, e diminui quando você troca de clube.</p>
                <button type="button" onClick={handleKickoff} className="inline-flex shrink-0 items-center justify-center gap-2 rounded-lg border border-[#E4CB91]/50 bg-[#C8A968] px-6 py-3 text-xs font-black uppercase tracking-[0.16em] text-[#15130E] shadow-lg transition hover:bg-[#E2C58A]" data-testid="start-match-kickoff">
                  <Play className="h-4 w-4 fill-current" /> Entrar em campo
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      {/* Scoreboard Header */}
      <div className="match-broadcast-scoreboard bg-[#121A21] border border-white/10 rounded-xl p-4 md:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-white/8 text-xs text-slate-400">
          <div className="flex items-center gap-2 font-medium text-slate-200">
            <span
              className={
                match.isKnockout ? 'text-amber-400 font-semibold' : 'text-emerald-400 font-semibold'
              }
            >
              {match.competitionName}
            </span>
            <span aria-hidden="true">·</span>
            <span>{match.stageLabel}</span>
            {match.isKnockout && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-amber-300">Mata-Mata Decisivo</span>
              </>
            )}
          </div>
          <div className="flex flex-wrap items-center justify-end gap-2">
            <span className="rounded-md border border-white/10 bg-white/5 px-2 py-1 text-[10px] font-semibold" style={{ color: conditionColor }}>
              {conditionProfile.arrows} {conditionProfile.label}
            </span>
            <span className="rounded-md border border-[#D6BD83]/20 bg-[#D6BD83]/8 px-2 py-1 text-[10px] font-semibold text-[#D6BD83]">
              Entrosamento {teamChemistry}
            </span>
            <span className="font-mono tabular-nums text-slate-300">
              {match.finished ? 'FIM DE JOGO' : `${Math.floor(match.minute)}'`}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-3 items-center gap-4 py-3.5">
          <div className="flex items-center justify-end gap-3 text-right">
            <div>
              <div className="text-base md:text-lg font-bold text-white leading-tight">
                {homeClub.name}
              </div>
              <div className="text-xs text-slate-400">
                {match.playerIsHome ? 'Seu clube · Casa' : 'Mandante'}
              </div>
            </div>
            <ClubCrest club={homeClub} size={40} className="shrink-0" />
          </div>

          <div className="flex flex-col items-center justify-center">
            <div
              className="match-score-display text-3xl md:text-4xl font-extrabold font-mono tabular-nums text-white tracking-tight"
              data-testid="match-scoreboard"
            >
              {match.homeGoals} <span className="text-slate-500">:</span> {match.awayGoals}
            </div>
            {match.penaltiesResult && (
              <div className="text-xs font-mono tabular-nums text-amber-400 mt-1">
                Pênaltis: {match.penaltiesResult.homeScore} x {match.penaltiesResult.awayScore}
              </div>
            )}
          </div>

          <div className="flex items-center justify-start gap-3 text-left">
            <ClubCrest club={awayClub} size={40} className="shrink-0" />
            <div>
              <div className="text-base md:text-lg font-bold text-white leading-tight">
                {awayClub.name}
              </div>
              <div className="text-xs text-slate-400">
                {!match.playerIsHome ? 'Seu clube · Fora' : 'Visitante'}
              </div>
            </div>
          </div>
        </div>

        {/* Live Telemetry & Controls */}
        <div className="flex flex-wrap items-center justify-between gap-4 pt-3 border-t border-white/8">
          <div className="flex flex-wrap items-center gap-4 text-xs text-slate-300 font-mono tabular-nums">
            <span>
              Posse {match.homePossession}% / {100 - match.homePossession}%
            </span>
            <span data-testid="live-match-rating">
              Rating:{' '}
              {match.playerRatingReady ? (
                <>
                  <strong
                    className={`text-sm ${
                      match.playerRating >= 8.0
                        ? 'text-emerald-400'
                        : match.playerRating >= 6.5
                        ? 'text-sky-300'
                        : 'text-amber-400'
                    }`}
                  >
                    {match.playerRating.toFixed(1)}
                  </strong>{' '}
                  <span className="text-slate-400 text-[11px]">
                    ({match.finished ? '63 pós-jogo' : `${match.ratingUpdatesCount}/60`})
                  </span>
                </>
              ) : (
                <strong className="text-slate-400 text-xs font-sans font-medium">
                  Aguardando 10&apos; (Base 6.5)
                </strong>
              )}
              {match.playerRedCard && (
                <span className="ml-2 text-red-400 font-semibold">· Expulso</span>
              )}
            </span>
            <span>
              Gols: {match.playerGoals} · Assist.: {match.playerAssists}
            </span>
            <span className="text-amber-300">
              Ataque: {match.playerAttacking.shotsTotal ?? match.playerAttacking.shotsOnTarget} finaliz. ·{' '}
              {match.playerAttacking.shotsOnTarget} no alvo ·{' '}
              {match.playerAttacking.expectedGoals.toFixed(2)} xG ·{' '}
              {match.playerAttacking.dribblesCompleted} dribles ·{' '}
              {match.playerAttacking.touchesInBox} na área
            </span>
            <span className="text-emerald-300">
              Criatividade: {match.playerCreativity.keyPasses} dec. ·{' '}
              {match.playerCreativity.expectedAssists.toFixed(2)} xA ·{' '}
              {passAccuracy}% passe ·{' '}
              {match.playerCreativity.progressivePasses} prog. ·{' '}
              {match.playerCreativity.crossesAndThroughBalls} cruz.
            </span>
            <span className="text-sky-300">
              Defesa: {match.playerDefending.tacklesWon} des. ·{' '}
              {match.playerDefending.interceptions} int. ·{' '}
              {match.playerDefending.clearances} cort. ·{' '}
              {match.playerDefending.aerialDuelsWon} aér. ·{' '}
              {match.playerDefending.blocksAndRecoveries} bloq./rec.
            </span>
          </div>

          {!match.finished && (
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setPaused((p) => !p)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#18222B] hover:bg-[#22303C] border border-white/10 text-xs font-medium text-white transition-colors cursor-pointer whitespace-nowrap"
              >
                {paused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
                <span>{paused ? 'Retomar' : 'Pausar'}</span>
              </button>
              <button
                type="button"
                onClick={() => setSpeedMultiplier((s) => (s === 1 ? 2 : 1))}
                className="px-3 py-1.5 rounded-lg bg-[#18222B] hover:bg-[#22303C] border border-white/10 text-xs font-mono text-slate-200 transition-colors cursor-pointer whitespace-nowrap"
              >
                {speedMultiplier}x
              </button>
              <button
                type="button"
                onClick={handleSimulateRest}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#18222B] hover:bg-[#22303C] border border-white/10 text-xs font-medium text-slate-200 transition-colors cursor-pointer whitespace-nowrap"
              >
                <FastForward className="w-3.5 h-3.5" />
                <span>Simular Restante</span>
              </button>
            </div>
          )}
        </div>
      </div>

      <section
        className="rounded-xl border border-[#C6A86A]/25 bg-[linear-gradient(120deg,#171D1D_0%,#11191E_100%)] px-4 py-3 flex flex-wrap items-center justify-between gap-3"
        data-testid="playing-time-panel"
        aria-live="polite"
      >
        <div className="min-w-0">
          <div className="text-[10px] font-mono font-bold uppercase tracking-[0.2em] text-[#D6BD83]">
            Minutagem dinâmica · {playerClub.name}
          </div>
          <div className="mt-1 flex flex-wrap items-baseline gap-x-2 gap-y-1">
            <strong className="text-2xl font-mono tabular-nums text-[#F1E6C9]">
              {Math.round(match.minutesPlayed ?? 0)}'
            </strong>
            <span className="text-xs text-slate-400">
              de {playerMinutesTarget}' projetados
            </span>
            <span className="text-[10px] text-slate-500">
              Força do elenco: {calculateClubStrength(playerClub)}/100
            </span>
          </div>
          <p className="mt-1 text-[11px] text-slate-400">
            {getPlayingTimeContext(playerClub)} · minutos em campo geram XP para desenvolver atributos.
          </p>
        </div>
        <div className={`rounded-md border px-3 py-2 text-xs font-bold tracking-wide ${
          match.playerRedCard
            ? 'border-rose-400/30 bg-rose-500/10 text-rose-300'
            : match.playerSubstituted
              ? 'border-amber-400/30 bg-amber-500/10 text-amber-200'
              : 'border-emerald-400/30 bg-emerald-500/10 text-emerald-300'
        }`}>
          {playingTimeStatus}
        </div>
      </section>

      {/* Tactical Pitch + Decision or Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-7 space-y-4">
          <div className="realistic-pitch-frame" data-testid="realistic-pitch-frame">
            <div className="realistic-pitch-topline">
              <span>VISÃO TÁTICA · AO VIVO</span>
              <span className={match.finished ? 'text-slate-300' : 'text-rose-300'}>
                <span className={`realistic-live-dot ${match.finished ? 'realistic-live-dot-static' : ''}`} />
                {match.finished ? 'APITO FINAL' : match.pendingDecision ? 'MOMENTO DECISIVO' : 'EM JOGO'}
              </span>
            </div>
            <PitchCanvas
              ballX={match.ballX}
              ballY={match.ballY}
              homeColor={homeClub.primaryColor}
              awayColor={awayClub.primaryColor}
              homeSecondaryColor={homeClub.secondaryColor}
              awaySecondaryColor={awayClub.secondaryColor}
              playerIsHome={match.playerIsHome}
              playerPosition={career.position}
              minute={match.minute}
              isDecisionActive={Boolean(match.pendingDecision)}
              ballControlState={match.pendingDecision?.ballControlState ?? 'LOOSE'}
              recentGoalTeam={recentGoalTeam}
            />
            <div className="realistic-pitch-bottomline">
              <span>{homeClub.shortName ?? homeClub.name}</span>
              <span>•</span>
              <span>{awayClub.shortName ?? awayClub.name}</span>
              <span className="realistic-pitch-direction-label">
                SEU TIME ATACA {getTeamAttackingDirection(match.playerIsHome, match.minute) === 1 ? '→' : '←'}
              </span>
              <span className="realistic-pitch-camera-label">CÂMERA TÁTICA</span>
            </div>
          </div>

          <MatchMomentumChart
            events={match.events}
            currentMinute={match.minute}
            momentumByMinute={match.momentumByMinute ?? []}
            homeClubName={homeClub.name}
            awayClubName={awayClub.name}
            homeColor="#86EFAC"
            awayColor="#C4B5FD"
          />

          {match.lastDecisionOutcome && (
            <section
              className={`rounded-xl border p-4 space-y-2 ${
                match.lastDecisionOutcome.status === 'SUCCESS'
                  ? 'bg-emerald-500/8 border-emerald-400/35'
                  : match.lastDecisionOutcome.status === 'PARTIAL'
                    ? 'bg-amber-500/8 border-amber-400/35'
                    : 'bg-rose-500/8 border-rose-400/35'
              }`}
              data-testid="decision-outcome"
              aria-live="polite"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className={`text-xs font-bold tracking-wider ${
                  match.lastDecisionOutcome.status === 'SUCCESS'
                    ? 'text-emerald-300'
                    : match.lastDecisionOutcome.status === 'PARTIAL'
                      ? 'text-amber-300'
                      : 'text-rose-300'
                }`}>
                  {match.lastDecisionOutcome.status === 'SUCCESS'
                    ? '✓ DEU CERTO'
                    : match.lastDecisionOutcome.status === 'PARTIAL'
                      ? '◐ DEU PARCIALMENTE CERTO'
                      : '✕ A AÇÃO FALHOU'}
                  <span className="ml-2 font-normal text-slate-400">
                    · {match.lastDecisionOutcome.minute}' · {match.lastDecisionOutcome.optionLabel}
                  </span>
                </div>
              </div>
              {match.lastDecisionRoll && (
                <div
                  className="overflow-hidden rounded-lg border border-[#C6A86A]/35 bg-[linear-gradient(135deg,#252624_0%,#171B1B_58%,#111718_100%)] shadow-inner"
                  data-testid="decision-roll"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#C6A86A]/20 px-3 py-2">
                    <div className="text-[10px] font-mono font-bold uppercase tracking-[0.22em] text-[#D6BD83]">
                      Teste de habilidade · 2D6
                    </div>
                    <div className={`text-[10px] font-mono font-bold uppercase tracking-[0.16em] ${
                      match.lastDecisionRoll.success ? 'text-[#9CC9A6]' : 'text-[#E69A88]'
                    }`}>
                      {match.lastDecisionRoll.success ? '✓ Teste superado' : '✕ Teste falhou'}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-px bg-[#C6A86A]/15">
                    <div className="bg-[#1B2020] px-3 py-3">
                      <div className="text-[9px] font-mono uppercase tracking-[0.18em] text-[#A5A095]">
                        Base · {STAT_SHORT_LABELS[match.lastDecisionRoll.statKey]}
                      </div>
                      <div className="mt-1 text-2xl font-display font-bold tabular-nums text-[#E7DFC8]">
                        {match.lastDecisionRoll.statValue}
                      </div>
                    </div>
                    <div className="bg-[#1B2020] px-3 py-3">
                      <div className="text-[9px] font-mono uppercase tracking-[0.18em] text-[#A5A095]">
                        Alvo necessário
                      </div>
                      <div className="mt-1 text-2xl font-display font-bold tabular-nums text-[#D6BD83]">
                        {match.lastDecisionRoll.targetValue}
                      </div>
                    </div>
                    <div className="bg-[#1B2020] px-3 py-3">
                      <div className="text-[9px] font-mono uppercase tracking-[0.18em] text-[#A5A095]">
                        Dado · 2D6
                      </div>
                      <div className="mt-1 flex items-center gap-1.5">
                        {match.lastDecisionRoll.dice.map((face, index) => (
                          <span
                            key={`${match.lastDecisionRoll?.minute}-${index}`}
                            className="inline-flex h-8 w-8 items-center justify-center rounded border border-[#D6BD83]/45 bg-[#D6BD83]/10 font-mono text-lg font-bold tabular-nums text-[#F1E6C9]"
                          >
                            {face}
                          </span>
                        ))}
                        <span className="ml-1 font-mono text-sm font-bold tabular-nums text-[#D6BD83]">
                          = {match.lastDecisionRoll.diceSum}
                        </span>
                      </div>
                    </div>
                    <div className="bg-[#1B2020] px-3 py-3">
                      <div className="text-[9px] font-mono uppercase tracking-[0.18em] text-[#A5A095]">
                        Total final
                      </div>
                      <div className={`mt-1 text-2xl font-display font-bold tabular-nums ${
                        match.lastDecisionRoll.success ? 'text-[#A9D1A9]' : 'text-[#E69A88]'
                      }`}>
                        {match.lastDecisionRoll.total}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-[11px] font-mono">
                    <span className="uppercase tracking-wider text-[#A5A095]">
                      {match.lastDecisionRoll.statValue} + {match.lastDecisionRoll.diceSum}
                    </span>
                    <span className={`font-bold ${
                      match.lastDecisionRoll.success ? 'text-[#9CC9A6]' : 'text-[#E69A88]'
                    }`}>
                      {match.lastDecisionRoll.total} {match.lastDecisionRoll.success ? '≥' : '<'} {match.lastDecisionRoll.targetValue}
                      {' · '}
                      {match.lastDecisionRoll.success ? 'ALVO ALCANÇADO' : 'ALVO NÃO ALCANÇADO'}
                    </span>
                  </div>
                </div>
              )}

              <h3 className="text-base font-bold text-white">
                {match.lastDecisionOutcome.headline}
              </h3>
              <p className="text-sm text-slate-200">
                {match.lastDecisionOutcome.interpretation}
              </p>
              {match.lastDecisionOutcome.interpretation !== match.lastDecisionOutcome.eventText && (
                <p className="text-xs text-slate-400 italic border-t border-white/10 pt-2">
                  “{match.lastDecisionOutcome.eventText}”
                </p>
              )}
            </section>
          )}

          {/* Interactive Momento Decisivo */}
          {match.pendingDecision && (
            <div
              className="bg-[#18222B] border border-amber-400/50 rounded-xl p-4 space-y-3"
              data-testid="decision-panel"
            >
              <div>
                <div className="flex flex-wrap items-center gap-2 text-xs font-semibold tracking-wide">
                  <span className="text-amber-400">
                    {match.pendingDecision.scenarioLabel
                      ? `${match.pendingDecision.scenarioLabel} · ${match.pendingDecision.minute}'`
                      : `Momento Decisivo · ${match.pendingDecision.minute}'`}
                    {career.archetype === 'COPEIRO' && (match.isKnockout || match.pendingDecision.minute >= 72)
                      ? ' · Bônus Copeiro: -1 no alvo 2D6 (quando aplicável)'
                      : ''}
                  </span>
                </div>
                <h3
                  className="text-lg font-bold text-white mt-1"
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  {match.pendingDecision.title}
                </h3>
                <p className="text-xs text-slate-300 mt-0.5">
                  {match.pendingDecision.context}
                </p>
              </div>

              <div className="grid grid-cols-1 gap-2">
                {match.pendingDecision.options.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => handleDecisionChoice(opt.id)}
                    className="w-full text-left p-3 rounded-lg bg-[#0B1115] hover:bg-[#121A21] border border-white/12 hover:border-emerald-500/70 transition-colors cursor-pointer flex items-center justify-between gap-4"
                  >
                    <div>
                      <div className="text-sm font-semibold text-white">
                        {opt.label}
                      </div>
                      <div className="text-xs text-slate-400 mt-0.5">
                        {opt.detail}
                      </div>
                      <div className="text-[11px] text-slate-400 mt-1">
                        <span className="text-sky-300 font-medium">
                          {STAT_SHORT_LABELS[opt.statKey]}
                        </span>
                        {opt.riskLevel && (
                          <>
                            <span className="mx-1.5 text-slate-600" aria-hidden="true">·</span>
                            <span className={
                              opt.riskLevel === 'OUSADA'
                                ? 'text-amber-300'
                                : opt.riskLevel === 'EQUILIBRADA'
                                  ? 'text-slate-300'
                                  : 'text-emerald-300'
                            }>
                              {opt.riskLevel === 'OUSADA'
                                ? 'Risco tático alto'
                                : opt.riskLevel === 'EQUILIBRADA'
                                  ? 'Risco tático moderado'
                                  : 'Risco tático baixo'}
                            </span>
                          </>
                        )}
                        <span className="mx-1.5 text-slate-600" aria-hidden="true">·</span>
                        <span className="text-slate-300">
                          {opt.difficultyLabel ?? (opt.successRate >= 83 ? 'Execução favorável' : opt.successRate >= 72 ? 'Execução acessível' : opt.successRate >= 58 ? 'Execução disputada' : opt.successRate >= 42 ? 'Execução difícil' : 'Execução muito difícil')}
                        </span>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-sm font-bold font-mono tabular-nums text-emerald-400">
                        {opt.successRate}%
                      </div>
                      <div className="text-[11px] text-slate-400">Chance de sucesso</div>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Post Match Summary */}
          {match.finished && (
            <div
              className="bg-[#121A21] border border-white/12 rounded-xl p-6 space-y-4"
              data-testid="post-match-summary"
            >
              <div className="flex items-start justify-between gap-4">
                <div>
                  <div className="text-xs font-medium text-slate-400">
                    Relatório Pós-Jogo · {match.competitionName}
                  </div>
                  <h3
                    className="text-2xl font-bold text-white mt-0.5"
                    style={{ fontFamily: 'var(--font-display)' }}
                  >
                    {playerWon
                      ? 'Vitória Conquistada!'
                      : match.homeGoals === match.awayGoals
                      ? 'Empate Fora/Em Casa'
                      : 'Derrota no Placar'}
                  </h3>
                </div>
                {match.isMotm && (
                  <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-400">
                    <Trophy className="w-4 h-4" />
                    <span>Craque do Jogo</span>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 py-3 border-y border-white/8 font-mono tabular-nums">
                <div>
                  <div className="text-xs text-slate-400 font-sans">Nota Final</div>
                  <div className="text-xl font-bold text-emerald-400">
                    {match.playerRating.toFixed(1)}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-400 font-sans">Participações</div>
                  <div className="text-xl font-bold text-white">
                    {match.playerGoals}G · {match.playerAssists}A
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-400 font-sans">Minutos em campo</div>
                  <div className="text-xl font-bold text-[#D6BD83]">
                    {Math.round(match.minutesPlayed ?? 0)}'
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-400 font-sans">XP por minutos</div>
                  <div className="text-xl font-bold text-amber-400">
                    +{minutesDevelopmentXp} XP
                  </div>
                </div>
              </div>
              <div className="text-xs text-slate-400">
                XP adicional por lances e decisões: <strong className="text-amber-300">+{match.xpEarned} XP</strong>.
                O XP de minutos também entra no desenvolvimento dos atributos, com o multiplicador da fase da carreira.
              </div>

              <div className="grid grid-cols-4 gap-2 text-xs font-mono tabular-nums text-slate-300">
                <div>
                  <span className="text-slate-400 font-sans block">Chutes Alvo</span>
                  <strong className="text-white">{match.playerAttacking.shotsOnTarget}</strong>
                </div>
                <div>
                  <span className="text-slate-400 font-sans block">xG Gerado</span>
                  <strong className="text-amber-300">
                    {match.playerAttacking.expectedGoals.toFixed(2)}
                  </strong>
                </div>
                <div>
                  <span className="text-slate-400 font-sans block">Dribles</span>
                  <strong className="text-white">
                    {match.playerAttacking.dribblesCompleted}
                  </strong>
                </div>
                <div>
                  <span className="text-slate-400 font-sans block">Toques Área</span>
                  <strong className="text-white">
                    {match.playerAttacking.touchesInBox}
                  </strong>
                </div>
              </div>

              <div className="grid grid-cols-4 gap-2 pt-2 border-t border-white/8 text-xs font-mono tabular-nums text-slate-300">
                <div>
                  <span className="text-slate-400 font-sans block">Passes Dec.</span>
                  <strong className="text-white">{match.playerCreativity.keyPasses}</strong>
                </div>
                <div>
                  <span className="text-slate-400 font-sans block">xA Gerado</span>
                  <strong className="text-emerald-300">
                    {match.playerCreativity.expectedAssists.toFixed(2)}
                  </strong>
                </div>
                <div>
                  <span className="text-slate-400 font-sans block">Acerto Passe</span>
                  <strong className="text-white">{passAccuracy}%</strong>
                </div>
                <div>
                  <span className="text-slate-400 font-sans block">Prog. / Cruz.</span>
                  <strong className="text-white">
                    {match.playerCreativity.progressivePasses} /{' '}
                    {match.playerCreativity.crossesAndThroughBalls}
                  </strong>
                </div>
              </div>

              <div className="grid grid-cols-4 gap-2 pt-2 border-t border-white/8 text-xs font-mono tabular-nums text-slate-300">
                <div>
                  <span className="text-slate-400 font-sans block">Desarmes</span>
                  <strong className="text-white">{match.playerDefending.tacklesWon}</strong>
                </div>
                <div>
                  <span className="text-slate-400 font-sans block">Intercept.</span>
                  <strong className="text-white">{match.playerDefending.interceptions}</strong>
                </div>
                <div>
                  <span className="text-slate-400 font-sans block">Cortes / Aér.</span>
                  <strong className="text-sky-300">
                    {match.playerDefending.clearances} /{' '}
                    {match.playerDefending.aerialDuelsWon}
                  </strong>
                </div>
                <div>
                  <span className="text-slate-400 font-sans block">Bloq. / Rec.</span>
                  <strong className="text-emerald-300">
                    {match.playerDefending.blocksAndRecoveries}
                  </strong>
                </div>
              </div>

              {/* Match Rating Breakdown (Base 6.5 + Positive & Negative Factors) */}
              <div
                className="pt-3 border-t border-white/8 space-y-2"
                data-testid="rating-factors-summary"
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-200">
                    Ações que influenciaram a nota
                  </span>
                  <span className="font-mono tabular-nums text-slate-400">
                    {match.ratingUpdatesCount} atualizações (60 ao vivo + 3 pós-apito)
                  </span>
                </div>
                {(() => {
                  const factors = getMatchRatingBreakdown(match, career.position);
                  if (factors.length === 0) {
                    return (
                      <p className="text-xs text-slate-400">
                        Sua avaliação considera ações ofensivas, criação, defesa e, para goleiros, intervenções na baliza.
                      </p>
                    );
                  }
                  return (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs">
                      {factors.map((item) => (
                        <div
                          key={item.key}
                          className="flex items-center justify-between px-2.5 py-1.5 rounded bg-[#0B1115] border border-white/8"
                        >
                          <span className="text-slate-300">
                            {item.label}{' '}
                            <span className="font-mono text-slate-400">({item.count}x)</span>
                          </span>
                          <span
                            className={`font-mono tabular-nums font-semibold ${
                              item.positive ? 'text-emerald-400' : 'text-red-400'
                            }`}
                          >
                            {item.impact >= 0
                              ? `+${item.impact.toFixed(2)}`
                              : item.impact.toFixed(2)}
                          </span>
                        </div>
                      ))}
                    </div>
                  );
                })()}
              </div>

              <section className="pt-3 border-t border-white/8 space-y-3" data-testid="post-match-player-ratings">
                <div className="flex flex-wrap items-end justify-between gap-3">
                  <div>
                    <h4 className="font-semibold text-white">Notas dos jogadores</h4>
                    <p className="text-[11px] text-slate-500">Avaliações simuladas pelo jogo com base no resultado e nos eventos registrados.</p>
                  </div>
                  <span className="text-[10px] text-slate-500">Clique em um jogador para abrir o perfil</span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setRatingTeam('HOME')}
                    className={`rounded-lg px-3 py-2 text-xs font-semibold border transition-colors ${ratingTeam === 'HOME' ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-200' : 'bg-[#0A1116] border-white/10 text-slate-400 hover:text-white'}`}
                  >
                    {homeClub.name} · {match.homeGoals}
                  </button>
                  <button
                    type="button"
                    onClick={() => setRatingTeam('AWAY')}
                    className={`rounded-lg px-3 py-2 text-xs font-semibold border transition-colors ${ratingTeam === 'AWAY' ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-200' : 'bg-[#0A1116] border-white/10 text-slate-400 hover:text-white'}`}
                  >
                    {awayClub.name} · {match.awayGoals}
                  </button>
                </div>
                <div className="space-y-1.5 max-h-[420px] overflow-y-auto pr-1">
                  {postMatchPlayers
                    .filter((entry) => entry.clubId === (ratingTeam === 'HOME' ? match.homeClubId : match.awayClubId))
                    .map((entry) => (
                      <button
                        key={entry.id}
                        type="button"
                        onClick={() => setSelectedProfileId(entry.id)}
                        className={`w-full flex items-center gap-3 rounded-lg border px-3 py-2 text-left transition-colors ${entry.isCareerPlayer ? 'border-emerald-400/30 bg-emerald-400/8 hover:bg-emerald-400/12' : 'border-white/8 bg-[#0A1116] hover:bg-white/5'}`}
                      >
                        <span className={`w-10 h-8 flex items-center justify-center rounded-md font-mono font-bold text-sm ${entry.rating >= 7.5 ? 'bg-emerald-400/15 text-emerald-300' : entry.rating < 6 ? 'bg-red-400/15 text-red-300' : 'bg-white/8 text-white'}`}>
                          {entry.rating.toFixed(1)}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center gap-1.5">
                            <span className="truncate text-sm font-semibold text-slate-100">{entry.name}</span>
                            {entry.isCareerPlayer && <span className="text-[9px] uppercase tracking-wide text-emerald-300">Você</span>}
                          </span>
                          <span className="block text-[10px] text-slate-500">{entry.position} · {entry.minutesPlayed === null ? (entry.isStarter ? 'XI de referência · minutos não registrados' : 'Participação no relato') : `${entry.minutesPlayed}'`} {entry.goals ? ` · ${entry.goals}G` : ''}{entry.assists ? ` · ${entry.assists}A` : ''}</span>
                        </span>
                        <span className="text-[10px] text-slate-500">Perfil ↗</span>
                      </button>
                    ))}
                </div>
                <p className="text-[10px] leading-relaxed text-slate-600">O simulador ainda não armazena escalações reais ou minutagem individual de NPCs; por isso, os titulares são um XI de referência formado pelo elenco ativo e as notas são avaliações próprias desta carreira. Jogadores gerados são identificados como fictícios.</p>
              </section>

              <button
                type="button"
                onClick={() => onFinishMatch(match)}
                className="w-full py-3 px-6 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-sm transition-colors cursor-pointer whitespace-nowrap"
              >
                Continuar Carreira
              </button>
            </div>
          )}
        </div>

        {/* Live Match Commentary Feed */}
        <div className="lg:col-span-5 bg-[#121A21] border border-white/10 rounded-xl p-5 space-y-3">
          <h3 className="text-sm font-semibold text-slate-200">
            Lance a Lance da Transmissão
          </h3>
          <ul className="space-y-2.5 max-h-[380px] overflow-y-auto pr-1">
            {[...match.events].reverse().map((ev) => (
              <li
                key={ev.id}
                className={`text-sm leading-snug pb-2.5 border-b border-white/6 last:border-b-0 ${
                  ev.type === 'GOAL' || ev.type === 'PENALTIES' || ev.type === 'SUBSTITUTION'
                    ? 'text-white font-medium'
                    : 'text-slate-300'
                }`}
              >
                <span className="font-mono tabular-nums text-xs text-emerald-400 mr-2">
                  {ev.minute}'
                </span>
                <span>{ev.text}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
      {selectedProfile && (
        <PlayerProfileModal
          key={selectedProfile.id}
          entry={selectedProfile}
          career={career}
          onPlayerAttributesGenerated={onPlayerAttributesGenerated}
          onClose={() => setSelectedProfileId(null)}
        />
      )}
    </section>
  );
};
