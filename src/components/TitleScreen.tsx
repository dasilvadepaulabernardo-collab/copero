import React, { useEffect, useState } from 'react';
import { Play, RotateCcw, Shuffle } from 'lucide-react';
import { LEAGUES, getClubsByLeague, getDivisionName } from '../game/clubs';
import { getArchetypeLabel, getPositionLabel } from '../game/engine';
import { Archetype, CareerState, LeagueId, Position, PreferredFoot } from '../game/types';
import { ClubCrest, CopeiroEmblem } from './ClubCrest';
import { PLAYER_ORIGINS } from '../game/playerOrigins';
import titleBackgroundUrl from '../assets/images/title_bg_1795528824316.jpg';

type CreationMode = 'CAREER' | 'RANDOM';

interface TitleScreenProps {
  savedCareer: CareerState | null;
  onStartNew: (config: {
    playerName: string;
    position: Position;
    mode: CreationMode;
    archetype?: Archetype;
    startingClubId?: string;
    kitNumber?: number;
    preferredFoot?: PreferredFoot;
    nationality?: string;
    naturalidade?: string;
  }) => void;
  onContinueSaved: () => void;
}

const POSITIONS: Position[] = ['ATA', 'MEI', 'VOL', 'ZAG', 'GOL'];
const DEFAULT_KITS: Record<Position, number> = {
  ATA: 9,
  MEI: 10,
  VOL: 5,
  ZAG: 3,
  GOL: 1,
};
const ARCHETYPES: Array<{ id: Archetype; hint: string }> = [
  {
    id: 'COPEIRO',
    hint: 'Cresce em jogos de mata-mata, finais e minutos decisivos.',
  },
  {
    id: 'ARTILHEIRO',
    hint: 'Faro apurado de gol e finalização letal na grande área.',
  },
  {
    id: 'MAESTRO',
    hint: 'Passes verticais, visão de jogo e liderança no meio-campo.',
  },
  {
    id: 'MURALHA',
    hint: 'Imposição física, desarmes limpos e segurança lá atrás.',
  },
];

export const TitleScreen: React.FC<TitleScreenProps> = ({
  savedCareer,
  onStartNew,
  onContinueSaved,
}) => {
  const [playerName, setPlayerName] = useState('Gabriel Costa');
  const [position, setPosition] = useState<Position>('ATA');
  const [kitNumber, setKitNumber] = useState<number>(9);
  const [preferredFoot, setPreferredFoot] = useState<PreferredFoot>('Destro');
  const [naturalidade, setNaturalidade] = useState('Brasília, Brasil');
  const [creationMode, setCreationMode] = useState<CreationMode>('CAREER');
  const [archetype, setArchetype] = useState<Archetype>('COPEIRO');
  const [selectedLeague, setSelectedLeague] = useState<LeagueId>('BRASILEIRAO_A');
  const [selectedDivision, setSelectedDivision] = useState<1 | 2 | 3>(3);
  const leagueClubs = getClubsByLeague(selectedLeague, selectedLeague === 'BRASILEIRAO_A' ? selectedDivision : 1);
  // Initialize the selected club before deriving selectedClub. Reading the
  // state variable above its useState declaration triggered a TDZ error and
  // left the title screen blank on first render.
  const [startingClubId, setStartingClubId] = useState(
    () => getClubsByLeague('BRASILEIRAO_A', 3).find((club) => club.id === 'anapolis')?.id ?? getClubsByLeague('BRASILEIRAO_A', 3)[0]?.id ?? ''
  );
  const selectedClub = leagueClubs.find((club) => club.id === startingClubId) ?? leagueClubs[0] ?? null;
  const [nameError, setNameError] = useState('');
  const [imgFailed, setImgFailed] = useState(false);

  const handleSelectPosition = (pos: Position) => {
    setPosition(pos);
    setKitNumber(DEFAULT_KITS[pos]);
  };

  const handleSelectLeague = (leagueId: LeagueId) => {
    setSelectedLeague(leagueId);
    const nextDivision: 1 | 2 | 3 = leagueId === 'BRASILEIRAO_A' ? 3 : 1;
    setSelectedDivision(nextDivision);
    const clubs = getClubsByLeague(leagueId, nextDivision);
    if (clubs.length > 0) setStartingClubId(clubs[0].id);
  };

  const handleCreate = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const trimmed = playerName.trim();
    if (trimmed.length < 2) {
      setNameError('Digite um nome com pelo menos 2 caracteres.');
      return;
    }
    setNameError('');
    if (creationMode === 'RANDOM') {
      onStartNew({ playerName: trimmed, position, mode: 'RANDOM' });
      return;
    }

    const origin = PLAYER_ORIGINS.find((item) => item.value === naturalidade) ?? PLAYER_ORIGINS[0];
    onStartNew({
      playerName: trimmed,
      position,
      mode: 'CAREER',
      archetype,
      startingClubId,
      kitNumber: Math.max(1, Math.min(99, Number(kitNumber) || 10)),
      preferredFoot,
      nationality: origin.country,
      naturalidade: origin.value,
    });
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'SELECT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'BUTTON';
      if (isTyping) return;

      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        handleCreate();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  return (
    <main className="relative min-h-screen w-full overflow-hidden bg-[#0B1115] flex flex-col justify-between">
      {/* Background Stadium Key-Art */}
      <div className="absolute inset-0 z-0">
        {!imgFailed ? (
          <img
            src={titleBackgroundUrl}
            alt="Estádio iluminado à noite para noite decisiva de copa"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="h-full w-full object-cover object-center opacity-75"
          />
        ) : (
          <div className="h-full w-full bg-gradient-to-br from-[#0B1115] via-[#0F1E18] to-[#0B1115]" />
        )}
        <div className="absolute inset-0 bg-gradient-to-r from-[#0B1115] via-[#0B1115]/90 to-[#0B1115]/35" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0B1115] via-transparent to-[#0B1115]/50" />
      </div>

      {/* Main Content Split over Calm Left Negative Space */}
      <div className="relative z-10 mx-auto w-full max-w-6xl px-6 py-10 md:py-14 flex-1 flex items-center">
        <div className="grid w-full grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          {/* Left Hero Lockup */}
          <div className="lg:col-span-6 space-y-6">
            <div className="flex items-center gap-4">
              <CopeiroEmblem className="w-14 h-14 shrink-0" />
              <div>
                <p className="text-xs font-medium tracking-wider text-amber-400">
                  Simulador de Carreira · 6 Ligas Mundiais
                </p>
                <h1
                  className="text-5xl md:text-6xl font-extrabold tracking-tight text-white uppercase leading-none"
                  style={{ fontFamily: 'var(--font-display)', textWrap: 'balance' }}
                >
                  Copeiro
                </h1>
              </div>
            </div>

            <p className="text-base md:text-lg text-slate-300 max-w-xl leading-relaxed">
              {creationMode === 'CAREER'
                ? 'Comece aos 17 anos em um clube de desenvolvimento, conquiste minutos, evolua seus atributos e ganhe espaço até chegar às grandes ligas e disputar títulos nacionais e continentais.'
                : 'Gere um jogador com perfil próprio: escolha nome e posição, enquanto o jogo define idade, atributos, clube, pé preferido, naturalidade e valor de mercado.'}
            </p>

            {savedCareer && !savedCareer.retired && (
              <div className="pt-2">
                <button
                  type="button"
                  onClick={onContinueSaved}
                  className="inline-flex items-center gap-3 px-5 py-3 rounded-lg bg-[#18222B] hover:bg-[#202D38] border border-white/12 text-sm font-medium text-white transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4 text-emerald-400" />
                  <span>
                    Continuar carreira: {savedCareer.playerName} · Temp. {savedCareer.season} (
                    {getPositionLabel(savedCareer.position)})
                  </span>
                </button>
              </div>
            )}

            <p className="text-xs text-slate-400 pt-2">
              Enter ou Espaço para iniciar · Progresso salvo automaticamente no navegador
            </p>
          </div>

          {/* Right Player Creation Card */}
          <div className="lg:col-span-6">
            <form
              onSubmit={handleCreate}
              className="bg-[#121A21]/95 border border-white/10 rounded-xl p-6 md:p-8 space-y-4 shadow-2xl"
            >
              <div>
                <h2
                  className="text-2xl font-bold text-white tracking-tight"
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  Criar Novo Jogador
                </h2>
                <p className="text-sm text-slate-400 mt-1">
                  {creationMode === 'CAREER'
                    ? 'Monte seu jogador e escolha onde sua carreira vai começar.'
                    : 'Defina apenas nome e posição. O jogo sorteia todo o restante do perfil.'}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-2" data-testid="creation-mode-selector">
                <button
                  type="button"
                  data-testid="mode-career"
                  onClick={() => setCreationMode('CAREER')}
                  className={`rounded-lg border px-3 py-2.5 text-sm font-semibold transition-colors ${creationMode === 'CAREER' ? 'border-emerald-400/60 bg-emerald-600/20 text-white' : 'border-white/10 bg-[#0B1115] text-slate-300 hover:border-white/25'}`}
                >
                  Modo Carreira
                </button>
                <button
                  type="button"
                  data-testid="mode-random"
                  onClick={() => setCreationMode('RANDOM')}
                  className={`inline-flex items-center justify-center gap-2 rounded-lg border px-3 py-2.5 text-sm font-semibold transition-colors ${creationMode === 'RANDOM' ? 'border-amber-400/60 bg-amber-500/12 text-white' : 'border-white/10 bg-[#0B1115] text-slate-300 hover:border-white/25'}`}
                >
                  <Shuffle className="h-4 w-4" />
                  Aleatório
                </button>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="player-name-input"
                  className="block text-sm font-medium text-slate-200"
                >
                  Nome do Atleta
                </label>
                <input
                  id="player-name-input"
                  type="text"
                  value={playerName}
                  onChange={(e) => {
                    setPlayerName(e.target.value);
                    if (nameError) setNameError('');
                  }}
                  placeholder="Ex.: Gabriel Costa"
                  maxLength={28}
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#0B1115] border border-white/12 text-white placeholder-slate-500 text-sm focus:outline-none focus:border-emerald-500"
                />
                {nameError && (
                  <p className="text-xs text-red-400" role="alert">
                    {nameError}
                  </p>
                )}
              </div>

              {creationMode === 'CAREER' && (
                <>
                  {/* Informações do Atleta: Camisa e Naturalidade */}
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                    <div className="sm:col-span-4 space-y-1.5">
                      <label
                        htmlFor="kit-number-input"
                        className="block text-sm font-medium text-slate-200"
                      >
                        Nº Camisa
                      </label>
                      <input
                        id="kit-number-input"
                        data-testid="kit-number-input"
                        type="number"
                        min={1}
                        max={99}
                        value={kitNumber}
                        onChange={(e) =>
                          setKitNumber(Math.max(1, Math.min(99, parseInt(e.target.value, 10) || 1)))
                        }
                        className="w-full px-3.5 py-2.5 rounded-lg bg-[#0B1115] border border-white/12 text-white font-mono text-sm focus:outline-none focus:border-emerald-500"
                      />
                    </div>

                    <div className="sm:col-span-8 space-y-1.5">
                      <label
                        htmlFor="naturalidade-input"
                        className="block text-sm font-medium text-slate-200"
                      >
                        Naturalidade · Capitais
                      </label>
                      <select
                        id="naturalidade-input"
                        data-testid="naturalidade-input"
                        value={naturalidade}
                        onChange={(e) => setNaturalidade(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-lg bg-[#0B1115] border border-white/12 text-white text-sm focus:outline-none focus:border-emerald-500"
                      >
                        {PLAYER_ORIGINS.map((origin) => (
                          <option key={origin.value} value={origin.value}>{origin.value}</option>
                        ))}
                      </select>
                    </div>
                  </div>
                </>
              )}

              {/* Pé Favorito */}
              {creationMode === 'CAREER' && (
                <div className="space-y-1.5">
                  <span className="block text-sm font-medium text-slate-200">Pé Favorito</span>
                  <div className="grid grid-cols-3 gap-2" data-testid="preferred-foot-selector">
                    {(['Destro', 'Canhoto', 'Ambidestro'] as PreferredFoot[]).map((foot) => (
                      <button
                        key={foot}
                        type="button"
                        data-testid={`foot-${foot.toLowerCase()}`}
                        onClick={() => setPreferredFoot(foot)}
                        className={`py-2 px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer text-center ${
                          preferredFoot === foot
                            ? 'bg-emerald-600 text-white border border-emerald-400/50'
                            : 'bg-[#0B1115] text-slate-300 border border-white/10 hover:border-white/25'
                        }`}
                      >
                        {foot}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="space-y-2">
                <span className="block text-sm font-medium text-slate-200">
                  Posição em Campo
                </span>
                <div className="grid grid-cols-5 gap-2">
                  {POSITIONS.map((pos) => (
                    <button
                      key={pos}
                      type="button"
                      onClick={() => handleSelectPosition(pos)}
                      className={`py-2 px-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                        position === pos
                          ? 'bg-emerald-600 text-white border border-emerald-400/50'
                          : 'bg-[#0B1115] text-slate-300 border border-white/10 hover:border-white/25'
                      }`}
                    >
                      {pos}
                    </button>
                  ))}
                </div>
                <p className="text-xs text-slate-400">
                  Função escolhida: {getPositionLabel(position)}
                </p>
              </div>

              {creationMode === 'CAREER' && (
                <>
              <div className="space-y-2">
                <span className="block text-sm font-medium text-slate-200">
                  Estilo de Carreira
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {ARCHETYPES.map((arch) => {
                    const selected = archetype === arch.id;
                    return (
                      <button
                        key={arch.id}
                        type="button"
                        onClick={() => setArchetype(arch.id)}
                        className={`text-left p-2.5 rounded-lg border transition-colors cursor-pointer ${
                          selected
                            ? 'bg-amber-500/12 border-amber-400/60 text-white'
                            : 'bg-[#0B1115] border-white/10 text-slate-300 hover:border-white/25'
                        }`}
                      >
                        <div className="text-sm font-semibold">
                          {getArchetypeLabel(arch.id)}
                        </div>
                        <div className="text-xs text-slate-400 mt-0.5 leading-snug">
                          {arch.hint}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2">
                <span className="block text-sm font-medium text-slate-200">
                  Liga de Estreia
                </span>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2" data-testid="league-selector">
                  {LEAGUES.map((lg) => {
                    const isSelected = selectedLeague === lg.id;
                    return (
                      <button
                        key={lg.id}
                        type="button"
                        data-testid={`league-btn-${lg.id}`}
                        onClick={() => handleSelectLeague(lg.id)}
                        className={`px-2.5 py-2 rounded-lg text-left border transition-colors cursor-pointer ${
                          isSelected
                            ? 'bg-emerald-600/20 border-emerald-400/60 text-white'
                            : 'bg-[#0B1115] border-white/10 text-slate-300 hover:border-white/25'
                        }`}
                      >
                        <div className="text-xs font-semibold truncate">{lg.name}</div>
                        <div className="text-[11px] text-slate-400 truncate">{lg.country}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {selectedLeague === 'BRASILEIRAO_A' && (
                <div className="space-y-2">
                  <span className="block text-sm font-medium text-slate-200">Divisão inicial</span>
                  <div className="grid grid-cols-3 gap-2" data-testid="division-selector">
                    {([1, 2, 3] as const).map((division) => (
                      <button
                        key={division}
                        type="button"
                        data-testid={`division-btn-${division}`}
                        onClick={() => {
                          setSelectedDivision(division);
                          const clubs = getClubsByLeague('BRASILEIRAO_A', division);
                          if (clubs.length > 0) setStartingClubId(clubs[0].id);
                        }}
                        className={`rounded-lg border px-2.5 py-2 text-xs font-semibold transition-colors ${selectedDivision === division ? 'border-emerald-400/60 bg-emerald-600/20 text-white' : 'border-white/10 bg-[#0B1115] text-slate-300 hover:border-white/25'}`}
                      >
                        {division === 1 ? 'Série A' : division === 2 ? 'Série B' : 'Série C'}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="space-y-1.5">
                <label
                  htmlFor="starting-club-select"
                  className="block text-sm font-medium text-slate-200"
                >
                  Clube de Estreia ({selectedLeague === 'BRASILEIRAO_A' ? getDivisionName(selectedLeague, selectedDivision) : LEAGUES.find((l) => l.id === selectedLeague)?.name})
                </label>
                <select
                  id="starting-club-select"
                  data-testid="starting-club-select"
                  value={startingClubId}
                  onChange={(e) => setStartingClubId(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#0B1115] border border-white/12 text-white text-sm focus:outline-none focus:border-emerald-500"
                >
                  {leagueClubs.map((club) => (
                    <option key={club.id} value={club.id}>
                      {club.name} ({club.city})
                    </option>
                  ))}
                </select>
                {selectedClub && (
                  <div className="mt-2 flex items-center gap-3 rounded-lg border border-white/10 bg-[#0B1115] p-3">
                    <ClubCrest club={selectedClub} size={42} />
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-white">{selectedClub.name}</div>
                      <div className="text-xs text-slate-400">{selectedClub.city} · {getDivisionName(selectedClub.leagueId, selectedClub.division)} · Prestígio {selectedClub.prestige}</div>
                    </div>
                  </div>
                )}
              </div>

                </>
              )}

              <button
                type="submit"
                data-start="true"
                className="w-full py-3 px-6 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
              >
                {creationMode === 'RANDOM' ? <Shuffle className="w-4 h-4" /> : <Play className="w-4 h-4 fill-current" />}
                <span>{creationMode === 'RANDOM' ? 'Gerar Jogador' : 'Iniciar Carreira'}</span>
              </button>
            </form>
          </div>
        </div>
      </div>
    </main>
  );
};
