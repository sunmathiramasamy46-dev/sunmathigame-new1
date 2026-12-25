(() => {
  "use strict";

  const GAME_STATES = Object.freeze({
    MENU: "MENU",
    PLAYING: "PLAYING",
    PAUSED: "PAUSED",
    LEVEL_COMPLETE: "LEVEL_COMPLETE",
    GAME_OVER: "GAME_OVER",
    VICTORY: "VICTORY"
  });

  const POLARITY = Object.freeze({
    ALPHA: "ALPHA",
    BETA: "BETA"
  });

  /**
   * Procedural Web Audio synthesizer so the game has crisp SFX
   * without external audio asset dependencies.
   */
  class AudioSystem {
    constructor() {
      this.ctx = null;
      this.enabled = true;
      this.muted = false;
      this.sfxVolume = 0.8;
      this.musicVolume = 0.5;
      this.musicOsc = null;
      this.musicGain = null;
    }

    unlock() {
      if (!this.enabled) return;
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (AudioCtx) {
          this.ctx = new AudioCtx();
        }
      }
      if (this.ctx && this.ctx.state === "suspended") {
        this.ctx.resume().catch(() => {});
      }
      this.startMusic();
    }

    startMusic() {
      if (!this.ctx || this.musicOsc) return;
      try {
        this.musicOsc = this.ctx.createOscillator();
        this.musicGain = this.ctx.createGain();
        this.musicOsc.type = "sine";
        this.musicOsc.frequency.setValueAtTime(65.41, this.ctx.currentTime); // Deep C2 space drone
        this._syncMusicGain();
        this.musicOsc.connect(this.musicGain);
        this.musicGain.connect(this.ctx.destination);
        this.musicOsc.start();
      } catch (e) {}
    }

    _syncMusicGain() {
      if (!this.musicGain || !this.ctx) return;
      const vol = this.enabled && !this.muted ? 0.03 * this.musicVolume : 0;
      this.musicGain.gain.setTargetAtTime(vol, this.ctx.currentTime, 0.08);
    }

    toggleMute() {
      this.muted = !this.muted;
      this._syncMusicGain();
      return this.muted;
    }

    playTone(freq, duration, type = "sine", volume = 0.08, slideTo = null) {
      if (!this.enabled || this.muted || !this.ctx) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();

      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      if (slideTo !== null) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), now + duration);
      }

      const scaledVol = Math.max(0.001, volume * this.sfxVolume);
      gain.gain.setValueAtTime(scaledVol, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + duration);
    }

    playClick() {
      this.playTone(720, 0.05, "sine", 0.05, 520);
    }

    playIonDeliver() {
      this.playTone(660, 0.08, "sine", 0.05, 880);
    }

    playWarning() {
      this.playTone(320, 0.14, "sawtooth", 0.05, 240);
    }

    playGameOver() {
      this.playTone(220, 0.25, "sawtooth", 0.08, 110);
      setTimeout(() => this.playTone(140, 0.35, "sawtooth", 0.08, 65), 180);
    }

    playVictory() {
      [523, 659, 784, 1046].forEach((f, i) => {
        setTimeout(() => this.playTone(f, 0.22, "triangle", 0.08), i * 130);
      });
    }

    playFire(polarity) {
      const base = polarity === POLARITY.ALPHA ? 520 : 380;
      this.playTone(base, 0.09, "triangle", 0.07, base * 0.55);
    }

    playInvert() {
      this.playTone(300, 0.12, "sine", 0.08, 620);
    }

    playHit() {
      this.playTone(220, 0.11, "square", 0.06, 90);
    }

    playDamage() {
      this.playTone(130, 0.25, "sawtooth", 0.1, 45);
    }

    playLevelClear() {
      this.playTone(440, 0.12, "triangle", 0.08);
      setTimeout(() => this.playTone(554, 0.12, "triangle", 0.08), 110);
      setTimeout(() => this.playTone(659, 0.22, "triangle", 0.09), 220);
    }
  }

  /**
   * Keyboard & Mouse input system with normalized canvas coordinates.
   */
  class InputSystem {
    constructor(canvas) {
      this.canvas = canvas;
      this.keys = new Set();
      this.mouse = { x: canvas.width / 2, y: canvas.height / 2, down: false };
      this.onPulseCallback = null;
      this.onInvertCallback = null;
      this.onPauseCallback = null;
      this.onRestartCallback = null;

      this._bindEvents();
    }

    _bindEvents() {
      window.addEventListener("keydown", (e) => {
        const code = e.code;
        if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(code)) {
          e.preventDefault();
        }
        this.keys.add(code);

        if (code === "Space" && !e.repeat && this.onPulseCallback) {
          this.onPulseCallback();
        }
        if ((code === "ShiftLeft" || code === "ShiftRight" || code === "KeyE") && !e.repeat && this.onInvertCallback) {
          this.onInvertCallback();
        }
        if ((code === "KeyP" || code === "Escape") && !e.repeat && this.onPauseCallback) {
          this.onPauseCallback();
        }
        if (code === "KeyR" && !e.repeat && this.onRestartCallback) {
          this.onRestartCallback();
        }
      });

      window.addEventListener("keyup", (e) => {
        this.keys.delete(e.code);
      });

      this.canvas.addEventListener("mousemove", (e) => {
        const rect = this.canvas.getBoundingClientRect();
        const scaleX = this.canvas.width / rect.width;
        const scaleY = this.canvas.height / rect.height;
        this.mouse.x = (e.clientX - rect.left) * scaleX;
        this.mouse.y = (e.clientY - rect.top) * scaleY;
      });

      this.canvas.addEventListener("mousedown", (e) => {
        if (e.button === 0) {
          this.mouse.down = true;
          if (this.onPulseCallback) this.onPulseCallback();
        } else if (e.button === 2) {
          if (this.onInvertCallback) this.onInvertCallback();
        }
      });

      window.addEventListener("mouseup", (e) => {
        if (e.button === 0) this.mouse.down = false;
      });

      this.canvas.addEventListener("contextmenu", (e) => e.preventDefault());
    }

    getMoveVector() {
      let dx = 0;
      let dy = 0;
      if (this.keys.has("KeyW") || this.keys.has("ArrowUp")) dy -= 1;
      if (this.keys.has("KeyS") || this.keys.has("ArrowDown")) dy += 1;
      if (this.keys.has("KeyA") || this.keys.has("ArrowLeft")) dx -= 1;
      if (this.keys.has("KeyD") || this.keys.has("ArrowRight")) dx += 1;

      if (dx !== 0 && dy !== 0) {
        const inv = 1 / Math.SQRT2;
        dx *= inv;
        dy *= inv;
      }
      return { dx, dy };
    }
  }

  /**
   * Global game state & HUD/Overlay synchronization.
   */
  class StateManager {
    constructor() {
      this.state = GAME_STATES.MENU;
      this.score = 0;
      this.integrity = 100;
      this.polarity = POLARITY.ALPHA;

      this.hudLevel = document.getElementById("hud-level");
      this.hudScore = document.getElementById("hud-score");
      this.hudPolarity = document.getElementById("hud-polarity");
      this.hudIntegrityBar = document.getElementById("hud-integrity-bar");

      this.overlays = {
        [GAME_STATES.MENU]: document.getElementById("overlay-menu"),
        [GAME_STATES.PAUSED]: document.getElementById("overlay-pause"),
        [GAME_STATES.LEVEL_COMPLETE]: document.getElementById("overlay-level"),
        [GAME_STATES.GAME_OVER]: document.getElementById("overlay-gameover"),
        [GAME_STATES.VICTORY]: document.getElementById("overlay-gameover")
      };
    }

    setState(nextState) {
      this.state = nextState;
      Object.values(this.overlays).forEach((el) => el && el.classList.remove("active"));
      if (this.overlays[nextState]) {
        this.overlays[nextState].classList.add("active");
      }
    }

    resetRun() {
      this.score = 0;
      this.integrity = 100;
      this.polarity = POLARITY.ALPHA;
      this.syncHUD(1, 5);
    }

    togglePolarity() {
      this.polarity = this.polarity === POLARITY.ALPHA ? POLARITY.BETA : POLARITY.ALPHA;
    }

    syncHUD(levelNumber, totalLevels) {
      this.hudLevel.textContent = `${String(levelNumber).padStart(2, "0")} / ${String(totalLevels).padStart(2, "0")}`;
      this.hudScore.textContent = String(this.score).padStart(6, "0");

      if (this.polarity === POLARITY.ALPHA) {
        this.hudPolarity.textContent = "ALPHA (+)";
        this.hudPolarity.className = "hud-value polarity-alpha";
      } else {
        this.hudPolarity.textContent = "BETA (-)";
        this.hudPolarity.className = "hud-value polarity-beta";
      }

      const clamped = Math.max(0, Math.min(100, this.integrity));
      this.hudIntegrityBar.style.width = `${clamped}%`;
      this.hudIntegrityBar.style.background =
        clamped > 40
          ? "linear-gradient(90deg, #34d399, #38bdf8)"
          : "linear-gradient(90deg, #f43f5e, #fb923c)";
    }
  }

  /**
   * Level management for 5 escalating sectors.
   */
  class LevelManager {
    constructor() {
      this.levels = [
        {
          id: 1,
          name: "FIRST LIGHT",
          desc: "Beginner Training Observatory. Learn alignment & deliver 8 ions.",
          difficulty: "EASY",
          bg: "linear-gradient(135deg, #0ea5e9, #6366f1)",
          targetShards: 10,
          targetIons: 8,
          spawnInterval: 1.5,
          speed: 75,
          betaChance: 0.2
        },
        {
          id: 2,
          name: "SHADOW APPROACH",
          desc: "Moving solar penumbra & limited energy. Deliver 12 ions.",
          difficulty: "EASY-MED",
          bg: "linear-gradient(135deg, #6366f1, #a855f7)",
          targetShards: 16,
          targetIons: 12,
          spawnInterval: 1.15,
          speed: 98,
          betaChance: 0.4
        },
        {
          id: 3,
          name: "TWIN ECLIPSE",
          desc: "Dual ion streams & rotating energy field. Deliver 16 ions.",
          difficulty: "MEDIUM",
          bg: "linear-gradient(135deg, #06b6d4, #eab308)",
          targetShards: 22,
          targetIons: 16,
          spawnInterval: 0.9,
          speed: 120,
          betaChance: 0.5
        },
        {
          id: 4,
          name: "COSMIC INSTABILITY",
          desc: "Crimson-purple storm, energy shortages & 90s timer. Deliver 20 ions.",
          difficulty: "HARD",
          bg: "linear-gradient(135deg, #e11d48, #9333ea)",
          targetShards: 28,
          targetIons: 20,
          spawnInterval: 0.75,
          speed: 145,
          betaChance: 0.5
        },
        {
          id: 5,
          name: "FINAL ECLIPSE",
          desc: "Massive golden eclipse & 3 ion streams. Deliver 25 ions.",
          difficulty: "VERY HARD",
          bg: "linear-gradient(135deg, #f59e0b, #ef4444)",
          targetShards: 36,
          targetIons: 25,
          spawnInterval: 0.62,
          speed: 165,
          betaChance: 0.5
        }
      ];
      this.currentIndex = 0;
    }

    get current() {
      return this.levels[this.currentIndex];
    }

    get total() {
      return this.levels.length;
    }

    reset() {
      this.currentIndex = 0;
    }

    hasNext() {
      return this.currentIndex < this.levels.length - 1;
    }

    advance() {
      if (this.hasNext()) {
        this.currentIndex += 1;
        return true;
      }
      return false;
    }
  }

  /**
   * Lightweight particle burst system.
   */
  class ParticleSystem {
    constructor() {
      this.particles = [];
    }

    emit(x, y, color, count = 10) {
      for (let i = 0; i < count; i++) {
        const angle = Math.random() * Math.PI * 2;
        const speed = 40 + Math.random() * 140;
        this.particles.push({
          x,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          life: 0.35 + Math.random() * 0.25,
          maxLife: 0.6,
          size: 2 + Math.random() * 2.5,
          color
        });
      }
    }

    update(dt) {
      for (let i = this.particles.length - 1; i >= 0; i--) {
        const p = this.particles[i];
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vx *= 0.96;
        p.vy *= 0.96;
        p.life -= dt;
        if (p.life <= 0) {
          this.particles.splice(i, 1);
        }
      }
    }

    render(ctx) {
      for (const p of this.particles) {
        ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
  }

  /**
   * Animated cosmic background for the Main Menu:
   * nebula glow, twinkling stars, glowing planets, and observatory silhouette.
   */
  class MenuBackground {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas ? canvas.getContext("2d") : null;
      this.stars = [];
      this.time = 0;
      this._initStars();
    }

    _initStars() {
      if (!this.canvas) return;
      this.stars = [];
      for (let i = 0; i < 110; i++) {
        this.stars.push({
          x: Math.random(),
          y: Math.random(),
          r: 0.6 + Math.random() * 1.8,
          phase: Math.random() * Math.PI * 2,
          speed: 0.8 + Math.random() * 2.2,
          color: i % 7 === 0 ? "#facc15" : i % 5 === 0 ? "#22d3ee" : "#e2e8f0"
        });
      }
    }

    resize() {
      if (!this.canvas) return;
      const rect = this.canvas.parentElement.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        this.canvas.width = rect.width;
        this.canvas.height = rect.height;
      }
    }

    render(dt) {
      if (!this.ctx || !this.canvas) return;
      if (this.canvas.width === 0 || this.canvas.height === 0) this.resize();
      this.time += dt;

      const ctx = this.ctx;
      const w = this.canvas.width;
      const h = this.canvas.height;

      // Deep space gradient
      const bg = ctx.createLinearGradient(0, 0, w, h);
      bg.addColorStop(0, "#04060e");
      bg.addColorStop(0.5, "#0b1026");
      bg.addColorStop(1, "#130924");
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      // Nebula glows (purple, blue, cyan)
      this._drawNebula(ctx, w * 0.2, h * 0.25, w * 0.38, "rgba(168, 85, 247, 0.14)");
      this._drawNebula(ctx, w * 0.8, h * 0.3, w * 0.32, "rgba(34, 211, 238, 0.11)");
      this._drawNebula(ctx, w * 0.5, h * 0.78, w * 0.4, "rgba(59, 130, 246, 0.12)");

      // Twinkling stars
      for (const s of this.stars) {
        const alpha = 0.25 + 0.65 * (0.5 + 0.5 * Math.sin(this.time * s.speed + s.phase));
        ctx.globalAlpha = alpha;
        ctx.fillStyle = s.color;
        ctx.beginPath();
        ctx.arc(s.x * w, s.y * h, s.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      // Glowing ringed planet (top-right)
      const px = w * 0.82;
      const py = h * 0.24 + Math.sin(this.time * 0.5) * 4;
      const pr = Math.min(w, h) * 0.085;
      const pGrad = ctx.createRadialGradient(px - pr * 0.35, py - pr * 0.35, pr * 0.1, px, py, pr);
      pGrad.addColorStop(0, "#22d3ee");
      pGrad.addColorStop(0.55, "#3b82f6");
      pGrad.addColorStop(1, "#1e1b4b");
      ctx.fillStyle = pGrad;
      ctx.beginPath();
      ctx.arc(px, py, pr, 0, Math.PI * 2);
      ctx.fill();

      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(-0.28);
      ctx.strokeStyle = "rgba(250, 204, 21, 0.45)";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.ellipse(0, 0, pr * 1.75, pr * 0.42, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      // Secondary gold-rimmed moon (top-left)
      const mx = w * 0.16;
      const my = h * 0.28 + Math.cos(this.time * 0.4) * 3;
      const mr = Math.min(w, h) * 0.045;
      const mGrad = ctx.createRadialGradient(mx - mr * 0.3, my - mr * 0.3, mr * 0.1, mx, my, mr);
      mGrad.addColorStop(0, "#fde047");
      mGrad.addColorStop(0.6, "#a855f7");
      mGrad.addColorStop(1, "#0f172a");
      ctx.fillStyle = mGrad;
      ctx.beginPath();
      ctx.arc(mx, my, mr, 0, Math.PI * 2);
      ctx.fill();

      // Observatory silhouette & scanning reticle at bottom
      const obsX = w * 0.5;
      const obsY = h * 0.96;
      ctx.strokeStyle = "rgba(34, 211, 238, 0.18)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(obsX, obsY, Math.min(w, h) * 0.28, Math.PI, 0);
      ctx.stroke();

      // Rotating observatory scan beam
      ctx.save();
      ctx.translate(obsX, obsY);
      const scanAngle = -Math.PI / 2 + Math.sin(this.time * 0.45) * 0.55;
      ctx.rotate(scanAngle);
      const beam = ctx.createLinearGradient(0, 0, 0, -h * 0.65);
      beam.addColorStop(0, "rgba(34, 211, 238, 0.16)");
      beam.addColorStop(1, "rgba(168, 85, 247, 0)");
      ctx.fillStyle = beam;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(-45, -h * 0.65);
      ctx.lineTo(45, -h * 0.65);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    _drawNebula(ctx, x, y, r, color) {
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, color);
      g.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  /**
   * Main 2D Canvas Game Engine.
   */
  class GameEngine {
    constructor() {
      this.canvas = document.getElementById("game-canvas");
      this.ctx = this.canvas.getContext("2d");

      this.audio = new AudioSystem();
      this.input = new InputSystem(this.canvas);
      this.stateManager = new StateManager();
      this.levelManager = new LevelManager();
      this.particles = new ParticleSystem();
      this.menuBg = new MenuBackground(document.getElementById("menu-bg-canvas"));
      this.particlesEnabled = true;

      this.player = {
        x: this.canvas.width / 2,
        y: this.canvas.height / 2,
        radius: 20,
        speed: 260,
        angle: 0,
        fireCooldown: 0
      };

      this.pulses = [];
      this.shards = [];
      this.stars = this._createStarfield(90);
      this.celestials = [
        { x: 160, y: 95, r: 16, speed: 8, color: "#38bdf8", ring: false },
        { x: 790, y: 120, r: 22, speed: -6, color: "#a855f7", ring: true }
      ];
      this.envTime = 0;
      this.beamAngle = 0;
      this.crystalPos = 0; // -135..135 along beam
      this.crystalVel = 0;
      this.crystalStability = 100;
      this.energy = 100;
      this.ionsDelivered = 0;
      this.targetIons = 20;
      this.fieldStrength = 100;
      this.eclipseProgress = 0;
      this.missionTime = 0;
      this.sliderValue = 0.5; // 0..1 interactive alignment slider
      this.umbraField = 0.5;
      this.penumbraField = 0.5;
      this.focusAccuracy = 100;
      this.ions = [];
      this.ionSpawnTimer = 0;
      this.draggingSlider = false;
      this.controlFeedback = "";
      this.feedbackTimer = 0;

      this.spawnedInLevel = 0;
      this.clearedInLevel = 0;
      this.spawnTimer = 0;
      this.lastTime = 0;

      // Load saved level progress & settings
      this.progress = this._loadProgress();
      this._loadSettings();
      this._bindUI();
      this._bindInputActions();
      this.stateManager.syncHUD(1, this.levelManager.total);

      requestAnimationFrame((t) => this._loop(t));
    }

    _createStarfield(count) {
      const stars = [];
      for (let i = 0; i < count; i++) {
        stars.push({
          x: Math.random() * this.canvas.width,
          y: Math.random() * this.canvas.height,
          r: 0.6 + Math.random() * 1.4,
          alpha: 0.2 + Math.random() * 0.5
        });
      }
      return stars;
    }

    _loadProgress() {
      try {
        const raw = localStorage.getItem("g1349_progress");
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && typeof parsed.unlocked === "number") {
            return {
              unlocked: Math.max(1, Math.min(5, parsed.unlocked)),
              stars: parsed.stars || {},
              highScores: parsed.highScores || {},
              completed: parsed.completed || {}
            };
          }
        }
      } catch (e) {}
      return { unlocked: 1, stars: {}, highScores: {}, completed: {} };
    }

    _saveProgress() {
      try {
        localStorage.setItem("g1349_progress", JSON.stringify(this.progress));
      } catch (e) {}
    }

    _loadSettings() {
      try {
        const raw = localStorage.getItem("g1349_settings");
        if (!raw) return;
        const s = JSON.parse(raw);
        if (typeof s.sfxEnabled === "boolean") {
          this.audio.enabled = s.sfxEnabled;
          document.getElementById("setting-sfx").checked = s.sfxEnabled;
        }
        if (typeof s.sfxVolume === "number") {
          this.audio.sfxVolume = s.sfxVolume;
          document.getElementById("setting-sfx-vol").value = Math.round(s.sfxVolume * 100);
        }
        if (typeof s.musicVolume === "number") {
          this.audio.musicVolume = s.musicVolume;
          document.getElementById("setting-music-vol").value = Math.round(s.musicVolume * 100);
        }
        if (typeof s.muted === "boolean") {
          this.audio.muted = s.muted;
          document.getElementById("btn-mute").textContent = s.muted ? "🔇" : "🔊";
        }
        if (typeof s.particlesEnabled === "boolean") {
          this.particlesEnabled = s.particlesEnabled;
          document.getElementById("setting-particles").checked = s.particlesEnabled;
        }
        if (typeof s.highStars === "boolean") {
          document.getElementById("setting-stars").checked = s.highStars;
          this.stars = this._createStarfield(s.highStars ? 95 : 35);
        }
      } catch (e) {}
    }

    _saveSettings() {
      try {
        localStorage.setItem(
          "g1349_settings",
          JSON.stringify({
            sfxEnabled: this.audio.enabled,
            sfxVolume: this.audio.sfxVolume,
            musicVolume: this.audio.musicVolume,
            muted: this.audio.muted,
            particlesEnabled: this.particlesEnabled,
            highStars: document.getElementById("setting-stars").checked
          })
        );
      } catch (e) {}
    }

    _renderLevelGrid(onSelectClose) {
      const levelGrid = document.getElementById("level-grid");
      if (!levelGrid) return;
      levelGrid.innerHTML = "";
      this.levelManager.levels.forEach((lvl, idx) => {
        const unlocked = lvl.id <= this.progress.unlocked;
        const stars = this.progress.stars[lvl.id] || 0;
        const completed = stars > 0;
        const starStr = "★".repeat(stars) + "☆".repeat(3 - stars);

        const card = document.createElement("button");
        card.type = "button";
        card.className = `level-card${unlocked ? "" : " locked"}`;
        card.disabled = !unlocked;
        card.innerHTML = `
          <div class="level-thumb" style="background: ${lvl.bg}">0${lvl.id}</div>
          <div class="level-info">
            <div class="level-card-title">${lvl.name} <span class="level-card-meta">• ${lvl.difficulty}</span></div>
            <div class="level-card-desc">${lvl.desc}</div>
          </div>
          <div class="level-badges">
            <span class="level-stars">${starStr}</span>
            <span class="level-status">${!unlocked ? "LOCKED" : completed ? "COMPLETED" : "UNLOCKED"}</span>
          </div>
        `;
        if (unlocked) {
          card.addEventListener("click", () => {
            if (onSelectClose) onSelectClose();
            this.startNewGame(idx);
          });
        }
        levelGrid.appendChild(card);
      });
    }

    _bindUI() {
      document.getElementById("btn-start").addEventListener("click", () => {
        this.audio.unlock();
        this.startNewGame(0);
      });

      const modalIds = ["overlay-levels", "overlay-howto", "overlay-settings", "overlay-credits"];
      const openModal = (id) => {
        this.audio.unlock();
        modalIds.forEach((m) => document.getElementById(m).classList.remove("active"));
        document.getElementById(id).classList.add("active");
      };
      const closeModals = () => {
        modalIds.forEach((m) => document.getElementById(m).classList.remove("active"));
      };

      // Populate Level Selection grid
      this._renderLevelGrid(closeModals);

      document.getElementById("btn-levels").addEventListener("click", () => openModal("overlay-levels"));
      document.getElementById("btn-levels-back").addEventListener("click", closeModals);

      document.getElementById("btn-howto").addEventListener("click", () => openModal("overlay-howto"));
      document.getElementById("btn-howto-back").addEventListener("click", closeModals);

      document.getElementById("btn-settings").addEventListener("click", () => openModal("overlay-settings"));
      document.getElementById("btn-settings-back").addEventListener("click", () => {
        this.audio.enabled = document.getElementById("setting-sfx").checked;
        this.audio.sfxVolume = Number(document.getElementById("setting-sfx-vol").value) / 100;
        this.audio.musicVolume = Number(document.getElementById("setting-music-vol").value) / 100;
        this.audio._syncMusicGain();
        this.particlesEnabled = document.getElementById("setting-particles").checked;
        const highStars = document.getElementById("setting-stars").checked;
        this.stars = this._createStarfield(highStars ? 95 : 35);
        this.audio.playClick();
        this._saveSettings();
        closeModals();
      });

      document.getElementById("btn-reset-progress").addEventListener("click", () => {
        if (window.confirm("Reset all unlocked sectors, stars, and high scores?")) {
          this.progress = { unlocked: 1, stars: {}, highScores: {}, completed: {} };
          this._saveProgress();
          this._renderLevelGrid(closeModals);
          this.audio.playClick();
        }
      });

      document.getElementById("btn-mute").addEventListener("click", (e) => {
        this.audio.unlock();
        const muted = this.audio.toggleMute();
        e.currentTarget.textContent = muted ? "🔇" : "🔊";
        this._saveSettings();
      });

      document.getElementById("btn-credits").addEventListener("click", () => openModal("overlay-credits"));
      document.getElementById("btn-credits-back").addEventListener("click", closeModals);

      window.addEventListener("resize", () => this.menuBg.resize());

      document.getElementById("btn-pause").addEventListener("click", () => {
        this.togglePause();
      });

      document.getElementById("btn-restart-hud").addEventListener("click", () => {
        this.startNewGame(this.levelManager.currentIndex);
      });

      // Bottom Control Deck: Umbra & Penumbra sliders + activation buttons
      const umbraSlider = document.getElementById("umbra-slider");
      const penumbraSlider = document.getElementById("penumbra-slider");
      if (umbraSlider) {
        umbraSlider.addEventListener("input", (e) => {
          this.umbraField = Number(e.target.value) / 100;
          this._showFeedback(`UMBRA ALIGNMENT: ${e.target.value}%`);
        });
      }
      if (penumbraSlider) {
        penumbraSlider.addEventListener("input", (e) => {
          this.penumbraField = Number(e.target.value) / 100;
          this._showFeedback(`PENUMBRA ALIGNMENT: ${e.target.value}%`);
        });
      }
      document.getElementById("btn-umbra-activate")?.addEventListener("click", () => {
        this.audio.unlock();
        this.stateManager.polarity = POLARITY.ALPHA;
        this.audio.playInvert();
        this._firePulse();
        this._showFeedback("UMBRA ALPHA (+) ACTIVATED");
      });
      document.getElementById("btn-penumbra-activate")?.addEventListener("click", () => {
        this.audio.unlock();
        this.stateManager.polarity = POLARITY.BETA;
        this.audio.playInvert();
        this._firePulse();
        this._showFeedback("PENUMBRA BETA (-) ACTIVATED");
      });

      document.getElementById("btn-resume").addEventListener("click", () => {
        this.togglePause();
      });

      document.getElementById("btn-restart-pause").addEventListener("click", () => {
        this.startNewGame(0);
      });

      document.getElementById("btn-next-level").addEventListener("click", () => {
        this.levelManager.advance();
        this._startLevel();
      });

      document.getElementById("btn-retry").addEventListener("click", () => {
        this.startNewGame(this.levelManager.currentIndex);
      });

      const returnToMenu = () => {
        this.audio.playClick();
        this.stateManager.setState(GAME_STATES.MENU);
      };
      document.getElementById("btn-menu-pause").addEventListener("click", returnToMenu);
      document.getElementById("btn-menu-level").addEventListener("click", returnToMenu);
      document.getElementById("btn-menu-gameover").addEventListener("click", returnToMenu);
    }

    _bindInputActions() {
      this.input.onPulseCallback = () => {
        if (this.stateManager.state === GAME_STATES.PLAYING) {
          this._firePulse();
        }
      };

      this.input.onInvertCallback = () => {
        if (this.stateManager.state === GAME_STATES.PLAYING) {
          this.stateManager.togglePolarity();
          this.audio.playInvert();
          this.stateManager.syncHUD(this.levelManager.current.id, this.levelManager.total);
        }
      };

      this.input.onPauseCallback = () => {
        this.togglePause();
      };

      this.input.onRestartCallback = () => {
        if (
          this.stateManager.state === GAME_STATES.PLAYING ||
          this.stateManager.state === GAME_STATES.PAUSED ||
          this.stateManager.state === GAME_STATES.GAME_OVER
        ) {
          this.startNewGame(this.levelManager.currentIndex);
          this._showFeedback("SECTOR RESTARTED (R)");
        }
      };

      // Interactive canvas panels, switch, and alignment slider
      this.canvas.addEventListener("mousedown", (e) => {
        if (this.stateManager.state !== GAME_STATES.PLAYING || e.button !== 0) return;
        const { x, y } = this.input.mouse;

        // Umbra control panel (left: x 12..92, y 190..265)
        if (x >= 12 && x <= 92 && y >= 190 && y <= 265) {
          this.stateManager.polarity = POLARITY.ALPHA;
          this.audio.playInvert();
          this.stateManager.syncHUD(this.levelManager.current.id, this.levelManager.total);
          this._showFeedback("UMBRA ALPHA (+) SELECTED");
          return;
        }

        // Penumbra control panel (right: x w-92..w-12, y 190..265)
        if (x >= this.canvas.width - 92 && x <= this.canvas.width - 12 && y >= 190 && y <= 265) {
          this.stateManager.polarity = POLARITY.BETA;
          this.audio.playInvert();
          this.stateManager.syncHUD(this.levelManager.current.id, this.levelManager.total);
          this._showFeedback("PENUMBRA BETA (-) SELECTED");
          return;
        }

        // Interactive alignment slider (x: w/2 - 110 .. w/2 + 110, y: h - 34 .. h - 14)
        const sx = this.canvas.width / 2 - 110;
        const sy = this.canvas.height - 24;
        if (x >= sx - 10 && x <= sx + 230 && y >= sy - 14 && y <= sy + 14) {
          this.draggingSlider = true;
          this.sliderValue = Math.max(0, Math.min(1, (x - sx) / 220));
          this._showFeedback(`ALIGNMENT TRIM: ${Math.round(this.sliderValue * 100)}%`);
        }
      });

      this.canvas.addEventListener("mousemove", () => {
        if (!this.draggingSlider) return;
        const sx = this.canvas.width / 2 - 110;
        this.sliderValue = Math.max(0, Math.min(1, (this.input.mouse.x - sx) / 220));
      });

      window.addEventListener("mouseup", () => {
        this.draggingSlider = false;
      });
    }

    _showFeedback(text) {
      this.controlFeedback = text;
      this.feedbackTimer = 1.4;
    }

    startNewGame(startIndex = 0) {
      this.levelManager.currentIndex = startIndex;
      this.stateManager.resetRun();
      this._startLevel();
    }

    _startLevel() {
      this.player.x = this.canvas.width / 2;
      this.player.y = this.canvas.height / 2;
      this.pulses = [];
      this.shards = [];
      this.particles.particles = [];
      this.spawnedInLevel = 0;
      this.clearedInLevel = 0;
      this.spawnTimer = 0.5;
      this.crystalPos = 0;
      this.crystalVel = 0;
      this.crystalStability = 100;
      this.energy = 100;
      this.ionsDelivered = 0;
      this.targetIons = this.levelManager.current.targetIons;
      this.fieldStrength = 100;
      this.eclipseProgress = 0;
      this.missionTime = 0;
      this.tutorialStep = 0;

      this.stateManager.setState(GAME_STATES.PLAYING);
      this.stateManager.syncHUD(this.levelManager.current.id, this.levelManager.total);
    }

    togglePause() {
      if (this.stateManager.state === GAME_STATES.PLAYING) {
        this.stateManager.setState(GAME_STATES.PAUSED);
      } else if (this.stateManager.state === GAME_STATES.PAUSED) {
        this.stateManager.setState(GAME_STATES.PLAYING);
      }
    }

    _firePulse() {
      if (this.player.fireCooldown > 0) return;
      this.player.fireCooldown = 0.16;

      const speed = 520;
      const angle = this.player.angle;
      const polarity = this.stateManager.polarity;
      this.energy = Math.max(0, this.energy - 2.5);

      this.pulses.push({
        x: this.player.x + Math.cos(angle) * (this.player.radius + 6),
        y: this.player.y + Math.sin(angle) * (this.player.radius + 6),
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        radius: 6,
        polarity
      });

      this.audio.playFire(polarity);
    }

    _spawnShard() {
      const level = this.levelManager.current;
      const edge = Math.floor(Math.random() * 4);
      let x = 0;
      let y = 0;

      if (edge === 0) {
        x = Math.random() * this.canvas.width;
        y = -20;
      } else if (edge === 1) {
        x = this.canvas.width + 20;
        y = Math.random() * this.canvas.height;
      } else if (edge === 2) {
        x = Math.random() * this.canvas.width;
        y = this.canvas.height + 20;
      } else {
        x = -20;
        y = Math.random() * this.canvas.height;
      }

      const polarity = Math.random() < level.betaChance ? POLARITY.BETA : POLARITY.ALPHA;
      this.shards.push({
        x,
        y,
        radius: 14,
        speed: level.speed * (0.9 + Math.random() * 0.25),
        polarity,
        hp: 1
      });
      this.spawnedInLevel += 1;
    }

    _update(dt) {
      this.envTime += dt;

      for (const star of this.stars) {
        star.x -= (0.4 + star.r * 0.6) * dt * 12;
        if (star.x < 0) star.x = this.canvas.width;
      }

      for (const c of this.celestials) {
        c.x += c.speed * dt;
        if (c.x > this.canvas.width + 40) c.x = -40;
        if (c.x < -40) c.x = this.canvas.width + 40;
      }

      if (this.stateManager.state !== GAME_STATES.PLAYING) return;

      const level = this.levelManager.current;

      // Player movement
      const move = this.input.getMoveVector();
      this.player.x += move.dx * this.player.speed * dt;
      this.player.y += move.dy * this.player.speed * dt;
      this.player.x = Math.max(28, Math.min(this.canvas.width - 28, this.player.x));
      this.player.y = Math.max(28, Math.min(this.canvas.height - 28, this.player.y));

      // Tilting balance beam responds to player horizontal position + interactive slider (+ Level 2/3 shadow tilt)
      const shadowTilt =
        level.id >= 5
          ? Math.sin(this.envTime * 2.4) * 0.135
          : level.id === 4
            ? Math.sin(this.envTime * 1.9) * 0.11
            : level.id === 3
              ? Math.sin(this.envTime * 1.25) * 0.085
              : level.id === 2
                ? Math.sin(this.envTime * 0.8) * 0.045
                : 0;
      const targetBeamAngle =
        ((this.player.x - this.canvas.width / 2) / (this.canvas.width / 2)) * 0.18 +
        (this.sliderValue - 0.5) * 0.25 +
        shadowTilt;
      this.beamAngle += (targetBeamAngle - this.beamAngle) * Math.min(1, dt * 6);

      if (this.feedbackTimer > 0) {
        this.feedbackTimer -= dt;
      }

      this._updateIons(dt);
      this._updateCrystal(dt);
      this._updateResources(dt);

      // Level 1 interactive tutorial progression
      if (level.id === 1) {
        if (this.tutorialStep === 0 && (Math.abs(move.dx) > 0 || Math.abs(move.dy) > 0)) {
          this.tutorialStep = 1;
        } else if (this.tutorialStep === 1 && this.focusAccuracy >= 70) {
          this.tutorialStep = 2;
        }
      }

      // Aim toward mouse
      this.player.angle = Math.atan2(
        this.input.mouse.y - this.player.y,
        this.input.mouse.x - this.player.x
      );

      if (this.player.fireCooldown > 0) {
        this.player.fireCooldown -= dt;
      }
      if (this.input.mouse.down) {
        this._firePulse();
      }

      // Spawn shards
      if (this.spawnedInLevel < level.targetShards) {
        this.spawnTimer -= dt;
        if (this.spawnTimer <= 0) {
          this._spawnShard();
          this.spawnTimer = level.spawnInterval;
        }
      }

      // Update pulses
      for (let i = this.pulses.length - 1; i >= 0; i--) {
        const p = this.pulses[i];
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        if (p.x < -20 || p.x > this.canvas.width + 20 || p.y < -20 || p.y > this.canvas.height + 20) {
          this.pulses.splice(i, 1);
        }
      }

      // Update shards & collisions
      for (let i = this.shards.length - 1; i >= 0; i--) {
        const s = this.shards[i];
        const angle = Math.atan2(this.player.y - s.y, this.player.x - s.x);
        s.x += Math.cos(angle) * s.speed * dt;
        s.y += Math.sin(angle) * s.speed * dt;

        // Check pulse hits
        let destroyed = false;
        for (let j = this.pulses.length - 1; j >= 0; j--) {
          const p = this.pulses[j];
          const dist = Math.hypot(p.x - s.x, p.y - s.y);
          if (dist < p.radius + s.radius) {
            this.pulses.splice(j, 1);
            if (p.polarity === s.polarity) {
              this.shards.splice(i, 1);
              this.clearedInLevel += 1;
              this.stateManager.score += 100 * level.id;
              this.audio.playHit();
              this.particles.emit(
                s.x,
                s.y,
                s.polarity === POLARITY.ALPHA ? "#38bdf8" : "#f43f5e",
                12
              );
              destroyed = true;
              break;
            } else {
              // Opposite polarity deflects slightly
              s.x -= Math.cos(angle) * 14;
              s.y -= Math.sin(angle) * 14;
              this.particles.emit(s.x, s.y, "#94a3b8", 4);
            }
          }
        }
        if (destroyed) continue;

        // Check core collision
        const coreDist = Math.hypot(this.player.x - s.x, this.player.y - s.y);
        if (coreDist < this.player.radius + s.radius) {
          this.shards.splice(i, 1);
          this.clearedInLevel += 1;
          this.stateManager.integrity -= 20;
          this.audio.playDamage();
          this.particles.emit(this.player.x, this.player.y, "#fb923c", 16);

          if (this.stateManager.integrity <= 0) {
            this._triggerGameOver(false);
            return;
          }
        }
      }

      this.particles.update(dt);
      this.stateManager.syncHUD(level.id, this.levelManager.total);

      // Sync extended Phase 14 HUD telemetry
      const objEl = document.getElementById("hud-objective");
      const energyBar = document.getElementById("hud-energy-bar");
      const energyVal = document.getElementById("hud-energy-val");
      const ionsEl = document.getElementById("hud-ions");
      const fieldEl = document.getElementById("hud-field");
      const eclipseEl = document.getElementById("hud-eclipse");
      const timerEl = document.getElementById("hud-timer");
      if (objEl) objEl.textContent = `DELIVER ${this.targetIons} IONS`;
      if (energyBar) energyBar.style.width = `${Math.round(this.energy)}%`;
      if (energyVal) energyVal.textContent = `${Math.round(this.energy)}%`;
      if (ionsEl) ionsEl.textContent = `${this.ionsDelivered} / ${this.targetIons}`;
      if (fieldEl) fieldEl.textContent = `${this.fieldStrength}%`;
      if (eclipseEl) eclipseEl.textContent = `${Math.round(this.eclipseProgress)}%`;
      if (timerEl) {
        const m = String(Math.floor(this.missionTime / 60)).padStart(2, "0");
        const s = String(Math.floor(this.missionTime % 60)).padStart(2, "0");
        timerEl.textContent = `${m}:${s}`;
      }

      const uStrength = document.getElementById("umbra-strength");
      const pStrength = document.getElementById("penumbra-strength");
      const uSlider = document.getElementById("umbra-slider");
      const pSlider = document.getElementById("penumbra-slider");
      if (uStrength) uStrength.textContent = `FIELD: ${Math.round(this.umbraField * 100)}%`;
      if (pStrength) pStrength.textContent = `FIELD: ${Math.round(this.penumbraField * 100)}%`;
      if (uSlider && document.activeElement !== uSlider) uSlider.value = Math.round(this.umbraField * 100);
      if (pSlider && document.activeElement !== pSlider) pSlider.value = Math.round(this.penumbraField * 100);

      // Check level completion (shards cleared OR Level 1-5 ion delivery objective)
      const ionObjectiveDone = level.id <= 5 && this.ionsDelivered >= this.targetIons;
      if (ionObjectiveDone || (this.clearedInLevel >= level.targetShards && this.shards.length === 0)) {
        this.audio.playLevelClear();
        const stabilityBonus = Math.round(this.crystalStability * 3);
        const energyBonus = Math.round(this.energy * 2);
        const timeBonus = Math.max(0, Math.round((60 - this.missionTime) * 5));
        this.stateManager.score += stabilityBonus + energyBonus + timeBonus;

        const earnedStars = this.crystalStability >= 80 ? 3 : this.crystalStability >= 50 ? 2 : 1;
        this.progress.stars[level.id] = Math.max(this.progress.stars[level.id] || 0, earnedStars);
        this.progress.completed[level.id] = true;
        this.progress.highScores[level.id] = Math.max(
          this.progress.highScores[level.id] || 0,
          this.stateManager.score
        );
        if (level.id >= this.progress.unlocked && level.id < this.levelManager.total) {
          this.progress.unlocked = level.id + 1;
        }
        this._saveProgress();
        this._renderLevelGrid(() => {
          document.getElementById("overlay-levels").classList.remove("active");
        });

        if (this.levelManager.hasNext()) {
          const starStr = "★".repeat(earnedStars) + "☆".repeat(3 - earnedStars);
          document.getElementById("level-complete-title").textContent = `SECTOR 0${level.id} COMPLETE ${starStr}`;
          document.getElementById("level-complete-stats").textContent =
            `${level.name} — Score: ${this.stateManager.score} (Stability +${stabilityBonus}, Energy +${energyBonus}, Time +${timeBonus})`;
          this.stateManager.setState(GAME_STATES.LEVEL_COMPLETE);
        } else {
          this._triggerGameOver(true);
        }
      }
    }

    _triggerGameOver(victory) {
      const eyebrow = document.getElementById("gameover-eyebrow");
      const title = document.getElementById("gameover-title");
      const stats = document.getElementById("gameover-stats");

      if (victory) {
        this.audio.playVictory();
        eyebrow.textContent = "ALL SECTORS STABILIZED";
        title.textContent = "QUADRUPOLE VICTORY";
      } else {
        this.audio.playGameOver();
        eyebrow.textContent = "CORE BREACH";
        title.textContent = "ECLIPSE COLLAPSE";
      }
      stats.textContent = `Final Score: ${this.stateManager.score}`;
      this.stateManager.setState(victory ? GAME_STATES.VICTORY : GAME_STATES.GAME_OVER);
    }

    _updateResources(dt) {
      this.missionTime += dt;
      this.eclipseProgress = Math.min(100, (this.missionTime / 60) * 100);

      const adjusting =
        this.input.keys.has("KeyA") ||
        this.input.keys.has("KeyD") ||
        this.input.keys.has("KeyW") ||
        this.input.keys.has("KeyS");

      if (adjusting && this.energy > 0) {
        this.energy = Math.max(0, this.energy - dt * 11);
      } else {
        // Limited energy recovery in Level 2+, temporary shortages in Level 4+
        const shortage = this.levelManager.current.id >= 4 && Math.sin(this.envTime * 0.55) > 0.82;
        const recoveryRate = shortage ? -4 : this.levelManager.current.id >= 2 ? 5 : 8;
        this.energy = Math.max(0, Math.min(100, this.energy + dt * recoveryRate));
      }

      if (this.levelManager.current.id >= 4 && this.missionTime >= 90) {
        this._triggerGameOver(false);
        document.getElementById("gameover-eyebrow").textContent = "MISSION TIMER EXPIRED";
        document.getElementById("gameover-title").textContent = "ECLIPSE COLLAPSE";
      }

      this.fieldStrength = Math.round(
        Math.max(15, this.energy * 0.65 + this.focusAccuracy * 0.35)
      );
    }

    _updateCrystal(dt) {
      // Smooth incline physics: crystal slides along the tilting beam
      const gravityAccel = Math.sin(this.beamAngle) * 340;
      this.crystalVel = (this.crystalVel + gravityAccel * dt) * Math.pow(0.92, dt * 60);
      this.crystalPos += this.crystalVel * dt;

      const dist = Math.abs(this.crystalPos);
      if (dist <= 32) {
        // Near center: restore stability gradually
        this.crystalStability = Math.min(100, this.crystalStability + dt * 10);
      } else if (dist > 70) {
        // Unstable zone: reduce stability
        this.crystalStability = Math.max(0, this.crystalStability - dt * (12 + (dist - 70) * 0.2));
      }

      // Failure condition: crystal falls off beam or shatters
      if (dist > 148 || this.crystalStability <= 0) {
        this.audio.playDamage();
        if (this.particlesEnabled) {
          this.particles.emit(this.canvas.width / 2, this.canvas.height - 54, "#f43f5e", 24);
        }
        this._triggerGameOver(false);
        document.getElementById("gameover-eyebrow").textContent = "PAYLOAD LOST";
        document.getElementById("gameover-title").textContent = "CRYSTAL SHATTERED";
      }
    }

    _updateIons(dt) {
      // Adjust Umbra (A/D) and Penumbra (W/S) quadrupole fields
      if (this.input.keys.has("KeyA")) this.umbraField = Math.max(0, this.umbraField - dt * 0.6);
      if (this.input.keys.has("KeyD")) this.umbraField = Math.min(1, this.umbraField + dt * 0.6);
      if (this.input.keys.has("KeyW")) this.penumbraField = Math.min(1, this.penumbraField + dt * 0.6);
      if (this.input.keys.has("KeyS")) this.penumbraField = Math.max(0, this.penumbraField - dt * 0.6);

      // Compute target alignment & focus accuracy (0..100%)
      const target = 0.5 + Math.sin(this.envTime * 0.35) * 0.18;
      const combined = (this.umbraField + this.penumbraField + this.sliderValue) / 3;
      const error = Math.abs(combined - target);
      const rawAccuracy = Math.max(0, Math.min(100, 100 - error * 220));
      this.focusAccuracy += (rawAccuracy - this.focusAccuracy) * Math.min(1, dt * 5);

      // Spawn ions into the winding transportation tube
      this.ionSpawnTimer -= dt;
      if (this.ionSpawnTimer <= 0 && this.ions.length < 18) {
        this.ionSpawnTimer = 0.28;
        const lvl = this.levelManager.current.id;
        const stream = lvl >= 5 ? Math.floor(Math.random() * 3) : lvl >= 3 && Math.random() < 0.5 ? 1 : 0;
        this.ions.push({
          t: 0,
          speed: 0.22 + lvl * 0.03,
          phase: Math.random() * Math.PI * 2,
          stream
        });
      }

      const w = this.canvas.width;
      for (let i = this.ions.length - 1; i >= 0; i--) {
        const ion = this.ions[i];
        ion.t += ion.speed * dt;
        if (ion.t >= 1) {
          this.ions.splice(i, 1);
          if (this.focusAccuracy >= 70) {
            this.ionsDelivered += 1;
            this.energy = Math.min(100, this.energy + 4);
            const efficiencyBonus = this.energy >= 60 ? 25 : 15;
            this.stateManager.score += efficiencyBonus;
            if (this.particlesEnabled) {
              this.particles.emit(w / 2, 462, "#22d3ee", 4);
            }
          } else if (this.particlesEnabled) {
            this.particles.emit(w - 92, 258, "#f43f5e", 4);
          }
        }
      }
    }

    _getTubePoint(t, w) {
      // Piecewise cubic bezier matching the winding ion transportation tube
      if (t < 0.5) {
        const u = t * 2;
        const m = 1 - u;
        const x = m * m * m * 92 + 3 * m * m * u * 260 + 3 * m * u * u * 340 + u * u * u * (w / 2);
        const y = m * m * m * 258 + 3 * m * m * u * 170 + 3 * m * u * u * 420 + u * u * u * 465;
        return { x, y };
      }
      const u = (t - 0.5) * 2;
      const m = 1 - u;
      const x = m * m * m * (w / 2) + 3 * m * m * u * 620 + 3 * m * u * u * 700 + u * u * u * (w - 92);
      const y = m * m * m * 465 + 3 * m * m * u * 420 + 3 * m * u * u * 170 + u * u * u * 258;
      return { x, y };
    }

    _renderIonsAndFocus(ctx, w, h) {
      const aligned = this.focusAccuracy >= 70;
      const fieldColor = aligned ? "rgba(34, 211, 238, 0.22)" : "rgba(244, 63, 94, 0.22)";

      // 6. Rotating Energy field around central crystal target
      ctx.save();
      ctx.translate(w / 2, 462);
      ctx.rotate(this.envTime * (this.levelManager.current.id >= 3 ? 1.5 : 0.4));
      ctx.strokeStyle = aligned ? "#22d3ee" : "#f43f5e";
      ctx.fillStyle = fieldColor;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, 34 + Math.sin(this.envTime * 4) * 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      if (this.levelManager.current.id >= 3) {
        for (let i = 0; i < 4; i++) {
          const a = (i * Math.PI) / 2;
          ctx.fillStyle = "#facc15";
          ctx.beginPath();
          ctx.arc(Math.cos(a) * 36, Math.sin(a) * 36, 3, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();

      // 3. Ion particles moving through the winding tube (up to 3 streams in Level 5)
      const scatter = ((100 - this.focusAccuracy) / 100) * 26;
      for (const ion of this.ions) {
        const pt = this._getTubePoint(ion.stream === 1 ? 1 - ion.t : ion.t, w);
        const offsetY = Math.sin(this.envTime * 8 + ion.phase) * scatter + (ion.stream === 2 ? -10 : 0);
        ctx.fillStyle =
          ion.stream === 2 ? "#a855f7" : ion.stream === 1 ? "#facc15" : aligned ? "#38bdf8" : "#fb7185";
        ctx.beginPath();
        ctx.arc(pt.x, pt.y + offsetY, 3.6, 0, Math.PI * 2);
        ctx.fill();
      }

      // 7. Focus Accuracy Indicator (top-right of canvas)
      const fx = w - 185;
      const fy = 18;
      ctx.fillStyle = "rgba(10, 14, 28, 0.8)";
      ctx.strokeStyle = aligned ? "rgba(34, 211, 238, 0.5)" : "rgba(244, 63, 94, 0.6)";
      ctx.lineWidth = 1.5;
      ctx.fillRect(fx, fy, 168, 34);
      ctx.strokeRect(fx, fy, 168, 34);

      ctx.fillStyle = "#94a3b8";
      ctx.font = "bold 9px Segoe UI, sans-serif";
      ctx.textAlign = "left";
      ctx.fillText(`FOCUS ACCURACY: ${Math.round(this.focusAccuracy)}%`, fx + 8, fy + 13);

      ctx.fillStyle = "rgba(255, 255, 255, 0.1)";
      ctx.fillRect(fx + 8, fy + 19, 152, 7);
      ctx.fillStyle = aligned ? "#22d3ee" : this.focusAccuracy >= 45 ? "#facc15" : "#f43f5e";
      ctx.fillRect(fx + 8, fy + 19, (152 * this.focusAccuracy) / 100, 7);

      // Resource Telemetry Panel (top-right, below Focus Accuracy)
      const rx = w - 185;
      const ry = 58;
      ctx.fillStyle = "rgba(10, 14, 28, 0.8)";
      ctx.strokeStyle = this.energy < 25 ? "#f43f5e" : "rgba(168, 85, 247, 0.45)";
      ctx.lineWidth = 1.2;
      ctx.fillRect(rx, ry, 168, 66);
      ctx.strokeRect(rx, ry, 168, 66);

      const mins = String(Math.floor(this.missionTime / 60)).padStart(2, "0");
      const secs = String(Math.floor(this.missionTime % 60)).padStart(2, "0");
      ctx.fillStyle = "#e2e8f0";
      ctx.font = "bold 9px Segoe UI, sans-serif";
      ctx.fillText(`ENERGY: ${Math.round(this.energy)}%   |   TIME: ${mins}:${secs}`, rx + 8, ry + 14);
      ctx.fillStyle = "rgba(255, 255, 255, 0.1)";
      ctx.fillRect(rx + 8, ry + 19, 152, 5);
      ctx.fillStyle = this.energy < 25 ? "#f43f5e" : "#facc15";
      ctx.fillRect(rx + 8, ry + 19, (152 * this.energy) / 100, 5);

      ctx.fillStyle = "#94a3b8";
      ctx.fillText(`IONS: ${this.ionsDelivered}/${this.targetIons}   |   FIELD: ${this.fieldStrength}%`, rx + 8, ry + 38);
      ctx.fillText(`ECLIPSE: ${Math.round(this.eclipseProgress)}%`, rx + 8, ry + 54);
      ctx.fillStyle = "rgba(255, 255, 255, 0.1)";
      ctx.fillRect(rx + 74, ry + 48, 86, 5);
      ctx.fillStyle = "#a855f7";
      ctx.fillRect(rx + 74, ry + 48, (86 * this.eclipseProgress) / 100, 5);

      if (this.energy < 25 && Math.floor(this.envTime * 5) % 2 === 0) {
        ctx.fillStyle = "#f43f5e";
        ctx.font = "bold 11px Segoe UI, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("⚠ LOW ENERGY: RELEASE ADJUSTMENTS TO RECHARGE", w / 2, 44);
      }

      // Level 1 Interactive Tutorial Banner
      if (this.levelManager.current.id === 1 && this.stateManager.state === GAME_STATES.PLAYING) {
        const steps = [
          "STEP 1/3: Use WASD or Arrow Keys to move & keep the crystal centered.",
          "STEP 2/3: Drag the bottom slider or press A/D & W/S until Focus Accuracy >= 70%.",
          `STEP 3/3: Keep aligned! Deliver ${this.targetIons} ions (${this.ionsDelivered}/${this.targetIons}) to complete First Light.`
        ];
        const msg = steps[Math.min(2, this.tutorialStep)];
        ctx.fillStyle = "rgba(15, 23, 42, 0.85)";
        ctx.strokeStyle = "#38bdf8";
        ctx.lineWidth = 1.2;
        ctx.fillRect(w / 2 - 250, 148, 500, 28);
        ctx.strokeRect(w / 2 - 250, 148, 500, 28);
        ctx.fillStyle = "#e0f2fe";
        ctx.font = "bold 11px Segoe UI, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText(msg, w / 2, 166);
      }
    }

    _renderEnvironment(ctx, w, h) {
      // 1. Space background + twinkling stars
      const bg = ctx.createLinearGradient(0, 0, 0, h);
      bg.addColorStop(0, "#040610");
      bg.addColorStop(0.55, "#090f24");
      bg.addColorStop(1, "#120a24");
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      for (const star of this.stars) {
        const twinkle = 0.4 + 0.6 * (0.5 + 0.5 * Math.sin(this.envTime * 2 + star.x));
        ctx.fillStyle = `rgba(226, 232, 240, ${star.alpha * twinkle})`;
        ctx.beginPath();
        ctx.arc(star.x, star.y, star.r, 0, Math.PI * 2);
        ctx.fill();
      }

      // Moving celestial objects
      for (const star of this.stars) {
        star.x -= (0.4 + star.r * 0.6) * dt * 12;
        if (star.x < 0) star.x = this.canvas.width;
      }

      for (const c of this.celestials) {
        const cg = ctx.createRadialGradient(c.x - c.r * 0.3, c.y - c.r * 0.3, 2, c.x, c.y, c.r);
        cg.addColorStop(0, "#ffffff");
        cg.addColorStop(0.45, c.color);
        cg.addColorStop(1, "#0f172a");
        ctx.fillStyle = cg;
        ctx.beginPath();
        ctx.arc(c.x, c.y, c.r, 0, Math.PI * 2);
        ctx.fill();
        if (c.ring) {
          ctx.save();
          ctx.translate(c.x, c.y);
          ctx.rotate(-0.25);
          ctx.strokeStyle = "rgba(250, 204, 21, 0.45)";
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.ellipse(0, 0, c.r * 1.7, c.r * 0.4, 0, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }
      }

      // 2. Solar eclipse system (upper center — massive golden corona in Level 5)
      const ex = w / 2;
      const ey = 92;
      const coronaRadius = this.levelManager.current.id === 5 ? 96 : 68;
      const corona = ctx.createRadialGradient(ex, ey, 22, ex, ey, coronaRadius);
      corona.addColorStop(0, "rgba(250, 204, 21, 0.95)");
      corona.addColorStop(0.45, "rgba(249, 115, 22, 0.4)");
      corona.addColorStop(1, "rgba(168, 85, 247, 0)");
      ctx.fillStyle = corona;
      ctx.beginPath();
      ctx.arc(ex, ey, coronaRadius, 0, Math.PI * 2);
      ctx.fill();

      // Darkening observatory & moving solar penumbra in Level 2+ (crimson-purple in Level 4+)
      if (this.levelManager.current.id >= 2) {
        ctx.fillStyle = this.levelManager.current.id >= 4 ? "rgba(28, 6, 24, 0.34)" : "rgba(4, 3, 14, 0.28)";
        ctx.fillRect(0, 0, w, h);

        const speedMult = this.levelManager.current.id >= 4 ? 1.4 : 0.65;
        const penX = w / 2 + Math.sin(this.envTime * speedMult) * 160;
        const penGrad = ctx.createRadialGradient(penX, 110, 20, penX, 110, 190);
        penGrad.addColorStop(0, this.levelManager.current.id >= 4 ? "rgba(244, 63, 94, 0.24)" : "rgba(168, 85, 247, 0.22)");
        penGrad.addColorStop(1, "rgba(4, 3, 14, 0)");
        ctx.fillStyle = penGrad;
        ctx.beginPath();
        ctx.arc(penX, 110, 190, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = "#050711";
      ctx.beginPath();
      ctx.arc(ex + Math.sin(this.envTime * 0.35) * 4, ey, 26, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "rgba(250, 204, 21, 0.85)";
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // 3. Futuristic observatory dome
      ctx.strokeStyle = "rgba(34, 211, 238, 0.22)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(w / 2, h + 40, w * 0.48, Math.PI * 1.08, Math.PI * 1.92);
      ctx.stroke();

      ctx.strokeStyle = "rgba(168, 85, 247, 0.16)";
      ctx.lineWidth = 1;
      for (let i = -2; i <= 2; i++) {
        ctx.beginPath();
        ctx.moveTo(w / 2 + i * 160, h);
        ctx.quadraticCurveTo(w / 2 + i * 90, 80, w / 2, 18);
        ctx.stroke();
      }

      // 4. Observatory balconies (left & right)
      ctx.fillStyle = "rgba(15, 23, 42, 0.85)";
      ctx.strokeStyle = "rgba(59, 130, 246, 0.45)";
      ctx.lineWidth = 1.5;
      // Left balcony
      ctx.fillRect(0, 250, 92, 16);
      ctx.strokeRect(0, 250, 92, 16);
      // Right balcony
      ctx.fillRect(w - 92, 250, 92, 16);
      ctx.strokeRect(w - 92, 250, 92, 16);

      // 5. Winding ion transportation tube
      ctx.save();
      ctx.strokeStyle = "rgba(34, 211, 238, 0.28)";
      ctx.lineWidth = 14;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(92, 258);
      ctx.bezierCurveTo(260, 170, 340, 420, w / 2, 465);
      ctx.bezierCurveTo(620, 420, 700, 170, w - 92, 258);
      ctx.stroke();

      ctx.strokeStyle = "rgba(168, 85, 247, 0.55)";
      ctx.lineWidth = 3;
      ctx.setLineDash([12, 16]);
      ctx.lineDashOffset = -this.envTime * 48;
      ctx.stroke();
      ctx.restore();

      // 6 & 7. Tilting balance beam, Centre balance indicator & Fragile glowing crystal
      ctx.save();
      ctx.translate(w / 2, h - 54);
      // Fulcrum
      ctx.fillStyle = "rgba(168, 85, 247, 0.7)";
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(-14, 22);
      ctx.lineTo(14, 22);
      ctx.closePath();
      ctx.fill();

      ctx.rotate(this.beamAngle);
      // Centre balance zone indicator
      ctx.fillStyle = "rgba(52, 211, 153, 0.22)";
      ctx.fillRect(-32, -8, 64, 16);
      ctx.strokeStyle = "#34d399";
      ctx.lineWidth = 1;
      ctx.strokeRect(-32, -8, 64, 16);

      ctx.strokeStyle = "#22d3ee";
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(-150, 0);
      ctx.lineTo(150, 0);
      ctx.stroke();
      ctx.fillStyle = "#facc15";
      ctx.beginPath();
      ctx.arc(-150, 0, 6, 0, Math.PI * 2);
      ctx.arc(150, 0, 6, 0, Math.PI * 2);
      ctx.fill();

      // Energy beam effect between crystal and core when aligned
      if (this.focusAccuracy >= 70 && this.stateManager.state === GAME_STATES.PLAYING) {
        ctx.save();
        ctx.strokeStyle = "rgba(34, 211, 238, 0.22)";
        ctx.lineWidth = 2 + Math.sin(this.envTime * 8) * 1;
        ctx.beginPath();
        ctx.moveTo(w / 2 + this.crystalPos, h - 70);
        ctx.lineTo(this.player.x, this.player.y);
        ctx.stroke();
        ctx.restore();
      }

      // Fragile glowing crystal riding on the beam + Crystal glow
      const unstable = Math.abs(this.crystalPos) > 70 || this.crystalStability < 40;
      ctx.save();
      ctx.translate(this.crystalPos, -16);
      const cGlow = ctx.createRadialGradient(0, 0, 2, 0, 0, 24);
      cGlow.addColorStop(0, unstable ? "rgba(244, 63, 94, 0.55)" : "rgba(34, 211, 238, 0.55)");
      cGlow.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = cGlow;
      ctx.beginPath();
      ctx.arc(0, 0, 24, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = unstable ? "rgba(244, 63, 94, 0.9)" : "rgba(34, 211, 238, 0.9)";
      ctx.strokeStyle = unstable ? "#facc15" : "#ffffff";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(0, -14);
      ctx.lineTo(10, 0);
      ctx.lineTo(0, 14);
      ctx.lineTo(-10, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      ctx.restore();

      // Stability percentage, Beam angle indicator & Balance warning
      const deg = ((this.beamAngle * 180) / Math.PI).toFixed(1);
      ctx.fillStyle = "rgba(10, 14, 28, 0.8)";
      ctx.strokeStyle = this.crystalStability < 40 ? "#f43f5e" : "rgba(52, 211, 153, 0.5)";
      ctx.lineWidth = 1.5;
      ctx.fillRect(18, 18, 178, 34);
      ctx.strokeRect(18, 18, 178, 34);

      ctx.fillStyle = "#94a3b8";
      ctx.font = "bold 9px Segoe UI, sans-serif";
      ctx.textAlign = "left";
      ctx.fillText(`STABILITY: ${Math.round(this.crystalStability)}%  |  ANGLE: ${deg}°`, 26, 31);
      ctx.fillStyle = "rgba(255, 255, 255, 0.1)";
      ctx.fillRect(26, 37, 162, 7);
      ctx.fillStyle = this.crystalStability >= 60 ? "#34d399" : this.crystalStability >= 35 ? "#facc15" : "#f43f5e";
      ctx.fillRect(26, 37, (162 * this.crystalStability) / 100, 7);

      if (Math.abs(this.crystalPos) > 70 || this.crystalStability < 40) {
        if (Math.floor(this.envTime * 6) % 2 === 0) {
          ctx.fillStyle = "#f43f5e";
          ctx.font = "bold 12px Segoe UI, sans-serif";
          ctx.textAlign = "center";
          ctx.fillText("⚠ BALANCE WARNING: STABILIZE CRYSTAL", w / 2, h - 98);
        }
      }

      // 8. Umbra quadrupole controller (left) & 9. Penumbra quadrupole controller (right)
      this._renderQuadrupoleController(
        ctx,
        52,
        226,
        "UMBRA",
        "#a855f7",
        this.stateManager.polarity === POLARITY.ALPHA
      );
      this._renderQuadrupoleController(
        ctx,
        w - 52,
        226,
        "PENUMBRA",
        "#facc15",
        this.stateManager.polarity === POLARITY.BETA
      );

      // 9. Energy generators (left & right glowing coils)
      [52, w - 52].forEach((gx, idx) => {
        ctx.save();
        ctx.fillStyle = "rgba(15, 23, 42, 0.9)";
        ctx.strokeStyle = idx === 0 ? "#a855f7" : "#facc15";
        ctx.lineWidth = 2;
        ctx.fillRect(gx - 18, 282, 36, 42);
        ctx.strokeRect(gx - 18, 282, 36, 42);
        ctx.fillStyle = idx === 0 ? "rgba(168, 85, 247, 0.65)" : "rgba(250, 204, 21, 0.65)";
        ctx.fillRect(gx - 10, 290, 20, 26);
        ctx.restore();
      });

      // 10. Ion destination target (central collector ring)
      ctx.save();
      ctx.strokeStyle = "#34d399";
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.arc(w / 2, 462, 22, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      // Ambient energy particles
      for (let i = 0; i < 14; i++) {
        const px = ((i * 73 + this.envTime * 22) % (w - 40)) + 20;
        const py = h - ((i * 47 + this.envTime * 35) % (h - 40)) - 20;
        ctx.fillStyle = i % 2 === 0 ? "rgba(34, 211, 238, 0.35)" : "rgba(250, 204, 21, 0.3)";
        ctx.beginPath();
        ctx.arc(px, py, 1.8, 0, Math.PI * 2);
        ctx.fill();
      }

      this._renderIonsAndFocus(ctx, w, h);
    }

    _renderQuadrupoleController(ctx, x, y, label, color, active) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(this.envTime * (active ? 1.4 : 0.5));
      ctx.strokeStyle = color;
      ctx.lineWidth = active ? 2.5 : 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, 16, 0, Math.PI * 2);
      ctx.stroke();
      for (let i = 0; i < 4; i++) {
        const a = (i * Math.PI) / 2;
        ctx.fillStyle = active ? "#ffffff" : color;
        ctx.beginPath();
        ctx.arc(Math.cos(a) * 16, Math.sin(a) * 16, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      ctx.fillStyle = color;
      ctx.font = "bold 9px Segoe UI, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(label, x, y + 28);
    }

    _render() {
      const ctx = this.ctx;
      const w = this.canvas.width;
      const h = this.canvas.height;

      this._renderEnvironment(ctx, w, h);

      // Pulses
      for (const p of this.pulses) {
        ctx.fillStyle = p.polarity === POLARITY.ALPHA ? "#38bdf8" : "#f43f5e";
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
        ctx.fill();
      }

      // Shards
      for (const s of this.shards) {
        const color = s.polarity === POLARITY.ALPHA ? "#38bdf8" : "#f43f5e";
        ctx.save();
        ctx.translate(s.x, s.y);
        ctx.strokeStyle = color;
        ctx.fillStyle = s.polarity === POLARITY.ALPHA ? "rgba(56, 189, 248, 0.2)" : "rgba(244, 63, 94, 0.2)";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(0, -s.radius);
        ctx.lineTo(s.radius, 0);
        ctx.lineTo(0, s.radius);
        ctx.lineTo(-s.radius, 0);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }

      // Player Quadrupole Core
      const coreColor = this.stateManager.polarity === POLARITY.ALPHA ? "#38bdf8" : "#f43f5e";
      ctx.save();
      ctx.translate(this.player.x, this.player.y);
      ctx.rotate(this.player.angle);

      // 4-pole quadrupole nodes
      for (let i = 0; i < 4; i++) {
        const a = (i * Math.PI) / 2;
        ctx.fillStyle = i === 0 ? "#ffffff" : coreColor;
        ctx.beginPath();
        ctx.arc(Math.cos(a) * 24, Math.sin(a) * 24, 4, 0, Math.PI * 2);
        ctx.fill();
      }

      // Core body
      ctx.strokeStyle = coreColor;
      ctx.fillStyle = "rgba(15, 23, 42, 0.9)";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, this.player.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Aim barrel
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(8, 0);
      ctx.lineTo(this.player.radius + 8, 0);
      ctx.stroke();

      ctx.restore();

      this.particles.render(ctx);

      // Interactive Alignment Slider (bottom center)
      const sx = w / 2 - 110;
      const sy = h - 24;
      ctx.fillStyle = "rgba(15, 23, 42, 0.85)";
      ctx.strokeStyle = "rgba(34, 211, 238, 0.45)";
      ctx.lineWidth = 1.5;
      ctx.fillRect(sx, sy - 4, 220, 8);
      ctx.strokeRect(sx, sy - 4, 220, 8);

      const thumbX = sx + this.sliderValue * 220;
      ctx.fillStyle = "#facc15";
      ctx.beginPath();
      ctx.arc(thumbX, sy, 8, 0, Math.PI * 2);
      ctx.fill();

      // Beginner-friendly Control Instructions bar
      ctx.fillStyle = "rgba(148, 163, 184, 0.8)";
      ctx.font = "11px Segoe UI, sans-serif";
      ctx.textAlign = "left";
      ctx.fillText("WASD/Arrows: Move & Balance  |  Space/Click: Pulse  |  E/Shift/Right-Click: Polarity  |  P: Pause  |  R: Restart", 14, h - 8);

      // Visual feedback toast
      if (this.feedbackTimer > 0 && this.controlFeedback) {
        ctx.save();
        ctx.globalAlpha = Math.min(1, this.feedbackTimer);
        ctx.fillStyle = "#facc15";
        ctx.font = "bold 12px Segoe UI, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText(this.controlFeedback, w / 2, 26);
        ctx.restore();
      }
    }

    _loop(timestamp) {
      const dt = Math.min(0.05, (timestamp - this.lastTime) / 1000 || 0);
      this.lastTime = timestamp;

      if (this.stateManager.state === GAME_STATES.MENU) {
        this.menuBg.render(dt);
      }

      this._update(dt);
      this._render();

      requestAnimationFrame((t) => this._loop(t));
    }
  }

  window.addEventListener("DOMContentLoaded", () => {
    new GameEngine();
  });
})();
