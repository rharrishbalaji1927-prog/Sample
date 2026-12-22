/**
 * Kinetic Bobbin - Core Game Foundation
 * Responsive 2D HTML5 Canvas setup with an initial workshop environment.
 */

(() => {
  'use strict';

  const LOGICAL_WIDTH = 1280;
  const LOGICAL_HEIGHT = 720;

  const canvas = document.getElementById('game-canvas');
  const ctx = canvas.getContext('2d');

  const state = {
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
   * Resizes the canvas to fit the viewport while preserving the 16:9 logical aspect ratio
   * and accounting for devicePixelRatio for crisp rendering.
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
   * Updates game state and ambient workshop animations.
   * @param {number} dt - Delta time in seconds.
   */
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
  }

  /**
   * Draws the workshop back wall and subtle vertical paneling.
   */
  function drawWorkshopWall() {
    const wallGrad = ctx.createLinearGradient(0, 0, 0, LOGICAL_HEIGHT * 0.78);
    wallGrad.addColorStop(0, '#231b17');
    wallGrad.addColorStop(0.55, '#2f241e');
    wallGrad.addColorStop(1, '#1d1612');

    ctx.fillStyle = wallGrad;
    ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT * 0.78);

    // Subtle vertical wood planks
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

  /**
   * Draws a pegboard panel on the back wall for workshop character.
   */
  function drawPegboard() {
    const boardX = 120;
    const boardY = 110;
    const boardW = 420;
    const boardH = 260;

    // Board shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
    ctx.fillRect(boardX + 6, boardY + 8, boardW, boardH);

    // Board surface
    ctx.fillStyle = '#3b2e26';
    ctx.fillRect(boardX, boardY, boardW, boardH);
    ctx.strokeStyle = '#524035';
    ctx.lineWidth = 3;
    ctx.strokeRect(boardX, boardY, boardW, boardH);

    // Peg holes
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

  /**
   * Draws the wooden workbench in the foreground.
   */
  function drawWorkbench() {
    const benchY = LOGICAL_HEIGHT * 0.78;
    const benchH = LOGICAL_HEIGHT - benchY;

    // Benchtop surface
    const topGrad = ctx.createLinearGradient(0, benchY, 0, benchY + 34);
    topGrad.addColorStop(0, '#6b4932');
    topGrad.addColorStop(1, '#4f3422');
    ctx.fillStyle = topGrad;
    ctx.fillRect(0, benchY, LOGICAL_WIDTH, 34);

    // Highlight edge
    ctx.fillStyle = 'rgba(255, 214, 165, 0.16)';
    ctx.fillRect(0, benchY, LOGICAL_WIDTH, 3);

    // Bench front apron
    const frontGrad = ctx.createLinearGradient(0, benchY + 34, 0, LOGICAL_HEIGHT);
    frontGrad.addColorStop(0, '#382417');
    frontGrad.addColorStop(1, '#21140d');
    ctx.fillStyle = frontGrad;
    ctx.fillRect(0, benchY + 34, LOGICAL_WIDTH, benchH - 34);
  }

  /**
   * Draws warm overhead lamp light cone and ambient glow.
   */
  function drawLampGlow() {
    const lampX = LOGICAL_WIDTH * 0.5;
    const lampY = 0;

    const glow = ctx.createRadialGradient(
      lampX,
      140,
      30,
      lampX,
      320,
      540
    );
    glow.addColorStop(0, 'rgba(255, 206, 130, 0.22)');
    glow.addColorStop(0.5, 'rgba(255, 178, 92, 0.08)');
    glow.addColorStop(1, 'rgba(255, 178, 92, 0)');

    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

    // Lamp shade silhouette at top center
    ctx.fillStyle = '#181310';
    ctx.beginPath();
    ctx.moveTo(lampX - 70, lampY);
    ctx.lineTo(lampX + 70, lampY);
    ctx.lineTo(lampX + 105, 42);
    ctx.lineTo(lampX - 105, 42);
    ctx.closePath();
    ctx.fill();

    // Warm bulb rim
    ctx.fillStyle = 'rgba(255, 218, 150, 0.65)';
    ctx.fillRect(lampX - 50, 42, 100, 4);
  }

  /**
   * Draws floating dust motes illuminated by the workshop lamp.
   */
  function drawDustMotes() {
    for (const mote of state.dustMotes) {
      ctx.fillStyle = `rgba(255, 224, 178, ${mote.alpha})`;
      ctx.beginPath();
      ctx.arc(mote.x, mote.y, mote.radius, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  /**
   * Draws the title plaque / placeholder centerpiece on the workbench.
   */
  function drawWorkshopTitle() {
    ctx.save();
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(255, 232, 198, 0.85)';
    ctx.font = '600 32px system-ui, -apple-system, sans-serif';
    ctx.fillText('KINETIC BOBBIN', LOGICAL_WIDTH / 2, LOGICAL_HEIGHT * 0.45);

    ctx.fillStyle = 'rgba(255, 210, 160, 0.5)';
    ctx.font = '400 16px system-ui, -apple-system, sans-serif';
    ctx.fillText('Workshop Foundation Ready', LOGICAL_WIDTH / 2, LOGICAL_HEIGHT * 0.45 + 32);
    ctx.restore();
  }

  /**
   * Renders the complete frame.
   */
  function render() {
    ctx.clearRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

    drawWorkshopWall();
    drawPegboard();
    drawWorkbench();
    drawLampGlow();
    drawDustMotes();
    drawWorkshopTitle();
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
   * Bootstraps the game.
   */
  function init() {
    state.dustMotes = createDustMotes(28);
    resizeCanvas();
    window.addEventListener('resize', resizeCanvas);
    requestAnimationFrame(gameLoop);
  }

  init();
})();
