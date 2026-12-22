/**
 * Kinetic Bobbin - Thread Winding, Spool Capacity & Tension System
 * States: MENU, PLAYING, PAUSE, WON, LOST
 */

(() => {
  'use strict';

  const LOGICAL_WIDTH = 1280;
  const LOGICAL_HEIGHT = 720;
  const ALIGNMENT_TOLERANCE = 0.16;

  // Rotational physics & winding constants (rad/s)
  const CRANK_ACCEL = 7.5;
  const CRANK_FRICTION = 1.65;
  const MAX_SPEED = 10.0;
  const STALL_THRESHOLD = 0.45;
  const OPTIMAL_MIN_SPEED = 2.5;
  const OPTIMAL_MAX_SPEED = 5.8;

  // Thread tension thresholds
  const TENSION_LOW_MAX = 0.25;
  const TENSION_EXCESSIVE_MIN = 0.75;

  const GAME_STATE = Object.freeze({
    MENU: 'MENU',
    PLAYING: 'PLAYING',
    PAUSE: 'PAUSE',
    WON: 'WON',
    LOST: 'LOST',
  });

  const MOMENTUM_STATUS = Object.freeze({
    STALLED: 'STALLED',
    LOW: 'INSUFFICIENT',
    OPTIMAL: 'OPTIMAL',
    EXCESSIVE: 'EXCESSIVE',
  });

  const TENSION_STATUS = Object.freeze({
    LOW: 'LOW',
    NORMAL: 'NORMAL',
    EXCESSIVE: 'EXCESSIVE',
  });

  const canvas = document.getElementById('game-canvas');
  const ctx = canvas.getContext('2d');

  const uiButtons = {
    play: { x: LOGICAL_WIDTH / 2 - 110, y: 390, w: 220, h: 56, label: 'PLAY' },
    resume: { x: LOGICAL_WIDTH / 2 - 110, y: 330, w: 220, h: 52, label: 'RESUME' },
    restartPause: { x: LOGICAL_WIDTH / 2 - 110, y: 400, w: 220, h: 52, label: 'RESTART' },
    restartEnd: { x: LOGICAL_WIDTH / 2 - 110, y: 400, w: 220, h: 56, label: 'PLAY AGAIN' },
  };

  const bobbinMech = {
    x: LOGICAL_WIDTH / 2,
    y: 410,
    outerRadius: 148,
    spoolRadius: 88,
    axleRadius: 24,
    crankLength: 122,
    crankHandleRadius: 16,
    angle: 0,
    angularVelocity: 0,
    targetAngle: -Math.PI / 4,
    isAligned: false,
    alignmentPulse: 0,
    draggingCrank: false,
    lastPointerAngle: 0,
    bobbinEngaged: false,
    tension: 0.35,
    tensionStatus: TENSION_STATUS.NORMAL,
    spoolCapacity: 100, // 100% -> 0% as thread is consumed
    threadOffset: 0,
    momentumStatus: MOMENTUM_STATUS.STALLED,
    warningShake: 0,
  };

  const switchBtn = { x: 1020, y: 495, w: 84, h: 46, isOn: false };

  const input = {
    keys: new Set(),
    pointer: { x: 0, y: 0, down: false },
    hoveredButton: null,
    hoveredPart: null,
  };

  const state = {
    current: GAME_STATE.MENU,
    time: 0,
    lastTimestamp: 0,
    scale: 1,
    dustMotes: [],
  };

  function createDustMotes(count) {
    const motes = [];
    for (let i = 0; i < count; i++) {
      motes.push({
        x: Math.random() * LOGICAL_WIDTH,
        y: Math.random() * (LOGICAL_HEIGHT * 0.8),
        radius: 1 + Math.random() * 2,
        speedY: -4 - Math.random() * 8,
        driftPhase: Math.random() * Math.PI * 2,
        alpha: 0.15 + Math.random() * 0.35,
      });
    }
    return motes;
  }

  function resizeCanvas() {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const targetAspect = LOGICAL_WIDTH / LOGICAL_HEIGHT;
    const viewportAspect = vw / vh;

    let displayWidth;
    let displayHeight;

    if (viewportAspect > targetAspect) {
      displayHeight = vh * 0.96;
      displayWidth = displayHeight * targetAspect;
    } else {
      displayWidth = vw * 0.96;
      displayHeight = displayWidth / targetAspect;
    }

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.style.width = `${Math.floor(displayWidth)}px`;
    canvas.style.height = `${Math.floor(displayHeight)}px`;
    canvas.width = Math.floor(LOGICAL_WIDTH * dpr);
    canvas.height = Math.floor(LOGICAL_HEIGHT * dpr);

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    state.scale = displayWidth / LOGICAL_WIDTH;
  }

  function clientToLogical(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((clientX - rect.left) / rect.width) * LOGICAL_WIDTH,
      y: ((clientY - rect.top) / rect.height) * LOGICAL_HEIGHT,
    };
  }

  function isPointInRect(px, py, rect) {
    return px >= rect.x && px <= rect.x + rect.w && py >= rect.y && py <= rect.y + rect.h;
  }

  function isPointInCircle(px, py, cx, cy, radius) {
    const dx = px - cx;
    const dy = py - cy;
    return dx * dx + dy * dy <= radius * radius;
  }

  function getAngleDiff(a, b) {
    let diff = (a - b) % (Math.PI * 2);
    if (diff > Math.PI) diff -= Math.PI * 2;
    if (diff < -Math.PI) diff += Math.PI * 2;
    return diff;
  }

  function clamp(val, min, max) {
    return Math.max(min, Math.min(max, val));
  }

  function getCrankHandlePos() {
    return {
      x: bobbinMech.x + Math.cos(bobbinMech.angle) * bobbinMech.crankLength,
      y: bobbinMech.y + Math.sin(bobbinMech.angle) * bobbinMech.crankLength,
    };
  }

  function setState(nextState) {
    if (!Object.values(GAME_STATE).includes(nextState)) return;
    state.current = nextState;
    input.hoveredButton = null;
    bobbinMech.draggingCrank = false;
    bobbinMech.bobbinEngaged = false;
  }

  function resetGame() {
    bobbinMech.angle = 0;
    bobbinMech.angularVelocity = 0;
    bobbinMech.targetAngle = -Math.PI / 4;
    bobbinMech.isAligned = false;
    bobbinMech.alignmentPulse = 0;
    bobbinMech.draggingCrank = false;
    bobbinMech.bobbinEngaged = false;
    bobbinMech.tension = 0.35;
    bobbinMech.tensionStatus = TENSION_STATUS.NORMAL;
    bobbinMech.spoolCapacity = 100;
    bobbinMech.threadOffset = 0;
    bobbinMech.momentumStatus = MOMENTUM_STATUS.STALLED;
    bobbinMech.warningShake = 0;
    switchBtn.isOn = false;
    setState(GAME_STATE.PLAYING);
  }

  function togglePause() {
    if (state.current === GAME_STATE.PLAYING) {
      setState(GAME_STATE.PAUSE);
    } else if (state.current === GAME_STATE.PAUSE) {
      setState(GAME_STATE.PLAYING);
    }
  }

  function handlePointerMove(e) {
    const pos = clientToLogical(e.clientX, e.clientY);
    input.pointer.x = pos.x;
    input.pointer.y = pos.y;
    input.hoveredPart = null;

    if (state.current === GAME_STATE.MENU) {
      input.hoveredButton = isPointInRect(pos.x, pos.y, uiButtons.play) ? 'play' : null;
    } else if (state.current === GAME_STATE.PAUSE) {
      if (isPointInRect(pos.x, pos.y, uiButtons.resume)) {
        input.hoveredButton = 'resume';
      } else if (isPointInRect(pos.x, pos.y, uiButtons.restartPause)) {
        input.hoveredButton = 'restartPause';
      } else {
        input.hoveredButton = null;
      }
    } else if (state.current === GAME_STATE.WON || state.current === GAME_STATE.LOST) {
      input.hoveredButton = isPointInRect(pos.x, pos.y, uiButtons.restartEnd) ? 'restartEnd' : null;
    } else if (state.current === GAME_STATE.PLAYING) {
      if (bobbinMech.draggingCrank) {
        const currentAngle = Math.atan2(pos.y - bobbinMech.y, pos.x - bobbinMech.x);
        const delta = getAngleDiff(currentAngle, bobbinMech.lastPointerAngle);
        const targetVel = clamp(delta * 42, -MAX_SPEED, MAX_SPEED);
        bobbinMech.angularVelocity += (targetVel - bobbinMech.angularVelocity) * 0.45;
        bobbinMech.lastPointerAngle = currentAngle;
      } else {
        const handle = getCrankHandlePos();
        if (isPointInCircle(pos.x, pos.y, handle.x, handle.y, bobbinMech.crankHandleRadius + 14)) {
          input.hoveredPart = 'crank';
        } else if (isPointInCircle(pos.x, pos.y, bobbinMech.x, bobbinMech.y, bobbinMech.spoolRadius)) {
          input.hoveredPart = 'bobbin';
        } else if (isPointInRect(pos.x, pos.y, switchBtn)) {
          input.hoveredPart = 'switch';
        }
      }
    }

    canvas.style.cursor =
      input.hoveredButton || input.hoveredPart
        ? bobbinMech.draggingCrank
          ? 'grabbing'
          : 'pointer'
        : 'default';
  }

  function handlePointerDown(e) {
    const pos = clientToLogical(e.clientX, e.clientY);
    input.pointer.x = pos.x;
    input.pointer.y = pos.y;
    input.pointer.down = true;

    if (state.current === GAME_STATE.MENU) {
      if (isPointInRect(pos.x, pos.y, uiButtons.play)) resetGame();
      return;
    }

    if (state.current === GAME_STATE.PAUSE) {
      if (isPointInRect(pos.x, pos.y, uiButtons.resume)) setState(GAME_STATE.PLAYING);
      else if (isPointInRect(pos.x, pos.y, uiButtons.restartPause)) resetGame();
      return;
    }

    if (state.current === GAME_STATE.WON || state.current === GAME_STATE.LOST) {
      if (isPointInRect(pos.x, pos.y, uiButtons.restartEnd)) resetGame();
      return;
    }

    if (state.current === GAME_STATE.PLAYING) {
      const handle = getCrankHandlePos();
      if (isPointInCircle(pos.x, pos.y, handle.x, handle.y, bobbinMech.crankHandleRadius + 18)) {
        bobbinMech.draggingCrank = true;
        bobbinMech.lastPointerAngle = Math.atan2(pos.y - bobbinMech.y, pos.x - bobbinMech.x);
      } else if (isPointInCircle(pos.x, pos.y, bobbinMech.x, bobbinMech.y, bobbinMech.spoolRadius)) {
        bobbinMech.bobbinEngaged = true;
      } else if (isPointInRect(pos.x, pos.y, switchBtn)) {
        switchBtn.isOn = !switchBtn.isOn;
      }
    }
  }

  function handlePointerUp() {
    input.pointer.down = false;
    bobbinMech.draggingCrank = false;
    bobbinMech.bobbinEngaged = false;
  }

  function handleKeyDown(e) {
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
      e.preventDefault();
    }

    input.keys.add(e.code);

    if (e.code === 'Escape' || e.code === 'KeyP') {
      togglePause();
      return;
    }

    if (state.current === GAME_STATE.MENU && (e.code === 'Enter' || e.code === 'Space')) {
      resetGame();
      return;
    }

    if (
      (state.current === GAME_STATE.WON || state.current === GAME_STATE.LOST) &&
      (e.code === 'Enter' || e.code === 'Space' || e.code === 'KeyR')
    ) {
      resetGame();
      return;
    }

    if (state.current === GAME_STATE.PLAYING) {
      if (e.code === 'KeyE' && !e.repeat) {
        switchBtn.isOn = !switchBtn.isOn;
      }
      if (e.code === 'Space') {
        bobbinMech.bobbinEngaged = true;
      }
    }
  }

  function handleKeyUp(e) {
    input.keys.delete(e.code);
    if (e.code === 'Space') {
      bobbinMech.bobbinEngaged = false;
    }
  }

  function handleWindowBlur() {
    input.keys.clear();
    handlePointerUp();
  }

  function update(dt) {
    state.time += dt;

    for (const mote of state.dustMotes) {
      mote.y += mote.speedY * dt;
      mote.x += Math.sin(state.time * 0.8 + mote.driftPhase) * 6 * dt;

      if (mote.y < -10) {
        mote.y = LOGICAL_HEIGHT * 0.78;
        mote.x = Math.random() * LOGICAL_WIDTH;
      }
    }

    if (state.current !== GAME_STATE.PLAYING) return;

    // 1. Rotational acceleration from keyboard
    const rotateLeft = input.keys.has('KeyA') || input.keys.has('ArrowLeft');
    const rotateRight = input.keys.has('KeyD') || input.keys.has('ArrowRight');

    if (rotateLeft) {
      bobbinMech.angularVelocity -= CRANK_ACCEL * dt;
    } else if (rotateRight) {
      bobbinMech.angularVelocity += CRANK_ACCEL * dt;
    } else if (!bobbinMech.draggingCrank) {
      const frictionFactor = Math.exp(-CRANK_FRICTION * dt);
      bobbinMech.angularVelocity *= frictionFactor;
      if (Math.abs(bobbinMech.angularVelocity) < 0.02) {
        bobbinMech.angularVelocity = 0;
      }
    }

    bobbinMech.angularVelocity = clamp(bobbinMech.angularVelocity, -MAX_SPEED, MAX_SPEED);
    bobbinMech.angle += bobbinMech.angularVelocity * dt;
    bobbinMech.threadOffset = (bobbinMech.threadOffset + bobbinMech.angularVelocity * 22 * dt) % 24;

    // 2. Momentum status
    const speed = Math.abs(bobbinMech.angularVelocity);
    if (speed < STALL_THRESHOLD) {
      bobbinMech.momentumStatus = MOMENTUM_STATUS.STALLED;
    } else if (speed < OPTIMAL_MIN_SPEED) {
      bobbinMech.momentumStatus = MOMENTUM_STATUS.LOW;
    } else if (speed <= OPTIMAL_MAX_SPEED) {
      bobbinMech.momentumStatus = MOMENTUM_STATUS.OPTIMAL;
    } else {
      bobbinMech.momentumStatus = MOMENTUM_STATUS.EXCESSIVE;
    }

    // 3. Thread tension dynamics
    let tensionDelta = -0.12 * dt; // natural relaxation
    if (bobbinMech.bobbinEngaged) {
      tensionDelta += 0.34 * dt;
    }
    if (bobbinMech.momentumStatus === MOMENTUM_STATUS.EXCESSIVE) {
      tensionDelta += 0.42 * dt;
    } else if (bobbinMech.momentumStatus === MOMENTUM_STATUS.OPTIMAL) {
      tensionDelta += 0.06 * dt;
    }

    bobbinMech.tension = clamp(bobbinMech.tension + tensionDelta, 0, 1);

    if (bobbinMech.tension < TENSION_LOW_MAX) {
      bobbinMech.tensionStatus = TENSION_STATUS.LOW;
    } else if (bobbinMech.tension <= TENSION_EXCESSIVE_MIN) {
      bobbinMech.tensionStatus = TENSION_STATUS.NORMAL;
    } else {
      bobbinMech.tensionStatus = TENSION_STATUS.EXCESSIVE;
    }

    // Snap thread if tension hits maximum
    if (bobbinMech.tension >= 1) {
      setState(GAME_STATE.LOST);
      return;
    }

    // Warning shake on excessive speed or excessive tension
    if (
      bobbinMech.momentumStatus === MOMENTUM_STATUS.EXCESSIVE ||
      bobbinMech.tensionStatus === TENSION_STATUS.EXCESSIVE
    ) {
      bobbinMech.warningShake = Math.min(1, bobbinMech.warningShake + dt * 5);
    } else {
      bobbinMech.warningShake = Math.max(0, bobbinMech.warningShake - dt * 5);
    }

    // 4. Spool capacity consumption (controlled winding consumes thread consistently)
    if (speed >= STALL_THRESHOLD) {
      let efficiency = 1.0;
      if (bobbinMech.momentumStatus === MOMENTUM_STATUS.LOW) efficiency = 0.4;
      if (bobbinMech.tensionStatus === TENSION_STATUS.LOW) efficiency *= 0.5;
      if (bobbinMech.momentumStatus === MOMENTUM_STATUS.OPTIMAL && bobbinMech.tensionStatus === TENSION_STATUS.NORMAL) {
        efficiency = 1.35;
      }

      const consumed = speed * 1.4 * efficiency * dt;
      bobbinMech.spoolCapacity = Math.max(0, bobbinMech.spoolCapacity - consumed);

      if (bobbinMech.spoolCapacity <= 0) {
        setState(GAME_STATE.WON);
        return;
      }
    }

    // 5. Alignment detection
    const diff = Math.abs(getAngleDiff(bobbinMech.angle, bobbinMech.targetAngle));
    bobbinMech.isAligned = diff <= ALIGNMENT_TOLERANCE;

    if (bobbinMech.isAligned) {
      bobbinMech.alignmentPulse = Math.min(1, bobbinMech.alignmentPulse + dt * 4);
    } else {
      bobbinMech.alignmentPulse = Math.max(0, bobbinMech.alignmentPulse - dt * 4);
    }
  }

  // --- Workshop Environment Rendering ---

  function drawWorkshopWall() {
    const wallGrad = ctx.createLinearGradient(0, 0, 0, LOGICAL_HEIGHT * 0.78);
    wallGrad.addColorStop(0, '#231b17');
    wallGrad.addColorStop(0.55, '#2f241e');
    wallGrad.addColorStop(1, '#1d1612');

    ctx.fillStyle = wallGrad;
    ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT * 0.78);

    ctx.strokeStyle = 'rgba(15, 10, 8, 0.35)';
    ctx.lineWidth = 2;
    for (let x = 128; x < LOGICAL_WIDTH; x += 128) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, LOGICAL_HEIGHT * 0.78);
      ctx.stroke();
    }
  }

  function drawPegboard() {
    const boardX = 100;
    const boardY = 100;
    const boardW = 300;
    const boardH = 220;

    ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
    ctx.fillRect(boardX + 6, boardY + 8, boardW, boardH);

    ctx.fillStyle = '#3b2e26';
    ctx.fillRect(boardX, boardY, boardW, boardH);
    ctx.strokeStyle = '#524035';
    ctx.lineWidth = 3;
    ctx.strokeRect(boardX, boardY, boardW, boardH);

    ctx.fillStyle = '#1b1410';
    for (let y = boardY + 24; y < boardY + boardH - 16; y += 28) {
      for (let x = boardX + 24; x < boardX + boardW - 16; x += 28) {
        ctx.beginPath();
        ctx.arc(x, y, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  function drawWorkbench() {
    const benchY = LOGICAL_HEIGHT * 0.78;
    const benchH = LOGICAL_HEIGHT - benchY;

    const topGrad = ctx.createLinearGradient(0, benchY, 0, benchY + 34);
    topGrad.addColorStop(0, '#6b4932');
    topGrad.addColorStop(1, '#4f3422');
    ctx.fillStyle = topGrad;
    ctx.fillRect(0, benchY, LOGICAL_WIDTH, 34);

    ctx.fillStyle = 'rgba(255, 214, 165, 0.16)';
    ctx.fillRect(0, benchY, LOGICAL_WIDTH, 3);

    const frontGrad = ctx.createLinearGradient(0, benchY + 34, 0, LOGICAL_HEIGHT);
    frontGrad.addColorStop(0, '#382417');
    frontGrad.addColorStop(1, '#21140d');
    ctx.fillStyle = frontGrad;
    ctx.fillRect(0, benchY + 34, LOGICAL_WIDTH, benchH - 34);
  }

  function drawLampGlow() {
    const lampX = LOGICAL_WIDTH * 0.5;
    const glow = ctx.createRadialGradient(lampX, 140, 30, lampX, 320, 540);
    glow.addColorStop(0, 'rgba(255, 206, 130, 0.22)');
    glow.addColorStop(0.5, 'rgba(255, 178, 92, 0.08)');
    glow.addColorStop(1, 'rgba(255, 178, 92, 0)');

    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

    ctx.fillStyle = '#181310';
    ctx.beginPath();
    ctx.moveTo(lampX - 70, 0);
    ctx.lineTo(lampX + 70, 0);
    ctx.lineTo(lampX + 105, 42);
    ctx.lineTo(lampX - 105, 42);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = 'rgba(255, 218, 150, 0.65)';
    ctx.fillRect(lampX - 50, 42, 100, 4);
  }

  function drawDustMotes() {
    for (const mote of state.dustMotes) {
      ctx.fillStyle = `rgba(255, 224, 178, ${mote.alpha})`;
      ctx.beginPath();
      ctx.arc(mote.x, mote.y, mote.radius, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // --- Central Kinetic Bobbin Mechanism ---

  function drawKineticBobbin() {
    const shakeX = bobbinMech.warningShake > 0 ? Math.sin(state.time * 55) * 3 * bobbinMech.warningShake : 0;
    const shakeY = bobbinMech.warningShake > 0 ? Math.cos(state.time * 48) * 2 * bobbinMech.warningShake : 0;

    const x = bobbinMech.x + shakeX;
    const y = bobbinMech.y + shakeY;
    const { outerRadius, spoolRadius, axleRadius, crankLength, crankHandleRadius } = bobbinMech;
    const benchY = LOGICAL_HEIGHT * 0.78;

    // Mounting pedestal
    ctx.fillStyle = '#2d231d';
    ctx.strokeStyle = '#5c4738';
    ctx.lineWidth = 3;
    ctx.fillRect(bobbinMech.x - 42, bobbinMech.y + 60, 84, benchY - (bobbinMech.y + 60) + 6);
    ctx.strokeRect(bobbinMech.x - 42, bobbinMech.y + 60, 84, benchY - (bobbinMech.y + 60) + 6);

    // Animated Thread Line
    let threadColor = '#f2c94c';
    if (bobbinMech.tensionStatus === TENSION_STATUS.LOW) threadColor = 'rgba(245, 220, 180, 0.55)';
    if (bobbinMech.tensionStatus === TENSION_STATUS.EXCESSIVE) threadColor = '#eb5757';

    ctx.save();
    ctx.strokeStyle = threadColor;
    ctx.lineWidth = bobbinMech.tensionStatus === TENSION_STATUS.EXCESSIVE ? 3.5 : 2.5;
    ctx.setLineDash([12, 12]);
    ctx.lineDashOffset = -bobbinMech.threadOffset;
    ctx.beginPath();
    ctx.moveTo(x - spoolRadius * 0.65, y - 20);
    ctx.lineTo(x - spoolRadius * 0.65, 95);
    ctx.stroke();
    ctx.restore();

    ctx.save();
    ctx.translate(x, y);

    // Outer Alignment Ring
    ctx.strokeStyle = 'rgba(255, 220, 175, 0.14)';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.arc(0, 0, outerRadius, 0, Math.PI * 2);
    ctx.stroke();

    const targetColor = bobbinMech.isAligned ? '#6fcf97' : '#f2994a';
    ctx.strokeStyle = targetColor;
    ctx.lineWidth = 12;
    ctx.beginPath();
    ctx.arc(0, 0, outerRadius, bobbinMech.targetAngle - ALIGNMENT_TOLERANCE, bobbinMech.targetAngle + ALIGNMENT_TOLERANCE);
    ctx.stroke();

    const tx = Math.cos(bobbinMech.targetAngle) * (outerRadius + 16);
    const ty = Math.sin(bobbinMech.targetAngle) * (outerRadius + 16);
    ctx.fillStyle = targetColor;
    ctx.beginPath();
    ctx.arc(tx, ty, 6, 0, Math.PI * 2);
    ctx.fill();

    if (bobbinMech.alignmentPulse > 0) {
      ctx.strokeStyle = `rgba(111, 207, 151, ${bobbinMech.alignmentPulse * 0.55})`;
      ctx.lineWidth = 6 + bobbinMech.alignmentPulse * 6;
      ctx.beginPath();
      ctx.arc(0, 0, outerRadius + 6, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Rotating assembly
    ctx.save();
    ctx.rotate(bobbinMech.angle);

    const teeth = 16;
    ctx.fillStyle = '#4a3a2f';
    for (let i = 0; i < teeth; i++) {
      ctx.save();
      ctx.rotate((i * Math.PI * 2) / teeth);
      ctx.fillRect(spoolRadius + 8, -7, 12, 14);
      ctx.restore();
    }

    const flangeGrad = ctx.createRadialGradient(0, 0, axleRadius, 0, 0, spoolRadius + 10);
    flangeGrad.addColorStop(0, '#8c6239');
    flangeGrad.addColorStop(0.75, '#b8864b');
    flangeGrad.addColorStop(1, '#6e4a26');
    ctx.fillStyle = flangeGrad;
    ctx.beginPath();
    ctx.arc(0, 0, spoolRadius + 10, 0, Math.PI * 2);
    ctx.fill();

    // Thread spool radius shrinks slightly as capacity is consumed
    const capacityRatio = bobbinMech.spoolCapacity / 100;
    const currentThreadRadius = axleRadius + 12 + (spoolRadius - 20 - axleRadius) * capacityRatio;

    ctx.fillStyle = bobbinMech.bobbinEngaged ? '#d9822b' : '#a65c2e';
    ctx.beginPath();
    ctx.arc(0, 0, currentThreadRadius, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = 'rgba(255, 224, 178, 0.25)';
    ctx.lineWidth = 2;
    for (let r = axleRadius + 12; r < currentThreadRadius; r += 8) {
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.fillStyle = bobbinMech.isAligned ? '#6fcf97' : '#ffe8c6';
    ctx.beginPath();
    ctx.moveTo(spoolRadius + 14, 0);
    ctx.lineTo(spoolRadius - 4, -8);
    ctx.lineTo(spoolRadius - 4, 8);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#cfa06b';
    ctx.strokeStyle = '#4a321d';
    ctx.lineWidth = 2;
    ctx.fillRect(0, -8, crankLength, 16);
    ctx.strokeRect(0, -8, crankLength, 16);

    ctx.beginPath();
    ctx.arc(crankLength, 0, crankHandleRadius, 0, Math.PI * 2);
    ctx.fillStyle = input.hoveredPart === 'crank' || bobbinMech.draggingCrank ? '#ffd18c' : '#e0a96d';
    ctx.fill();
    ctx.strokeStyle = '#5c3c1e';
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.fillStyle = '#2b221c';
    ctx.beginPath();
    ctx.arc(0, 0, axleRadius, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#d4a36a';
    ctx.lineWidth = 4;
    ctx.stroke();

    ctx.fillStyle = '#d4a36a';
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      ctx.beginPath();
      ctx.arc(Math.cos(a) * 12, Math.sin(a) * 12, 3, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();

    ctx.textAlign = 'center';
    ctx.font = '600 15px system-ui, sans-serif';
    ctx.fillStyle = bobbinMech.isAligned ? '#6fcf97' : 'rgba(255, 224, 180, 0.75)';
    ctx.fillText(
      bobbinMech.isAligned ? '● ALIGNED' : 'ROTATE CRANK TO TARGET',
      0,
      -outerRadius - 28
    );

    ctx.restore();
  }

  function drawMomentumGauge() {
    const gx = 90;
    const gy = 390;
    const gw = 260;
    const gh = 22;

    const speed = Math.abs(bobbinMech.angularVelocity);
    const ratio = clamp(speed / MAX_SPEED, 0, 1);
    const optMinRatio = OPTIMAL_MIN_SPEED / MAX_SPEED;
    const optMaxRatio = OPTIMAL_MAX_SPEED / MAX_SPEED;

    ctx.save();
    ctx.fillStyle = 'rgba(20, 15, 12, 0.8)';
    ctx.strokeStyle = 'rgba(255, 214, 165, 0.2)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(gx - 16, gy - 42, gw + 32, 92, 8);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = 'rgba(255, 232, 198, 0.85)';
    ctx.font = '600 13px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('CRANK MOMENTUM', gx, gy - 16);

    ctx.fillStyle = '#140f0c';
    ctx.fillRect(gx, gy, gw, gh);

    ctx.fillStyle = 'rgba(111, 207, 151, 0.25)';
    ctx.fillRect(gx + gw * optMinRatio, gy, gw * (optMaxRatio - optMinRatio), gh);

    ctx.strokeStyle = '#6fcf97';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(gx + gw * optMinRatio, gy - 3);
    ctx.lineTo(gx + gw * optMinRatio, gy + gh + 3);
    ctx.moveTo(gx + gw * optMaxRatio, gy - 3);
    ctx.lineTo(gx + gw * optMaxRatio, gy + gh + 3);
    ctx.stroke();

    let statusColor = '#828282';
    let statusText = 'STALLED';
    if (bobbinMech.momentumStatus === MOMENTUM_STATUS.LOW) {
      statusColor = '#f2c94c';
      statusText = 'LOW MOMENTUM';
    } else if (bobbinMech.momentumStatus === MOMENTUM_STATUS.OPTIMAL) {
      statusColor = '#6fcf97';
      statusText = 'OPTIMAL SPEED';
    } else if (bobbinMech.momentumStatus === MOMENTUM_STATUS.EXCESSIVE) {
      statusColor = '#eb5757';
      statusText = 'EXCESSIVE SPEED!';
    }

    ctx.fillStyle = statusColor;
    ctx.fillRect(gx, gy + 3, gw * ratio, gh - 6);

    ctx.fillStyle = statusColor;
    ctx.font = '700 13px system-ui, sans-serif';
    ctx.fillText(statusText, gx, gy + gh + 22);

    ctx.fillStyle = 'rgba(255, 232, 198, 0.6)';
    ctx.textAlign = 'right';
    ctx.font = '500 12px system-ui, sans-serif';
    ctx.fillText(`${speed.toFixed(1)} rad/s`, gx + gw, gy + gh + 22);
    ctx.restore();
  }

  /**
   * Draws the Thread Tension Meter & Spool Capacity panel on the right side.
   */
  function drawTensionAndSpoolMeter() {
    const gx = 930;
    const gy = 260;
    const gw = 260;
    const gh = 22;

    ctx.save();
    ctx.fillStyle = 'rgba(20, 15, 12, 0.8)';
    ctx.strokeStyle = 'rgba(255, 214, 165, 0.2)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(gx - 16, gy - 42, gw + 32, 155, 8);
    ctx.fill();
    ctx.stroke();

    // Tension header
    ctx.fillStyle = 'rgba(255, 232, 198, 0.85)';
    ctx.font = '600 13px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('THREAD TENSION', gx, gy - 16);

    ctx.fillStyle = '#140f0c';
    ctx.fillRect(gx, gy, gw, gh);

    // Normal tension zone
    ctx.fillStyle = 'rgba(111, 207, 151, 0.22)';
    ctx.fillRect(gx + gw * TENSION_LOW_MAX, gy, gw * (TENSION_EXCESSIVE_MIN - TENSION_LOW_MAX), gh);

    let tColor = '#6fcf97';
    let tLabel = 'NORMAL TENSION';
    if (bobbinMech.tensionStatus === TENSION_STATUS.LOW) {
      tColor = '#f2c94c';
      tLabel = 'LOW TENSION (SLACK)';
    } else if (bobbinMech.tensionStatus === TENSION_STATUS.EXCESSIVE) {
      tColor = '#eb5757';
      tLabel = 'EXCESSIVE TENSION!';
    }

    ctx.fillStyle = tColor;
    ctx.fillRect(gx, gy + 3, gw * bobbinMech.tension, gh - 6);

    ctx.fillStyle = tColor;
    ctx.font = '700 13px system-ui, sans-serif';
    ctx.fillText(tLabel, gx, gy + gh + 22);

    // Spool Capacity bar
    const sy = gy + 66;
    ctx.fillStyle = 'rgba(255, 232, 198, 0.85)';
    ctx.font = '600 13px system-ui, sans-serif';
    ctx.fillText('SPOOL CAPACITY', gx, sy - 10);

    ctx.fillStyle = '#140f0c';
    ctx.fillRect(gx, sy, gw, 16);

    ctx.fillStyle = '#e0a96d';
    ctx.fillRect(gx, sy + 2, gw * (bobbinMech.spoolCapacity / 100), 12);

    ctx.fillStyle = 'rgba(255, 232, 198, 0.7)';
    ctx.textAlign = 'right';
    ctx.font = '500 12px system-ui, sans-serif';
    ctx.fillText(`${Math.ceil(bobbinMech.spoolCapacity)}%`, gx + gw, sy - 10);

    ctx.restore();
  }

  function drawSwitch() {
    ctx.fillStyle = '#29211d';
    ctx.strokeStyle = input.hoveredPart === 'switch' ? '#d4a36a' : '#6e5a4d';
    ctx.lineWidth = 2;
    ctx.fillRect(switchBtn.x, switchBtn.y, switchBtn.w, switchBtn.h);
    ctx.strokeRect(switchBtn.x, switchBtn.y, switchBtn.w, switchBtn.h);

    ctx.fillStyle = switchBtn.isOn ? '#6fcf97' : '#eb5757';
    const knobX = switchBtn.isOn ? switchBtn.x + switchBtn.w - 36 : switchBtn.x + 6;
    ctx.fillRect(knobX, switchBtn.y + 6, 30, switchBtn.h - 12);

    ctx.fillStyle = 'rgba(255, 224, 180, 0.7)';
    ctx.font = '500 13px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`SWITCH (E): ${switchBtn.isOn ? 'ON' : 'OFF'}`, switchBtn.x + switchBtn.w / 2, switchBtn.y + switchBtn.h + 22);
  }

  // --- UI & State Overlays ---

  function drawButton(btn, key) {
    const isHovered = input.hoveredButton === key;
    ctx.save();
    ctx.fillStyle = isHovered ? '#d49553' : '#a86f38';
    ctx.strokeStyle = '#f5d6b0';
    ctx.lineWidth = 2;

    ctx.beginPath();
    ctx.roundRect(btn.x, btn.y, btn.w, btn.h, 8);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#1a120d';
    ctx.font = '700 20px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(btn.label, btn.x + btn.w / 2, btn.y + btn.h / 2);
    ctx.restore();
  }

  function drawOverlayBackdrop(alpha = 0.65) {
    ctx.fillStyle = `rgba(14, 10, 8, ${alpha})`;
    ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
  }

  function drawMenuOverlay() {
    drawOverlayBackdrop(0.55);
    ctx.save();
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffe8c6';
    ctx.font = '700 54px system-ui, sans-serif';
    ctx.fillText('KINETIC BOBBIN', LOGICAL_WIDTH / 2, 260);

    ctx.fillStyle = 'rgba(255, 220, 175, 0.75)';
    ctx.font = '400 18px system-ui, sans-serif';
    ctx.fillText('Master the crank, bobbin tension, and workshop switches.', LOGICAL_WIDTH / 2, 315);
    ctx.restore();

    drawButton(uiButtons.play, 'play');
  }

  function drawPauseOverlay() {
    drawOverlayBackdrop(0.7);
    ctx.save();
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffe8c6';
    ctx.font = '700 44px system-ui, sans-serif';
    ctx.fillText('PAUSED', LOGICAL_WIDTH / 2, 250);
    ctx.restore();

    drawButton(uiButtons.resume, 'resume');
    drawButton(uiButtons.restartPause, 'restartPause');
  }

  function drawEndOverlay(title, subtitle, accentColor) {
    drawOverlayBackdrop(0.72);
    ctx.save();
    ctx.textAlign = 'center';
    ctx.fillStyle = accentColor;
    ctx.font = '700 50px system-ui, sans-serif';
    ctx.fillText(title, LOGICAL_WIDTH / 2, 260);

    ctx.fillStyle = 'rgba(255, 232, 198, 0.85)';
    ctx.font = '400 20px system-ui, sans-serif';
    ctx.fillText(subtitle, LOGICAL_WIDTH / 2, 320);
    ctx.restore();

    drawButton(uiButtons.restartEnd, 'restartEnd');
  }

  function drawHUD() {
    ctx.save();
    ctx.fillStyle = 'rgba(255, 232, 198, 0.65)';
    ctx.font = '500 14px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('Drag Crank or A/D to Rotate  |  Space/Click Spool to Engage', 24, 30);
    ctx.textAlign = 'right';
    ctx.fillText('Press P or Esc to Pause', LOGICAL_WIDTH - 24, 30);
    ctx.restore();
  }

  function render() {
    ctx.clearRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

    drawWorkshopWall();
    drawPegboard();
    drawWorkbench();
    drawLampGlow();
    drawDustMotes();

    if (state.current === GAME_STATE.PLAYING || state.current === GAME_STATE.PAUSE) {
      drawKineticBobbin();
      drawMomentumGauge();
      drawTensionAndSpoolMeter();
      drawSwitch();
      drawHUD();
    }

    switch (state.current) {
      case GAME_STATE.MENU:
        drawMenuOverlay();
        break;
      case GAME_STATE.PAUSE:
        drawPauseOverlay();
        break;
      case GAME_STATE.WON:
        drawEndOverlay('WORKSHOP MASTERED', 'You synchronized the Kinetic Bobbin!', '#6fcf97');
        break;
      case GAME_STATE.LOST:
        drawEndOverlay('THREAD SNAPPED', 'Tension overloaded. Try again!', '#eb5757');
        break;
      default:
        break;
    }
  }

  function gameLoop(timestamp) {
    if (!state.lastTimestamp) {
      state.lastTimestamp = timestamp;
    }

    const dt = Math.min((timestamp - state.lastTimestamp) / 1000, 0.1);
    state.lastTimestamp = timestamp;

    update(dt);
    render();

    requestAnimationFrame(gameLoop);
  }

  function init() {
    state.dustMotes = createDustMotes(28);
    resizeCanvas();

    window.addEventListener('resize', resizeCanvas);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', handleWindowBlur);

    canvas.addEventListener('pointermove', handlePointerMove);
    canvas.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('pointerup', handlePointerUp);

    requestAnimationFrame(gameLoop);
  }

  init();
})();
