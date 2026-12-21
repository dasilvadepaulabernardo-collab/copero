import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Award,
  BookOpen,
  Briefcase,
  LayoutDashboard,
  Dumbbell,
  LogOut,
  Play,
  Sparkles,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { ClubCrest, CopeiroEmblem } from './components/ClubCrest';
import { CareerStoryTab } from './components/CareerStoryTab';
import { ContractDecisionModal } from './components/ContractDecisionModal';
import { MarketTab } from './components/MarketTab';
import { MatchView } from './components/MatchView';
import { OverviewTab } from './components/OverviewTab';
import { RetirementModal } from './components/RetirementModal';
import { TitleScreen } from './components/TitleScreen';
import { TrophyTab } from './components/TrophyTab';
import { TrainingTab } from './components/TrainingTab';
import { isAudioMuted, playActionTick, setAudioMuted } from './game/audio';
import { learnCareerSpecialSkill } from './game/specialSkills';
import { getClubById } from './game/clubs';
import { isValidPlayerAttributes } from './game/playerAttributes';
import { REAL_WORLD_PLAYERS_2026_27 } from './game/worldFootball';
import type { WorldPlayer } from './game/worldFootball';
import type { PlayerAttributeValues, TrainingFocusId } from './game/types';
import { startTrainingFocus } from './game/training';
import { buildFallbackCareerLore } from './game/realtimeCareerAI';
import { buildLocalCareerArcSummary, buildProceduralCareerChapter } from './game/proceduralMatchEngine';
import {
  acceptTransferOffer,
  clearCareerStorage,
  commitMatchResult,
  createInitialCareer,
  createRandomCareer,
  createMatchSession,
  formatCurrencyCompact,
  calculatePlayerMarketValue,
  getCareerPhase,
  getNextPlayableFixture,
  getPositionLabel,
  getSeasonProgress,
  isCompactSeasonReady,
  loadCareerFromStorage,
  refreshTransferMarket,
  retireCareer,
  saveCareerToStorage,
  setCareerSeasonMode,
  simulateCurrentSeason,
  simulateNextFixture,
} from './game/engine';
import {
  Archetype,
  CareerState,
  CareerLore,
  LiveMatchState,
  Position,
  PreferredFoot,
  SpecialSkillId,
} from './game/types';

type ScreenMode = 'title' | 'playing' | 'gameover';
type HubTab = 'overview' | 'training' | 'story' | 'market' | 'trophies';

type StoryGenerationState = {
  status: 'idle' | 'generating' | 'ai' | 'local' | 'tactical';
  message: string;
};

function buildLoreForCompletedMatch(
  previousCareer: CareerState,
  careerSnapshot: CareerState,
  finalMatch: LiveMatchState,
  savedLore?: CareerLore,
  trophyName?: string,
): CareerLore {
  const storyCareerSnapshot: CareerState = {
    ...careerSnapshot,
    season: previousCareer.season,
    age: previousCareer.age,
  };
  const generatedProfile = buildFallbackCareerLore(storyCareerSnapshot);
  const baseLore: CareerLore = {
    ...(savedLore ?? generatedProfile),
    origin: generatedProfile.origin,
    personality: generatedProfile.personality,
    ambition: generatedProfile.ambition,
    summary: buildLocalCareerArcSummary(storyCareerSnapshot),
    openThreads: generatedProfile.openThreads,
    generatedByAI: false,
    localProfileVersion: 3,
    chapters: savedLore?.chapters?.length ? savedLore.chapters : generatedProfile.chapters,
  };
  return buildProceduralCareerChapter(storyCareerSnapshot, finalMatch, baseLore, trophyName);
}

function getInitialSetup(): {
  screen: ScreenMode;
  career: CareerState | null;
  savedCareer: CareerState | null;
} {
  const saved = loadCareerFromStorage();
  const params = new URLSearchParams(window.location.search);
  const autostart = params.get('autostart') === '1';

  if (autostart) {
    if (saved && !saved.retired) {
      return { screen: 'playing', career: saved, savedCareer: saved };
    }
    const demo = createInitialCareer({
      playerName: 'Matheus Silva',
      position: 'ATA',
      archetype: 'COPEIRO',
      startingClubId: 'flamengo',
      kitNumber: 9,
      preferredFoot: 'Destro',
      naturalidade: 'Rio de Janeiro, Brasil',
    });
    saveCareerToStorage(demo);
    return { screen: 'playing', career: demo, savedCareer: demo };
  }

  return { screen: 'title', career: null, savedCareer: saved };
}

export default function App() {
  const initial = getInitialSetup();
  const [screen, setScreen] = useState<ScreenMode>(initial.screen);
  const [career, setCareer] = useState<CareerState | null>(initial.career);
  const careerRef = useRef<CareerState | null>(initial.career);
  const [savedCareer, setSavedCareer] = useState<CareerState | null>(
    initial.savedCareer
  );
  const [activeTab, setActiveTab] = useState<HubTab>('overview');
  const [activeMatch, setActiveMatch] = useState<LiveMatchState | null>(null);
  const [seasonBanner, setSeasonBanner] = useState<string | null>(null);
  const [storyGeneration, setStoryGeneration] = useState<StoryGenerationState>({ status: 'idle', message: '' });
  const [muted, setMuted] = useState<boolean>(isAudioMuted());
  // If a season-ending match opens the contract modal, return to the new chapter
  // after the player makes the contract decision.
  const openStoryAfterContractRef = useRef(false);
  // Prevent a fast double click (or two navigation events in the same render)
  // from committing the same fixture more than once.
  const committedMatchIdsRef = useRef<Set<string>>(new Set());

  // MatchView owns the live simulation state. Keep the parent synchronized when
  // that state reaches the final whistle so navigation can commit the real result.
  const handleMatchUpdate = useCallback((updatedMatch: LiveMatchState) => {
    setActiveMatch((current) =>
      current?.fixtureId === updatedMatch.fixtureId ? updatedMatch : current
    );
  }, []);

  useEffect(() => {
    document.body.dataset.state = screen;
  }, [screen]);

  const applyCareerLore = useCallback((careerId: string, lore: NonNullable<CareerState['lore']>) => {
    const current = careerRef.current;
    if (!current || current.id !== careerId) return;
    const currentMatchCount = current.lore?.lastUpdatedMatch ?? -1;
    if (currentMatchCount > lore.lastUpdatedMatch) return;
    if (
      current.lore &&
      currentMatchCount === lore.lastUpdatedMatch &&
      current.lore.chapters.length > lore.chapters.length
    ) return;
    if (
      current.lore &&
      currentMatchCount === lore.lastUpdatedMatch &&
      current.lore.chapters.length === lore.chapters.length &&
      current.lore.generatedByAI &&
      !lore.generatedByAI &&
      (lore.localProfileVersion ?? 0) <= (current.lore.localProfileVersion ?? 0)
    ) return;
    const updated = { ...current, lore };
    careerRef.current = updated;
    setCareer(updated);
    setSavedCareer(updated);
    saveCareerToStorage(updated);
  }, []);

  useEffect(() => {
    if (!career || (career.lore?.localProfileVersion ?? 0) >= 3) return;
    const initialCareer = career;
    const generatedProfile = buildFallbackCareerLore(initialCareer);
    const existingLore = initialCareer.lore;
    // Migrate old saves once: replace the canned origin/personality/ambition
    // while retaining every chapter already written in the player's history.
    // The same player and the same career data always produce the same text.
    applyCareerLore(
      initialCareer.id,
      {
        ...generatedProfile,
        chapters: existingLore?.chapters?.length ? existingLore.chapters : generatedProfile.chapters,
        summary: buildLocalCareerArcSummary(initialCareer),
        openThreads: existingLore?.openThreads?.length ? existingLore.openThreads : generatedProfile.openThreads,
        lastUpdatedMatch: existingLore?.lastUpdatedMatch ?? initialCareer.careerMatches,
      }
    );
  }, [career?.id, career?.lore?.localProfileVersion, applyCareerLore]);

  const updateLoreAfterMatch = (
    previousCareer: CareerState,
    careerSnapshot: CareerState,
    finalMatch: LiveMatchState,
    trophyName?: string
  ) => {
    // Always build from the state immediately before this fixture. Reading
    // careerRef after updateCareer() can race with React state commits and keep
    // a stale lore snapshot during quick simulation.
    const savedLore = previousCareer.lore ?? careerSnapshot.lore;
    const updatedLore = buildLoreForCompletedMatch(
      previousCareer,
      careerSnapshot,
      finalMatch,
      savedLore,
      trophyName,
    );
    const stateWithLore: CareerState = { ...careerSnapshot, lore: updatedLore };
    careerRef.current = stateWithLore;
    setCareer(stateWithLore);
    setSavedCareer(stateWithLore);
    saveCareerToStorage(stateWithLore);
    setActiveTab('story');
    setStoryGeneration({
      status: 'tactical',
      message: `Capítulo atualizado com ${finalMatch.tacticalLog?.length ?? 0} decisões e ${finalMatch.events.length} acontecimentos desta partida.`,
    });
  };

  const updateCareer = useCallback((next: CareerState) => {
    careerRef.current = next;
    setCareer(next);
    setSavedCareer(next);
    saveCareerToStorage(next);
    if (next.retired) {
      setScreen('gameover');
    }
  }, []);

  const handlePlayerAttributesGenerated = useCallback((playerId: string, attributes: PlayerAttributeValues, rosterPlayer: WorldPlayer) => {
    const current = careerRef.current;
    if (!current) return;
    const existing = current.worldPlayerDevelopment?.[playerId];
    if (isValidPlayerAttributes(existing?.playerAttributes)) return;
    const cataloguePlayer = REAL_WORLD_PLAYERS_2026_27.find((player) => player.id === playerId);
    const updated: CareerState = {
      ...current,
      worldPlayerDevelopment: {
        ...(current.worldPlayerDevelopment ?? {}),
        [playerId]: {
          ...(existing ?? {}),
          age: existing?.age ?? cataloguePlayer?.age ?? rosterPlayer.age,
          overall: existing?.overall ?? cataloguePlayer?.overall ?? rosterPlayer.overall,
          basePlayerAttributes: isValidPlayerAttributes(existing?.basePlayerAttributes) ? existing.basePlayerAttributes : attributes,
          playerAttributes: attributes,
          attributesCreatedSeason: existing?.attributesCreatedSeason ?? current.season,
          lastUpdatedSeason: existing?.lastUpdatedSeason ?? current.season,
        },
      },
    };
    updateCareer(updated);
  }, [updateCareer]);

  const handleStartNew = (config: {
    playerName: string;
    position: Position;
    mode?: 'CAREER' | 'RANDOM';
    archetype?: Archetype;
    startingClubId?: string;
    kitNumber?: number;
    preferredFoot?: PreferredFoot;
    nationality?: string;
    naturalidade?: string;
  }) => {
    playActionTick();
    const fresh = config.mode === 'RANDOM'
      ? createRandomCareer({ playerName: config.playerName, position: config.position })
      : createInitialCareer({
          playerName: config.playerName,
          position: config.position,
          archetype: config.archetype ?? 'COPEIRO',
          startingClubId: config.startingClubId ?? 'anapolis',
          kitNumber: config.kitNumber,
          preferredFoot: config.preferredFoot,
          nationality: config.nationality,
          naturalidade: config.naturalidade,
        });
    setActiveMatch(null);
    setActiveTab('overview');
    setStoryGeneration({ status: 'idle', message: '' });
    setSeasonBanner(null);
    updateCareer(fresh);
    setScreen('playing');
  };

  const handleContinueSaved = () => {
    if (!savedCareer || savedCareer.retired) return;
    playActionTick();
    careerRef.current = savedCareer;
    setCareer(savedCareer);
    setActiveMatch(null);
    setActiveTab('overview');
    setScreen('playing');
  };

  const handleToggleMute = () => {
    const next = !muted;
    setAudioMuted(next);
    setMuted(next);
  };

  const handleStartNextMatch = () => {
    if (!career) return;
    if (isCompactSeasonReady(career)) return;
    const fixture = getNextPlayableFixture(career);
    if (!fixture) return;
    setSeasonBanner(null);
    setActiveMatch(createMatchSession(career, fixture));
  };

  const handleFinishMatch = (finalMatch: LiveMatchState) => {
    if (!career || !finalMatch.finished) return;

    const fixtureAlreadyPlayed = career.fixtures.some(
      (fixture) => fixture.id === finalMatch.fixtureId && fixture.played
    );
    if (committedMatchIdsRef.current.has(finalMatch.fixtureId) || fixtureAlreadyPlayed) {
      setActiveMatch(null);
      return;
    }
    committedMatchIdsRef.current.add(finalMatch.fixtureId);

    const { nextState, unlockedTrophy, seasonEnded } = commitMatchResult(
      career,
      finalMatch,
      undefined,
      { playedByUser: true }
    );
    setActiveMatch(null);
    openStoryAfterContractRef.current = nextState.contractDecisionRequired === true;
    const skillPointsEarned = Math.max(0,
      (nextState.specialSkillPoints ?? 0) - (career.specialSkillPoints ?? 0)
    );
    const skillPointNotice = skillPointsEarned > 0
      ? ` Habilidade especial: +${skillPointsEarned} ponto${skillPointsEarned > 1 ? 's' : ''} recebido${skillPointsEarned > 1 ? 's' : ''}! Abra o Painel para aprender uma especialidade.`
      : '';
    if (unlockedTrophy) {
      setSeasonBanner(
        `Título conquistado: ${unlockedTrophy.name} pelo ${unlockedTrophy.clubName}!${skillPointNotice}`
      );
    } else if (seasonEnded) {
      setSeasonBanner(
        `Temporada ${career.season} concluída! Você completou ${nextState.age} anos. ${
          nextState.lastProgressionNote ?? ''
        }${skillPointNotice}`
      );
    } else if (skillPointsEarned > 0) {
      setSeasonBanner(`Ciclo de treinamento aprovado!${skillPointNotice}`);
    }
    updateCareer(nextState);
    updateLoreAfterMatch(career, nextState, finalMatch, unlockedTrophy?.name);
    // This is intentionally the final tab update in the post-match flow.
    setActiveTab('story');
  };

  // Leaving the post-match screen through any navigation control must commit the
  // completed fixture just like the explicit "Continuar Carreira" button.
  // An unfinished match keeps the previous behavior and is simply closed.
  const handleNavigateToTab = (tab: HubTab) => {
    if (activeMatch?.finished) {
      handleFinishMatch(activeMatch);
    } else {
      setActiveMatch(null);
    }
    setActiveTab(tab);
  };

  const handleOpenMainMenu = () => {
    if (activeMatch?.finished) {
      handleFinishMatch(activeMatch);
    } else {
      setActiveMatch(null);
    }
    setScreen('title');
  };

  const handleQuickSimMatch = () => {
    if (!career || isCompactSeasonReady(career)) return;
    playActionTick();
    setSeasonBanner(null);
    const { nextState, match, unlockedTrophy, seasonEnded } = simulateNextFixture(career);
    if (!match) return;
    const homeClub = getClubById(match.homeClubId);
    const awayClub = getClubById(match.awayClubId);
    const scoreLine = `${homeClub.shortName} ${match.homeGoals} x ${match.awayGoals} ${awayClub.shortName}`;

    const skillPointsEarned = Math.max(0,
      (nextState.specialSkillPoints ?? 0) - (career.specialSkillPoints ?? 0)
    );
    const skillPointNotice = skillPointsEarned > 0
      ? ` · +${skillPointsEarned} ponto${skillPointsEarned > 1 ? 's' : ''} de habilidade especial`
      : '';
    if (seasonEnded) {
      setSeasonBanner(
        `${scoreLine} · Temporada ${career.season} encerrada! Você chegou aos ${nextState.age} anos. ${
          nextState.lastProgressionNote ?? ''
        }${skillPointNotice}`
      );
    } else if (unlockedTrophy) {
      setSeasonBanner(
        `${scoreLine} · Campeão da ${unlockedTrophy.name}! Nota ${match.playerRating.toFixed(1)}.${skillPointNotice}`
      );
    } else {
      setSeasonBanner(
        `Fim de jogo: ${scoreLine} (${match.competitionName}) · Sua nota: ${match.playerRating.toFixed(
          1
        )} (${match.playerGoals}G, ${match.playerAssists}A).${skillPointNotice}`
      );
    }
    openStoryAfterContractRef.current = nextState.contractDecisionRequired === true;
    updateCareer(nextState);
    updateLoreAfterMatch(career, nextState, match, unlockedTrophy?.name);
  };

  const handleSimSeason = () => {
    if (!career) return;
    if (career.seasonMode === 'COMPACT' && !isCompactSeasonReady(career)) return;
    playActionTick();
    setSeasonBanner(null);
    const { nextState, matchesPlayed, trophiesWon, matchStories } = simulateCurrentSeason(career);
    if (matchesPlayed === 0) return;

    const trophyText =
      trophiesWon.length > 0
        ? ` Títulos: ${trophiesWon.map((t) => t.name).join(', ')}.`
        : '';
    const skillPointsEarned = Math.max(0,
      (nextState.specialSkillPoints ?? 0) - (career.specialSkillPoints ?? 0)
    );
    const skillPointText = skillPointsEarned > 0
      ? ` +${skillPointsEarned} ponto${skillPointsEarned > 1 ? 's' : ''} de habilidade especial.`
      : '';
    setSeasonBanner(
      nextState.retired
        ? `Carreira encerrada aos ${nextState.age} anos após ${matchesPlayed} jogos finais.${skillPointText}`
        : `Temporada ${career.season} simulada (${matchesPlayed} jogos)! Agora você tem ${
            nextState.age
          } anos. ${nextState.lastProgressionNote ?? ''}${trophyText}${skillPointText}`
    );
    let lore = career.lore ?? buildFallbackCareerLore(career);
    for (const item of matchStories) {
      lore = buildLoreForCompletedMatch(
        item.previousCareer,
        item.careerSnapshot,
        item.match,
        lore,
        item.trophyName,
      );
    }
    const stateWithStory: CareerState = { ...nextState, lore };
    updateCareer(stateWithStory);
    setActiveTab('story');
    setStoryGeneration({
      status: 'tactical',
      message: `${matchStories.length} capítulos adicionados à história a partir das partidas simuladas nesta temporada.`,
    });
  };

  const handleToggleSeasonMode = () => {
    if (!career) return;
    playActionTick();
    const nextMode = career.seasonMode === 'COMPACT' ? 'TRADITIONAL' : 'COMPACT';
    updateCareer(setCareerSeasonMode(career, nextMode));
  };



  const handleStartTrainingFocus = (focusId: TrainingFocusId) => {
    if (!career) return;
    playActionTick();
    updateCareer(startTrainingFocus(career, focusId));
  };

  const handleLearnSpecialSkill = (skillId: SpecialSkillId) => {
    if (!career) return;
    const next = learnCareerSpecialSkill(career, skillId);
    if (next === career) return;
    playActionTick();
    updateCareer(next);
  };

  const handleRefreshMarket = () => {
    if (!career) return;
    playActionTick();
    updateCareer(refreshTransferMarket(career));
  };

  const handleAcceptOffer = (offerId: string) => {
    if (!career) return;
    playActionTick();
    const selectedOffer = career.offers.find((offer) => offer.id === offerId);
    const moved = acceptTransferOffer(career, offerId);
    if (moved === career) return;
    const newClub = getClubById(moved.clubId);
    setSeasonBanner(
      selectedOffer?.offerType === 'RENEWAL'
        ? `Renovação assinada! Você continua no ${newClub.name} por mais ${selectedOffer.contractYears} temporadas.`
        : `Transferência fechada! Agora você defende as cores do ${newClub.name}.`
    );
    updateCareer(moved);
    const returnToPostMatchStory = openStoryAfterContractRef.current;
    openStoryAfterContractRef.current = false;
    setActiveTab(returnToPostMatchStory ? 'story' : 'overview');
  };

  const handleRetire = () => {
    if (!career) return;
    playActionTick();
    const retired = retireCareer(career);
    updateCareer(retired);
  };

  const handleResetToTitle = () => {
    clearCareerStorage();
    careerRef.current = null;
    setCareer(null);
    setSavedCareer(null);
    setActiveMatch(null);
    setScreen('title');
  };

  if (screen === 'title' || !career) {
    return (
      <TitleScreen
        savedCareer={savedCareer}
        onStartNew={handleStartNew}
        onContinueSaved={handleContinueSaved}
      />
    );
  }

  if (screen === 'gameover' || career.retired) {
    return (
      <RetirementModal
        career={career}
        onStartNewCareer={handleResetToTitle}
      />
    );
  }

  if (career.contractDecisionRequired) {
    return (
      <ContractDecisionModal
        career={career}
        onAcceptOffer={handleAcceptOffer}
      />
    );
  }

  const currentClub = getClubById(career.clubId);
  const nextFixture = isCompactSeasonReady(career) ? null : getNextPlayableFixture(career);
  const careerPhase = getCareerPhase(career.age);
  const seasonProgress = getSeasonProgress(career);
  const marketValue = calculatePlayerMarketValue(career);

  const navItems: Array<{
    id: HubTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'overview', label: 'Painel', icon: LayoutDashboard },
    { id: 'training', label: 'Treino', icon: Dumbbell },
    { id: 'story', label: 'História', icon: BookOpen },
    { id: 'market', label: 'Mercado', icon: Briefcase },
    { id: 'trophies', label: 'Troféus', icon: Award },
  ];

  return (
    <div className="min-h-screen bg-[#0B1115] text-[#F3F6F8] flex flex-col md:flex-row">
      {/* Desktop Sidebar Game Shell */}
      <aside className="hidden md:flex md:w-64 md:shrink-0 flex-col justify-between bg-[#121A21] border-r border-white/8 p-5">
        <div className="space-y-8">
          <div className="flex items-center gap-3">
            <CopeiroEmblem className="w-9 h-9 shrink-0" />
            <div>
              <div
                className="text-xl font-extrabold tracking-tight text-white uppercase leading-none"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                Copeiro
              </div>
              <div className="text-[11px] text-slate-400 mt-0.5">
                Modo Carreira
              </div>
            </div>
          </div>

          <nav className="space-y-1.5" aria-label="Navegação da Carreira">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = !activeMatch && activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavigateToTab(item.id)}
                  className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium cursor-pointer whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 ${
                    isActive
                      ? 'bg-emerald-600/18 text-emerald-300 border border-emerald-500/35'
                      : 'text-slate-300 hover:bg-white/[0.04] hover:text-white border border-transparent'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="space-y-2 pt-4 border-t border-white/8">
          <button
            type="button"
            onClick={handleToggleMute}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs text-slate-300 hover:bg-white/[0.04] transition-colors cursor-pointer whitespace-nowrap"
          >
            {muted ? (
              <VolumeX className="w-4 h-4 text-slate-400" />
            ) : (
              <Volume2 className="w-4 h-4 text-emerald-400" />
            )}
            <span>{muted ? 'Som Desligado' : 'Som do Estádio Ativo'}</span>
          </button>
          <button
            type="button"
            onClick={handleOpenMainMenu}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs text-slate-400 hover:text-white hover:bg-white/[0.04] transition-colors cursor-pointer whitespace-nowrap"
          >
            <LogOut className="w-4 h-4" />
            <span>Menu Principal</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Compact Career HUD Bar */}
        <div className="bg-[#121A21] border-b border-white/8 px-5 md:px-8 py-3.5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <ClubCrest club={currentClub} size={36} className="shrink-0" />
            <div className="min-w-0">
              <div className="text-sm font-bold text-white truncate">
                {career.playerName} · {currentClub.name}
              </div>
              <div className="text-xs text-slate-400 font-mono tabular-nums" data-testid="hud-career-status">
                {career.age} anos ({careerPhase.label}) · Temp. {career.season} · Jogos{' '}
                {seasonProgress.played}/{seasonProgress.total} · {getPositionLabel(career.position)} · Nota{' '}
                <span className="text-emerald-400 font-semibold">
                  {career.seasonMatches > 0
                    ? (career.seasonRatingSum / career.seasonMatches).toFixed(1)
                    : '—'}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-5 shrink-0">
            <div className="hidden sm:flex items-center gap-4 text-xs font-mono tabular-nums text-slate-300">
              <span>Valor {formatCurrencyCompact(marketValue)}</span>
              <span>Energia {career.energy}%</span>
              <span>R$ {career.balance.toLocaleString('pt-BR')}</span>
            </div>
            <div
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#D6BD83]/30 bg-[#D6BD83]/[0.08] px-2.5 py-2 text-xs font-semibold text-[#E8D7AA]"
              data-testid="hud-special-skill-points"
              title="Pontos disponíveis para aprender habilidades especiais"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>{career.specialSkillPoints ?? 0} pts de habilidade</span>
            </div>

            {!activeMatch && nextFixture && (
              <button
                type="button"
                onClick={handleStartNextMatch}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>Próxima Partida</span>
              </button>
            )}
          </div>
        </div>

        {/* Mobile Tab Switcher (compact single row, well under 15% height) */}
        <nav
          className="md:hidden flex items-center justify-around bg-[#121A21] border-b border-white/8 px-2 py-1.5"
          aria-label="Navegação móvel"
        >
          {navItems.map((item) => {
            const isActive = !activeMatch && activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavigateToTab(item.id)}
                className={`px-1.5 py-1.5 rounded-md text-[11px] font-medium whitespace-nowrap ${
                  isActive ? 'bg-emerald-600/20 text-emerald-300' : 'text-slate-400'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Main Viewport */}
        <main className="flex-1 p-5 md:p-8 max-w-6xl w-full mx-auto space-y-5">
          {seasonBanner && !activeMatch && (
            <div
              role="status"
              className="p-4 rounded-xl bg-amber-500/12 border border-amber-400/40 flex items-center justify-between gap-4 text-sm text-amber-200"
            >
              <span>{seasonBanner}</span>
              <button
                type="button"
                onClick={() => setSeasonBanner(null)}
                className="text-xs text-amber-300 hover:text-white cursor-pointer whitespace-nowrap"
              >
                Dispensar
              </button>
            </div>
          )}

          {activeMatch ? (
            <MatchView
              career={career}
              initialMatch={activeMatch}
              onFinishMatch={handleFinishMatch}
              onMatchUpdate={handleMatchUpdate}
              onPlayerAttributesGenerated={handlePlayerAttributesGenerated}
            />
          ) : activeTab === 'overview' ? (
            <OverviewTab
              career={career}
              onStartMatch={handleStartNextMatch}
              onQuickSimMatch={handleQuickSimMatch}
              onSimSeason={handleSimSeason}
              onToggleSeasonMode={handleToggleSeasonMode}
              onGoToMarket={() => setActiveTab('market')}
              onLearnSpecialSkill={handleLearnSpecialSkill}
            />

          ) : activeTab === 'training' ? (
            <TrainingTab career={career} onStartFocus={handleStartTrainingFocus} />
          ) : activeTab === 'story' ? (
            <CareerStoryTab career={career} generation={storyGeneration} />
          ) : activeTab === 'market' ? (
            <MarketTab
              career={career}
              onRefreshMarket={handleRefreshMarket}
              onAcceptOffer={handleAcceptOffer}
            />
          ) : (
            <TrophyTab career={career} onRetire={handleRetire} />
          )}
        </main>
      </div>
    </div>
  );
}
