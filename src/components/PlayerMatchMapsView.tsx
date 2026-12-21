import React, { useMemo } from 'react';
import type { PostMatchPlayerEntry } from '../game/matchPlayerProfiles';
import { buildPlayerMatchMaps, type DefensiveActionKind, type PlayerMatchMaps } from '../game/playerMatchMaps';

export type PlayerMapType = 'heatmap' | 'shooting' | 'passing' | 'dribbling' | 'defending';

const FIELD = { left: 12, top: 10, width: 336, height: 190 };
const X = (value: number) => FIELD.left + (value / 100) * FIELD.width;
const Y = (value: number) => FIELD.top + (value / 100) * FIELD.height;

const DEFENCE_STYLES: Record<DefensiveActionKind, { color: string; label: string }> = {
  tackle: { color: '#34D399', label: 'Desarmes' },
  interception: { color: '#F472B6', label: 'Interceptações' },
  clearance: { color: '#38BDF8', label: 'Cortes' },
  blocksRecoveries: { color: '#FBBF24', label: 'Bloqueios / recuperações' },
  aerial: { color: '#C084FC', label: 'Duelos aéreos' },
};

const Pitch: React.FC<{ children?: React.ReactNode; id: string }> = ({ children, id }) => (
  <svg viewBox="0 0 360 210" className="block h-auto w-full overflow-hidden rounded-xl" role="img" aria-label="Campo de futebol com mapa espacial das ações do jogador">
    <defs>
      <linearGradient id={`${id}-grass`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#234F38" />
        <stop offset="1" stopColor="#173E2C" />
      </linearGradient>
      <radialGradient id={`${id}-heat`}>
        <stop offset="0%" stopColor="#EF4444" stopOpacity="0.94" />
        <stop offset="30%" stopColor="#F97316" stopOpacity="0.78" />
        <stop offset="63%" stopColor="#FACC15" stopOpacity="0.42" />
        <stop offset="100%" stopColor="#FACC15" stopOpacity="0" />
      </radialGradient>
      <marker id={`${id}-arrow-green`} markerWidth="5" markerHeight="5" refX="4" refY="2.5" orient="auto" markerUnits="strokeWidth">
        <path d="M0,0 L5,2.5 L0,5 z" fill="#35C98A" />
      </marker>
      <marker id={`${id}-arrow-red`} markerWidth="5" markerHeight="5" refX="4" refY="2.5" orient="auto" markerUnits="strokeWidth">
        <path d="M0,0 L5,2.5 L0,5 z" fill="#F26B68" />
      </marker>
      <clipPath id={`${id}-clip`}><rect x="12" y="10" width="336" height="190" rx="4" /></clipPath>
    </defs>
    <rect x="12" y="10" width="336" height="190" rx="4" fill={`url(#${id}-grass)`} />
    <g clipPath={`url(#${id}-clip)`}>{children}</g>
    <g fill="none" stroke="#D7E9DC" strokeOpacity="0.68" strokeWidth="1.2">
      <rect x="12" y="10" width="336" height="190" rx="4" />
      <line x1="180" y1="10" x2="180" y2="200" />
      <circle cx="180" cy="105" r="28" />
      <circle cx="180" cy="105" r="1.8" fill="#D7E9DC" stroke="none" />
      <rect x="12" y="50" width="54" height="110" />
      <rect x="12" y="77" width="21" height="56" />
      <rect x="294" y="50" width="54" height="110" />
      <rect x="327" y="77" width="21" height="56" />
      <path d="M66 80 A25 25 0 0 1 66 130" />
      <path d="M294 80 A25 25 0 0 0 294 130" />
      <circle cx="49" cy="105" r="1.8" fill="#D7E9DC" stroke="none" />
      <circle cx="311" cy="105" r="1.8" fill="#D7E9DC" stroke="none" />
    </g>
  </svg>
);

const LegendItem: React.FC<{ color: string; label: string }> = ({ color, label }) => (
  <span className="inline-flex items-center gap-1.5 text-[10px] text-slate-300">
    <span className="h-2 w-2 rounded-full" style={{ background: color }} />{label}
  </span>
);

const MapFrame: React.FC<{ maps: PlayerMatchMaps; type: PlayerMapType; id: string }> = ({ maps, type, id }) => {
  if (type === 'heatmap') {
    return (
      <Pitch id={id}>
        {maps.heat.map((point, index) => (
          <circle key={index} cx={X(point.x)} cy={Y(point.y)} r={17} fill={`url(#${id}-heat)`} opacity={0.35} />
        ))}
      </Pitch>
    );
  }

  if (type === 'passing') {
    return (
      <Pitch id={id}>
        {maps.passes.map((pass, index) => {
          const color = pass.successful ? '#35C98A' : '#F26B68';
          return (
            <g key={index} opacity={0.84}>
              <line
                x1={X(pass.from.x)} y1={Y(pass.from.y)} x2={X(pass.to.x)} y2={Y(pass.to.y)}
                stroke={color} strokeWidth="1.7" strokeLinecap="round"
                markerEnd={`url(#${id}-${pass.successful ? 'arrow-green' : 'arrow-red'})`}
              />
              <circle cx={X(pass.from.x)} cy={Y(pass.from.y)} r="1.8" fill={color} />
            </g>
          );
        })}
      </Pitch>
    );
  }

  if (type === 'dribbling') {
    return (
      <Pitch id={id}>
        {maps.dribbles.map((dribble, index) => (
          <g key={index}>
            <circle cx={X(dribble.at.x)} cy={Y(dribble.at.y)} r="4.1" fill={dribble.successful ? '#20C878' : '#E85D63'} stroke="#0C241B" strokeWidth="1" />
            <circle cx={X(dribble.at.x)} cy={Y(dribble.at.y)} r="1.2" fill="#E8FFF4" />
          </g>
        ))}
      </Pitch>
    );
  }

  if (type === 'defending') {
    return (
      <Pitch id={id}>
        {maps.defending.map((action, index) => (
          <g key={index}>
            <circle cx={X(action.at.x)} cy={Y(action.at.y)} r="4.2" fill={DEFENCE_STYLES[action.kind].color} stroke="#0C241B" strokeWidth="1" />
            <circle cx={X(action.at.x)} cy={Y(action.at.y)} r="1.25" fill="#F8FAFC" />
          </g>
        ))}
      </Pitch>
    );
  }

  return (
    <Pitch id={id}>
      {maps.shots.map((shot, index) => (
        <g key={index}>
          <circle cx={X(shot.at.x)} cy={Y(shot.at.y)} r={shot.goal ? 6 : 4.2} fill={shot.goal ? '#FBBF24' : shot.onTarget ? '#35C98A' : '#F26B68'} stroke="#10251B" strokeWidth="1.2" />
          {shot.goal && <circle cx={X(shot.at.x)} cy={Y(shot.at.y)} r="2" fill="#FFF7D6" />}
        </g>
      ))}
    </Pitch>
  );
};

function mapTitle(type: PlayerMapType): string {
  return ({ heatmap: 'Mapa de calor', shooting: 'Mapa de finalizações', passing: 'Mapa de passes', dribbling: 'Mapa de dribles', defending: 'Mapa defensivo' })[type];
}

function mapDescription(type: PlayerMapType): string {
  return ({
    heatmap: 'Posições simuladas ao longo da partida. O ataque é sempre orientado para a direita.',
    shooting: 'Seu gol fica à esquerda e o gol adversário à direita; finalizações aparecem na metade ofensiva.',
    passing: 'Campo orientado pelo seu ataque (da esquerda para a direita). Verde indica passe certo; vermelho, passe errado.',
    dribbling: 'Campo orientado pelo seu ataque (da esquerda para a direita). Verde indica sucesso; vermelho, tentativa sem sucesso.',
    defending: 'Campo orientado pelo seu ataque (da esquerda para a direita). As cores identificam cada categoria defensiva.',
  })[type];
}

function actionCount(maps: PlayerMatchMaps, type: PlayerMapType): number {
  return ({ heatmap: maps.totals.touches, shooting: maps.totals.shots, passing: maps.totals.passes, dribbling: maps.totals.dribbles, defending: maps.totals.defensiveActions })[type];
}

function actionSummary(maps: PlayerMatchMaps, type: PlayerMapType): string {
  if (type === 'passing') return `${maps.totals.completedPasses} certos · ${maps.totals.failedPasses} errados`;
  if (type === 'dribbling') return `${maps.totals.completedDribbles} certos · ${maps.totals.failedDribbles} sem sucesso`;
  if (type === 'shooting') return `${maps.totals.shotsOnTarget} no alvo · ${maps.totals.shotsOffTarget} fora`;
  if (type === 'defending') {
    const d = maps.totals.defensiveByKind;
    return `${d.tackle} desarmes · ${d.interception} interceptações · ${d.clearance} cortes · ${d.aerial} aéreos · ${d.blocksRecoveries} bloqueios/recuperações`;
  }
  return `${maps.totals.touches} posições registradas`;
}

const MapLegend: React.FC<{ type: PlayerMapType }> = ({ type }) => {
  if (type === 'heatmap') return <div className="flex flex-wrap gap-3"><LegendItem color="#FACC15" label="Menor atividade" /><LegendItem color="#F97316" label="Atividade frequente" /><LegendItem color="#EF4444" label="Maior concentração" /></div>;
  if (type === 'passing') return <div className="flex flex-wrap gap-3"><LegendItem color="#35C98A" label="Passe certo" /><LegendItem color="#F26B68" label="Passe errado" /><span className="text-[10px] text-slate-500">Seta indica o destino</span></div>;
  if (type === 'dribbling') return <div className="flex flex-wrap gap-3"><LegendItem color="#20C878" label="Drible certo" /><LegendItem color="#E85D63" label="Drible sem sucesso" /></div>;
  if (type === 'defending') return (
    <div className="flex flex-wrap gap-x-3 gap-y-2">
      {(['tackle', 'interception', 'clearance', 'aerial', 'blocksRecoveries'] as DefensiveActionKind[]).map((kind) => <LegendItem key={kind} color={DEFENCE_STYLES[kind].color} label={DEFENCE_STYLES[kind].label} />)}
    </div>
  );
  return <div className="flex flex-wrap gap-3"><LegendItem color="#35C98A" label="No alvo" /><LegendItem color="#F26B68" label="Fora do alvo" /><LegendItem color="#FBBF24" label="Gol" /></div>;
};

export const PlayerMatchMapsView: React.FC<{ entry: PostMatchPlayerEntry; fixtureId: string; type: PlayerMapType }> = ({ entry, fixtureId, type }) => {
  const maps = useMemo(() => buildPlayerMatchMaps(entry, fixtureId), [entry, fixtureId]);
  const mapId = `match-map-${entry.id.replace(/[^a-zA-Z0-9_-]/g, '')}-${type}`;
  const total = actionCount(maps, type);
  const noData = total === 0;

  return (
    <section className="space-y-3" data-testid={`player-map-${type}`}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-white">{mapTitle(type)}</h3>
          <p className="mt-0.5 text-[11px] text-slate-500">{mapDescription(type)}</p>
          <p className="mt-1 text-[11px] font-semibold text-slate-200">{actionSummary(maps, type)}</p>
        </div>
        <span className="shrink-0 rounded-lg border border-white/10 bg-[#0A1116] px-2.5 py-1.5 text-right">
          <strong className="block font-mono text-sm text-white">{total}</strong>
          <span className="text-[9px] uppercase tracking-wider text-slate-500">ações</span>
        </span>
      </div>
      <div className="relative overflow-hidden rounded-xl border border-white/10 bg-[#173E2C] p-1.5">
        <MapFrame maps={maps} type={type} id={mapId} />
        <span className="pointer-events-none absolute bottom-2 left-3 rounded bg-black/65 px-2 py-1 text-[9px] font-semibold text-white">Seu gol</span>
        <span className="pointer-events-none absolute bottom-2 right-3 rounded bg-black/65 px-2 py-1 text-[9px] font-semibold text-white">Ataque →</span>
        {noData && (
          <div className="absolute inset-0 flex items-center justify-center bg-[#07110c]/50">
            <span className="rounded-md border border-white/15 bg-[#0A1116]/90 px-3 py-2 text-xs text-slate-200">Nenhuma ação registrada nesta categoria.</span>
          </div>
        )}
      </div>
      <MapLegend type={type} />
    </section>
  );
};
