import React, { useEffect, useRef } from 'react';
import type { BallControlState, Position } from '../game/types';
import { getTacticalFormationIndex, getTacticalFormationPositions, getTacticalPlayerPosition, getTeamAttackingDirection } from '../game/tacticalPositioning';

interface PitchCanvasProps {
  ballX: number; // 0..100
  ballY: number; // 0..100
  homeColor: string;
  awayColor: string;
  homeSecondaryColor: string;
  awaySecondaryColor: string;
  playerIsHome: boolean;
  playerPosition: Position;
  minute: number;
  isDecisionActive: boolean;
  ballControlState: BallControlState;
  recentGoalTeam: 'HOME' | 'AWAY' | null;
}

const clamp = (value: number, min: number, max: number) =>
  Math.max(min, Math.min(max, value));

function colorParts(color: string): [number, number, number] {
  const value = color.trim().replace('#', '');
  if (/^[0-9a-fA-F]{3}$/.test(value)) {
    return [
      parseInt(value[0] + value[0], 16),
      parseInt(value[1] + value[1], 16),
      parseInt(value[2] + value[2], 16),
    ];
  }
  if (/^[0-9a-fA-F]{6}$/.test(value)) {
    return [
      parseInt(value.slice(0, 2), 16),
      parseInt(value.slice(2, 4), 16),
      parseInt(value.slice(4, 6), 16),
    ];
  }
  return [24, 104, 66];
}

function shade(color: string, amount: number): string {
  const [r, g, b] = colorParts(color);
  const mix = (channel: number) => Math.round(
    amount >= 0
      ? channel + (255 - channel) * amount
      : channel * (1 + amount)
  );
  return `rgb(${mix(r)}, ${mix(g)}, ${mix(b)})`;
}

function drawGoal(
  ctx: CanvasRenderingContext2D,
  x: number,
  centerY: number,
  direction: -1 | 1,
  goalWidth: number,
) {
  const top = centerY - goalWidth / 2;
  const bottom = centerY + goalWidth / 2;
  const depth = 8;

  ctx.save();
  ctx.strokeStyle = 'rgba(240, 248, 242, 0.76)';
  ctx.lineWidth = 1.1;
  ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
  ctx.shadowBlur = 3;
  ctx.strokeRect(direction < 0 ? x - depth : x, top, depth, goalWidth);
  ctx.shadowBlur = 0;
  ctx.strokeStyle = 'rgba(235, 244, 237, 0.22)';
  ctx.lineWidth = 0.65;
  for (let line = 1; line < 4; line++) {
    const netX = direction < 0 ? x - (depth / 4) * line : x + (depth / 4) * line;
    ctx.beginPath();
    ctx.moveTo(netX, top);
    ctx.lineTo(netX, bottom);
    ctx.stroke();
  }
  for (let line = 1; line < 5; line++) {
    const netY = top + (goalWidth / 5) * line;
    ctx.beginPath();
    ctx.moveTo(direction < 0 ? x - depth : x, netY);
    ctx.lineTo(direction < 0 ? x : x + depth, netY);
    ctx.stroke();
  }
  ctx.restore();
}

function buildPitchLayer(width: number, height: number, dpr: number): HTMLCanvasElement {
  const layer = document.createElement('canvas');
  layer.width = Math.max(1, Math.round(width * dpr));
  layer.height = Math.max(1, Math.round(height * dpr));
  const ctx = layer.getContext('2d');
  if (!ctx) return layer;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  // Dark stadium surround and soft floodlight ambience.
  const surround = ctx.createLinearGradient(0, 0, 0, height);
  surround.addColorStop(0, '#101a1a');
  surround.addColorStop(0.48, '#172323');
  surround.addColorStop(1, '#0a1213');
  ctx.fillStyle = surround;
  ctx.fillRect(0, 0, width, height);

  const padX = Math.max(24, width * 0.035);
  const padY = Math.max(16, height * 0.085);
  const pitchX = padX;
  const pitchY = padY;
  const pitchW = width - padX * 2;
  const pitchH = height - padY * 2;

  const floodlight = (x: number, y: number, radius: number) => {
    const glow = ctx.createRadialGradient(x, y, 0, x, y, radius);
    glow.addColorStop(0, 'rgba(220, 238, 221, 0.11)');
    glow.addColorStop(1, 'rgba(220, 238, 221, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  };
  floodlight(width * 0.12, height * 0.08, height * 0.62);
  floodlight(width * 0.88, height * 0.08, height * 0.62);

  // Subtle apron around the grass, then the grass base.
  ctx.fillStyle = '#15251c';
  ctx.fillRect(pitchX - 4, pitchY - 4, pitchW + 8, pitchH + 8);
  const grass = ctx.createLinearGradient(pitchX, pitchY, pitchX + pitchW, pitchY + pitchH);
  grass.addColorStop(0, '#24613b');
  grass.addColorStop(0.45, '#1e5835');
  grass.addColorStop(1, '#17452d');
  ctx.fillStyle = grass;
  ctx.fillRect(pitchX, pitchY, pitchW, pitchH);

  // Alternating mowing lanes with slightly feathered edges.
  ctx.save();
  ctx.beginPath();
  ctx.rect(pitchX, pitchY, pitchW, pitchH);
  ctx.clip();
  const laneCount = 14;
  for (let lane = 0; lane < laneCount; lane++) {
    const laneX = pitchX + (pitchW / laneCount) * lane;
    const laneGradient = ctx.createLinearGradient(laneX, pitchY, laneX + pitchW / laneCount, pitchY);
    const light = lane % 2 === 0;
    laneGradient.addColorStop(0, light ? 'rgba(170, 209, 151, 0.055)' : 'rgba(0, 18, 10, 0.055)');
    laneGradient.addColorStop(0.5, light ? 'rgba(170, 209, 151, 0.11)' : 'rgba(0, 18, 10, 0.10)');
    laneGradient.addColorStop(1, light ? 'rgba(170, 209, 151, 0.055)' : 'rgba(0, 18, 10, 0.055)');
    ctx.fillStyle = laneGradient;
    ctx.fillRect(laneX, pitchY, pitchW / laneCount + 1, pitchH);
  }

  // Fine, deterministic grass grain. It is painted once into the pitch layer.
  for (let i = 0; i < 780; i++) {
    const x = pitchX + ((i * 97 + 23) % Math.max(1, Math.floor(pitchW)));
    const y = pitchY + ((i * 59 + 11) % Math.max(1, Math.floor(pitchH)));
    const opacity = 0.025 + ((i * 13) % 7) * 0.006;
    ctx.strokeStyle = i % 3 === 0
      ? `rgba(207, 231, 183, ${opacity})`
      : `rgba(0, 20, 11, ${opacity})`;
    ctx.lineWidth = 0.55;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + 1.1, y - 2.2);
    ctx.stroke();
  }
  ctx.restore();

  // Pitch markings, with a restrained chalk glow.
  ctx.save();
  ctx.strokeStyle = 'rgba(245, 250, 244, 0.78)';
  ctx.fillStyle = 'rgba(245, 250, 244, 0.78)';
  ctx.lineWidth = 1.35;
  ctx.shadowColor = 'rgba(244, 250, 244, 0.14)';
  ctx.shadowBlur = 2;
  ctx.strokeRect(pitchX, pitchY, pitchW, pitchH);

  const centerX = pitchX + pitchW / 2;
  const centerY = pitchY + pitchH / 2;
  const centerRadius = pitchH * 0.145;
  ctx.beginPath();
  ctx.moveTo(centerX, pitchY);
  ctx.lineTo(centerX, pitchY + pitchH);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(centerX, centerY, centerRadius, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(centerX, centerY, 2, 0, Math.PI * 2);
  ctx.fill();

  const boxW = pitchW * 0.165;
  const boxH = pitchH * 0.56;
  const sixW = pitchW * 0.055;
  const sixH = pitchH * 0.27;
  const leftBoxX = pitchX;
  const rightBoxX = pitchX + pitchW - boxW;
  const boxY = centerY - boxH / 2;
  ctx.strokeRect(leftBoxX, boxY, boxW, boxH);
  ctx.strokeRect(rightBoxX, boxY, boxW, boxH);
  ctx.strokeRect(pitchX, centerY - sixH / 2, sixW, sixH);
  ctx.strokeRect(pitchX + pitchW - sixW, centerY - sixH / 2, sixW, sixH);

  const penaltySpotOffset = boxW * 0.72;
  const leftSpotX = pitchX + penaltySpotOffset;
  const rightSpotX = pitchX + pitchW - penaltySpotOffset;
  const spotRadius = Math.max(1.4, pitchH * 0.009);
  ctx.beginPath();
  ctx.arc(leftSpotX, centerY, spotRadius, 0, Math.PI * 2);
  ctx.arc(rightSpotX, centerY, spotRadius, 0, Math.PI * 2);
  ctx.fill();

  const arcRadius = pitchH * 0.16;
  ctx.beginPath();
  ctx.arc(leftSpotX, centerY, arcRadius, -0.88, 0.88);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(rightSpotX, centerY, arcRadius, Math.PI - 0.88, Math.PI + 0.88);
  ctx.stroke();

  const cornerRadius = Math.max(5, pitchH * 0.045);
  ctx.beginPath();
  ctx.arc(pitchX, pitchY, cornerRadius, 0, Math.PI / 2);
  ctx.arc(pitchX + pitchW, pitchY, cornerRadius, Math.PI / 2, Math.PI);
  ctx.arc(pitchX + pitchW, pitchY + pitchH, cornerRadius, Math.PI, Math.PI * 1.5);
  ctx.arc(pitchX, pitchY + pitchH, cornerRadius, Math.PI * 1.5, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // Nets extend just beyond the touchline at both ends.
  drawGoal(ctx, pitchX, centerY, -1, pitchH * 0.19);
  drawGoal(ctx, pitchX + pitchW, centerY, 1, pitchH * 0.19);

  // Dark edge falloff helps the field sit inside the broadcast frame.
  const vignette = ctx.createRadialGradient(
    width / 2, height / 2, Math.min(width, height) * 0.25,
    width / 2, height / 2, Math.max(width, height) * 0.72,
  );
  vignette.addColorStop(0, 'rgba(0, 0, 0, 0)');
  vignette.addColorStop(1, 'rgba(0, 0, 0, 0.32)');
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, width, height);

  return layer;
}

function drawPlayer(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  teamColor: string,
  secondaryColor: string,
  shirtNumber: number,
  isHero: boolean,
  isGoalkeeper: boolean,
  goalkeeperColor = '#E2C66F',
) {
  const shirtW = isHero ? 8.2 : 7.2;
  const shirtH = isHero ? 9.4 : 8.4;

  // Ground shadow gives the small top-down player marker some depth.
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(x + 1.1, y + 3.1, shirtW * 0.9, shirtH * 0.76, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.38)';
  ctx.fill();

  if (isHero) {
    ctx.beginPath();
    ctx.arc(x, y, 13.2, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255, 218, 105, 0.85)';
    ctx.lineWidth = 1.25;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x, y, 15.8, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255, 218, 105, 0.18)';
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  // Legs/shorts are deliberately compact so the marker remains legible at pitch scale.
  const shorts = shade(teamColor, -0.42);
  ctx.fillStyle = shorts;
  ctx.strokeStyle = 'rgba(7, 14, 11, 0.72)';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.moveTo(x - shirtW * 0.62, y + 2.8);
  ctx.lineTo(x + shirtW * 0.62, y + 2.8);
  ctx.lineTo(x + shirtW * 0.48, y + shirtH + 4.2);
  ctx.lineTo(x - shirtW * 0.48, y + shirtH + 4.2);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Shirt silhouette with shoulders and sleeves.
  const shirtGradient = ctx.createLinearGradient(x - shirtW, y - shirtH, x + shirtW, y + shirtH);
  shirtGradient.addColorStop(0, shade(teamColor, 0.38));
  shirtGradient.addColorStop(0.42, teamColor);
  shirtGradient.addColorStop(1, shade(teamColor, -0.3));
  ctx.fillStyle = isGoalkeeper ? goalkeeperColor : shirtGradient;
  ctx.strokeStyle = 'rgba(7, 14, 11, 0.92)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x - shirtW * 0.35, y - shirtH * 0.78);
  ctx.lineTo(x - shirtW * 0.88, y - shirtH * 0.43);
  ctx.lineTo(x - shirtW * 1.1, y + shirtH * 0.02);
  ctx.lineTo(x - shirtW * 0.73, y + shirtH * 0.31);
  ctx.lineTo(x - shirtW * 0.48, y + shirtH * 0.12);
  ctx.lineTo(x - shirtW * 0.42, y + shirtH * 0.66);
  ctx.lineTo(x + shirtW * 0.42, y + shirtH * 0.66);
  ctx.lineTo(x + shirtW * 0.48, y + shirtH * 0.12);
  ctx.lineTo(x + shirtW * 0.73, y + shirtH * 0.31);
  ctx.lineTo(x + shirtW * 1.1, y + shirtH * 0.02);
  ctx.lineTo(x + shirtW * 0.88, y - shirtH * 0.43);
  ctx.lineTo(x + shirtW * 0.35, y - shirtH * 0.78);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // A narrow secondary-color panel gives each club a recognizable kit identity.
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(x - shirtW * 0.35, y - shirtH * 0.78);
  ctx.lineTo(x - shirtW * 0.88, y - shirtH * 0.43);
  ctx.lineTo(x - shirtW * 1.1, y + shirtH * 0.02);
  ctx.lineTo(x - shirtW * 0.73, y + shirtH * 0.31);
  ctx.lineTo(x - shirtW * 0.48, y + shirtH * 0.12);
  ctx.lineTo(x - shirtW * 0.42, y + shirtH * 0.66);
  ctx.lineTo(x + shirtW * 0.42, y + shirtH * 0.66);
  ctx.lineTo(x + shirtW * 0.48, y + shirtH * 0.12);
  ctx.lineTo(x + shirtW * 0.73, y + shirtH * 0.31);
  ctx.lineTo(x + shirtW * 1.1, y + shirtH * 0.02);
  ctx.lineTo(x + shirtW * 0.88, y - shirtH * 0.43);
  ctx.lineTo(x + shirtW * 0.35, y - shirtH * 0.78);
  ctx.closePath();
  ctx.clip();
  ctx.fillStyle = isGoalkeeper ? 'rgba(12, 20, 26, 0.24)' : secondaryColor;
  ctx.globalAlpha = isGoalkeeper ? 0.62 : 0.72;
  ctx.fillRect(x - 1.15, y - shirtH, 2.3, shirtH * 1.8);
  ctx.restore();

  // Collar and subtle fabric seam.
  ctx.beginPath();
  ctx.arc(x, y - shirtH * 0.58, shirtW * 0.22, 0.12 * Math.PI, 0.88 * Math.PI);
  ctx.strokeStyle = isGoalkeeper ? 'rgba(18, 28, 32, 0.82)' : 'rgba(255, 255, 255, 0.72)';
  ctx.lineWidth = 1.05;
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(x, y - shirtH * 0.28);
  ctx.lineTo(x, y + shirtH * 0.45);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.lineWidth = 0.7;
  ctx.stroke();

  // Tiny number on the back of the shirt.
  if (shirtW > 7.5) {
    ctx.font = 'bold 5px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = isGoalkeeper ? '#14212A' : 'rgba(255, 255, 255, 0.92)';
    ctx.fillText(String(shirtNumber), x, y + 0.7);
  }

  // Head and hair are neutral, abstract shapes rather than individual likenesses.
  ctx.beginPath();
  ctx.ellipse(x, y - shirtH * 0.98, 2.8, 3.1, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#C99A72';
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(x, y - shirtH * 1.12, 2.65, 1.65, 0, Math.PI, Math.PI * 2);
  ctx.fillStyle = '#292824';
  ctx.fill();

  ctx.restore();
}

export const PitchCanvas: React.FC<PitchCanvasProps> = ({
  ballX,
  ballY,
  homeColor,
  awayColor,
  homeSecondaryColor,
  awaySecondaryColor,
  playerIsHome,
  playerPosition,
  minute,
  isDecisionActive,
  ballControlState,
  recentGoalTeam,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stateRef = useRef({
    targetX: ballX,
    targetY: ballY,
    currX: ballX,
    currY: ballY,
    homeColor,
    awayColor,
    homeSecondaryColor,
    awaySecondaryColor,
    playerIsHome,
    playerPosition,
    minute,
    isDecisionActive,
    ballControlState,
    flashAlpha: 0,
    flashColor: '#22C55E',
  });

  useEffect(() => {
    stateRef.current.targetX = clamp(ballX, 0, 100);
    stateRef.current.targetY = clamp(ballY, 0, 100);
    stateRef.current.homeColor = homeColor;
    stateRef.current.awayColor = awayColor;
    stateRef.current.homeSecondaryColor = homeSecondaryColor;
    stateRef.current.awaySecondaryColor = awaySecondaryColor;
    stateRef.current.playerIsHome = playerIsHome;
    stateRef.current.playerPosition = playerPosition;
    stateRef.current.minute = minute;
    stateRef.current.isDecisionActive = isDecisionActive;
    stateRef.current.ballControlState = ballControlState;
  }, [ballX, ballY, homeColor, awayColor, homeSecondaryColor, awaySecondaryColor, playerIsHome, playerPosition, minute, isDecisionActive, ballControlState]);

  useEffect(() => {
    if (recentGoalTeam) {
      stateRef.current.flashAlpha = 0.28;
      stateRef.current.flashColor = recentGoalTeam === 'HOME' ? homeColor : awayColor;
    }
  }, [recentGoalTeam, homeColor, awayColor]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;

    let rafId = 0;
    let width = 640;
    let height = 280;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);
    let pitchLayer: HTMLCanvasElement | null = null;

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      if (rect.width < 60 || rect.height < 60) return;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = rect.width;
      height = rect.height;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      pitchLayer = buildPitchLayer(width, height, dpr);
    };

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    let lastTime = performance.now();

    const drawBall = (x: number, y: number) => {
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(x + 1.6, y + 3.1, 5.3, 3.2, 0, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.46)';
      ctx.fill();

      const ballGradient = ctx.createRadialGradient(x - 1.8, y - 2, 0.5, x, y, 6);
      ballGradient.addColorStop(0, '#FFFFFF');
      ballGradient.addColorStop(0.76, '#E4E7E8');
      ballGradient.addColorStop(1, '#8D999A');
      ctx.beginPath();
      ctx.arc(x, y, 5.3, 0, Math.PI * 2);
      ctx.fillStyle = ballGradient;
      ctx.fill();
      ctx.strokeStyle = 'rgba(20, 29, 31, 0.84)';
      ctx.lineWidth = 0.8;
      ctx.stroke();

      // A few dark panels suggest a modern match ball at this scale.
      ctx.fillStyle = '#222A2B';
      ctx.beginPath();
      ctx.moveTo(x - 1.2, y - 2.4);
      ctx.lineTo(x + 0.8, y - 2.9);
      ctx.lineTo(x + 2.1, y - 1.2);
      ctx.lineTo(x + 0.5, y + 0.1);
      ctx.lineTo(x - 1.1, y - 0.5);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.arc(x - 2.7, y + 1.8, 1.05, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    };

    const draw = (now: number) => {
      if (width < 60 || height < 60 || !pitchLayer) {
        rafId = requestAnimationFrame(draw);
        return;
      }

      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;
      const state = stateRef.current;
      const lerp = 1 - Math.exp(-7.5 * dt);
      state.currX += (state.targetX - state.currX) * lerp;
      state.currY += (state.targetY - state.currY) * lerp;
      if (state.flashAlpha > 0) {
        state.flashAlpha = Math.max(0, state.flashAlpha - dt * 0.62);
      }

      ctx.drawImage(pitchLayer, 0, 0, width, height);
      const padX = Math.max(24, width * 0.035);
      const padY = Math.max(16, height * 0.085);
      const pitchW = width - padX * 2;
      const pitchH = height - padY * 2;
      const ballPctX = clamp(state.currX, 0, 100);
      const ballPctY = clamp(state.currY, 0, 100);

      const carrierTeamIsHome = state.ballControlState === 'PLAYER' || state.ballControlState === 'TEAMMATE'
        ? state.playerIsHome
        : state.ballControlState === 'OPPONENT'
          ? !state.playerIsHome
          : null;

      const drawTeam = (
        isHome: boolean,
        color: string,
        secondaryColor: string,
        isUserTeam: boolean,
      ) => {
        const formation = getTacticalFormationPositions(isHome, ballPctX, ballPctY, state.minute);
        let carrierIndex = -1;
        if (carrierTeamIsHome === isHome && !(state.ballControlState === 'PLAYER' && isUserTeam)) {
          let nearestDistance = Number.POSITIVE_INFINITY;
          formation.forEach((point, index) => {
            if (index === 0 || (isUserTeam && index === getTacticalFormationIndex(state.playerPosition))) return;
            const dx = (point.x - ballPctX) * 1.05;
            const dy = (point.y - ballPctY) * 0.68;
            const distance = Math.hypot(dx, dy);
            if (distance < nearestDistance) {
              nearestDistance = distance;
              carrierIndex = index;
            }
          });
        }
        formation.forEach((point, index) => {
          const isGoalkeeper = index === 0;
          if (isUserTeam && index === getTacticalFormationIndex(state.playerPosition)) return;
          const renderedPoint = index === carrierIndex ? { x: ballPctX, y: ballPctY } : point;
          const x = padX + (renderedPoint.x / 100) * pitchW;
          const y = padY + (renderedPoint.y / 100) * pitchH;
          const goalkeeperColor = isHome ? '#E9B949' : '#69B4E8';
          drawPlayer(ctx, x, y, color, secondaryColor, index === 0 ? 1 : index + 1, false, isGoalkeeper, goalkeeperColor);
          if (isGoalkeeper && isUserTeam) {
            // A clear marker prevents confusing the user's goalkeeper with the
            // opposing keeper, especially when the teams switch ends at halftime.
            ctx.save();
            ctx.beginPath();
            ctx.arc(x, y, 10.8, 0, Math.PI * 2);
            ctx.strokeStyle = 'rgba(137, 255, 190, 0.92)';
            ctx.lineWidth = 1.5;
            ctx.shadowColor = 'rgba(85, 245, 153, 0.65)';
            ctx.shadowBlur = 7;
            ctx.stroke();
            ctx.shadowBlur = 0;
            ctx.font = 'bold 5px Arial, sans-serif';
            ctx.textAlign = point.x < 50 ? 'left' : 'right';
            ctx.textBaseline = 'middle';
            ctx.fillStyle = 'rgba(220, 255, 231, 0.95)';
            ctx.fillText('SEU GOL', x + (point.x < 50 ? 12 : -12), y - 9);
            ctx.restore();
          }
        });
      };

      drawTeam(true, state.homeColor, state.homeSecondaryColor, state.playerIsHome);
      drawTeam(false, state.awayColor, state.awaySecondaryColor, !state.playerIsHome);

      // Draw the controlled player at the same role-aware position used by the
      // decision engine, rather than pinning every career role at centre-forward.
      const heroPoint = state.ballControlState === 'PLAYER'
        ? { x: ballPctX, y: ballPctY }
        : getTacticalPlayerPosition(
            state.playerPosition, state.playerIsHome, ballPctX, ballPctY, state.minute
          );
      const heroX = padX + (heroPoint.x / 100) * pitchW;
      const heroY = padY + (heroPoint.y / 100) * pitchH;
      const heroTeamColor = state.playerIsHome ? state.homeColor : state.awayColor;
      const heroSecondaryColor = state.playerIsHome ? state.homeSecondaryColor : state.awaySecondaryColor;
      drawPlayer(
        ctx,
        heroX,
        heroY,
        heroTeamColor,
        heroSecondaryColor,
        9,
        true,
        state.playerPosition === 'GOL',
        state.playerIsHome ? '#E9B949' : '#69B4E8',
      );
      ctx.save();
      ctx.translate(heroX, heroY);
      ctx.fillStyle = 'rgba(255, 223, 137, 0.86)';
      ctx.beginPath();
      const attackingDirection = getTeamAttackingDirection(state.playerIsHome, state.minute);
      ctx.moveTo(attackingDirection * 13, -1.5);
      ctx.lineTo(attackingDirection * 17, 0);
      ctx.lineTo(attackingDirection * 13, 1.5);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      const bx = padX + (ballPctX / 100) * pitchW;
      const by = padY + (ballPctY / 100) * pitchH;
      if (state.isDecisionActive) {
        const pulse = 17 + Math.sin(now / 210) * 2.3;
        ctx.beginPath();
        ctx.arc(bx, by, pulse, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(255, 218, 94, 0.9)';
        ctx.lineWidth = 1.8;
        ctx.shadowColor = 'rgba(255, 204, 66, 0.56)';
        ctx.shadowBlur = 8;
        ctx.stroke();
        ctx.shadowBlur = 0;
      }
      drawBall(bx, by);

      if (state.flashAlpha > 0) {
        ctx.save();
        ctx.globalAlpha = state.flashAlpha;
        ctx.fillStyle = state.flashColor;
        ctx.fillRect(0, 0, width, height);
        ctx.restore();
      }

      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      data-testid="match-pitch-canvas"
      className="realistic-pitch-canvas"
      aria-label="Campo de futebol em visão tática com gramado texturizado, 22 jogadores, marcações oficiais e bola animada"
    />
  );
};
