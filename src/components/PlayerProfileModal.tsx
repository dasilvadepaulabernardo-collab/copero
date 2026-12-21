import React, { useEffect, useMemo, useState } from 'react';
import { X } from 'lucide-react';
import { getClubById } from '../game/clubs';
import { calculatePlayerMarketValue, formatCurrencyCompact, getPlayerLevel, getPositionLabel } from '../game/engine';
import type { CareerState, PlayerStats, PlayerAttributeValues, RatingImpactBreakdown } from '../game/types';
import { getCompactPlayerName, getImpactBarWidth, type PostMatchPlayerEntry } from '../game/matchPlayerProfiles';
import type { WorldPlayer } from '../game/worldFootball';
import { generatePlayerAttributes, isValidPlayerAttributes } from '../game/playerAttributes';
import { ClubCrest } from './ClubCrest';
import { RatingBadge } from './PostMatchLineup';
import { PlayerPortrait } from './PlayerPortrait';
import { PlayerMatchMapsView, type PlayerMapType } from './PlayerMatchMapsView';

export interface PlayerProfileMatchSummary {
  homeName: string;
  awayName: string;
  fixtureId: string;
  homeGoals: number;
  awayGoals: number;
}

interface PlayerProfileModalProps {
  entry: PostMatchPlayerEntry;
  career: CareerState;
  match: PlayerProfileMatchSummary;
  /** Players of the same club, shown as a quick switcher at the bottom. */
  teammates: PostMatchPlayerEntry[];
  onSelectPlayer: (playerId: string) => void;
  onClose: () => void;
  onPlayerAttributesGenerated: (playerId: string, attributes: PlayerAttributeValues, rosterPlayer: WorldPlayer) => void;
}

type PanelTab = 'overview' | PlayerMapType | 'goalkeeping';

const OUTFIELD_TABS: Array<{ id: PanelTab; label: string }> = [
  { id: 'overview', label: 'Visão geral' },
  { id: 'heatmap', label: 'Heatmap' },
  { id: 'shooting', label: 'Shooting' },
  { id: 'passing', label: 'Passing' },
  { id: 'dribbling', label: 'Dribbling' },
  { id: 'defending', label: 'Defending' },
];

const GOALKEEPER_TABS: Array<{ id: PanelTab; label: string }> = [
  ...OUTFIELD_TABS,
  { id: 'goalkeeping', label: 'Goleiro' },
];

/** The same categories Sofascore uses in its rating breakdown. */
const BREAKDOWN_ROWS: Array<{ key: keyof RatingImpactBreakdown; label: string; goalkeeperOnly?: boolean; outfieldOnly?: boolean }> = [
  { key: 'shooting', label: 'Shooting', outfieldOnly: true },
  { key: 'passing', label: 'Passing', outfieldOnly: true },
  { key: 'dribbling', label: 'Dribbling', outfieldOnly: true },
  { key: 'defending', label: 'Defending', outfieldOnly: true },
  { key: 'goalkeeping', label: 'Goalkeeping', goalkeeperOnly: true },
];

const CAREER_ATTRIBUTE_LABELS: Array<{ key: keyof PlayerStats; label: string }> = [
  { key: 'attacking', label: 'Shooting' },
  { key: 'creativity', label: 'Passing' },
  { key: 'defending', label: 'Defending' },
  { key: 'technical', label: 'Dribbling' },
  { key: 'tactical', label: 'Intensity' },
  { key: 'stamina', label: 'Stamina' },
];

const percent = (done: number, total: number) => (total > 0 ? `${Math.round((done / total) * 100)}%` : '—');
const fixed = (value: number, digits = 2) => (Number.isFinite(value) ? value.toFixed(digits) : '—');

const ImpactBar: React.FC<{ label: string; value: number }> = ({ label, value }) => {
  const width = getImpactBarWidth(value);
  const positive = value >= 0;
  return (
    <div className="grid grid-cols-[88px_1fr_44px] items-center gap-3 text-xs" data-testid={`rating-impact-${label.toLowerCase()}`}>
      <span className="text-slate-300">{label}</span>
      <div className="relative h-2.5 rounded-full bg-white/8" role="img" aria-label={`${label}: impacto ${value >= 0 ? '+' : ''}${value.toFixed(2)} na nota`}>
        <span className="absolute left-1/2 top-[-2px] h-[14px] w-px bg-white/35" aria-hidden="true" />
        <span
          className="absolute top-0 h-full rounded-full"
          style={{
            width: `${width}%`,
            ...(positive ? { left: '50%', background: '#4C6FFF' } : { right: '50%', background: '#F0605D' }),
          }}
        />
      </div>
      <span className={`text-right font-mono tabular-nums ${Math.abs(value) < 0.005 ? 'text-slate-500' : positive ? 'text-[#8EA6FF]' : 'text-[#F4908D]'}`}>
        {value >= 0 ? '+' : ''}{value.toFixed(2)}
      </span>
    </div>
  );
};

const StatRows: React.FC<{ rows: Array<[string, string | number]> }> = ({ rows }) => (
  <dl className="divide-y divide-white/6 rounded-xl border border-white/8 bg-[#0A1116]">
    {rows.map(([label, value]) => (
      <div key={label} className="flex items-center justify-between px-3 py-2 text-xs">
        <dt className="text-slate-400">{label}</dt>
        <dd className="font-mono font-semibold tabular-nums text-white">{value}</dd>
      </div>
    ))}
  </dl>
);

function getTabRows(tab: PanelTab, entry: PostMatchPlayerEntry): Array<[string, string | number]> {
  const { attacking, creativity, defending, goalkeeping } = entry.stats;
  switch (tab) {
    case 'shooting':
      return [
        ['Gols', entry.goals],
        ['Finalizações', attacking.shotsTotal],
        ['Finalizações no alvo', attacking.shotsOnTarget],
        ['Finalizações para fora', attacking.shotsOffTarget],
        ['Gols esperados (xG)', fixed(attacking.expectedGoals)],
        ['Toques na área', attacking.touchesInBox],
      ];
    case 'passing':
      return [
        ['Passes certos', `${creativity.passesCompleted}/${creativity.passesAttempted} (${percent(creativity.passesCompleted, creativity.passesAttempted)})`],
        ['Passes decisivos', creativity.keyPasses],
        ['Assistências esperadas (xA)', fixed(creativity.expectedAssists)],
        ['Passes progressivos', creativity.progressivePasses],
        ['Cruzamentos e enfiadas', creativity.crossesAndThroughBalls],
      ];
    case 'dribbling':
      return [
        ['Dribles tentados', attacking.dribbleAttempts],
        ['Dribles certos', `${attacking.dribblesCompleted} (${percent(attacking.dribblesCompleted, attacking.dribbleAttempts)})`],
        ['Toques na área', attacking.touchesInBox],
      ];
    case 'defending':
      return [
        ['Desarmes', defending.tacklesWon],
        ['Interceptações', defending.interceptions],
        ['Cortes', defending.clearances],
        ['Bloqueios e recuperações', defending.blocksAndRecoveries],
        ['Duelos ganhos', `${defending.duelsWon}/${defending.duelsTotal} (${percent(defending.duelsWon, defending.duelsTotal)})`],
        ['Duelos aéreos ganhos', defending.aerialDuelsWon],
      ];
    case 'goalkeeping':
      return [
        ['Defesas', goalkeeping.saves],
        ['Chutes no alvo enfrentados', goalkeeping.shotsOnTargetFaced],
        ['Gols sofridos', goalkeeping.goalsConceded],
        ['Gols evitados (xGOT − gols)', fixed(goalkeeping.expectedGoalsOnTarget - goalkeeping.goalsConceded)],
        ['Bolas altas seguras', goalkeeping.highClaims],
        ['Socos', goalkeeping.punches],
      ];
    default:
      return [];
  }
}

function AttributeBars({ items }: { items: Array<{ label: string; value: number }> }) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
      {items.map((item) => (
        <div key={item.label} className="space-y-1">
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-300">{item.label}</span>
            <strong className="font-mono text-white">{item.value}</strong>
          </div>
          <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
            <div className="h-full rounded-full bg-emerald-400" style={{ width: `${Math.max(0, Math.min(100, item.value))}%` }} />
          </div>
        </div>
      ))}
    </div>
  );
}

const Tile: React.FC<{ label: string; value: React.ReactNode; hint?: string }> = ({ label, value, hint }) => (
  <div className="rounded-xl bg-[#0A1116] border border-white/8 p-3">
    <div className="text-[10px] uppercase tracking-wide text-slate-500">{label}</div>
    <div className="mt-1 text-xl font-bold font-mono tabular-nums text-white">{value}</div>
    {hint && <div className="text-[10px] text-slate-500">{hint}</div>}
  </div>
);

const Info: React.FC<{ label: string; value: string }> = ({ label, value }) => (
  <div className="rounded-lg bg-[#0A1116] border border-white/8 p-2.5">
    <div className="text-[10px] uppercase text-slate-500">{label}</div>
    <div className="text-xs font-semibold text-slate-100 mt-1">{value}</div>
  </div>
);

export const PlayerProfileModal: React.FC<PlayerProfileModalProps> = ({
  entry,
  career,
  match,
  teammates,
  onSelectPlayer,
  onClose,
  onPlayerAttributesGenerated,
}) => {
  const [tab, setTab] = useState<PanelTab>('overview');
  const club = getClubById(entry.clubId);
  const player = entry.worldPlayer;
  const isCareerPlayer = entry.isCareerPlayer;
  const isGoalkeeper = entry.position === 'GOL';
  const tabs = isGoalkeeper ? GOALKEEPER_TABS : OUTFIELD_TABS;

  // Every non-career player still receives a complete local profile record, even
  // though the match panel no longer prints the attribute bars.
  const attributePlayer: WorldPlayer = player ?? {
    id: entry.id,
    name: entry.name,
    clubId: entry.clubId,
    position: entry.position,
    age: entry.age ?? 24,
    overall: Math.round((club.prestige + club.attack + club.defense) / 3),
    nationality: entry.nationality ?? club.country,
    source: 'generated-reserve',
  };
  const npcDevelopment = career.worldPlayerDevelopment?.[attributePlayer.id];
  const generatedAttributes = useMemo(
    () => generatePlayerAttributes(attributePlayer),
    [attributePlayer.id, attributePlayer.name, attributePlayer.position, attributePlayer.age, attributePlayer.overall]
  );
  const savedCandidate = npcDevelopment?.playerAttributes ?? player?.playerAttributes;
  const savedAttributes = isValidPlayerAttributes(savedCandidate) ? savedCandidate : null;
  const currentPlayerAttributes = savedAttributes ?? generatedAttributes;

  useEffect(() => {
    if (isCareerPlayer || isValidPlayerAttributes(npcDevelopment?.playerAttributes)) return;
    onPlayerAttributesGenerated(attributePlayer.id, currentPlayerAttributes, attributePlayer);
  }, [isCareerPlayer, npcDevelopment?.playerAttributes, attributePlayer.id, currentPlayerAttributes, onPlayerAttributesGenerated]);

  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onClose]);

  const careerValue = calculatePlayerMarketValue(career);
  const breakdownRows = BREAKDOWN_ROWS.filter((row) => (isGoalkeeper ? !row.outfieldOnly : !row.goalkeeperOnly));
  const { defending, goalkeeping } = entry.stats;
  const nationality = isCareerPlayer ? career.nationality : player?.nationality ?? entry.nationality;

  return (
    <div
      className="fixed inset-0 z-[120] bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6"
      role="presentation"
      onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-label={`Desempenho de ${entry.name}`}
        data-testid="player-match-panel"
        className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-white/12 bg-[#111A21] shadow-2xl"
      >
        <header className="flex items-start justify-between gap-4 border-b border-white/10 bg-[#0D141A] px-5 pb-3 pt-4">
          <div className="min-w-0">
            <div className="text-[11px] tabular-nums text-slate-400">
              {match.homeName} <strong className="text-white">{match.homeGoals} – {match.awayGoals}</strong> {match.awayName}
            </div>
            <div className="mt-3 flex items-center gap-3">
              <PlayerPortrait
                name={entry.name}
                lookup={!entry.isCareerPlayer && !entry.isGenerated}
                className="h-12 w-12 shrink-0 border-2 border-white/25 shadow-md"
                fallbackClassName="text-sm"
              />
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="truncate text-xl font-bold text-white sm:text-2xl">{entry.name}</h2>
                  <RatingBadge rating={entry.rating} size="lg" label={`Nota na partida ${entry.rating.toFixed(1)}`} />
                </div>
                <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-slate-400">
                  <ClubCrest club={club} size={16} />
                  <span>{club.name}</span>
                  <span>· {getPositionLabel(entry.position)}</span>
                  {nationality && <span>· {nationality}</span>}
                  {isCareerPlayer && <span>· #{entry.shirtNumber ?? career.kitNumber}</span>}
                  {entry.age ? <span>· {entry.age} anos</span> : null}
                  {isCareerPlayer && <span className="font-semibold uppercase tracking-wide text-emerald-300">· Você</span>}
                </div>
              </div>
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label="Fechar perfil" className="rounded-lg p-2 text-slate-400 hover:bg-white/10 hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </header>

        <nav className="flex gap-1 overflow-x-auto border-b border-white/8 bg-[#0D141A] px-3 py-2" role="tablist" aria-label="Seções do desempenho">
          {tabs.map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={tab === item.id}
              onClick={() => setTab(item.id)}
              className={`whitespace-nowrap rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${tab === item.id ? 'bg-white text-[#0B1115]' : 'text-slate-300 hover:bg-white/8'}`}
            >
              {item.label}
            </button>
          ))}
        </nav>

        <div className="flex-1 space-y-5 overflow-y-auto p-5">
          {tab === 'overview' ? (
            <>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <Tile label="Minutos" value={entry.minutesPlayed === null ? '—' : `${entry.minutesPlayed}'`} hint={entry.substitutedOffMinute !== undefined ? `Saiu aos ${entry.substitutedOffMinute}'` : undefined} />
                {isGoalkeeper ? (
                  <>
                    <Tile label="Defesas" value={goalkeeping.saves} />
                    <Tile label="Gols sofridos" value={goalkeeping.goalsConceded} />
                    <Tile label="Bolas altas" value={goalkeeping.highClaims} />
                  </>
                ) : (
                  <>
                    <Tile label="Gols / Assist." value={`${entry.goals} / ${entry.assists}`} />
                    {entry.ownGoals > 0 && <Tile label="Gols contra" value={entry.ownGoals} />}
                    <Tile label="Desarmes" value={defending.tacklesWon} />
                    <Tile label="Interceptações" value={defending.interceptions} />
                  </>
                )}
              </div>

              {(entry.yellowCards > 0 || entry.redCards > 0) && (
                <div className="flex flex-wrap gap-2" data-testid="player-cards">
                  {entry.yellowCards > 0 && (
                    <span className="inline-flex items-center gap-2 rounded-lg border border-yellow-400/25 bg-yellow-400/8 px-3 py-1.5 text-xs text-yellow-100">
                      <span className="block h-3.5 w-2.5 rounded-[2px] bg-[#F5C518]" aria-hidden="true" />
                      Cartão amarelo{entry.cardMinute !== undefined && entry.redCards === 0 ? ` · ${entry.cardMinute}'` : ''}{entry.yellowCards > 1 ? ` ×${entry.yellowCards}` : ''}
                    </span>
                  )}
                  {entry.redCards > 0 && (
                    <span className="inline-flex items-center gap-2 rounded-lg border border-red-400/25 bg-red-400/8 px-3 py-1.5 text-xs text-red-100">
                      <span className="block h-3.5 w-2.5 rounded-[2px] bg-[#E5484D]" aria-hidden="true" />
                      Cartão vermelho{entry.cardMinute !== undefined ? ` · ${entry.cardMinute}'` : ''}
                    </span>
                  )}
                </div>
              )}

              <section className="space-y-3" data-testid="rating-breakdown">
                <div className="flex items-center gap-2">
                  <RatingBadge rating={entry.rating} size="md" />
                  <h3 className="text-sm font-semibold text-white">Rating breakdown</h3>
                </div>
                <div className="space-y-2.5">
                  <div className="grid grid-cols-[88px_1fr_44px] gap-3 text-[10px] uppercase tracking-wider text-slate-500">
                    <span>Impacto</span>
                    <span className="flex justify-between"><span>−</span><span>0</span><span>+</span></span>
                    <span />
                  </div>
                  {breakdownRows.map((row) => (
                    <ImpactBar key={row.key} label={row.label} value={entry.ratingBreakdown[row.key]} />
                  ))}
                </div>
                <p className="text-[10px] leading-relaxed text-slate-500">
                  Quanto cada categoria somou ou tirou da nota, a partir das ações desta partida. Finalizações perdidas pesam em Shooting; cartões, erros e duelos perdidos pesam em Defending.
                </p>
              </section>
              <PlayerMatchMapsView entry={entry} fixtureId={match.fixtureId} type="heatmap" />
            </>
          ) : tab === 'heatmap' || tab === 'shooting' || tab === 'passing' || tab === 'dribbling' || tab === 'defending' ? (
            <>
              <PlayerMatchMapsView entry={entry} fixtureId={match.fixtureId} type={tab as PlayerMapType} />
              {tab !== 'heatmap' && <StatRows rows={getTabRows(tab, entry)} />}
            </>
          ) : (
            <StatRows rows={getTabRows(tab, entry)} />
          )}

          {isCareerPlayer ? (
            <details className="group rounded-xl border border-emerald-400/20 bg-emerald-400/5">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3 p-4 text-sm font-semibold text-white">
                <span>Atributos da carreira</span>
                <strong className="font-mono text-xl text-emerald-300">{getPlayerLevel(career.stats, career.position)}</strong>
              </summary>
              <div className="space-y-4 px-4 pb-4">
                <AttributeBars items={CAREER_ATTRIBUTE_LABELS.map(({ key, label }) => ({ label, value: career.stats[key] }))} />
                <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-3">
                  <Info label="Pé preferido" value={career.preferredFoot} />
                  <Info label="Altura" value={`${career.height} cm`} />
                  <Info label="Valor de mercado" value={formatCurrencyCompact(careerValue)} />
                  <Info label="Salário semanal" value={formatCurrencyCompact(career.weeklySalary)} />
                  <Info label="Contrato" value={`${career.contractYearsLeft} temporada(s)`} />
                </div>
              </div>
            </details>
          ) : (
            <div className="space-y-4">
              <section className="space-y-2" data-testid="npc-player-attributes">
                <h3 className="text-sm font-semibold text-white">Atributos do jogador</h3>
                <AttributeBars items={currentPlayerAttributes.kind === 'GOALKEEPER'
                  ? [
                      { label: 'Defesas', value: currentPlayerAttributes.saves },
                      { label: 'Antecipação', value: currentPlayerAttributes.anticipation },
                      { label: 'Distribuição', value: currentPlayerAttributes.ballDistribution },
                      { label: 'Jogo aéreo', value: currentPlayerAttributes.aerial },
                      { label: 'Intensity', value: currentPlayerAttributes.tactical },
                      { label: 'Stamina', value: currentPlayerAttributes.stamina },
                    ]
                  : [
                      { label: 'Shooting', value: currentPlayerAttributes.attacking },
                      { label: 'Passing', value: currentPlayerAttributes.creativity },
                      { label: 'Defending', value: currentPlayerAttributes.defending },
                      { label: 'Dribbling', value: currentPlayerAttributes.technical },
                      { label: 'Intensity', value: currentPlayerAttributes.tactical },
                      { label: 'Stamina', value: currentPlayerAttributes.stamina },
                    ]} />
              </section>
              <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                {entry.isGenerated && <span className="rounded-md border border-white/8 px-2 py-1">Gerado pela simulação</span>}
                {player?.weeklySalaryBRL ? <span className="rounded-md border border-white/8 px-2 py-1">Salário semanal: {formatCurrencyCompact(player.weeklySalaryBRL)} · estimativa</span> : null}
                <span>{entry.isStarter ? 'XI de referência' : 'Participação no relato'} · estatísticas simuladas pelo jogo</span>
              </div>
            </div>
          )}
        </div>

        {teammates.length > 1 && (
          <footer className="border-t border-white/10 bg-[#0D141A] px-3 py-2.5">
            <div className="flex gap-1.5 overflow-x-auto pb-0.5" aria-label={`Jogadores do ${club.name}`}>
              {teammates.map((mate) => (
                <button
                  key={mate.id}
                  type="button"
                  onClick={() => onSelectPlayer(mate.id)}
                  aria-current={mate.id === entry.id ? 'true' : undefined}
                  className={`flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-medium transition-colors ${mate.id === entry.id ? 'bg-white text-[#0B1115]' : 'bg-white/5 text-slate-200 hover:bg-white/10'}`}
                >
                  <RatingBadge rating={mate.rating} size="sm" />
                  <span>{getCompactPlayerName(mate.name)}</span>
                </button>
              ))}
            </div>
          </footer>
        )}
      </section>
    </div>
  );
};
