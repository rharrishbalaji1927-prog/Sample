/**
 * Kinetic Bobbin - Game State Management & Input System
 * States: MENU, PLAYING, PAUSE, WON, LOST
 */

(() => {
  'use strict';

  const LOGICAL_WIDTH = 1280;
  const LOGICAL_HEIGHT = 720;

  const GAME_STATE = Object.freeze({
    MENU: 'MENU',
    PLAYING: 'PLAYING',
    PAUSE: 'PAUSE',
    WON: 'WON',
    LOST: 'LOST',
  });

  const canvas = document.getElementById('game-canvas');
  const ctx = canvas.getContext('2d');

  // Interactive UI button definitions (in logical coordinates)
  const uiButtons = {
    play: { x: LOGICAL_WIDTH / 2 - 110, y: 390, w: 220, h: 56, label: 'PLAY' },
    resume: { x: LOGICAL_WIDTH / 2 - 110, y: 330, w: 220, h: 52, label: 'RESUME' },
    restartPause: { x: LOGICAL_WIDTH / 2 - 110, y: 400, w: 220, h: 52, label: 'RESTART' },
    restartEnd: { x: LOGICAL_WIDTH / 2 - 110, y: 400, w: 220, h: 56, label: 'PLAY AGAIN' },
  };

  // Interactive workshop control hitboxes (prepared for gameplay)
  const controls = {
    crank: { x: 320, y: 470, radius: 68, angle: 0, angularVelocity: 0, dragging: false, lastPointerAngle: 0 },
    bobbin: { x: 640, y: 450, radius: 58, active: false, tension: 0 },
    switchBtn: { x: 960, y: 495, w: 84, h: 46, isOn: false },
  };

  const input = {
    keys: new Set(),
    pointer: { x: 0, y: 0, down: false },
    hoveredButton: null,
  };

  const state = {
    current: GAME_STATE.MENU,
    time: 0,
    lastTimestamp: 0,
    scale: 1,
    dustMotes: [],
  };

  /**
   * Initializes ambient dust motes for the workshop atmosphere.
   * @param {number} count
   */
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

  /**
   * Resizes the canvas to fit the viewport while preserving the 16:9 logical aspect ratio.
   */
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

  /**
   * Converts client pointer coordinates to logical canvas coordinates (1280x720).
   */
  function clientToLogical(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((clientX - rect.left) / rect.width) * LOGICAL_WIDTH,
      y: ((clientY - rect.top) / rect.height) * LOGICAL_HEIGHT,
    };
  }

  /**
   * Checks if a point (px, py) is inside a rectangle button.
   */
  function isPointInRect(px, py, rect) {
    return px >= rect.x && px <= rect.x + rect.w && py >= rect.y && py <= rect.y + rect.h;
  }

  /**
   * Checks if a point (px, py) is inside a circle.
   */
  function isPointInCircle(px, py, cx, cy, radius) {
    const dx = px - cx;
    const dy = py - cy;
    return dx * dx + dy * dy <= radius * radius;
  }

  /**
   * Transitions to a new game state cleanly.
   * @param {string} nextState
   */
  function setState(nextState) {
    if (!Object.values(GAME_STATE).includes(nextState)) return;
    state.current = nextState;
    input.hoveredButton = null;
    controls.crank.dragging = false;
    controls.bobbin.active = false;
  }

  /**
   * Resets all gameplay and control states for an instant restart without page reload.
   */
  function resetGame() {
    controls.crank.angle = 0;
    controls.crank.angularVelocity = 0;
    controls.crank.dragging = false;
    controls.bobbin.active = false;
    controls.bobbin.tension = 0;
    controls.switchBtn.isOn = false;
    setState(GAME_STATE.PLAYING);
  }

  /**
   * Toggles between PLAYING and PAUSE states.
   */
  function togglePause() {
    if (state.current === GAME_STATE.PLAYING) {
      setState(GAME_STATE.PAUSE);
    } else if (state.current === GAME_STATE.PAUSE) {
      setState(GAME_STATE.PLAYING);
    }
  }

  /**
   * Handles pointer movement for hover states and crank dragging.
   */
  function handlePointerMove(e) {
    const pos = clientToLogical(e.clientX, e.clientY);
    input.pointer.x = pos.x;
    input.pointer.y = pos.y;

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
    } else if (state.current === GAME_STATE.PLAYING && controls.crank.dragging) {
      const currentAngle = Math.atan2(pos.y - controls.crank.y, pos.x - controls.crank.x);
      let delta = currentAngle - controls.crank.lastPointerAngle;
      if (delta > Math.PI) delta -= Math.PI * 2;
      if (delta < -Math.PI) delta += Math.PI * 2;
      controls.crank.angle += delta;
      controls.crank.angularVelocity = delta * 60;
      controls.crank.lastPointerAngle = currentAngle;
    }

    canvas.style.cursor = input.hoveredButton ? 'pointer' : 'default';
  }

  /**
   * Handles pointer down for UI buttons and workshop controls.
   */
  function handlePointerDown(e) {
    const pos = clientToLogical(e.clientX, e.clientY);
    input.pointer.x = pos.x;
    input.pointer.y = pos.y;
    input.pointer.down = true;

    if (state.current === GAME_STATE.MENU) {
      if (isPointInRect(pos.x, pos.y, uiButtons.play)) {
        resetGame();
      }
      return;
    }

    if (state.current === GAME_STATE.PAUSE) {
      if (isPointInRect(pos.x, pos.y, uiButtons.resume)) {
        setState(GAME_STATE.PLAYING);
      } else if (isPointInRect(pos.x, pos.y, uiButtons.restartPause)) {
        resetGame();
      }
      return;
    }

    if (state.current === GAME_STATE.WON || state.current === GAME_STATE.LOST) {
      if (isPointInRect(pos.x, pos.y, uiButtons.restartEnd)) {
        resetGame();
      }
      return;
    }

    if (state.current === GAME_STATE.PLAYING) {
      // Crank interaction
      if (isPointInCircle(pos.x, pos.y, controls.crank.x, controls.crank.y, controls.crank.radius)) {
        controls.crank.dragging = true;
        controls.crank.lastPointerAngle = Math.atan2(pos.y - controls.crank.y, pos.x - controls.crank.x);
      }
      // Bobbin interaction
      if (isPointInCircle(pos.x, pos.y, controls.bobbin.x, controls.bobbin.y, controls.bobbin.radius)) {
        controls.bobbin.active = true;
      }
      // Switch activation
      if (isPointInRect(pos.x, pos.y, controls.switchBtn)) {
        controls.switchBtn.isOn = !controls.switchBtn.isOn;
      }
    }
  }

  /**
   * Handles pointer up to release active drag/hold states.
   */
  function handlePointerUp() {
    input.pointer.down = false;
    controls.crank.dragging = false;
    controls.bobbin.active = false;
  }

  /**
   * Handles keyboard presses for state transitions and workshop controls.
   */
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

    if ((state.current === GAME_STATE.WON || state.current === GAME_STATE.LOST) &&
        (e.code === 'Enter' || e.code === 'Space' || e.code === 'KeyR')) {
      resetGame();
      return;
    }

    if (state.current === GAME_STATE.PLAYING) {
      if (e.code === 'KeyE' && !e.repeat) {
        controls.switchBtn.isOn = !controls.switchBtn.isOn;
      }
      if (e.code === 'Space') {
        controls.bobbin.active = true;
      }
    }
  }

  /**
   * Handles keyboard releases.
   */
  function handleKeyUp(e) {
    input.keys.delete(e.code);
    if (e.code === 'Space') {
      controls.bobbin.active = false;
    }
  }

  /**
   * Clears held keys if the window loses focus.
   */
  function handleWindowBlur() {
    input.keys.clear();
    handlePointerUp();
  }

  /**
   * Updates game state, controls, and ambient workshop animations.
   * @param {number} dt - Delta time in seconds.
   */
  function update(dt) {
    state.time += dt;

    // Ambient dust motes always drift gently
    for (const mote of state.dustMotes) {
      mote.y += mote.speedY * dt;
      mote.x += Math.sin(state.time * 0.8 + mote.driftPhase) * 6 * dt;

      if (mote.y < -10) {
        mote.y = LOGICAL_HEIGHT * 0.78;
        mote.x = Math.random() * LOGICAL_WIDTH;
      }
    }

    if (state.current !== GAME_STATE.PLAYING) return;

    // Keyboard crank rotation (A/D or Left/Right)
    const rotateLeft = input.keys.has('KeyA') || input.keys.has('ArrowLeft');
    const rotateRight = input.keys.has('KeyD') || input.keys.has('ArrowRight');

    if (rotateLeft) {
      controls.crank.angularVelocity = -3.2;
    } else if (rotateRight) {
      controls.crank.angularVelocity = 3.2;
    } else if (!controls.crank.dragging) {
      controls.crank.angularVelocity *= Math.pow(0.05, dt);
    }

    if (!controls.crank.dragging) {
      controls.crank.angle += controls.crank.angularVelocity * dt;
    }

    // Bobbin tension buildup/decay
    if (controls.bobbin.active) {
      controls.bobbin.tension = Math.min(1, controls.bobbin.tension + dt * 0.8);
    } else {
      controls.bobbin.tension = Math.max(0, controls.bobbin.tension - dt * 0.5);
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
    const plankWidth = 128;
    for (let x = plankWidth; x < LOGICAL_WIDTH; x += plankWidth) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, LOGICAL_HEIGHT * 0.78);
      ctx.stroke();
    }
  }

  function drawPegboard() {
    const boardX = 120;
    const boardY = 110;
    const boardW = 420;
    const boardH = 260;

    ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
    ctx.fillRect(boardX + 6, boardY + 8, boardW, boardH);

    ctx.fillStyle = '#3b2e26';
    ctx.fillRect(boardX, boardY, boardW, boardH);
    ctx.strokeStyle = '#524035';
    ctx.lineWidth = 3;
    ctx.strokeRect(boardX, boardY, boardW, boardH);

    ctx.fillStyle = '#1b1410';
    const spacing = 28;
    for (let y = boardY + 24; y < boardY + boardH - 16; y += spacing) {
      for (let x = boardX + 24; x < boardX + boardW - 16; x += spacing) {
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

  // --- Interactive Workshop Controls Rendering ---

  function drawWorkshopControls() {
    // 1. Crank
    ctx.save();
    ctx.translate(controls.crank.x, controls.crank.y);
    ctx.rotate(controls.crank.angle);

    ctx.fillStyle = '#4a3d35';
    ctx.strokeStyle = '#8c7362';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(0, 0, controls.crank.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Crank arm & handle
    ctx.fillStyle = '#c98e4b';
    ctx.fillRect(-6, -6, controls.crank.radius + 8, 12);
    ctx.beginPath();
    ctx.arc(controls.crank.radius - 10, 0, 12, 0, Math.PI * 2);
    ctx.fillStyle = '#e6b87d';
    ctx.fill();
    ctx.restore();

    // 2. Bobbin
    ctx.save();
    ctx.translate(controls.bobbin.x, controls.bobbin.y);
    ctx.fillStyle = controls.bobbin.active ? '#d98a4e' : '#7a5236';
    ctx.strokeStyle = '#e6c39c';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, controls.bobbin.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#2b1e16';
    ctx.beginPath();
    ctx.arc(0, 0, 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // 3. Switch
    const sw = controls.switchBtn;
    ctx.fillStyle = '#29211d';
    ctx.strokeStyle = '#6e5a4d';
    ctx.lineWidth = 2;
    ctx.fillRect(sw.x, sw.y, sw.w, sw.h);
    ctx.strokeRect(sw.x, sw.y, sw.w, sw.h);

    ctx.fillStyle = sw.isOn ? '#6fcf97' : '#eb5757';
    const knobX = sw.isOn ? sw.x + sw.w - 36 : sw.x + 6;
    ctx.fillRect(knobX, sw.y + 6, 30, sw.h - 12);

    // Control labels
    ctx.fillStyle = 'rgba(255, 224, 180, 0.7)';
    ctx.font = '500 13px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('CRANK (A/D or Drag)', controls.crank.x, controls.crank.y + controls.crank.radius + 24);
    ctx.fillText('BOBBIN (Space or Hold)', controls.bobbin.x, controls.bobbin.y + controls.bobbin.radius + 24);
    ctx.fillText(`SWITCH (E or Click): ${sw.isOn ? 'ON' : 'OFF'}`, sw.x + sw.w / 2, sw.y + sw.h + 22);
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
    ctx.textAlign = 'right';
    ctx.fillText('Press P or Esc to Pause', LOGICAL_WIDTH - 24, 30);
    ctx.restore();
  }

  /**
   * Renders the complete frame based on the active game state.
   */
  function render() {
    ctx.clearRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

    drawWorkshopWall();
    drawPegboard();
    drawWorkbench();
    drawLampGlow();
    drawDustMotes();

    if (state.current === GAME_STATE.PLAYING || state.current === GAME_STATE.PAUSE) {
      drawWorkshopControls();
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

  /**
   * Main requestAnimationFrame loop.
   * @param {number} timestamp
   */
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

  /**
   * Bootstraps the game and registers reliable event listeners.
   */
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
