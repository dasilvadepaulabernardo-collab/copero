import React, { useMemo, useState } from 'react';
import { Activity, Shield, Target, TrendingUp, Zap } from 'lucide-react';
import {
  emptyAttackingMetrics,
  emptyCreativityMetrics,
  emptyDefendingMetrics,
} from '../game/engine';
import type { CareerState } from '../game/types';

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

function classifyStrengthsAndWeaknesses(
  career: CareerState,
  data: {
    attacking: ReturnType<typeof emptyAttackingMetrics>;
    creativity: ReturnType<typeof emptyCreativityMetrics>;
    defending: ReturnType<typeof emptyDefendingMetrics>;
    matches: number;
  },
): { strengths: string[]; weaknesses: string[]; enoughData: boolean } {
  const { attacking, creativity, defending, matches } = data;
  const totalShots = attacking.shotsTotal;
  const goals = attacking.goals;
  const conversion = totalShots > 0 ? goals / totalShots : 0;
  const passAccuracy = creativity.passesAttempted > 0
    ? creativity.passesCompleted / creativity.passesAttempted
    : 0;
  const dribbleAttempts = attacking.dribbleAttempts;
  const dribbleSuccess = dribbleAttempts > 0 ? attacking.dribblesCompleted / dribbleAttempts : 0;
  const duelSuccess = defending.duelsTotal > 0 ? defending.duelsWon / defending.duelsTotal : 0;
  const recentRatings = career.recentRatings ?? [];
  const ratingMean = recentRatings.length
    ? recentRatings.reduce((total, entry) => total + entry.rating, 0) / recentRatings.length
    : 0;
  const ratingStdDev = recentRatings.length > 1
    ? Math.sqrt(recentRatings.reduce((total, entry) => total + Math.pow(entry.rating - ratingMean, 2), 0) / recentRatings.length)
    : 99;

  const strengths: string[] = [];
  if (totalShots >= 6 && conversion >= 0.18 && goals >= 2) strengths.push('Finishing');
  if (recentRatings.length >= 5 && ratingMean >= 7.0 && ratingStdDev <= 0.62) strengths.push('Consistency');
  if (creativity.passesAttempted >= 25 && passAccuracy >= 0.84) strengths.push('Passing');
  if (matches >= 3 && (creativity.keyPasses / matches >= 1.4 || creativity.expectedAssists / matches >= 0.18)) strengths.push('Chance creation');
  if (dribbleAttempts >= 5 && dribbleSuccess >= 0.58) strengths.push('Dribbling');
  if (defending.duelsTotal >= 8 && duelSuccess >= 0.57) strengths.push('Duels');
  if (defending.interceptions + defending.tacklesWon + defending.clearances >= matches * 2.2 && matches >= 3) strengths.push('Defensive work');

  const weaknesses: string[] = [];
  if (totalShots >= 8 && conversion < 0.09) weaknesses.push('Finishing');
  if (creativity.passesAttempted >= 30 && passAccuracy < 0.68) weaknesses.push('Passing accuracy');
  if (dribbleAttempts >= 6 && dribbleSuccess < 0.3) weaknesses.push('Ball retention');
  if (defending.duelsTotal >= 10 && duelSuccess < 0.34) weaknesses.push('Duels');
  if (recentRatings.length >= 5 && (ratingMean < 6.45 || ratingStdDev > 1.05)) weaknesses.push('Consistency');
  if (matches >= 5 && career.stats.tactical < 48) weaknesses.push('Intensity');

  return {
    strengths: strengths.slice(0, 4),
    weaknesses: weaknesses.slice(0, 4),
    enoughData: matches >= 5,
  };
}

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

/**
 * Career performance summary. It intentionally displays only metrics persisted
 * by the current match engine; untracked GPS/event-level statistics are omitted.
 */
export const PlayerPerformancePanel: React.FC<{ career: CareerState }> = ({ career }) => {
  const [scope, setScope] = useState<'season' | 'career'>('season');
  const isSeason = scope === 'season';
  const matches = isSeason ? career.seasonMatches : career.careerMatches;
  const minutes = isSeason ? career.seasonMinutesPlayed : career.careerMinutesPlayed;
  const attacking = isSeason
    ? { ...emptyAttackingMetrics(), ...career.seasonAttacking }
    : { ...emptyAttackingMetrics(), ...career.careerAttacking };
  const creativity = isSeason
    ? { ...emptyCreativityMetrics(), ...career.seasonCreativity }
    : { ...emptyCreativityMetrics(), ...career.careerCreativity };
  const defending = isSeason
    ? { ...emptyDefendingMetrics(), ...career.seasonDefending }
    : { ...emptyDefendingMetrics(), ...career.careerDefending };
  const classifications = useMemo(
    () => classifyStrengthsAndWeaknesses(career, { attacking, creativity, defending, matches }),
    [career, attacking, creativity, defending, matches],
  );
  const totalShots = attacking.shotsTotal;

  const groups: MetricGroup[] = [
    {
      title: 'Attacking',
      icon: <Target className="w-4 h-4" />,
      rows: [
        { label: 'Goals', value: attacking.goals },
        { label: 'Expected goals (xG)', value: number(attacking.expectedGoals, 2) },
        { label: 'Scoring frequency', value: attacking.goals > 0 ? `${Math.round(minutes / attacking.goals)} min` : '—' },
        { label: 'Goals per game', value: perMatch(attacking.goals, matches) },
        { label: 'Total shots', value: totalShots },
        { label: 'Shots on target per game', value: perMatch(attacking.shotsOnTarget, matches) },
        { label: 'Shots off target per game', value: perMatch(attacking.shotsOffTarget, matches) },
        { label: 'Goal conversion', value: percentage(attacking.goals, totalShots) },
        { label: 'Dribbles completed per game', value: perMatch(attacking.dribblesCompleted, matches) },
        { label: 'Dribble success', value: percentage(attacking.dribblesCompleted, attacking.dribbleAttempts) },
      ],
    },
    {
      title: 'Passing',
      icon: <TrendingUp className="w-4 h-4" />,
      rows: [
        { label: 'Assists', value: creativity.assists },
        { label: 'Expected assists (xA)', value: number(creativity.expectedAssists, 2) },
        { label: 'Key passes per game', value: perMatch(creativity.keyPasses, matches) },
        { label: 'Accurate passes per game', value: perMatchWithRate(creativity.passesCompleted, creativity.passesAttempted, matches) },
        { label: 'Progressive passes per game', value: perMatch(creativity.progressivePasses, matches) },
        { label: 'Crosses and through balls per game', value: perMatch(creativity.crossesAndThroughBalls, matches) },
      ],
    },
    {
      title: 'Defending',
      icon: <Shield className="w-4 h-4" />,
      rows: [
        { label: 'Interceptions per game', value: perMatch(defending.interceptions, matches, 2) },
        { label: 'Tackles per game', value: perMatch(defending.tacklesWon, matches, 2) },
        { label: 'Clearances per game', value: perMatch(defending.clearances, matches, 2) },
        { label: 'Blocks and recoveries per game', value: perMatch(defending.blocksAndRecoveries, matches, 2) },
        { label: 'Aerial duels won per game', value: perMatch(defending.aerialDuelsWon, matches, 2) },
        { label: 'Duels won', value: `${defending.duelsWon}/${defending.duelsTotal} (${percentage(defending.duelsWon, defending.duelsTotal)})` },
      ],
    },
    {
      title: 'Appearances',
      icon: <Zap className="w-4 h-4" />,
      rows: [
        { label: 'Matches', value: matches },
        { label: 'Minutes per game', value: matches > 0 ? Math.round(minutes / matches) : '—' },
        { label: 'Total minutes played', value: minutes.toLocaleString('en-US') },
        { label: 'Average match rating', value: career.recentRatings?.length
          ? number(career.recentRatings.reduce((total, item) => total + item.rating, 0) / career.recentRatings.length, 2)
          : '—', note: 'Average of the recent match ratings available in this save' },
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
          <p className="text-xs text-slate-400 mt-0.5">Statistics recorded by the Copero career simulation</p>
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

      <section className="bg-[#121A21] border border-white/10 rounded-xl p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Activity className="w-4 h-4 text-emerald-300" />
          <h4 className="text-sm font-bold text-white">Scout assessment</h4>
        </div>
        <div>
          <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-300 mb-2">Strengths</div>
          {classifications.strengths.length > 0
            ? <div className="flex flex-wrap gap-2">{classifications.strengths.map((item) => <span key={item} className="px-2.5 py-1 rounded-full bg-emerald-500/10 border border-emerald-400/20 text-xs text-emerald-200">{item}</span>)}</div>
            : <p className="text-xs text-slate-400">{matches > 0 ? 'No standout strengths identified yet' : 'Not enough match data yet'}</p>}
        </div>
        <div className="h-px bg-white/8" />
        <div>
          <div className="text-[10px] font-bold uppercase tracking-wider text-rose-300 mb-2">Weaknesses</div>
          {classifications.weaknesses.length > 0
            ? <div className="flex flex-wrap gap-2">{classifications.weaknesses.map((item) => <span key={item} className="px-2.5 py-1 rounded-full bg-rose-500/10 border border-rose-400/20 text-xs text-rose-200">{item}</span>)}</div>
            : <p className="text-xs text-slate-300">{classifications.enoughData ? 'No outstanding weaknesses' : 'Not enough match data to assess weaknesses'}</p>}
        </div>
        <p className="text-[10px] text-slate-500">Scout labels are inferred from stored match statistics and recent ratings; they are not separate player attributes.</p>
      </section>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-2 gap-4">
        {groups.map((group) => <MetricGroupCard key={group.title} group={group} />)}
      </div>
    </section>
  );
};
