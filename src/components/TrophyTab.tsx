import React, { useState } from 'react';
import { Award, Flag } from 'lucide-react';
import { getClubById } from '../game/clubs';
import { getChronologicalTrajectory } from '../game/engine';
import { CareerState } from '../game/types';
import { ClubCrest } from './ClubCrest';

interface TrophyTabProps {
  career: CareerState;
  onRetire: () => void;
}

export const TrophyTab: React.FC<TrophyTabProps> = ({ career, onRetire }) => {
  const [confirmRetire, setConfirmRetire] = useState(false);
  const [trophyImgError, setTrophyImgError] = useState(false);

  const avgCareerRating =
    career.careerMatches > 0
      ? (career.careerRatingSum / career.careerMatches).toFixed(1)
      : '—';

  const trajectory = getChronologicalTrajectory(career);

  return (
    <section className="space-y-6" aria-label="Sala de Troféus e Histórico">
      {/* Trophy Hero & Career Totals */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-4 relative overflow-hidden rounded-xl border border-white/10 bg-[#121A21] min-h-[240px] flex flex-col justify-end p-6">
          {!trophyImgError ? (
            <img
              src="/src/assets/images/trophy_cup_1795528825239.jpg"
              alt="Troféu dourado de campeonato na sala de troféus"
              referrerPolicy="no-referrer"
              onError={() => setTrophyImgError(true)}
              className="absolute inset-0 w-full h-full object-cover opacity-55 pointer-events-none"
            />
          ) : (
            <div className="absolute inset-0 bg-gradient-to-t from-[#0B1115] to-[#1A242D]" />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-[#0B1115] via-[#0B1115]/50 to-transparent pointer-events-none" />

          <div className="relative z-10 space-y-1">
            <div className="text-xs font-medium text-amber-400">
              Galeria de Conquistas
            </div>
            <div
              className="text-4xl font-extrabold font-mono tabular-nums text-white"
              data-testid="trophy-count"
            >
              {career.trophies.length}
            </div>
            <p className="text-xs text-slate-300">
              {career.trophies.length === 1
                ? 'Taça conquistada na carreira'
                : 'Taças conquistadas na carreira'}
            </p>
          </div>
        </div>

        <div className="lg:col-span-8 bg-[#121A21] border border-white/10 rounded-xl p-6 flex flex-col justify-between space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2
                className="text-2xl font-bold text-white"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                Legado nos Gramados
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Números acumulados desde a estreia aos 17 anos.
              </p>
            </div>

            {!confirmRetire ? (
              <button
                type="button"
                onClick={() => setConfirmRetire(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#18222B] hover:bg-red-950/60 border border-white/12 hover:border-red-500/40 text-xs font-medium text-slate-200 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Flag className="w-3.5 h-3.5" />
                <span>Encerrar Carreira</span>
              </button>
            ) : (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmRetire(false)}
                  className="px-3 py-2 rounded-lg bg-[#18222B] border border-white/12 text-xs text-slate-300 cursor-pointer whitespace-nowrap"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={onRetire}
                  data-testid="confirm-retire-btn"
                  className="px-3.5 py-2 rounded-lg bg-red-600 hover:bg-red-500 text-xs font-semibold text-white cursor-pointer whitespace-nowrap"
                >
                  Confirmar Aposentadoria
                </button>
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 py-4 border-y border-white/8 font-mono tabular-nums">
            <div>
              <div className="text-xs text-slate-400 font-sans">Jogos Totais</div>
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
              <div className="text-xs text-slate-400 font-sans">Gols em Mata-Mata</div>
              <div className="text-2xl font-bold text-amber-400 mt-1">
                {career.knockoutGoals}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-400 font-sans">Nota Média Geral</div>
              <div className="text-2xl font-bold text-emerald-400 mt-1">
                {avgCareerRating}
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <h3 className="text-xs font-semibold text-slate-300">
              Títulos Conquistados
            </h3>
            {career.trophies.length === 0 ? (
              <p className="text-xs text-slate-400">
                Sua galeria ainda aguarda o primeiro troféu. Vença a Liga, a Copa Nacional
                ou o torneio Continental para gravar seu nome na história.
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {career.trophies.map((t) => (
                  <div
                    key={t.id}
                    className="flex items-center gap-3 p-3 rounded-lg bg-[#0B1115] border border-amber-400/25"
                  >
                    <Award className="w-5 h-5 text-amber-400 shrink-0" />
                    <div>
                      <div className="text-sm font-semibold text-white">
                        {t.name}
                      </div>
                      <div className="text-xs text-slate-400">
                        Temporada {t.season} · {t.clubName}
                        {t.decidedInFinal ? ' · Decisivo na Final' : ''}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Chronological Club History: Trajetória */}
      <div
        className="bg-[#121A21] border border-white/10 rounded-xl p-6 space-y-4"
        data-testid="career-trajectory"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3
              className="text-xl font-bold text-white"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Trajetória
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Histórico cronológico de clubes defendidos do início da carreira até hoje.
            </p>
          </div>
          <span className="text-xs font-mono tabular-nums text-slate-300">
            {trajectory.length} {trajectory.length === 1 ? 'clube' : 'clubes'}
          </span>
        </div>

        <ol className="space-y-3">
          {trajectory.map((stint, index) => {
            const club = getClubById(stint.clubId);
            const avgStintRating =
              stint.matches > 0 ? (stint.ratingSum / stint.matches).toFixed(1) : '—';
            const seasonRange =
              stint.startSeason === stint.endSeason
                ? `Temp. ${stint.startSeason}`
                : `Temp. ${stint.startSeason}–${stint.endSeason}`;
            const ageRange =
              stint.startAge === stint.endAge
                ? `${stint.startAge} anos`
                : `${stint.startAge}–${stint.endAge} anos`;

            return (
              <li
                key={stint.id}
                className={`p-4 rounded-xl bg-[#0B1115] border ${
                  stint.isCurrent ? 'border-emerald-500/40' : 'border-white/8'
                } flex flex-col md:flex-row md:items-center justify-between gap-4`}
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <span className="font-mono tabular-nums text-xs font-bold text-slate-400 w-6 shrink-0">
                    {index + 1}º
                  </span>
                  <ClubCrest club={club} size={40} className="shrink-0" />
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-base font-bold text-white">
                        {stint.clubName}
                      </span>
                      {stint.isCurrent && (
                        <span className="px-1.5 py-0.5 rounded-[4px] bg-emerald-500/20 text-emerald-300 text-[10px] font-bold uppercase">
                          Clube Atual
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-slate-400">
                      {stint.leagueName} · {seasonRange} ({ageRange})
                    </div>
                    {stint.trophies.length > 0 && (
                      <div className="text-[11px] text-amber-300 font-medium pt-0.5">
                        Taças: {stint.trophies.join(' · ')}
                      </div>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-5 gap-3 text-right font-mono tabular-nums shrink-0 border-t md:border-t-0 border-white/8 pt-3 md:pt-0">
                  <div>
                    <div className="text-[10px] font-sans text-slate-400">Jogos</div>
                    <div className="text-sm font-bold text-white">{stint.matches}</div>
                  </div>
                  <div>
                    <div className="text-[10px] font-sans text-slate-400">Gols</div>
                    <div className="text-sm font-bold text-white">{stint.goals}</div>
                  </div>
                  <div>
                    <div className="text-[10px] font-sans text-slate-400">Assist.</div>
                    <div className="text-sm font-bold text-white">{stint.assists}</div>
                  </div>
                  <div>
                    <div className="text-[10px] font-sans text-slate-400">Nota</div>
                    <div className="text-sm font-bold text-emerald-400">
                      {avgStintRating}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] font-sans text-slate-400">Minutos</div>
                    <div className="text-sm font-bold text-[#D6BD83]">
                      {(stint.minutesPlayed ?? 0).toLocaleString('pt-BR')}
                    </div>
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
      </div>

      {/* Season-by-Season History Table */}
      <div className="bg-[#121A21] border border-white/10 rounded-xl p-6 space-y-4">
        <h3
          className="text-xl font-bold text-white"
          style={{ fontFamily: 'var(--font-display)' }}
        >
          Histórico por Temporada
        </h3>

        {career.history.length === 0 ? (
          <p className="text-sm text-slate-400">
            Conclua a primeira temporada para registrar suas estatísticas anuais aqui.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-white/10 text-xs text-slate-400">
                  <th className="py-2.5 pr-3 font-medium">Temp.</th>
                  <th className="py-2.5 pr-3 font-medium">Idade</th>
                  <th className="py-2.5 pr-4 font-medium">Clube</th>
                  <th className="py-2.5 px-2 text-right font-medium">Jogos</th>
                  <th className="py-2.5 px-2 text-right font-medium">Minutos</th>
                  <th className="py-2.5 px-2 text-right font-medium">Gols</th>
                  <th className="py-2.5 px-2 text-right font-medium">Assist.</th>
                  <th className="py-2.5 px-2 text-right font-medium">Liga</th>
                  <th className="py-2.5 pl-2 text-right font-medium">Nota</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/6 font-mono tabular-nums">
                {career.history.map((rec) => (
                  <React.Fragment key={rec.season}>
                    <tr className="text-slate-200">
                      <td className="py-2.5 pr-3 text-xs">{rec.season}</td>
                      <td className="py-2.5 pr-3 text-xs">{rec.age} anos</td>
                      <td className="py-2.5 pr-4 font-sans font-medium text-white">{rec.clubName}</td>
                      <td className="py-2.5 px-2 text-right text-xs">{rec.matches}</td>
                      <td className="py-2.5 px-2 text-right text-xs text-[#D6BD83]">{(rec.minutesPlayed ?? 0).toLocaleString('pt-BR')}</td>
                      <td className="py-2.5 px-2 text-right text-xs">{rec.goals}</td>
                      <td className="py-2.5 px-2 text-right text-xs">{rec.assists}</td>
                      <td className="py-2.5 px-2 text-right text-xs">{rec.leaguePosition}º</td>
                      <td className="py-2.5 pl-2 text-right text-xs font-bold text-emerald-400">{rec.avgRating.toFixed(1)}</td>
                    </tr>
                    {(rec.competitionResults ?? []).filter((competition) => competition.type !== 'LIGA').length > 0 && (
                      <tr>
                        <td colSpan={9} className="pb-4 pt-1">
                          <div className="rounded-xl border border-sky-300/15 bg-gradient-to-r from-sky-300/[0.07] to-transparent p-3.5">
                            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                              <div>
                                <div className="text-[10px] font-bold uppercase tracking-[0.16em] text-sky-300">Competições internacionais e títulos de copa</div>
                                <div className="mt-0.5 text-[10px] text-slate-500">Destaque para Champions League, Europa League, Conference League, Libertadores e Sul-Americana</div>
                              </div>
                              <span className="rounded-full border border-sky-300/20 bg-sky-300/10 px-2 py-1 text-[9px] font-bold text-sky-200">TEMP. {rec.season}</span>
                            </div>
                            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3">
                              {(rec.competitionResults ?? []).filter((competition) => competition.type !== 'LIGA').map((competition) => {
                                const continental = competition.type === 'CONTINENTAL';
                                const won = competition.finish === 'Campeão';
                                return (
                                  <div key={`${rec.season}-${competition.type}-${competition.name}`} className={`rounded-lg border p-3 ${won ? 'border-amber-300/30 bg-amber-300/[0.07]' : continental ? 'border-sky-300/25 bg-gradient-to-br from-sky-300/[0.08] to-[#0B1319]' : 'border-white/10 bg-[#0B1319]'}`}>
                                    <div className="flex items-start justify-between gap-2">
                                      <strong className="text-xs leading-5 text-white">{competition.name}</strong>
                                      <span className={`shrink-0 rounded px-1.5 py-0.5 text-[8px] font-bold uppercase tracking-wide ${continental ? 'bg-sky-300/10 text-sky-200' : 'bg-white/8 text-slate-300'}`}>
                                        {continental ? 'Internacional' : 'Copa nacional'}
                                      </span>
                                    </div>
                                    <div className={`mt-2 text-sm font-bold ${won ? 'text-amber-300' : 'text-slate-200'}`}>{competition.finish}</div>
                                    <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] font-mono tabular-nums text-slate-500">
                                      <span>{competition.matches} jogos</span>
                                      <span>GP {competition.goalsFor} · GC {competition.goalsAgainst}</span>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
};
