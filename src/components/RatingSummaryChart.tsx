import React from 'react';
import { MatchRatingEntry } from '../game/types';

interface RatingSummaryChartProps {
  entries: MatchRatingEntry[];
  seasonMatches: number;
  seasonRatingSum: number;
}

function getMatchRatingColor(rating: number): {
  bar: string;
  text: string;
  chipText: string;
} {
  if (rating >= 8.0) {
    return { bar: '#06B6D4', text: '#06B6D4', chipText: '#081016' };
  }
  if (rating >= 7.0) {
    return { bar: '#22C55E', text: '#22C55E', chipText: '#081016' };
  }
  if (rating >= 6.5) {
    return { bar: '#EAB308', text: '#EAB308', chipText: '#081016' };
  }
  if (rating >= 6.0) {
    return { bar: '#F97316', text: '#F97316', chipText: '#081016' };
  }
  return { bar: '#EF4444', text: '#EF4444', chipText: '#FFFFFF' };
}

export const RatingSummaryChart: React.FC<RatingSummaryChartProps> = ({
  entries,
  seasonMatches,
  seasonRatingSum,
}) => {
  const recent = entries.slice(-12);
  const avgNum =
    recent.length > 0
      ? recent.reduce((acc, item) => acc + item.rating, 0) / recent.length
      : seasonMatches > 0
      ? seasonRatingSum / seasonMatches
      : 0;
  const avgDisplay = avgNum > 0 ? avgNum.toFixed(2) : '—';
  const avgColor =
    avgNum > 0
      ? getMatchRatingColor(avgNum)
      : { bar: '#64748B', text: '#94A3B8', chipText: '#FFFFFF' };

  const minScale = 4.5;
  const maxScale = 10.0;
  const toHeightPercent = (val: number) =>
    Math.max(12, Math.min(100, ((val - minScale) / (maxScale - minScale)) * 100));

  const avgLinePct = avgNum > 0 ? toHeightPercent(avgNum) : toHeightPercent(6.5);

  const slots: Array<MatchRatingEntry | null> = Array.from({ length: 12 }, (_, idx) => {
    return recent[idx] ?? null;
  });

  return (
    <section
      className="bg-[#121A21] border border-white/10 rounded-xl p-6 space-y-4"
      aria-label="Resumo de Notas"
      data-testid="rating-summary-chart"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3
            className="text-lg font-bold text-white"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            Resumo (últimos 12 jogos)
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">
            Nota média por partida (base 6.5)
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <span
            className="w-4 h-4 rounded-[3px] shrink-0 inline-block"
            style={{ backgroundColor: avgColor.bar }}
            aria-hidden="true"
          />
          <span
            className="text-xl font-extrabold font-mono tabular-nums text-white"
            data-testid="rating-summary-average"
          >
            {avgDisplay}
          </span>
        </div>
      </div>

      <div className="bg-[#0B1115] border border-white/8 rounded-xl px-3.5 pt-3 pb-3.5">
        <div className="flex items-stretch gap-2.5">
          <div className="flex-1 min-w-0">
            {/* Top Axis Labels (every odd slot like Jan/Mar/May/Jul/Sep/Nov) */}
            <div className="grid grid-cols-12 gap-1.5 mb-2 text-[10px] font-medium text-slate-400 text-center">
              {slots.map((entry, idx) => (
                <div key={idx} className="truncate font-mono tabular-nums">
                  {idx % 2 === 0
                    ? entry
                      ? entry.label
                      : `J${idx + 1}`
                    : ''}
                </div>
              ))}
            </div>

            {/* Bars Plot + Dashed Average Line */}
            <div className="relative h-28 grid grid-cols-12 gap-1.5 items-end">
              {avgNum > 0 && (
                <div
                  className="pointer-events-none absolute inset-x-0 border-t border-dashed border-[#22C55E]/70 z-10"
                  style={{ bottom: `${avgLinePct}%` }}
                />
              )}

              {slots.map((entry, idx) => {
                if (!entry) {
                  return (
                    <div
                      key={idx}
                      className="h-full flex items-end justify-center"
                      aria-hidden="true"
                    />
                  );
                }
                const color = getMatchRatingColor(entry.rating);
                const heightPct = toHeightPercent(entry.rating);

                return (
                  <div
                    key={entry.id}
                    title={`${entry.label} (${entry.competitionName}): ${entry.rating.toFixed(1)}`}
                    className={`relative h-full flex flex-col justify-end items-center ${
                      entry.redCard ? 'bg-red-500/15 rounded-t-[4px]' : ''
                    }`}
                  >
                    {entry.redCard && (
                      <span
                        className="absolute top-1.5 w-2 h-2.5 rounded-[1px] bg-red-500"
                        title="Cartão vermelho"
                      />
                    )}
                    <div
                      className="w-full max-w-[20px] rounded-t-[2px] transition-all"
                      style={{
                        height: `${heightPct}%`,
                        backgroundColor: color.bar,
                      }}
                    />
                  </div>
                );
              })}
            </div>

            {/* Rating Numbers Row */}
            <div className="grid grid-cols-12 gap-1.5 mt-2 text-center font-mono tabular-nums text-[11px] font-bold">
              {slots.map((entry, idx) => {
                if (!entry) {
                  return (
                    <div key={idx} className="text-slate-600">
                      -
                    </div>
                  );
                }
                const color = getMatchRatingColor(entry.rating);
                return (
                  <div key={entry.id} style={{ color: color.text }}>
                    {entry.rating.toFixed(1)}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Right Vertical Rating Scale Bar (8 / 7 / 6) */}
          <div
            className="hidden sm:flex items-stretch gap-1.5 shrink-0 pl-1"
            aria-hidden="true"
          >
            <div className="w-1.5 rounded-sm overflow-hidden flex flex-col">
              <div className="flex-[2] bg-[#06B6D4]" />
              <div className="flex-[2.5] bg-[#22C55E]" />
              <div className="flex-[1.5] bg-[#EAB308]" />
              <div className="flex-[1.2] bg-[#F97316]" />
              <div className="flex-[1.3] bg-[#EF4444]" />
            </div>
            <div className="flex flex-col justify-between py-2 text-[10px] font-mono tabular-nums font-semibold">
              <span className="text-[#06B6D4]">8</span>
              <span className="text-[#22C55E]">7</span>
              <span className="text-[#F97316]">6</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
