import React from 'react';
import { BookOpen, Flag, Sparkles, Target } from 'lucide-react';
import { CareerState } from '../game/types';
import { buildLocalCareerArcSummary } from '../game/proceduralMatchEngine';

interface CareerStoryTabProps {
  career: CareerState;
  generation?: {
    status: 'idle' | 'generating' | 'ai' | 'local' | 'tactical';
    message: string;
  };
}

export const CareerStoryTab: React.FC<CareerStoryTabProps> = ({ career, generation }) => {
  const lore = career.lore;
  const latestChapter = lore?.chapters[lore.chapters.length - 1];
  const latestSource = latestChapter?.source ?? (lore?.generatedByAI ? 'AI' : 'LOCAL');
  // Older saves may still contain an AI-written fixture ledger in lore.summary.
  // Render the current career arc from verified local career totals instead.
  const careerArcSummary = buildLocalCareerArcSummary(career);

  if (!lore) {
    return (
      <section className="rounded-2xl border border-sky-400/20 bg-[#121A21] p-6 md:p-8 space-y-3" data-testid="career-story-loading">
        <div className="flex items-center gap-2 text-sky-300">
          <Sparkles className={`h-5 w-5 ${generation?.status === 'generating' ? 'animate-pulse' : ''}`} />
          <span className="text-xs font-bold tracking-widest">HISTÓRIA DO JOGADOR</span>
        </div>
        <h2 className="text-2xl font-bold text-white">
          {generation?.status === 'generating' ? 'A história está sendo escrita' : 'O primeiro capítulo está sendo escrito'}
        </h2>
        <p className="max-w-2xl text-sm leading-relaxed text-slate-400">
          {generation?.message || `A narrativa está construindo a origem, a personalidade e as ambições de ${career.playerName}. Um novo capítulo será registrado após cada partida concluída, com destaque para os momentos mais importantes.`}
        </p>
      </section>
    );
  }

  return (
    <div className="space-y-5" data-testid="career-story-tab">
      {generation?.status !== 'idle' && generation?.message && (
        <section
          role="status"
          aria-live="polite"
          data-testid="career-story-generation-status"
          className={`flex items-start gap-3 rounded-xl border p-4 ${
            generation.status === 'generating'
              ? 'border-sky-400/25 bg-sky-400/8 text-sky-200'
              : generation.status === 'ai' || generation.status === 'tactical'
                ? 'border-emerald-400/25 bg-emerald-400/8 text-emerald-200'
                : 'border-amber-400/25 bg-amber-400/8 text-amber-200'
          }`}
        >
          <Sparkles className={`mt-0.5 h-4 w-4 shrink-0 ${generation.status === 'generating' ? 'animate-pulse' : ''}`} />
          <div className="min-w-0">
            <div className="text-xs font-bold uppercase tracking-wider">
              {generation.status === 'generating'
                ? 'Capítulo em produção'
                : generation.status === 'ai'
                  ? 'Novo capítulo publicado'
                  : generation.status === 'tactical'
                    ? 'Novo capítulo da carreira'
                    : 'Registro da carreira'}
            </div>
            <p className="mt-1 text-sm leading-6 opacity-90">{generation.message}</p>
          </div>
        </section>
      )}

      <section className="relative overflow-hidden rounded-2xl border border-amber-400/20 bg-[#121A21] p-6 md:p-8">
        <div className="pointer-events-none absolute -right-10 -top-10 h-56 w-56 rounded-full bg-amber-400/5 blur-3xl" />
        <div className="relative flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-amber-300">
            <BookOpen className="h-5 w-5" />
            <span className="text-xs font-bold tracking-[0.18em]">A HISTÓRIA DE {career.playerName.toUpperCase()}</span>
          </div>
          <span className={`rounded-full border px-2.5 py-1 text-[10px] font-bold tracking-wider ${
            latestSource === 'TACTICAL'
              ? 'border-emerald-400/25 bg-emerald-400/10 text-emerald-300'
              : latestSource === 'AI'
                ? 'border-sky-400/25 bg-sky-400/10 text-sky-300'
                : 'border-amber-400/25 bg-amber-400/10 text-amber-300'
          }`}>
            {latestSource === 'TACTICAL' ? 'CAPÍTULO DA CARREIRA' : latestSource === 'AI' ? 'ORIGEM DO JOGADOR' : 'REGISTRO DA CARREIRA'}
          </span>
        </div>
        <h2 className="relative mt-4 max-w-3xl text-2xl font-bold leading-tight text-white md:text-3xl">
          {lore.chapters[lore.chapters.length - 1]?.title || 'Uma carreira ainda em construção'}
        </h2>
        <p className="relative mt-3 max-w-4xl text-sm leading-7 text-slate-200">
          {careerArcSummary}
        </p>
      </section>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <section className="rounded-xl border border-white/10 bg-[#121A21] p-5">
          <div className="mb-3 flex items-center gap-2 text-sky-300">
            <Flag className="h-4 w-4" />
            <h3 className="text-sm font-bold uppercase tracking-wider">De onde veio</h3>
          </div>
          <p className="whitespace-pre-line text-sm leading-7 text-slate-300">{lore.origin}</p>
        </section>
        <section className="rounded-xl border border-white/10 bg-[#121A21] p-5">
          <div className="mb-3 flex items-center gap-2 text-emerald-300">
            <Target className="h-4 w-4" />
            <h3 className="text-sm font-bold uppercase tracking-wider">Personalidade e ambição</h3>
          </div>
          <p className="text-sm leading-6 text-slate-200">{lore.personality}</p>
          <p className="mt-4 border-t border-white/8 pt-4 text-sm leading-6 text-slate-400">{lore.ambition}</p>
        </section>
      </div>

      <section className="rounded-xl border border-white/10 bg-[#121A21] p-5 md:p-6">
        <div className="mb-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-amber-300">
            <BookOpen className="h-4 w-4" />
            <h3 className="text-sm font-bold uppercase tracking-wider">Capítulos da carreira</h3>
          </div>
          <span className="font-mono text-xs text-slate-500">{lore.chapters.length} capítulo(s)</span>
        </div>
        <p className="mb-4 text-xs leading-5 text-slate-500">
          A linha do tempo é atualizada após partidas jogadas, partidas simuladas individualmente e temporadas simuladas. Jogos decisivos, títulos, recordes e grandes atuações recebem destaque, mas nenhuma partida fica fora da história. Cada capítulo usa os fatos reais do jogo como base.
        </p>
        <div className="space-y-3">
          {[...lore.chapters].reverse().map((chapter, index) => (
            <details key={chapter.id} open={index === 0} className="group relative border-l border-white/12 pb-1 pl-4">
              <span className="absolute -left-[5px] top-2 h-2 w-2 rounded-full bg-amber-400" />
              <summary className="cursor-pointer list-none rounded-lg px-1 py-1 outline-none transition-colors hover:bg-white/[0.025] focus-visible:ring-2 focus-visible:ring-amber-300/50">
                <span className="flex flex-wrap items-center gap-2 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                  <span>Temporada {chapter.season}</span>
                  <span>·</span>
                  <span>{chapter.age} anos</span>
                  {index === 0 && <span className="text-amber-300">· Mais recente</span>}
                  {chapter.source && (
                    <span className={chapter.source === 'TACTICAL' ? 'text-emerald-300' : chapter.source === 'AI' ? 'text-sky-300' : 'text-amber-300'}>
                      · {chapter.source === 'TACTICAL' ? 'Partida registrada' : chapter.source === 'AI' ? 'Origem' : 'Registro'}
                    </span>
                  )}
                </span>
                <span className="mt-1 flex items-center justify-between gap-3">
                  <span className="text-base font-bold text-white">{chapter.title}</span>
                  <span className="shrink-0 text-[10px] text-slate-500 group-open:hidden">Expandir +</span>
                  <span className="hidden shrink-0 text-[10px] text-slate-500 group-open:inline">Recolher −</span>
                </span>
              </summary>
              <div className="mt-3 space-y-3">
                {chapter.sections?.length ? (
                  chapter.sections.map((section) => (
                    <section key={`${chapter.id}-${section.heading}`} className="rounded-lg border border-white/[0.06] bg-white/[0.02] p-3">
                      <h5 className="text-[10px] font-bold uppercase tracking-[0.14em] text-amber-300/90">{section.heading}</h5>
                      <p className="mt-1.5 whitespace-pre-line text-sm leading-7 text-slate-300">{section.body}</p>
                    </section>
                  ))
                ) : (
                  <p className="whitespace-pre-line rounded-lg border border-white/[0.06] bg-white/[0.02] p-3 text-sm leading-7 text-slate-300">{chapter.body}</p>
                )}
              </div>
            </details>
          ))}
        </div>
      </section>

      {lore.openThreads.length > 0 && (
        <section className="rounded-xl border border-white/10 bg-[#121A21] p-5">
          <h3 className="mb-3 text-xs font-bold uppercase tracking-wider text-slate-400">Questões ainda em aberto</h3>
          <div className="flex flex-wrap gap-2">
            {lore.openThreads.map((thread) => (
              <span key={thread} className="rounded-full border border-white/10 bg-white/[0.03] px-3 py-1.5 text-xs text-slate-300">
                {thread}
              </span>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
