import React from 'react';
import { ArrowRight, Clock3, FileSignature } from 'lucide-react';
import { getClubById, getLeagueMeta } from '../game/clubs';
import { CareerState, TransferOffer } from '../game/types';
import { ClubCrest } from './ClubCrest';

interface ContractDecisionModalProps {
  career: CareerState;
  onAcceptOffer: (offerId: string) => void;
}

export const ContractDecisionModal: React.FC<ContractDecisionModalProps> = ({
  career,
  onAcceptOffer,
}) => {
  const offers = career.offers.slice(0, 3);

  const offerTitle = (offer: TransferOffer, index: number) => {
    if (offer.offerType === 'RENEWAL') return 'Permanecer no clube';
    return index === 1 ? 'Novo desafio' : 'Outra oportunidade';
  };

  return (
    <div
      className="fixed inset-0 z-[100] min-h-screen overflow-y-auto bg-[#070C10] text-white"
      role="dialog"
      aria-modal="true"
      aria-labelledby="contract-decision-title"
      data-testid="contract-decision-modal"
    >
      <div className="min-h-screen w-full max-w-6xl mx-auto px-5 py-8 md:px-8 md:py-12 flex flex-col justify-center">
        <div className="max-w-3xl mx-auto w-full text-center space-y-4 mb-8">
          <div className="mx-auto w-14 h-14 rounded-2xl bg-amber-400/10 border border-amber-300/25 flex items-center justify-center">
            <FileSignature className="w-7 h-7 text-amber-300" />
          </div>
          <p className="text-xs uppercase tracking-[0.24em] font-bold text-amber-300">
            Fim de contrato · Temporada {career.season}
          </p>
          <h1
            id="contract-decision-title"
            className="text-3xl md:text-5xl font-extrabold tracking-tight"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            Escolha seu próximo clube
          </h1>
          <p className="text-sm md:text-base text-slate-300 leading-relaxed max-w-2xl mx-auto">
            Seu contrato terminou. Você recebeu três propostas e precisa escolher uma para continuar a carreira.
            Esta decisão define seu clube, salário e duração do próximo vínculo.
          </p>
          <div className="inline-flex items-center gap-2 rounded-full bg-amber-400/10 border border-amber-300/20 px-3 py-1.5 text-xs text-amber-200">
            <Clock3 className="w-3.5 h-3.5" />
            Decisão obrigatória · Não é possível avançar sem assinar
          </div>
        </div>

        {offers.length === 3 ? (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {offers.map((offer, index) => {
              const club = getClubById(offer.clubId);
              const isRenewal = offer.offerType === 'RENEWAL';
              return (
                <article
                  key={offer.id}
                  className={`relative flex flex-col rounded-2xl border p-5 md:p-6 bg-[#121A21] ${
                    isRenewal ? 'border-sky-400/40' : 'border-white/12'
                  }`}
                  data-testid={`contract-offer-${index + 1}`}
                >
                  <div className="flex items-center justify-between gap-2 mb-5">
                    <span className="text-[10px] uppercase tracking-[0.18em] text-slate-400 font-bold">
                      Opção {index + 1}
                    </span>
                    <span className={`rounded-md px-2 py-1 text-[9px] font-bold tracking-wide ${
                      isRenewal ? 'bg-sky-400/15 text-sky-300' : 'bg-emerald-400/15 text-emerald-300'
                    }`}>
                      {isRenewal ? 'RENOVAÇÃO' : 'CONTRATAÇÃO'}
                    </span>
                  </div>

                  <div className="flex flex-col items-center text-center gap-3 mb-5">
                    <ClubCrest club={club} size={64} />
                    <div>
                      <h2 className="text-xl font-bold text-white leading-tight">{club.name}</h2>
                      <p className="text-xs text-slate-400 mt-1">
                        {isRenewal ? 'Seu clube atual' : getLeagueMeta(club.leagueId).name}
                      </p>
                    </div>
                  </div>

                  <div className="rounded-xl bg-[#0B1115] border border-white/8 p-3 grid grid-cols-2 gap-3 mb-4">
                    <div>
                      <p className="text-[10px] uppercase tracking-wide text-slate-500">Salário semanal</p>
                      <p className="text-base font-bold font-mono tabular-nums text-emerald-300 mt-1">
                        R$ {offer.weeklySalary.toLocaleString('pt-BR')}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] uppercase tracking-wide text-slate-500">Duração</p>
                      <p className="text-base font-bold font-mono tabular-nums text-white mt-1">
                        {offer.contractYears} anos
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between text-xs mb-3">
                    <span className="text-slate-400">Papel previsto</span>
                    <span className="font-semibold text-white">{offer.role}</span>
                  </div>
                  <p className="text-xs leading-relaxed text-slate-300 flex-1 mb-5">{offer.reason}</p>

                  <button
                    type="button"
                    onClick={() => onAcceptOffer(offer.id)}
                    className={`w-full inline-flex items-center justify-center gap-2 rounded-lg px-4 py-3 text-sm font-bold transition-colors cursor-pointer ${
                      isRenewal
                        ? 'bg-sky-600 hover:bg-sky-500 text-white'
                        : 'bg-emerald-600 hover:bg-emerald-500 text-white'
                    }`}
                  >
                    {offerTitle(offer, index)}
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </article>
              );
            })}
          </div>
        ) : (
          <div className="max-w-xl mx-auto w-full rounded-xl border border-red-400/30 bg-red-950/20 p-5 text-center text-sm text-red-200">
            Não foi possível carregar as três propostas deste contrato. Recarregue seu jogo para tentar recuperar a negociação salva.
          </div>
        )}

        <p className="text-center text-[11px] text-slate-500 mt-8">
          A escolha é definitiva para este período contratual. Os atributos já foram avaliados para a nova temporada.
        </p>
      </div>
    </div>
  );
};
