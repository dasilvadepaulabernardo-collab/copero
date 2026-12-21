import React, { useMemo } from 'react';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { CareerState, PlayerStats } from '../game/types';

interface AttributeProgressionChartProps {
  career: CareerState;
}

type AttributeHistoryPoint = {
  season: number;
  seasonLabel: string;
  attacking: number;
  creativity: number;
  defending: number;
  technical: number;
  tactical: number;
  stamina: number;
};

const ATTRIBUTE_LINES: Array<{
  key: keyof PlayerStats;
  label: string;
  color: string;
}> = [
  { key: 'attacking', label: 'Shooting', color: '#F5B942' },
  { key: 'creativity', label: 'Passing', color: '#38BDF8' },
  { key: 'defending', label: 'Defending', color: '#34D399' },
  { key: 'technical', label: 'Dribbling', color: '#A78BFA' },
  { key: 'tactical', label: 'Intensity', color: '#FB7185' },
  { key: 'stamina', label: 'Stamina', color: '#F97316' },
];

function hasAttributeSnapshot(value: unknown): value is PlayerStats {
  if (!value || typeof value !== 'object') return false;
  const stats = value as Record<string, unknown>;
  const required = [['shooting', 'attacking'], ['passing', 'creativity'], ['defending', 'defending'], ['dribbling', 'technical'], ['intensity', 'tactical'], ['stamina', 'stamina']];
  return required.every(([current, legacy]) => {
    const entry = stats[current] ?? stats[legacy];
    return typeof entry === 'number' && Number.isFinite(entry);
  });
}

function normalizeAttributeSnapshot(value: unknown): PlayerStats {
  const stats = value as Record<string, unknown>;
  return {
    attacking: Number(stats.shooting ?? stats.attacking),
    creativity: Number(stats.passing ?? stats.creativity),
    defending: Number(stats.defending),
    technical: Number(stats.dribbling ?? stats.technical),
    tactical: Number(stats.intensity ?? stats.tactical),
    stamina: Number(stats.stamina ?? 60),
  };
}

export const AttributeProgressionChart: React.FC<AttributeProgressionChartProps> = ({
  career,
}) => {
  const { data, legacySeasonCount } = useMemo(() => {
    const completed = [...career.history]
      .sort((a, b) => a.season - b.season)
      .filter((record) => hasAttributeSnapshot(record.attributes));

    const points: AttributeHistoryPoint[] = completed.map((record) => ({
      season: record.season,
      seasonLabel: `T${record.season}`,
      ...normalizeAttributeSnapshot(record.attributes),
    }));

    // The current point is live: it reflects the player's attributes right now,
    // while completed seasons use immutable snapshots saved by the engine.
    points.push({
      season: career.season,
      seasonLabel: `T${career.season} · Atual`,
      ...career.stats,
    });

    return {
      data: points,
      legacySeasonCount: career.history.filter(
        (record) => !hasAttributeSnapshot(record.attributes)
      ).length,
    };
  }, [career.history, career.season, career.stats]);

  return (
    <section
      className="rounded-xl border border-white/10 bg-[#121A21] p-5 md:p-6 space-y-4"
      data-testid="attribute-progression-chart"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3
            className="text-xl font-bold text-white"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            Evolução dos atributos
          </h3>
          <p className="mt-1 text-xs text-slate-400">
            Progressão dos seis atributos ao longo das temporadas
          </p>
        </div>
        <span className="rounded-full border border-emerald-400/20 bg-emerald-400/10 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-emerald-300">
          Temporada {career.season}
        </span>
      </div>

      <div className="h-[280px] w-full" role="img" aria-label="Gráfico de evolução dos atributos por temporada">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart
            data={data}
            margin={{ top: 8, right: 12, left: -18, bottom: 4 }}
          >
            <CartesianGrid stroke="#FFFFFF12" strokeDasharray="4 4" vertical={false} />
            <XAxis
              dataKey="seasonLabel"
              tick={{ fill: '#94A3B8', fontSize: 11 }}
              axisLine={{ stroke: '#FFFFFF20' }}
              tickLine={false}
              minTickGap={16}
            />
            <YAxis
              domain={[0, 100]}
              ticks={[0, 20, 40, 60, 80, 100]}
              tick={{ fill: '#64748B', fontSize: 10 }}
              axisLine={false}
              tickLine={false}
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
              itemStyle={{ padding: '2px 0' }}
              formatter={(value, name) => [value ?? '—', String(name)]}
            />
            <Legend
              verticalAlign="bottom"
              height={34}
              iconType="circle"
              iconSize={7}
              wrapperStyle={{ color: '#CBD5E1', fontSize: 11, paddingTop: 10 }}
            />
            {ATTRIBUTE_LINES.map((attribute) => (
              <Line
                key={attribute.key}
                type="monotone"
                dataKey={attribute.key}
                name={attribute.label}
                stroke={attribute.color}
                strokeWidth={2.4}
                dot={{ r: 3, fill: attribute.color, strokeWidth: 0 }}
                activeDot={{ r: 5, stroke: '#0B1115', strokeWidth: 2 }}
                connectNulls={false}
                isAnimationActive={false}
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/8 pt-3 text-[11px] text-slate-500">
        <span>Snapshots registrados ao fim de cada temporada.</span>
        {legacySeasonCount > 0 && (
          <span>
            {legacySeasonCount} temporada(s) antiga(s) sem snapshot; novos dados serão registrados daqui em diante.
          </span>
        )}
      </div>
    </section>
  );
};
