import React, { useEffect, useMemo } from 'react';
import { X } from 'lucide-react';
import { getClubById } from '../game/clubs';
import { calculatePlayerMarketValue, formatCurrencyCompact, getPlayerLevel, getPositionLabel } from '../game/engine';
import type { CareerState, PlayerStats, PlayerAttributeValues } from '../game/types';
import type { PostMatchPlayerEntry } from '../game/matchPlayerProfiles';
import type { WorldPlayer } from '../game/worldFootball';
import { generatePlayerAttributes, isValidPlayerAttributes } from '../game/playerAttributes';
import { ClubCrest } from './ClubCrest';

interface PlayerProfileModalProps {
  entry: PostMatchPlayerEntry;
  career: CareerState;
  onClose: () => void;
  onPlayerAttributesGenerated: (playerId: string, attributes: PlayerAttributeValues, rosterPlayer: WorldPlayer) => void;
}

const CAREER_ATTRIBUTE_LABELS: Array<{ key: keyof PlayerStats; label: string }> = [
  { key: 'attacking', label: 'Attacking' },
  { key: 'creativity', label: 'Creativity' },
  { key: 'defending', label: 'Defending' },
  { key: 'technical', label: 'Technical' },
  { key: 'tactical', label: 'Tactical' },
];

const OUTFIELD_LABELS = [
  { key: 'attacking' as const, label: 'Attacking' },
  { key: 'creativity' as const, label: 'Creativity' },
  { key: 'defending' as const, label: 'Defending' },
  { key: 'technical' as const, label: 'Technical' },
  { key: 'tactical' as const, label: 'Tactical' },
];

const GOALKEEPER_LABELS = [
  { key: 'saves' as const, label: 'Saves' },
  { key: 'anticipation' as const, label: 'Anticipation' },
  { key: 'ballDistribution' as const, label: 'Ball distribution' },
  { key: 'aerial' as const, label: 'Aerial' },
  { key: 'tactical' as const, label: 'Tactical' },
];

function AttributeBars({ items }: { items: Array<{ label: string; value: number; sourceValue?: number; averageValue?: number }> }) {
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
          {item.sourceValue !== undefined && item.sourceValue !== item.value && (
            <div className="text-[10px] text-slate-500">Valor inicial: {item.sourceValue}</div>
          )}
          {item.averageValue !== undefined && (
            <div className="text-[10px] text-slate-500">Média da posição: {item.averageValue}</div>
          )}
        </div>
      ))}
    </div>
  );
}

function getAttributeRows(attributes: PlayerAttributeValues) {
  return attributes.kind === 'GOALKEEPER'
    ? GOALKEEPER_LABELS.map(({ key, label }) => ({ label, value: attributes[key] }))
    : OUTFIELD_LABELS.map(({ key, label }) => ({ label, value: attributes[key] }));
}

export const PlayerProfileModal: React.FC<PlayerProfileModalProps> = ({ entry, career, onClose, onPlayerAttributesGenerated }) => {
  const club = getClubById(entry.clubId);
  const player = entry.worldPlayer;
  const isCareerPlayer = entry.isCareerPlayer;
  const isGenerated = entry.isGenerated;
  // Every non-career profile gets a complete local player record, even when an older
  // save or a match report does not carry the full roster object.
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
  const baselinePlayerAttributes = isValidPlayerAttributes(npcDevelopment?.basePlayerAttributes)
    ? npcDevelopment.basePlayerAttributes
    : savedAttributes ?? generatedAttributes;

  useEffect(() => {
    if (isCareerPlayer || isValidPlayerAttributes(npcDevelopment?.playerAttributes)) return;
    onPlayerAttributesGenerated(attributePlayer.id, currentPlayerAttributes, attributePlayer);
  }, [isCareerPlayer, npcDevelopment?.playerAttributes, attributePlayer.id, currentPlayerAttributes, onPlayerAttributesGenerated]);

  const careerValue = calculatePlayerMarketValue(career);
  const displayedRating = entry.rating.toFixed(1);
  const currentRows = currentPlayerAttributes ? getAttributeRows(currentPlayerAttributes) : [];
  const baselineRows = baselinePlayerAttributes ? getAttributeRows(baselinePlayerAttributes) : [];
  const bars = currentRows.map((row) => ({
    ...row,
    sourceValue: baselineRows.find((base) => base.label === row.label)?.value,
  }));

  return (
    <div
      className="fixed inset-0 z-[120] bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6"
      role="presentation"
      onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-label={`Perfil de ${entry.name}`}
        className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl border border-white/12 bg-[#111A21] shadow-2xl"
      >
        <header className="sticky top-0 z-10 flex items-start justify-between gap-4 p-5 border-b border-white/10 bg-[#111A21]/95 backdrop-blur">
          <div className="flex items-center gap-3 min-w-0">
            <ClubCrest club={club} size={48} />
            <div className="min-w-0">
              <div className="text-[11px] uppercase tracking-[0.16em] text-emerald-300">
                {isCareerPlayer ? 'Seu jogador' : isGenerated ? 'Jogador do elenco' : 'Perfil do jogador'}
              </div>
              <h2 className="text-xl sm:text-2xl font-bold text-white truncate">{entry.name}</h2>
              <div className="text-xs text-slate-400">{club.name} · {getPositionLabel(entry.position)} · {entry.age ? `${entry.age} anos` : 'Idade indisponível'}</div>
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label="Fechar perfil" className="rounded-lg p-2 text-slate-400 hover:bg-white/10 hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </header>

        <div className="p-5 space-y-5">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <div className="rounded-xl bg-[#0A1116] border border-white/8 p-3">
              <div className="text-[10px] uppercase text-slate-500">Nota na partida</div>
              <div className="text-2xl font-bold font-mono text-emerald-300">{displayedRating}</div>
              <div className="text-[10px] text-slate-500">Avaliação pós-jogo</div>
            </div>
            <div className="rounded-xl bg-[#0A1116] border border-white/8 p-3">
              <div className="text-[10px] uppercase text-slate-500">Minutos</div>
              <div className="text-2xl font-bold font-mono text-white">{entry.minutesPlayed === null ? '—' : `${entry.minutesPlayed}'`}</div>
              <div className="text-[10px] text-slate-500">{entry.minutesPlayed === null ? 'Não registrados' : 'Registro da partida'}</div>
            </div>
            <div className="rounded-xl bg-[#0A1116] border border-white/8 p-3">
              <div className="text-[10px] uppercase text-slate-500">Gols / Assist.</div>
              <div className="text-2xl font-bold font-mono text-white">{entry.goals} / {entry.assists}</div>
              <div className="text-[10px] text-slate-500">No relato do jogo</div>
            </div>
            <div className="rounded-xl bg-[#0A1116] border border-white/8 p-3">
              <div className="text-[10px] uppercase text-slate-500">Nacionalidade</div>
              <div className="text-sm font-semibold text-white mt-1">{isCareerPlayer ? career.nationality : player?.nationality ?? 'Não disponível'}</div>
              <div className="text-[10px] text-slate-500">{entry.isStarter ? 'XI de referência' : 'Participação no relato'}</div>
            </div>
          </div>

          {isCareerPlayer ? (
            <>
              <section className="rounded-xl border border-emerald-400/20 bg-emerald-400/5 p-4 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <h3 className="font-semibold text-white">Atributos da carreira</h3>
                  <strong className="text-2xl text-emerald-300 font-mono">{getPlayerLevel(career.stats, career.position)}</strong>
                </div>
                <AttributeBars items={CAREER_ATTRIBUTE_LABELS.map(({ key, label }) => ({ label, value: career.stats[key] }))} />
                <p className="text-[11px] text-slate-500">Atributos atuais do seu jogador, desenvolvidos ao longo das temporadas.</p>
              </section>
              <section className="space-y-2">
                <h3 className="font-semibold text-white">Informações da carreira</h3>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
                  <Info label="Pé preferido" value={career.preferredFoot} />
                  <Info label="Altura" value={`${career.height} cm`} />
                  <Info label="Idade" value={`${career.age} anos`} />
                  <Info label="Valor de mercado" value={formatCurrencyCompact(careerValue)} />
                  <Info label="Salário semanal" value={formatCurrencyCompact(career.weeklySalary)} />
                  <Info label="Contrato" value={`${career.contractYearsLeft} temporada(s)`} />
                </div>
              </section>
            </>
          ) : (
            <>
              <section className="rounded-xl border border-white/10 bg-[#0A1116] p-4 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="font-semibold text-white">Atributos</h3>
                    <p className="text-[11px] text-slate-500">
                      {npcDevelopment?.basePlayerAttributes && npcDevelopment.attributesCreatedSeason !== undefined
                        ? `Perfil inicial da temporada ${npcDevelopment.attributesCreatedSeason} · desenvolvimento até a temporada ${npcDevelopment.lastUpdatedSeason}`
                        : 'Características atuais do jogador'}
                    </p>
                  </div>
                  {currentPlayerAttributes && (
                    <span className="rounded-lg bg-emerald-400/10 px-2 py-1 text-[10px] font-semibold text-emerald-200">Ficha do jogador</span>
                  )}
                </div>
                {currentPlayerAttributes ? (
                  <>
                    <AttributeBars items={bars} />
                    <p className="text-[10px] text-slate-500">
                      Os atributos acompanham a evolução do jogador ao longo das temporadas.
                    </p>
                  </>
                ) : (
                  <div className="rounded-lg border border-white/8 bg-white/[0.025] p-3">
                    <p className="text-sm text-slate-200">Os atributos deste jogador ainda não foram registrados.</p>
                  </div>
                )}
              </section>
              <div className="grid grid-cols-2 gap-2">
                <Info label="Salário semanal" value={player?.weeklySalaryBRL ? `${formatCurrencyCompact(player.weeklySalaryBRL)} · estimativa` : 'Não disponível'} />
              </div>
              {player?.salarySource && <p className="text-[10px] text-slate-600">O salário é uma estimativa pública, não um valor contratual confirmado.</p>}
            </>
          )}

          {player?.source && !isGenerated && !isCareerPlayer && (
            <span className="inline-flex items-center rounded-lg border border-white/8 px-3 py-2 text-[11px] text-slate-500">
              Cadastro de elenco: {player.source === 'cbf-2026' ? 'elenco CBF 2026' : 'catálogo de elenco 2026/27'}
            </span>
          )}
        </div>
      </section>
    </div>
  );
};

const Info: React.FC<{ label: string; value: string }> = ({ label, value }) => (
  <div className="rounded-lg bg-[#0A1116] border border-white/8 p-2.5">
    <div className="text-[10px] uppercase text-slate-500">{label}</div>
    <div className="text-xs font-semibold text-slate-100 mt-1">{value}</div>
  </div>
);
