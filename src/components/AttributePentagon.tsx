import React from 'react';
import { getAttributeColorTier } from '../game/engine';
import { PlayerStats } from '../game/types';

interface AttributePentagonProps {
  stats: PlayerStats;
  highlightedKey?: keyof PlayerStats;
}

const AXES: Array<{
  key: keyof PlayerStats;
  label: string;
  labelX: number;
  labelY: number;
  anchor: 'start' | 'middle' | 'end';
  chipX: number;
  chipY: number;
}> = [
  { key: 'attacking', label: 'SHOOTING', labelX: 160, labelY: 18, anchor: 'middle', chipX: 148, chipY: 48 },
  { key: 'creativity', label: 'PASSING', labelX: 263, labelY: 83, anchor: 'start', chipX: 226, chipY: 90 },
  { key: 'technical', label: 'DRIBBLING', labelX: 263, labelY: 193, anchor: 'start', chipX: 226, chipY: 181 },
  { key: 'defending', label: 'DEFENDING', labelX: 160, labelY: 264, anchor: 'middle', chipX: 148, chipY: 214 },
  { key: 'stamina', label: 'STAMINA', labelX: 57, labelY: 193, anchor: 'end', chipX: 70, chipY: 181 },
  { key: 'tactical', label: 'INTENSITY', labelX: 57, labelY: 83, anchor: 'end', chipX: 70, chipY: 90 },
];

export const AttributePentagon: React.FC<AttributePentagonProps> = ({
  stats,
  highlightedKey,
}) => {
  const cx = 160;
  const cy = 140;
  const radius = 82;

  const getPoint = (index: number, valuePct: number): [number, number] => {
    const angle = -Math.PI / 2 + (index * 2 * Math.PI) / AXES.length;
    const r = radius * valuePct;
    return [cx + Math.cos(angle) * r, cy + Math.sin(angle) * r];
  };

  const rings = [0.33, 0.66, 1.0];

  const dataPoints = AXES.map((axis, i) => {
    const val = Math.max(20, Math.min(100, stats[axis.key])) / 100;
    return getPoint(i, val);
  });
  const dataPolygon = dataPoints
    .map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`)
    .join(' ');

  const outerPolygon = AXES.map((_, i) => getPoint(i, 1))
    .map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`)
    .join(' ');

  return (
    <svg
      viewBox="0 0 320 280"
      className="w-full max-w-[296px] h-auto mx-auto select-none"
      role="img"
      aria-label="Hexágono dos 6 atributos do jogador"
      data-testid="attribute-pentagon"
    >
      {/* Subtle dark hexagon base matching player attribute radar */}
      <polygon points={outerPolygon} fill="#0D1419" />

      {/* Concentric hexagon grid rings */}
      {rings.map((ring) => {
        const pts = AXES.map((_, i) => getPoint(i, ring))
          .map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`)
          .join(' ');
        return (
          <polygon
            key={ring}
            points={pts}
            fill="none"
            stroke="rgba(255,255,255,0.08)"
            strokeWidth="1"
          />
        );
      })}

      {/* Axis spokes */}
      {AXES.map((axis, i) => {
        const [x, y] = getPoint(i, 1);
        return (
          <line
            key={axis.key}
            x1={cx}
            y1={cy}
            x2={x}
            y2={y}
            stroke="rgba(255,255,255,0.08)"
            strokeWidth="1"
          />
        );
      })}

      {/* Player attribute polygon */}
      <polygon
        points={dataPolygon}
        fill="rgba(34, 197, 94, 0.24)"
        stroke="#22C55E"
        strokeWidth="2.2"
        strokeLinejoin="round"
      />

      {/* Vertices and color-coded attribute chips */}
      {AXES.map((axis, i) => {
        const val = stats[axis.key];
        const tier = getAttributeColorTier(val);
        const [vx, vy] = dataPoints[i];
        const isHighlighted = axis.key === highlightedKey;

        const chipW = 24;
        const chipH = 20;
        const chipX = axis.chipX;
        const chipY = axis.chipY;

        return (
          <g key={axis.key}>
            <circle
              cx={vx}
              cy={vy}
              r={isHighlighted ? 4.2 : 3.2}
              fill="#22C55E"
              stroke={isHighlighted ? '#F8FAFC' : '#0D1419'}
              strokeWidth={isHighlighted ? '1.5' : '1'}
            />
            <text
              x={axis.labelX}
              y={axis.labelY}
              textAnchor={axis.anchor}
              dominantBaseline="central"
              fill={isHighlighted ? '#F8FAFC' : '#94A3B8'}
              fontSize="10.5"
              fontWeight="700"
              fontFamily="DM Sans, sans-serif"
            >
              {axis.label}
            </text>
            <rect
              x={chipX}
              y={chipY}
              width={chipW}
              height={chipH}
              rx="3.5"
              fill={tier.bg}
            />
            <text
              x={chipX + chipW / 2}
              y={chipY + chipH / 2 + 0.5}
              textAnchor="middle"
              dominantBaseline="central"
              fill={tier.text}
              fontSize="11.5"
              fontWeight="800"
              fontFamily="JetBrains Mono, monospace"
            >
              {val}
            </text>
          </g>
        );
      })}
    </svg>
  );
};
