import React from 'react';
import { Award, RotateCcw } from 'lucide-react';
import { getArchetypeLabel, getPositionLabel } from '../game/engine';
import { CareerState } from '../game/types';

interface RetirementModalProps {
  career: CareerState;
  onStartNewCareer: () => void;
}

export const RetirementModal: React.FC<RetirementModalProps> = ({
  career,
  onStartNewCareer,
}) => {
  const avgRating =
    career.careerMatches > 0
      ? (career.careerRatingSum / career.careerMatches).toFixed(1)
      : '—';

  return (
    <main className="min-h-screen bg-[#0B1115] flex items-center justify-center p-6">
      <div
        className="w-full max-w-2xl bg-[#121A21] border border-amber-400/35 rounded-xl p-8 space-y-6 shadow-2xl"
        data-testid="retirement-summary"
      >
        <div className="flex items-start gap-4">
          <div className="p-3 rounded-lg bg-amber-500/15 border border-amber-400/30 shrink-0">
            <Award className="w-7 h-7 text-amber-400" />
          </div>
          <div>
            <p className="text-xs font-semibold text-amber-400">
              Hall da Fama · Fim de Carreira
            </p>
            <h1
              className="text-3xl md:text-4xl font-extrabold text-white mt-1"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {career.playerName}
            </h1>
            <p className="text-sm text-slate-300 mt-1">
              {getPositionLabel(career.position)} · {getArchetypeLabel(career.archetype)} ·{' '}
              Aposentado aos {career.age} anos
            </p>
          </div>
        </div>

        <p className="text-sm text-slate-300 leading-relaxed">
          {career.retirementReason}
        </p>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 py-4 border-y border-white/10 font-mono tabular-nums">
          <div>
            <div className="text-xs text-slate-400 font-sans">Jogos</div>
            <div className="text-2xl font-bold text-white mt-1">
              {career.careerMatches}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-400 font-sans">Gols / Assist.</div>
            <div className="text-2xl font-bold text-white mt-1">
              {career.careerGoals} / {career.careerAssists}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-400 font-sans">Títulos</div>
            <div className="text-2xl font-bold text-amber-400 mt-1">
              {career.trophies.length}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-400 font-sans">Nota Média</div>
            <div className="text-2xl font-bold text-emerald-400 mt-1">
              {avgRating}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="text-xs text-slate-400">
            Seleção Brasileira: {career.selecaoCaps} jogos · {career.motmCount}x Craque do
            Jogo
          </div>
          <button
            type="button"
            data-start="true"
            onClick={onStartNewCareer}
            className="inline-flex items-center gap-2 px-6 py-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap"
          >
            <RotateCcw className="w-4 h-4" />
            <span>Nova Carreira</span>
          </button>
        </div>
      </div>
    </main>
  );
};
