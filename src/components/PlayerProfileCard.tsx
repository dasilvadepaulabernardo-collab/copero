import React from 'react';
import {
  Cake,
  ChevronRight,
  Coins,
  Crosshair,
  Footprints,
  Ruler,
  Shirt,
} from 'lucide-react';
import { getClubById, getLeagueMeta } from '../game/clubs';
import {
  calculatePlayerMarketValue,
  formatCurrencyCompact,
  getArchetypeLabel,
  getCareerPhase,
  getChronologicalTrajectory,
  getPositionLabel,
  getSeasonProgress,
} from '../game/engine';
import { CareerState } from '../game/types';
import { ClubCrest } from './ClubCrest';

interface PlayerProfileCardProps {
  career: CareerState;
  onGoToMarket: () => void;
}

const SoccerCleatIcon: React.FC<{ className?: string }> = ({
  className = 'w-5 h-5',
}) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    <path d="M3 16h17a1 1 0 0 0 1-.9l-.8-4.8a2 2 0 0 0-1.4-1.6L13.5 7 9 10l-4-1-2 3v3a1 1 0 0 0 1 1z" />
    <path d="M5 16v2.5M9 16v2.5M13 16v2.5M17 16v2.5" />
    <path d="M12 7l1.5 3M9 10l1 2" />
  </svg>
);

export const PlayerProfileCard: React.FC<PlayerProfileCardProps> = ({
  career,
  onGoToMarket,
}) => {
  const currentClub = getClubById(career.clubId);
  const league = getLeagueMeta(currentClub.leagueId);
  const marketValue = calculatePlayerMarketValue(career);
  const careerPhase = getCareerPhase(career.age);
  const seasonProgress = getSeasonProgress(career);
  const currentClubStint = getChronologicalTrajectory(career).find((stint) => stint.isCurrent);
  const currentClubMinutes = currentClubStint?.minutesPlayed ?? career.seasonMinutesPlayed ?? 0;
  const contractEndYear = 2024 + (career.season - 1) + career.contractYearsLeft;

  const avgSeasonRating =
    career.seasonMatches > 0
      ? (career.seasonRatingSum / career.seasonMatches).toFixed(1)
      : '—';

  return (
    <div
      className="bg-[#121A21] border border-white/10 rounded-xl p-5 md:p-6 flex flex-col justify-between space-y-4 shadow-xl"
      data-testid="player-profile-card"
    >
      {/* Top Header: Club Crest + Name + Contract Date + Shirt # */}
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <ClubCrest club={currentClub} size={42} className="shrink-0" />
          <div className="min-w-0">
            <h2
              className="text-base md:text-lg font-bold text-white truncate"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {currentClub.name}
            </h2>
            <p className="text-xs text-slate-400">
              Até 30 Jun {contractEndYear} · {league.name}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0 px-2.5 py-1 rounded-lg bg-[#0B1115] border border-white/8 text-slate-200">
          <Shirt className="w-4 h-4 text-slate-300 stroke-[1.8]" />
          <span className="font-mono text-sm md:text-base font-bold tracking-tight">
            #{career.kitNumber}
          </span>
        </div>
      </div>

      <div className="h-px bg-white/8" />

      {/* 2-Column Info Grid: Player Profile Style */}
      <div className="grid grid-cols-2 gap-x-4 gap-y-3.5 text-xs">
        {/* NACIONALIDADE */}
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-full bg-emerald-950/70 border border-emerald-500/30 flex items-center justify-center shrink-0 text-sm shadow-inner">
            🇧🇷
          </div>
          <div className="min-w-0">
            <div className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider">
              NACIONALIDADE
            </div>
            <div className="text-xs md:text-sm font-bold text-white truncate">
              {career.naturalidade || career.nationality || 'Brasil'}
            </div>
          </div>
        </div>

        {/* DATA DE NASCIMENTO */}
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-[#0B1115] border border-white/8 flex items-center justify-center shrink-0 text-slate-400">
            <Cake className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider truncate">
              {career.birthDate || '07 SET 2007'}
            </div>
            <div className="text-xs md:text-sm font-bold text-white">
              {career.age} anos
            </div>
          </div>
        </div>

        {/* ALTURA */}
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-[#0B1115] border border-white/8 flex items-center justify-center shrink-0 text-slate-400">
            <Ruler className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider">
              ALTURA
            </div>
            <div className="text-xs md:text-sm font-bold text-white font-mono">
              {career.height || 182} cm
            </div>
          </div>
        </div>

        {/* PÉ PREFERIDO */}
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-[#0B1115] border border-white/8 flex items-center justify-center shrink-0 text-slate-400">
            <SoccerCleatIcon className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider">
              PÉ PREFERIDO
            </div>
            <div className="text-xs md:text-sm font-bold text-white">
              {career.preferredFoot || 'Destro'}
            </div>
          </div>
        </div>

        {/* POSIÇÃO */}
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-[#0B1115] border border-white/8 flex items-center justify-center shrink-0 text-slate-400">
            <Crosshair className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider">
              POSIÇÃO
            </div>
            <div className="text-xs md:text-sm font-bold text-white truncate">
              {getPositionLabel(career.position)}
            </div>
          </div>
        </div>

        {/* VALOR DE MERCADO */}
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-[#0B1115] border border-amber-400/20 flex items-center justify-center shrink-0 text-[#DF9C00]">
            <Coins className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider">
              VALOR DE MERCADO
            </div>
            <div className="text-xs md:text-sm font-bold text-white font-mono">
              {formatCurrencyCompact(marketValue)}
            </div>
          </div>
        </div>

        {/* MINUTOS NA PASSAGEM ATUAL */}
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-[#0B1115] border border-emerald-400/20 flex items-center justify-center shrink-0 text-emerald-300">
            <Footprints className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider">
              MINUTOS NESTE CLUBE
            </div>
            <div className="text-xs md:text-sm font-bold text-white font-mono">
              {currentClubMinutes.toLocaleString('pt-BR')} min
            </div>
          </div>
        </div>
      </div>

      <div className="h-px bg-white/8" />

      {/* Season Rating & Age Progression (Player Ratings) */}
      <div className="flex items-center justify-between gap-4">
        <div>
          <div className="text-xs font-semibold text-white">
            {career.playerName}
          </div>
          <p className="text-[11px] text-slate-400">
            {getArchetypeLabel(career.archetype)} · {careerPhase.label}
          </p>
        </div>
        <div className="text-right shrink-0">
          <div
            className="text-2xl font-extrabold font-mono tabular-nums text-emerald-400 leading-none"
            data-testid="player-season-rating"
          >
            {avgSeasonRating}
          </div>
          <div className="text-[10px] text-slate-400 mt-0.5">Rating Médio</div>
        </div>
      </div>

      {/* Age Progression Tracker */}
      <div
        className="p-2.5 rounded-lg bg-[#0B1115] border border-white/8 space-y-1.5 text-xs"
        data-testid="age-progression-card"
      >
        <div className="flex items-center justify-between text-[11px]">
          <span className="text-amber-300 font-semibold">
            {career.age} anos ({careerPhase.label})
          </span>
          <span className="text-slate-400 font-mono tabular-nums">
            {seasonProgress.played}/{seasonProgress.total} jogos ({seasonProgress.percent}%)
          </span>
        </div>
        <div className="h-1.5 rounded-full bg-white/8 overflow-hidden">
          <div
            className="h-full bg-amber-400 transition-all duration-300"
            style={{ width: `${seasonProgress.percent}%` }}
          />
        </div>
        {career.lastProgressionNote && (
          <p className="text-[10px] text-emerald-300 leading-snug">
            {career.lastProgressionNote}
          </p>
        )}
      </div>

      {/* Energy & Trust Status Meters */}
      <div className="grid grid-cols-3 gap-2 pt-1 text-[11px]">
        <div>
          <div className="flex justify-between text-slate-400 mb-1">
            <span>Energia</span>
            <span className="font-mono tabular-nums text-slate-200">
              {career.energy}%
            </span>
          </div>
          <div className="h-1 rounded-full bg-white/8 overflow-hidden">
            <div
              className="h-full bg-emerald-500"
              style={{ width: `${career.energy}%` }}
            />
          </div>
        </div>

        <div>
          <div className="flex justify-between text-slate-400 mb-1">
            <span>Torcida</span>
            <span className="font-mono tabular-nums text-slate-200">
              {career.fanTrust}%
            </span>
          </div>
          <div className="h-1 rounded-full bg-white/8 overflow-hidden">
            <div
              className="h-full bg-amber-400"
              style={{ width: `${career.fanTrust}%` }}
            />
          </div>
        </div>

        <div>
          <div className="flex justify-between text-slate-400 mb-1">
            <span>Técnico</span>
            <span className="font-mono tabular-nums text-slate-200">
              {career.coachTrust}%
            </span>
          </div>
          <div className="h-1 rounded-full bg-white/8 overflow-hidden">
            <div
              className="h-full bg-sky-400"
              style={{ width: `${career.coachTrust}%` }}
            />
          </div>
        </div>
      </div>

      <div className="h-px bg-white/8" />

      {/* Footer: Empresário */}
      <div className="flex items-center justify-between text-xs pt-0.5">
        <span className="text-slate-400 font-medium">Empresário:</span>
        <button
          type="button"
          onClick={onGoToMarket}
          className="font-semibold text-sky-400 hover:text-sky-300 flex items-center gap-1 transition-colors cursor-pointer"
        >
          <span>{career.agentName || 'Desconhecido'}</span>
          <ChevronRight className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};
