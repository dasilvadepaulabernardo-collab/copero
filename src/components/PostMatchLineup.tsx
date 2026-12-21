import React from 'react';
import type { Club } from '../game/types';
import {
  getCompactPlayerName,
  getRatingTier,
  layoutTeamHalf,
  type PlacedLineupPlayer,
  type PostMatchLineup as PostMatchLineupData,
  type PostMatchPlayerEntry,
  type PostMatchTeamLineup,
  type RatingTier,
} from '../game/matchPlayerProfiles';
import { ClubCrest } from './ClubCrest';
import { ArrowDown, ArrowUp, Repeat2 } from 'lucide-react';
import { PlayerPortrait } from './PlayerPortrait';

const TIER_STYLE: Record<RatingTier, { background: string; color: string }> = {
  elite: { background: '#2BB5D6', color: '#04222B' },
  good: { background: '#1FA463', color: '#FFFFFF' },
  average: { background: '#E9B824', color: '#2A2100' },
  poor: { background: '#EF8A1F', color: '#2A1400' },
  bad: { background: '#E5484D', color: '#FFFFFF' },
};

const BADGE_SIZE = {
  sm: { fontSize: 10, padding: '1px 5px', borderRadius: 4 },
  md: { fontSize: 12, padding: '2px 6px', borderRadius: 5 },
  lg: { fontSize: 18, padding: '3px 9px', borderRadius: 7 },
} as const;

/** Rating pill coloured by tier, as in the Sofascore line-up and player card. */
export const RatingBadge: React.FC<{ rating: number; digits?: number; size?: keyof typeof BADGE_SIZE; label?: string }> = ({
  rating,
  digits = 1,
  size = 'md',
  label,
}) => (
  <span
    className="inline-block font-mono font-bold leading-none tabular-nums shadow-sm"
    style={{ ...TIER_STYLE[getRatingTier(rating)], ...BADGE_SIZE[size] }}
    aria-label={label ?? `Nota ${rating.toFixed(digits)}`}
  >
    {rating.toFixed(digits)}
  </span>
);

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toLocaleUpperCase('pt-BR');
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toLocaleUpperCase('pt-BR');
}

const PITCH_GRASS = 'repeating-linear-gradient(180deg, #17402a 0px, #17402a 62px, #1a4730 62px, #1a4730 124px)';

const PitchMarkings: React.FC = () => (
  <svg
    viewBox="0 0 100 175"
    preserveAspectRatio="none"
    className="absolute inset-0 h-full w-full"
    aria-hidden="true"
    fill="none"
    stroke="rgba(255,255,255,0.28)"
    strokeWidth="0.45"
  >
    <rect x="1.5" y="1.5" width="97" height="172" />
    <line x1="1.5" y1="87.5" x2="98.5" y2="87.5" />
    <circle cx="50" cy="87.5" r="11" />
    <circle cx="50" cy="87.5" r="0.7" fill="rgba(255,255,255,0.4)" stroke="none" />
    <rect x="23" y="1.5" width="54" height="22" />
    <rect x="37" y="1.5" width="26" height="8" />
    <rect x="23" y="151.5" width="54" height="22" />
    <rect x="37" y="165.5" width="26" height="8" />
    <circle cx="50" cy="16" r="0.6" fill="rgba(255,255,255,0.4)" stroke="none" />
    <circle cx="50" cy="159" r="0.6" fill="rgba(255,255,255,0.4)" stroke="none" />
  </svg>
);

const CardIcon: React.FC<{ kind: 'yellow' | 'red' }> = ({ kind }) => (
  <span
    className="block h-[11px] w-[8px] rounded-[1.5px] border border-black/40"
    style={{ background: kind === 'yellow' ? '#F5C518' : '#E5484D' }}
    aria-hidden="true"
  />
);

const BallIcon: React.FC<{ count: number }> = ({ count }) => (
  <span className="flex items-center gap-px rounded-full bg-white px-[3px] py-px text-[8px] font-bold leading-none text-black" aria-hidden="true">
    <svg width="9" height="9" viewBox="0 0 10 10">
      <circle cx="5" cy="5" r="4.5" fill="#fff" stroke="#111" strokeWidth="0.9" />
      <polygon points="5,2.6 7.1,4.1 6.3,6.6 3.7,6.6 2.9,4.1" fill="#111" />
    </svg>
    {count > 1 ? <span>{count}</span> : null}
  </span>
);

const PlayerNode: React.FC<{
  placed: PlacedLineupPlayer;
  isBest: boolean;
  onSelect: (id: string) => void;
}> = ({ placed, isBest, onSelect }) => {
  const { entry } = placed;
  const circleSize = 'clamp(28px, 8.5vw, 42px)';
  return (
    <button
      type="button"
      onClick={() => onSelect(entry.id)}
      aria-label={`${entry.name}, nota ${entry.rating.toFixed(1)}${entry.ownGoals > 0 ? `, ${entry.ownGoals} gol contra` : ''}. Abrir detalhes da partida`}
      data-testid={`lineup-player-${entry.id}`}
      className="absolute flex w-[23%] max-w-[88px] flex-col items-center rounded-lg outline-none transition-transform hover:scale-105 focus-visible:ring-2 focus-visible:ring-emerald-300"
      style={{ left: `${placed.x}%`, top: `${placed.y}%`, transform: 'translate(-50%, -50%)' }}
    >
      <span className="relative block" style={{ width: circleSize, height: circleSize }}>
        <PlayerPortrait
          name={entry.name}
          lookup={!entry.isCareerPlayer && !entry.isGenerated}
          className={`h-full w-full border-2 shadow-md ${entry.isCareerPlayer ? 'border-emerald-300' : 'border-white/55'}`}
          fallbackClassName="text-[10px]"
          overlay={entry.shirtNumber ?? undefined}
        />

        <span className="absolute -left-2 -top-1.5 flex flex-col gap-0.5">
          {entry.yellowCards > 0 && <CardIcon kind="yellow" />}
          {entry.redCards > 0 && <CardIcon kind="red" />}
          {entry.substitutedOffMinute !== undefined && (
            <span className="flex h-[11px] w-[11px] items-center justify-center rounded-full bg-[#E5484D] text-[8px] font-bold leading-none text-white" aria-hidden="true">↓</span>
          )}
        </span>
        {entry.goals > 0 && (
          <span className="absolute -right-2.5 -top-1.5"><BallIcon count={entry.goals} /></span>
        )}
        {entry.ownGoals > 0 && (
          <span
            className="absolute -left-2.5 -bottom-1 flex h-[14px] min-w-[14px] items-center justify-center rounded-full bg-[#E5484D] px-1 text-[8px] font-bold leading-none text-white"
            title={`Gol contra${entry.ownGoals > 1 ? ` ×${entry.ownGoals}` : ''}`}
            aria-hidden="true"
          >GC{entry.ownGoals > 1 ? entry.ownGoals : ''}</span>
        )}
        {isBest && (
          <span
            className="absolute -bottom-1 -right-2.5 flex h-[14px] w-[14px] items-center justify-center rounded-full text-[9px] leading-none"
            style={{ background: '#2BB5D6', color: '#04222B' }}
            title="Melhor em campo"
            aria-hidden="true"
          >
            ★
          </span>
        )}
        <span className="absolute -bottom-2 left-1/2 -translate-x-1/2">
          <RatingBadge rating={entry.rating} size="sm" />
        </span>
      </span>
      <span className={`mt-3 max-w-full truncate text-[10px] font-medium leading-tight drop-shadow ${entry.isCareerPlayer ? 'text-emerald-200' : 'text-white'}`}>
        {getCompactPlayerName(entry.name)}
      </span>
    </button>
  );
};

const TeamHeader: React.FC<{ team: PostMatchTeamLineup; club: Club }> = ({ team, club }) => (
  <div className="flex items-center gap-2.5 rounded-lg border border-white/8 bg-[#0A1116] px-3 py-2">
    <ClubCrest club={club} size={24} />
    <span className="min-w-0 truncate text-sm font-semibold text-white">{club.name}</span>
    {team.averageRating !== null && (
      <span title="Média de nota do XI" className="inline-flex">
        <RatingBadge rating={team.averageRating} digits={2} size="md" label={`Média do time ${team.averageRating.toFixed(2)}`} />
      </span>
    )}
    <span className="ml-auto text-[11px] tabular-nums text-slate-500">
      {team.formation ? `${team.formation} · ` : ''}{team.goals} {team.goals === 1 ? 'gol' : 'gols'}
    </span>
  </div>
);

const TeamSubstitutions: React.FC<{ team: PostMatchTeamLineup; club: Club }> = ({ team, club }) => {
  if (team.substitutions.length === 0) return null;
  return (
    <section className="rounded-lg border border-white/8 bg-[#0A1116] p-3" aria-label={`Substituições do ${club.name}`}>
      <div className="mb-2 flex items-center gap-2 text-[10px] font-bold uppercase tracking-wider text-slate-400">
        <Repeat2 className="h-3.5 w-3.5 text-emerald-300" />
        Substituições · {club.shortName}
        <span className="ml-auto rounded-full bg-white/8 px-1.5 py-0.5 font-mono text-[9px] text-slate-300">{team.substitutions.length}</span>
      </div>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {team.substitutions.map((substitution) => (
          <div key={substitution.id} className="flex min-w-0 items-center gap-2 rounded-md border border-white/6 bg-white/[0.02] px-2 py-2">
            <span className="shrink-0 font-mono text-[10px] font-bold tabular-nums text-slate-400">{substitution.minute}'</span>
            <div className="min-w-0 flex-1">
              <div className="flex min-w-0 items-center gap-1 text-[11px] text-rose-200">
                <ArrowDown className="h-3 w-3 shrink-0 text-rose-400" />
                <span className="truncate">{substitution.outgoingPlayerName}</span>
              </div>
              <div className="mt-0.5 flex min-w-0 items-center gap-1 text-[11px] text-emerald-200">
                <ArrowUp className="h-3 w-3 shrink-0 text-emerald-400" />
                <span className="truncate">{substitution.incomingPlayerName}</span>
              </div>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
};

const OtherPlayers: React.FC<{ team: PostMatchTeamLineup; club: Club; onSelect: (id: string) => void }> = ({ team, club, onSelect }) => {
  if (team.others.length === 0) return null;
  return (
    <div className="space-y-1.5">
      <div className="text-[10px] uppercase tracking-wider text-slate-500">{club.shortName}: reservas e outras participações</div>
      <div className="flex flex-wrap gap-1.5">
        {team.others.map((entry) => (
          <button
            key={entry.id}
            type="button"
            onClick={() => onSelect(entry.id)}
            className="flex items-center gap-1.5 rounded-md border border-white/8 bg-[#0A1116] px-2 py-1 text-[11px] text-slate-200 hover:bg-white/5"
          >
            <PlayerPortrait name={entry.name} lookup={!entry.isCareerPlayer && !entry.isGenerated} className="h-7 w-7 border border-white/20" fallbackClassName="text-[9px]" />
            <RatingBadge rating={entry.rating} size="sm" />
            <span>{getCompactPlayerName(entry.name)}</span>
            {entry.goals > 0 && <BallIcon count={entry.goals} />}
            {entry.ownGoals > 0 && <span className="rounded bg-[#E5484D] px-1 py-0.5 text-[9px] font-bold text-white" title="Gol contra">GC{entry.ownGoals > 1 ? ` ×${entry.ownGoals}` : ''}</span>}
          </button>
        ))}
      </div>
    </div>
  );
};

interface PostMatchLineupProps {
  lineup: PostMatchLineupData;
  homeClub: Club;
  awayClub: Club;
  onSelectPlayer: (playerId: string) => void;
}

export const PostMatchLineup: React.FC<PostMatchLineupProps> = ({ lineup, homeClub, awayClub, onSelectPlayer }) => {
  const homePlayers = layoutTeamHalf(lineup.home, false);
  const awayPlayers = layoutTeamHalf(lineup.away, true);

  return (
    <div className="space-y-2.5" data-testid="post-match-lineup">
      <TeamHeader team={lineup.home} club={homeClub} />
      <div
        className="relative mx-auto w-full max-w-[560px] overflow-hidden rounded-xl border border-white/10"
        style={{ aspectRatio: '100 / 175', background: PITCH_GRASS }}
        role="group"
        aria-label={`Escalações: ${homeClub.name} no campo de cima e ${awayClub.name} no campo de baixo`}
      >
        <PitchMarkings />
        {homePlayers.map((placed) => (
          <PlayerNode key={placed.entry.id} placed={placed} isBest={placed.entry.id === lineup.bestPlayerId} onSelect={onSelectPlayer} />
        ))}
        {awayPlayers.map((placed) => (
          <PlayerNode key={placed.entry.id} placed={placed} isBest={placed.entry.id === lineup.bestPlayerId} onSelect={onSelectPlayer} />
        ))}
      </div>
      <TeamHeader team={lineup.away} club={awayClub} />
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <TeamSubstitutions team={lineup.home} club={homeClub} />
        <TeamSubstitutions team={lineup.away} club={awayClub} />
      </div>
      <OtherPlayers team={lineup.home} club={homeClub} onSelect={onSelectPlayer} />
      <OtherPlayers team={lineup.away} club={awayClub} onSelect={onSelectPlayer} />
    </div>
  );
};
