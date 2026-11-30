import React from 'react';
import { MatchEvent } from '../game/types';

interface MatchMomentumPoint {
  minute: number;
  signedMomentum: number; // -100 = away pressure, +100 = home pressure
}

interface MatchMomentumChartProps {
  events: MatchEvent[];
  currentMinute: number;
  momentumByMinute: number[];
  homeClubName: string;
  awayClubName: string;
  homeColor?: string;
  awayColor?: string;
}

export const MatchMomentumChart: React.FC<MatchMomentumChartProps> = ({
  events,
  currentMinute,
  momentumByMinute,
  homeClubName,
  awayClubName,
  homeColor = '#86EFAC',
  awayColor = '#C4B5FD',
}) => {
  // One signed source of truth: positive values belong to HOME, negative to
  // AWAY. A single plotted line prevents the chart from showing both sides
  // pressing at the same instant, including during a switch of possession.
  const maxMin = Math.max(1, Math.min(90, Math.ceil(currentMinute)));
  const points: MatchMomentumPoint[] = momentumByMinute
    .slice(0, maxMin)
    .map((signedMomentum, index) => ({
      minute: index + 1,
      signedMomentum,
    }));

  if (points.length === 0) {
    points.push({ minute: 1, signedMomentum: 0 });
  }

  const currentSignedMomentum = momentumByMinute[Math.min(maxMin - 1, 89)] ?? 0;
  const currentPressureLabel =
    currentSignedMomentum > 0
      ? `Pressão atual: ${homeClubName}`
      : currentSignedMomentum < 0
        ? `Pressão atual: ${awayClubName}`
        : 'Momento neutro · sem pressão dominante';
  const currentPressureColor =
    currentSignedMomentum > 0
      ? homeColor
      : currentSignedMomentum < 0
        ? awayColor
        : '#A8A29E';

  const width = 600;
  const height = 140;
  const centerY = height / 2;
  const getX = (minute: number) => (minute / 90) * width;
  const getY = (signedMomentum: number) =>
    centerY - (signedMomentum / 100) * (centerY - 10);

  // Split the one signed momentum line into colored intervals. Positive
  // intervals belong to the home team (light green), negative intervals to
  // the away team (light purple). When pressure switches sides, the interval
  // is split exactly at the center line so both teams are never shown as
  // pressing at the same instant.
  const pressureVisuals = points.slice(0, -1).flatMap((point, index) => {
    const next = points[index + 1];
    const x1 = getX(point.minute);
    const y1 = getY(point.signedMomentum);
    const x2 = getX(next.minute);
    const y2 = getY(next.signedMomentum);
    const firstValue = point.signedMomentum;
    const secondValue = next.signedMomentum;

    const colorFor = (value: number) =>
      value > 0 ? homeColor : value < 0 ? awayColor : '#A8A29E';
    const visuals: Array<{
      id: string;
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      color: string;
      area: string | null;
    }> = [];

    const addInterval = (
      id: string,
      startX: number,
      startY: number,
      endX: number,
      endY: number,
      sideValue: number,
    ) => {
      const color = colorFor(sideValue);
      const area = sideValue === 0
        ? null
        : `${startX},${startY} ${endX},${endY} ${endX},${centerY} ${startX},${centerY}`;
      visuals.push({ id, x1: startX, y1: startY, x2: endX, y2: endY, color, area });
    };

    if ((firstValue < 0 && secondValue > 0) || (firstValue > 0 && secondValue < 0)) {
      const ratio = Math.abs(firstValue) / (Math.abs(firstValue) + Math.abs(secondValue));
      const crossingX = x1 + (x2 - x1) * ratio;
      addInterval(`m${point.minute}-home-away-a`, x1, y1, crossingX, centerY, firstValue);
      addInterval(`m${point.minute}-home-away-b`, crossingX, centerY, x2, y2, secondValue);
    } else {
      const sideValue = firstValue !== 0 ? firstValue : secondValue;
      addInterval(`m${point.minute}`, x1, y1, x2, y2, sideValue);
    }

    return visuals;
  });
  const momentumMarkers = points.filter(
    (point, index) => index % 5 === 0 || index === points.length - 1
  );
  const goalEvents = events.filter((event) => event.type === 'GOAL' && event.minute <= maxMin);

  return (
    <div
      className="bg-[#0D1419] border border-white/10 rounded-xl p-4 space-y-2.5 shadow-lg"
      data-testid="match-momentum-chart"
    >
      <div className="flex items-center justify-between gap-2 text-xs font-semibold text-slate-300">
        <span className="flex min-w-0 items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full shrink-0 inline-block" style={{ backgroundColor: homeColor }} />
          <span className="truncate">{homeClubName} · acima do eixo</span>
        </span>
        <span className="shrink-0 text-slate-400 font-mono uppercase tracking-wider text-[10px]">
          Momentum · eixo único
        </span>
        <span className="flex min-w-0 items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full shrink-0 inline-block" style={{ backgroundColor: awayColor }} />
          <span className="truncate">{awayClubName} · abaixo do eixo</span>
        </span>
      </div>
      <div
        className="text-[11px] font-mono uppercase tracking-wider"
        style={{ color: currentPressureColor }}
        aria-live="polite"
        data-testid="current-match-pressure"
      >
        {currentPressureLabel}
      </div>

      <div className="relative w-full overflow-hidden rounded-lg bg-[#0B1115] border border-white/8">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-28 md:h-32 select-none"
          role="img"
          aria-label="Gráfico de momentum com um único lado sob pressão por instante"
        >
          <line
            x1="0"
            y1={centerY}
            x2={width}
            y2={centerY}
            stroke="rgba(255,255,255,0.2)"
            strokeWidth="1.5"
            strokeDasharray="4 4"
          />

          {pressureVisuals.map((visual) => (
            <g key={visual.id}>
              {visual.area && (
                <polygon points={visual.area} fill={visual.color} fillOpacity="0.13" />
              )}
              <line
                x1={visual.x1}
                y1={visual.y1}
                x2={visual.x2}
                y2={visual.y2}
                stroke={visual.color}
                strokeWidth="2.8"
                strokeLinecap="round"
              />
            </g>
          ))}

          {momentumMarkers.map((point) => {
            const markerColor =
              point.signedMomentum > 0
                ? homeColor
                : point.signedMomentum < 0
                  ? awayColor
                  : '#A8A29E';
            return (
              <circle
                key={`momentum-${point.minute}`}
                cx={getX(point.minute)}
                cy={getY(point.signedMomentum)}
                r="2.8"
                fill={markerColor}
                stroke="#0B1115"
                strokeWidth="1"
              />
            );
          })}

          {goalEvents.map((goal) => {
            const x = getX(goal.minute);
            const isHomeGoal = goal.team === 'HOME';
            const y = isHomeGoal ? 18 : height - 18;
            return (
              <g key={goal.id} transform={`translate(${x}, ${y})`}>
                <circle
                  r="9"
                  fill="#1E293B"
                  stroke={isHomeGoal ? homeColor : awayColor}
                  strokeWidth="2"
                />
                <text
                  textAnchor="middle"
                  dominantBaseline="central"
                  fontSize="10"
                  fill="#FFFFFF"
                >
                  ⚽
                </text>
              </g>
            );
          })}
        </svg>

        <div className="flex items-center justify-between px-3 py-1 bg-[#080E12] border-t border-white/6 text-[10px] text-slate-400 font-mono">
          <span>0'</span>
          <span>15'</span>
          <span>30'</span>
          <span>45'</span>
          <span>60'</span>
          <span>75'</span>
          <span>90'</span>
        </div>
      </div>
    </div>
  );
};
