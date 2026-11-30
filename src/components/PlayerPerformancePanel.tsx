import React, { useMemo, useState } from 'react';
import {
  Activity,
  Award,
  Gauge,
  MapPinned,
  Shield,
  Target,
  TrendingUp,
  Zap,
} from 'lucide-react';
import {
  emptyAttackingMetrics,
  emptyCreativityMetrics,
  emptyDefendingMetrics,
  emptyOtherPerformanceMetrics,
  emptyRunningPerformanceMetrics,
  emptyPlayerHeatmap,
} from '../game/engine';
import { CareerState } from '../game/types';

type MetricRow = {
  label: string;
  value: string | number;
  note?: string;
};

type MetricGroup = {
  title: string;
  icon: React.ReactNode;
  rows: MetricRow[];
};

const number = (value: number, digits = 1) =>
  Number.isFinite(value) ? value.toFixed(digits) : '—';

const perMatch = (value: number, matches: number, digits = 1) =>
  matches > 0 ? number(value / matches, digits) : '—';

const percentage = (completed: number, attempted: number) =>
  attempted > 0 ? `${Math.round((completed / attempted) * 100)}%` : '—';

const perMatchWithRate = (completed: number, attempted: number, matches: number) =>
  matches > 0
    ? `${number(completed / matches)} (${percentage(completed, attempted)})`
    : '—';

const sum = (value?: number) => value ?? 0;

function classifyStrengthsAndWeaknesses(career: CareerState, data: {
  attacking: ReturnType<typeof emptyAttackingMetrics>;
  creativity: ReturnType<typeof emptyCreativityMetrics>;
  defending: ReturnType<typeof emptyDefendingMetrics>;
  other: ReturnType<typeof emptyOtherPerformanceMetrics>;
  matches: number;
}): { strengths: string[]; weaknesses: string[]; enoughData: boolean } {
  const { attacking, creativity, defending, other, matches } = data;
  const totalShots = sum(attacking.totalShots);
  const goals = attacking.goals;
  const conversion = totalShots > 0 ? goals / totalShots : 0;
  const longShotAttempts = sum(attacking.shotsOutsideBox);
  const longShotAccuracy = longShotAttempts > 0
    ? sum(attacking.shotsOutsideBoxOnTarget) / longShotAttempts
    : 0;
  const passAccuracy = creativity.passesAttempted > 0
    ? creativity.passesCompleted / creativity.passesAttempted
    : 0;
  const dribbleAttempts = attacking.dribblesCompleted + other.unsuccessfulDribbles;
  const dribbleSuccess = dribbleAttempts > 0 ? attacking.dribblesCompleted / dribbleAttempts : 0;
  const duelAttempts = other.groundDuelsTotal + other.aerialDuelsTotal;
  const duelWins = other.groundDuelsWon + defending.aerialDuelsWon;
  const duelSuccess = duelAttempts > 0 ? duelWins / duelAttempts : 0;
  const recentRatings = career.recentRatings ?? [];
  const ratingMean = recentRatings.length
    ? recentRatings.reduce((total, entry) => total + entry.rating, 0) / recentRatings.length
    : 0;
  const ratingStdDev = recentRatings.length > 1
    ? Math.sqrt(recentRatings.reduce((total, entry) => total + Math.pow(entry.rating - ratingMean, 2), 0) / recentRatings.length)
    : 99;

  const strengths: string[] = [];
  if (longShotAttempts >= 3 && longShotAccuracy >= 0.42) strengths.push('Long shots');
  if (totalShots >= 6 && conversion >= 0.18 && goals >= 2) strengths.push('Finishing');
  if (recentRatings.length >= 5 && ratingMean >= 7.0 && ratingStdDev <= 0.62) strengths.push('Consistency');
  if (creativity.passesAttempted >= 25 && passAccuracy >= 0.84) strengths.push('Passing');
  if (matches >= 3 && (creativity.keyPasses / matches >= 1.4 || creativity.expectedAssists / matches >= 0.18)) strengths.push('Chance creation');
  if (dribbleAttempts >= 5 && dribbleSuccess >= 0.58) strengths.push('Dribbling');
  if (duelAttempts >= 8 && duelSuccess >= 0.57) strengths.push('Duels');
  if (defending.interceptions + defending.tacklesWon + defending.clearances >= matches * 2.2 && matches >= 3) strengths.push('Defensive work');

  const weaknesses: string[] = [];
  if (totalShots >= 8 && conversion < 0.09) weaknesses.push('Finishing');
  if (creativity.passesAttempted >= 30 && passAccuracy < 0.68) weaknesses.push('Passing accuracy');
  if (dribbleAttempts >= 6 && dribbleSuccess < 0.3) weaknesses.push('Ball retention');
  if (duelAttempts >= 10 && duelSuccess < 0.34) weaknesses.push('Duels');
  if (recentRatings.length >= 5 && (ratingMean < 6.45 || ratingStdDev > 1.05)) weaknesses.push('Consistency');
  if (matches >= 5 && career.stats.tactical < 48) weaknesses.push('Tactical awareness');

  return {
    strengths: strengths.slice(0, 4),
    weaknesses: weaknesses.slice(0, 4),
    enoughData: matches >= 5,
  };
}

const Heatmap: React.FC<{ values: number[] }> = ({ values }) => {
  const safeValues = Array.from({ length: 24 }, (_, index) => values[index] ?? 0);
  const maxValue = Math.max(...safeValues, 0);
  const hasData = safeValues.some((value) => value > 0);

  return (
    <div className="relative">
      <svg
        viewBox="0 0 360 210"
        className="w-full h-auto rounded-lg overflow-hidden"
        role="img"
        aria-label="Heatmap de atividade estimada do jogador no campo"
      >
        <defs>
          <clipPath id="player-heatmap-clip">
            <rect x="10" y="10" width="340" height="190" rx="5" />
          </clipPath>
          <radialGradient id="player-heatmap-gradient">
            <stop offset="0%" stopColor="#ef4444" stopOpacity="0.9" />
            <stop offset="48%" stopColor="#f59e0b" stopOpacity="0.58" />
            <stop offset="100%" stopColor="#facc15" stopOpacity="0" />
          </radialGradient>
        </defs>
        <rect x="10" y="10" width="340" height="190" rx="5" fill="#14513e" stroke="#b7d5c8" strokeOpacity="0.72" strokeWidth="1.5" />
        <g clipPath="url(#player-heatmap-clip)">
          {hasData && safeValues.map((value, index) => {
            if (value <= 0) return null;
            const col = index % 6;
            const row = Math.floor(index / 6);
            const cx = 10 + (col + 0.5) * (340 / 6);
            const cy = 10 + (row + 0.5) * (190 / 4);
            const intensity = value / maxValue;
            return (
              <ellipse
                key={index}
                cx={cx}
                cy={cy}
                rx="43"
                ry="34"
                fill="url(#player-heatmap-gradient)"
                opacity={0.18 + intensity * 0.82}
              />
            );
          })}
        </g>
        <g fill="none" stroke="#d7e8df" strokeOpacity="0.76" strokeWidth="1.15">
          <rect x="10" y="10" width="340" height="190" />
          <line x1="180" y1="10" x2="180" y2="200" />
          <circle cx="180" cy="105" r="28" />
          <circle cx="180" cy="105" r="1.6" fill="#d7e8df" />
          <rect x="10" y="51" width="55" height="108" />
          <rect x="10" y="78" width="21" height="54" />
          <rect x="295" y="51" width="55" height="108" />
          <rect x="329" y="78" width="21" height="54" />
          <path d="M65 82 A24 24 0 0 1 65 128" />
          <path d="M295 82 A24 24 0 0 0 295 128" />
          <circle cx="48" cy="105" r="1.5" fill="#d7e8df" />
          <circle cx="312" cy="105" r="1.5" fill="#d7e8df" />
        </g>
      </svg>
      {!hasData && (
        <div className="absolute inset-0 flex items-center justify-center">
          <span className="px-3 py-1.5 rounded-md bg-[#0B1115]/90 border border-white/10 text-xs text-slate-300">
            Play more matches to generate the heatmap
          </span>
        </div>
      )}
      <div className="flex justify-between mt-2 text-[10px] uppercase tracking-wider text-slate-500">
        <span>Own half</span>
        <span>Attacking goal →</span>
      </div>
    </div>
  );
};

const MetricGroupCard: React.FC<{ group: MetricGroup }> = ({ group }) => (
  <section className="bg-[#121A21] border border-white/10 rounded-xl p-5" data-testid={`performance-${group.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`}>
    <div className="flex items-center gap-2.5 mb-3">
      <span className="text-emerald-300">{group.icon}</span>
      <h4 className="text-sm font-bold text-white">{group.title}</h4>
    </div>
    <div className="divide-y divide-white/8">
      {group.rows.map((row) => (
        <div key={row.label} className="flex items-start justify-between gap-4 py-2.5 text-xs">
          <div className="min-w-0">
            <div className="text-slate-200">{row.label}</div>
            {row.note && <div className="text-[10px] text-slate-500 mt-0.5">{row.note}</div>}
          </div>
          <div className="font-mono font-semibold tabular-nums text-white text-right shrink-0">{row.value}</div>
        </div>
      ))}
    </div>
  </section>
);

export const PlayerPerformancePanel: React.FC<{ career: CareerState }> = ({ career }) => {
  const [scope, setScope] = useState<'season' | 'career'>('season');
  const isSeason = scope === 'season';
  const matches = isSeason ? career.seasonMatches : career.careerMatches;
  const minutes = isSeason ? (career.seasonMinutesPlayed ?? 0) : (career.careerMinutesPlayed ?? 0);
  const attacking = isSeason
    ? { ...emptyAttackingMetrics(), ...career.seasonAttacking }
    : { ...emptyAttackingMetrics(), ...career.careerAttacking };
  const creativity = isSeason
    ? { ...emptyCreativityMetrics(), ...career.seasonCreativity }
    : { ...emptyCreativityMetrics(), ...career.careerCreativity };
  const defending = isSeason
    ? { ...emptyDefendingMetrics(), ...career.seasonDefending }
    : { ...emptyDefendingMetrics(), ...career.careerDefending };
  const other = isSeason
    ? { ...emptyOtherPerformanceMetrics(), ...(career.seasonOther ?? {}) }
    : { ...emptyOtherPerformanceMetrics(), ...(career.careerOther ?? {}) };
  const running = isSeason
    ? { ...emptyRunningPerformanceMetrics(), ...(career.seasonRunning ?? {}) }
    : { ...emptyRunningPerformanceMetrics(), ...(career.careerRunning ?? {}) };
  const heatmap = isSeason ? (career.seasonHeatmap ?? emptyPlayerHeatmap()) : (career.careerHeatmap ?? emptyPlayerHeatmap());
  const classifications = useMemo(
    () => classifyStrengthsAndWeaknesses(career, { attacking, creativity, defending, other, matches }),
    [career, attacking, creativity, defending, other, matches]
  );

  const totalShots = sum(attacking.totalShots);
  const freeKickAttempts = sum(attacking.freeKickAttempts);
  const goals = attacking.goals;
  const distancePer90 = minutes > 0 ? (running.distanceCoveredKm / minutes) * 90 : 0;
  const sprintsPer90 = minutes > 0 ? (running.numberOfSprints / minutes) * 90 : 0;
  const groundDuelsTotal = other.groundDuelsTotal;
  const totalDuelsWon = other.groundDuelsWon + defending.aerialDuelsWon;
  const totalDuels = groundDuelsTotal + other.aerialDuelsTotal;

  const groups: MetricGroup[] = [
    {
      title: 'Attacking',
      icon: <Target className="w-4 h-4" />,
      rows: [
        { label: 'Goals', value: attacking.goals },
        { label: 'Expected goals (xG)', value: number(attacking.expectedGoals, 2) },
        { label: 'Scoring frequency (in minutes)', value: goals > 0 ? `${Math.round(minutes / goals)} min` : '—' },
        { label: 'Goals per game', value: perMatch(goals, matches) },
        { label: 'Total shots', value: totalShots },
        { label: 'Shots on target per game', value: perMatch(attacking.shotsOnTarget, matches) },
        { label: 'Big chances missed', value: sum(attacking.bigChancesMissed) },
        { label: 'Goal conversion', value: percentage(goals, totalShots) },
        { label: 'Free kick goals', value: freeKickAttempts > 0 ? sum(attacking.freeKickGoals) : '—', note: freeKickAttempts > 0 ? undefined : 'Free-kick events are not simulated yet' },
        { label: 'Free kick conversion', value: freeKickAttempts > 0 ? percentage(sum(attacking.freeKickGoals), freeKickAttempts) : '—' },
        { label: 'Goals from inside the box', value: sum(attacking.goalsInsideBox) },
        { label: 'Goals from outside the box', value: sum(attacking.goalsOutsideBox) },
        { label: 'Headed goals', value: sum(attacking.headedGoals) },
        { label: 'Left-footed goals', value: sum(attacking.leftFootedGoals) },
        { label: 'Right-footed goals', value: sum(attacking.rightFootedGoals) },
        { label: 'Penalties won', value: sum(attacking.penaltiesWon) },
        { label: 'Penalty goals', value: sum(attacking.penaltyGoals) },
      ],
    },
    {
      title: 'Passing',
      icon: <TrendingUp className="w-4 h-4" />,
      rows: [
        { label: 'Assists', value: creativity.assists },
        { label: 'Expected assists (xA)', value: number(creativity.expectedAssists, 2) },
        { label: 'Touches', value: perMatch(sum(creativity.touches), matches) },
        { label: 'Big chances created', value: sum(creativity.bigChancesCreated) },
        { label: 'Key passes', value: perMatch(creativity.keyPasses, matches) },
        { label: 'Accurate passes', value: perMatchWithRate(creativity.passesCompleted, creativity.passesAttempted, matches) },
        { label: 'Acc. own half', value: perMatchWithRate(sum(creativity.ownHalfPassesCompleted), sum(creativity.ownHalfPassesAttempted), matches) },
        { label: 'Acc. opposition half', value: perMatchWithRate(sum(creativity.oppositionHalfPassesCompleted), sum(creativity.oppositionHalfPassesAttempted), matches) },
        { label: 'Long balls (accurate)', value: perMatchWithRate(sum(creativity.longBallsCompleted), sum(creativity.longBallsAttempted), matches) },
        { label: 'Accurate chip passes', value: perMatchWithRate(sum(creativity.chipPassesCompleted), sum(creativity.chipPassesAttempted), matches) },
        { label: 'Acc. crosses', value: perMatchWithRate(sum(creativity.crossesCompleted), sum(creativity.crossesAttempted), matches) },
      ],
    },
    {
      title: 'Defending',
      icon: <Shield className="w-4 h-4" />,
      rows: [
        { label: 'Interceptions', value: perMatch(defending.interceptions, matches, 2) },
        { label: 'Tackles per game', value: perMatch(defending.tacklesWon, matches, 2) },
        { label: 'Possession won (final third)', value: perMatch(sum(defending.possessionWonFinalThird), matches, 2) },
        { label: 'Balls recovered per game', value: perMatch(sum(defending.ballsRecovered), matches, 2) },
        { label: 'Dribbled past per game', value: perMatch(sum(defending.dribbledPast), matches, 2) },
        { label: 'Clearances per game', value: perMatch(defending.clearances, matches, 2) },
        { label: 'Errors leading to shot', value: sum(defending.errorsLeadingToShot) },
        { label: 'Errors leading to goal', value: sum(defending.errorsLeadingToGoal) },
        { label: 'Penalties committed', value: sum(defending.penaltiesCommitted) },
      ],
    },
    {
      title: 'Other (per game)',
      icon: <Activity className="w-4 h-4" />,
      rows: [
        { label: 'Succ. dribbles', value: `${perMatch(attacking.dribblesCompleted, matches, 2)} (${percentage(attacking.dribblesCompleted, attacking.dribblesCompleted + other.unsuccessfulDribbles)})` },
        { label: 'Total duels won', value: perMatch(totalDuelsWon, matches, 2), note: `${percentage(totalDuelsWon, totalDuels)} won` },
        { label: 'Ground duels won', value: perMatch(other.groundDuelsWon, matches, 2), note: `${percentage(other.groundDuelsWon, other.groundDuelsTotal)} won` },
        { label: 'Aerial duels won', value: perMatch(defending.aerialDuelsWon, matches, 2), note: `${percentage(defending.aerialDuelsWon, other.aerialDuelsTotal)} won` },
        { label: 'Possession lost', value: perMatch(other.possessionLost, matches, 1) },
        { label: 'Fouls per game', value: perMatch(other.fouls, matches, 2) },
        { label: 'Was fouled', value: perMatch(other.wasFouled, matches, 2) },
        { label: 'Offsides', value: perMatch(other.offsides, matches, 2) },
      ],
    },
    {
      title: 'Cards',
      icon: <Award className="w-4 h-4" />,
      rows: [
        { label: 'Yellow', value: other.yellowCards },
        { label: 'Red (2 yellows)', value: '—', note: 'Second-yellow dismissals are not simulated yet' },
        { label: 'Red', value: other.redCards },
      ],
    },
    {
      title: 'Running performance (per 90)',
      icon: <Gauge className="w-4 h-4" />,
      rows: [
        { label: 'Distance covered', value: minutes > 0 ? `${number(distancePer90, 1)} km` : '—', note: 'Position-based match-engine estimate' },
        { label: 'Number of sprints', value: minutes > 0 ? number(sprintsPer90, 1) : '—', note: 'Simulated sprint events per 90 minutes' },
        { label: 'Top speed', value: running.topSpeedKmh > 0 ? `${number(running.topSpeedKmh, 1)} km/h` : '—', note: 'Estimated by the match engine, not GPS tracking' },
      ],
    },
    {
      title: 'Matches',
      icon: <Zap className="w-4 h-4" />,
      rows: [
        { label: 'Appearances', value: matches },
        { label: 'Started', value: matches },
        { label: 'Minutes per game', value: matches > 0 ? Math.round(minutes / matches) : '—' },
        { label: 'Total minutes played', value: minutes.toLocaleString('en-US') },
        { label: 'Team of the Week', value: other.teamOfTheWeek, note: 'Estimated from match ratings of 8.0 or higher' },
      ],
    },
  ];

  return (
    <section className="space-y-4" data-testid="player-performance-panel">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h3 className="text-xl font-bold text-white" style={{ fontFamily: 'var(--font-display)' }}>
            Player Performance
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">Sofascore-style statistics generated by the career simulation</p>
        </div>
        <div className="flex items-center gap-1 p-1 rounded-lg bg-[#0B1115] border border-white/8" role="group" aria-label="Statistics period">
          <button
            type="button"
            onClick={() => setScope('season')}
            aria-pressed={isSeason}
            className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${isSeason ? 'bg-[#18222B] text-white' : 'text-slate-400 hover:text-white'}`}
          >
            Season
          </button>
          <button
            type="button"
            onClick={() => setScope('career')}
            aria-pressed={!isSeason}
            className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${!isSeason ? 'bg-[#18222B] text-white' : 'text-slate-400 hover:text-white'}`}
          >
            Career
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <section className="lg:col-span-7 bg-[#121A21] border border-white/10 rounded-xl p-5 space-y-3">
          <div className="flex items-center gap-2">
            <MapPinned className="w-4 h-4 text-emerald-300" />
            <h4 className="text-sm font-bold text-white">Heatmap</h4>
          </div>
          <Heatmap values={heatmap} />
          <p className="text-[10px] text-slate-500">Estimated player activity from the match simulation; new matches add more location samples.</p>
        </section>

        <section className="lg:col-span-5 bg-[#121A21] border border-white/10 rounded-xl p-5 space-y-4">
          <div className="flex items-center gap-2">
            <Award className="w-4 h-4 text-amber-300" />
            <h4 className="text-sm font-bold text-white">Scout assessment</h4>
          </div>
          <div>
            <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-300 mb-2">Strengths</div>
            {classifications.strengths.length > 0 ? (
              <div className="flex flex-wrap gap-2">
                {classifications.strengths.map((item) => <span key={item} className="px-2.5 py-1 rounded-full bg-emerald-500/10 border border-emerald-400/20 text-xs text-emerald-200">{item}</span>)}
              </div>
            ) : (
              <p className="text-xs text-slate-400">{matches > 0 ? 'No standout strengths identified yet' : 'Not enough match data yet'}</p>
            )}
          </div>
          <div className="h-px bg-white/8" />
          <div>
            <div className="text-[10px] font-bold uppercase tracking-wider text-rose-300 mb-2">Weaknesses</div>
            {classifications.weaknesses.length > 0 ? (
              <div className="flex flex-wrap gap-2">
                {classifications.weaknesses.map((item) => <span key={item} className="px-2.5 py-1 rounded-full bg-rose-500/10 border border-rose-400/20 text-xs text-rose-200">{item}</span>)}
              </div>
            ) : (
              <p className="text-xs text-slate-300">{classifications.enoughData ? 'No outstanding weaknesses' : 'Not enough match data to assess weaknesses'}</p>
            )}
          </div>
          <p className="text-[10px] text-slate-500">Tags are inferred from match output, attributes and recent ratings. They are qualitative labels, not separate ratings.</p>
        </section>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {groups.map((group) => <MetricGroupCard key={group.title} group={group} />)}
      </div>
    </section>
  );
};
