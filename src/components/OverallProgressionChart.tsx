import React, { useMemo } from 'react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { CareerState } from '../game/types';
import { buildPlayerOverallHistory } from '../game/playerOverallHistory';

interface OverallProgressionChartProps {
  career: CareerState;
}

export const OverallProgressionChart: React.FC<OverallProgressionChartProps> = ({
  career,
}) => {
  const { points, missingSnapshotCount } = useMemo(
    () =>
      buildPlayerOverallHistory(
        career.history,
        career.season,
        career.stats,
        career.position
      ),
    [career.history, career.season, career.stats, career.position]
  );

  const currentOverall = points[points.length - 1]?.overall ?? 0;

  return (
    <section
      className="rounded-xl border border-white/10 bg-[#121A21] p-5 md:p-6 space-y-4"
      data-testid="overall-progression-chart"
      aria-label="Evolução do Overall por temporada"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3
            className="text-xl font-bold text-white"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            Evolução do Overall
          </h3>
          <p className="mt-1 text-xs text-slate-400">
            Nota geral do jogador ao longo das temporadas
          </p>
        </div>
        <div className="rounded-lg border border-[#D6BD83]/25 bg-[#D6BD83]/10 px-3 py-2 text-right">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-[#D6BD83]">
            Overall atual
          </div>
          <div className="font-mono text-2xl font-bold leading-none text-white tabular-nums">
            {currentOverall}
          </div>
        </div>
      </div>

      <div
        className="h-[250px] w-full"
        role="img"
        aria-label="Gráfico de linha do Overall calculado ao fim de cada temporada e na temporada atual"
      >
        <ResponsiveContainer width="100%" height="100%">
          <LineChart
            data={points}
            margin={{ top: 10, right: 14, left: -16, bottom: 4 }}
          >
            <CartesianGrid
              stroke="#FFFFFF12"
              strokeDasharray="4 4"
              vertical={false}
            />
            <XAxis
              dataKey="seasonLabel"
              tick={{ fill: '#94A3B8', fontSize: 11 }}
              axisLine={{ stroke: '#FFFFFF20' }}
              tickLine={false}
              minTickGap={16}
            />
            <YAxis
              domain={[45, 99]}
              ticks={[45, 55, 65, 75, 85, 95]}
              allowDecimals={false}
              tick={{ fill: '#64748B', fontSize: 10 }}
              axisLine={false}
              tickLine={false}
              width={34}
            />
            <Tooltip
              contentStyle={{
                background: '#0B1115',
                border: '1px solid #334155',
                borderRadius: 10,
                color: '#F8FAFC',
                fontSize: 12,
              }}
              labelStyle={{ color: '#F8FAFC', fontWeight: 700, marginBottom: 5 }}
              formatter={(value) => [
                value === null || value === undefined ? 'Sem registro' : `${value} OVR`,
                'Overall',
              ]}
            />
            <Line
              type="monotone"
              dataKey="overall"
              name="Overall"
              stroke="#D6BD83"
              strokeWidth={3}
              dot={{ r: 4, fill: '#D6BD83', stroke: '#121A21', strokeWidth: 2 }}
              activeDot={{ r: 6, fill: '#F3DDA8', stroke: '#121A21', strokeWidth: 2 }}
              connectNulls={false}
              isAnimationActive={false}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/8 pt-3 text-[11px] text-slate-500">
        <span>Overall calculado pelos atributos e pesos da posição do jogador.</span>
        {missingSnapshotCount > 0 && (
          <span>
            {missingSnapshotCount} temporada(s) antiga(s) sem dados de atributos; exibidas sem valor.
          </span>
        )}
      </div>
    </section>
  );
};
