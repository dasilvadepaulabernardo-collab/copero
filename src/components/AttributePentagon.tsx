import React from 'react';
import { getAttributeColorTier } from '../game/engine';
import { PlayerStats } from '../game/types';

interface AttributePentagonProps {
  stats: PlayerStats;
  highlightedKey?: keyof PlayerStats;
}

type AxisAlignment = 'TOP' | 'RIGHT' | 'LEFT';

const AXES: Array<{
  key: keyof PlayerStats;
  label: string;
  align: AxisAlignment;
}> = [
  { key: 'attacking', label: 'ATA', align: 'TOP' },
  { key: 'technical', label: 'TÉC', align: 'RIGHT' },
  { key: 'tactical', label: 'TÁT', align: 'RIGHT' },
  { key: 'defending', label: 'DEF', align: 'LEFT' },
  { key: 'creativity', label: 'CRI', align: 'LEFT' },
];

export const AttributePentagon: React.FC<AttributePentagonProps> = ({
  stats,
  highlightedKey,
}) => {
  const cx = 148;
  const cy = 122;
  const radius = 72;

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
      viewBox="0 0 296 238"
      className="w-full max-w-[296px] h-auto mx-auto select-none"
      role="img"
      aria-label="Pentágono dos 5 atributos do jogador"
      data-testid="attribute-pentagon"
    >
      {/* Subtle dark pentagon base matching player attribute radar */}
      <polygon points={outerPolygon} fill="#0D1419" />

      {/* Concentric pentagon grid rings */}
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

      {/* Vertices & side-by-side label + color-coded chip */}
      {AXES.map((axis, i) => {
        const val = stats[axis.key];
        const tier = getAttributeColorTier(val);
        const [vx, vy] = dataPoints[i];
        const [ox, oy] = getPoint(i, 1);
        const isHighlighted = axis.key === highlightedKey;

        const chipW = 24;
        const chipH = 20;
        let chipX = ox;
        let chipY = oy - chipH / 2;
        let labelX = ox;
        let labelAnchor: 'start' | 'end' = 'start';

        if (axis.align === 'TOP') {
          chipX = ox + 3;
          chipY = oy - 28;
          labelX = ox - 3;
          labelAnchor = 'end';
        } else if (axis.align === 'RIGHT') {
          const yOffset = i === 1 ? -10 : 12;
          chipX = ox + 10;
          chipY = oy + yOffset - chipH / 2;
          labelX = chipX + chipW + 6;
          labelAnchor = 'start';
        } else {
          const yOffset = i === 4 ? -10 : 12;
          chipX = ox - 10 - chipW;
          chipY = oy + yOffset - chipH / 2;
          labelX = chipX - 6;
          labelAnchor = 'end';
        }

        const labelY = chipY + chipH / 2;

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
              x={labelX}
              y={labelY}
              textAnchor={labelAnchor}
              dominantBaseline="central"
              fill={isHighlighted ? '#F8FAFC' : '#94A3B8'}
              fontSize="11.5"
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
