import React from 'react';
import { RefreshCw } from 'lucide-react';
import { getClubById, getClubsByLeague, getLeagueMeta } from '../game/clubs';
import { isTransferLockedByRecentMove, sortStandings } from '../game/engine';
import { CareerState } from '../game/types';
import { ClubCrest } from './ClubCrest';

interface MarketTabProps {
  career: CareerState;
  onRefreshMarket: () => void;
  onAcceptOffer: (offerId: string) => void;
}

export const MarketTab: React.FC<MarketTabProps> = ({
  career,
  onRefreshMarket,
  onAcceptOffer,
}) => {
  const currentClub = getClubById(career.clubId);
  const leagueClubCount = getClubsByLeague(currentClub.leagueId, currentClub.division).length;
  const leagueMatchdays = leagueClubCount % 2 === 0
    ? Math.max(0, (leagueClubCount - 1) * 2)
    : leagueClubCount * 2;
  const sortedStandings = sortStandings(career.standings);
  const transferLocked = isTransferLockedByRecentMove(career);
  const visibleOffers = career.offers.filter((offer) =>
    !transferLocked || (offer.offerType ?? 'TRANSFER') === 'RENEWAL'
  );

  return (
    <section className="space-y-6" aria-label="Tabela da Liga e Mercado da Bola">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* League Standings Table */}
        <div className="lg:col-span-7 bg-[#121A21] border border-white/10 rounded-xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2
                className="text-2xl font-bold text-white"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                Classificação · {getLeagueMeta(currentClub.leagueId).name}
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Temporada {career.season} · {leagueMatchdays} rodadas · turno e returno
              </p>
            </div>
          </div>

          <div className="overflow-x-auto -mx-2 px-2">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-white/10 text-xs text-slate-400">
                  <th className="py-2.5 pl-3 pr-2 font-medium">#</th>
                  <th className="py-2.5 pr-3 font-medium">Clube</th>
                  <th className="py-2.5 px-2 text-right font-medium">J</th>
                  <th className="py-2.5 px-2 text-right font-medium">V</th>
                  <th className="py-2.5 px-2 text-right font-medium">E</th>
                  <th className="py-2.5 px-2 text-right font-medium">D</th>
                  <th className="py-2.5 px-2 text-right font-medium">SG</th>
                  <th className="py-2.5 pl-2 pr-3 text-right font-semibold text-white">
                    PTS
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/6 font-mono tabular-nums">
                {sortedStandings.map((row, idx) => {
                  const club = getClubById(row.clubId);
                  const isPlayerClub = club.id === career.clubId;
                  const gd = row.gf - row.ga;
                  return (
                    <tr
                      key={row.clubId}
                      className={
                        isPlayerClub
                          ? 'bg-emerald-500/12 text-white'
                          : 'text-slate-300 hover:bg-white/[0.02]'
                      }
                    >
                      <td className="py-2.5 pl-3 pr-2 text-xs text-slate-400">
                        {idx + 1}º
                      </td>
                      <td className="py-2.5 pr-3 font-sans">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <ClubCrest club={club} size={22} className="shrink-0" />
                          <span
                            className={`truncate ${
                              isPlayerClub ? 'font-semibold text-emerald-300' : ''
                            }`}
                          >
                            {club.name}
                          </span>
                        </div>
                      </td>
                      <td className="py-2.5 px-2 text-right text-xs">{row.played}</td>
                      <td className="py-2.5 px-2 text-right text-xs">{row.won}</td>
                      <td className="py-2.5 px-2 text-right text-xs">{row.drawn}</td>
                      <td className="py-2.5 px-2 text-right text-xs">{row.lost}</td>
                      <td className="py-2.5 px-2 text-right text-xs">
                        {gd > 0 ? `+${gd}` : gd}
                      </td>
                      <td className="py-2.5 pl-2 pr-3 text-right font-bold text-white">
                        {row.points}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Contract & Transfer Offers */}
        <div className="lg:col-span-5 space-y-5">
          <div className="bg-[#121A21] border border-white/10 rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3
                  className="text-xl font-bold text-white"
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  Contrato & Mercado
                </h3>
              </div>
              <button
                type="button"
                onClick={onRefreshMarket}
                disabled={transferLocked}
                aria-label={transferLocked ? 'Mercado de transferências temporariamente fechado' : 'Explorar mercado'}
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-white/12 text-xs font-medium transition-colors whitespace-nowrap ${
                  transferLocked
                    ? 'bg-[#18222B]/60 text-slate-500 cursor-not-allowed'
                    : 'bg-[#18222B] hover:bg-[#22303C] text-white cursor-pointer'
                }`}
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>{transferLocked ? 'Mercado fechado' : 'Explorar Mercado'}</span>
              </button>
            </div>

            <div className="grid grid-cols-3 gap-3 py-3 border-y border-white/8 text-xs">
              <div>
                <div className="text-slate-400">Salário semanal</div>
                <div className="font-mono tabular-nums font-bold text-white mt-0.5">
                  R$ {career.weeklySalary.toLocaleString('pt-BR')}
                </div>
              </div>
              <div>
                <div className="text-slate-400">Contrato</div>
                <div className="font-mono tabular-nums font-bold text-white mt-0.5">
                  {career.contractYearsLeft} ano(s)
                </div>
              </div>
              <div>
                <div className="text-slate-400">Patrimônio</div>
                <div className="font-mono tabular-nums font-bold text-emerald-400 mt-0.5">
                  R$ {career.balance.toLocaleString('pt-BR')}
                </div>
              </div>
            </div>

            <div className="space-y-3" data-testid="transfer-offers-list">
              {visibleOffers.length === 0 ? (
                <div className="py-6 text-center space-y-2">
                  <p className="text-sm text-slate-300">
                    {transferLocked
                      ? 'Você chegou recentemente ao clube. A próxima mudança poderá ser negociada após uma temporada completa.'
                      : 'Nenhuma proposta oficial na mesa no momento.'}
                  </p>
                  <p className="text-xs text-slate-400">
                    {transferLocked
                      ? 'Durante esse período, o foco permanece em conquistar espaço e cumprir o vínculo recém-assinado.'
                      : 'Explore o mercado para consultar novos interessados ou aguarde uma avaliação ao longo da temporada.'}
                  </p>
                </div>
              ) : (
                visibleOffers.map((offer) => {
                  const club = getClubById(offer.clubId);
                  return (
                    <div
                      key={offer.id}
                      className="p-4 rounded-lg bg-[#0B1115] border border-white/10 space-y-3"
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <ClubCrest club={club} size={34} className="shrink-0" />
                          <div className="min-w-0">
                            <div className="flex items-center flex-wrap gap-1.5">
                              <div className="text-sm font-bold text-white">{club.name}</div>
                              <span className={`rounded px-1.5 py-0.5 text-[9px] font-bold tracking-wide ${offer.offerType === 'RENEWAL' ? 'bg-sky-400/15 text-sky-300' : 'bg-emerald-400/15 text-emerald-300'}`}>
                                {offer.offerType === 'RENEWAL' ? 'RENOVAÇÃO' : 'CONTRATAÇÃO'}
                              </span>
                            </div>
                            <div className="text-xs text-slate-400">
                              {offer.offerType === 'RENEWAL' ? 'Clube atual' : getLeagueMeta(club.leagueId).name} · Papel: {offer.role}
                            </div>
                          </div>
                        </div>
                        <div className="text-right font-mono tabular-nums shrink-0">
                          <div className="text-xs font-bold text-emerald-400">
                            R$ {offer.weeklySalary.toLocaleString('pt-BR')}<span className="text-[10px] text-slate-400">/sem.</span>
                          </div>
                          <div className="text-[11px] text-slate-400">
                            {offer.contractYears} anos de contrato
                          </div>
                        </div>
                      </div>
                      <p className="text-xs text-slate-300">{offer.reason}</p>
                      <button
                        type="button"
                        onClick={() => onAcceptOffer(offer.id)}
                        className="w-full py-2 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
                      >
                        {offer.offerType === 'RENEWAL' ? `Renovar com ${club.shortName}` : `Assinar com ${club.shortName}`}
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
