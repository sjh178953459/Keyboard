/* ============================================================
   KINETIC K-01 — interactions
   ============================================================ */
(() => {
  "use strict";

  const $ = (selector, scope = document) => scope.querySelector(selector);
  const $$ = (selector, scope = document) => [...scope.querySelectorAll(selector)];
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const clamp = (value, min, max) => Math.min(Math.max(value, min), max);
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const finePointer = window.matchMedia("(pointer: fine)").matches;

  const body = document.body;
  const loader = $("#loader");
  const loaderCount = $("#loaderCount");
  const loaderBar = $("#loaderBar");
  const nav = $("#nav");
  const scrollFill = $("#scrollFill");
  const scrollPercent = $("#scrollPercent");
  const veil = $("#pageVeil");
  const veilWord = $("#veilWord");
  const menuOverlay = $("#menuOverlay");
  const menuBtn = $("#menuBtn");
  const menuClose = $("#menuClose");
  const soundToggle = $("#soundToggle");
  const toast = $("#toast");

  const state = {
    sound: true,
    switchType: "linear",
    colorway: "bone",
    menuOpen: false,
    transitioning: false,
  };

  /* ==========================================================
     SOUND ENGINE
     ========================================================== */
  class SoundEngine {
    constructor() {
      this.ctx = null;
      this.master = null;
      this.bus = null;
      this.noiseBuffer = null;
      this.enabled = true;
      this.profiles = {
        linear: {
          noiseFreq: 1250,
          noiseQ: 0.78,
          noiseGain: 0.2,
          noiseDecay: 0.07,
          tickFreq: 3100,
          tickGain: 0.035,
          bodyFreq: 148,
          bodyGain: 0.22,
          bodyDecay: 0.17,
          midFreq: 430,
          midGain: 0.06,
          releaseGain: 0.032,
          reverb: 0.14,
        },
        tactile: {
          noiseFreq: 1850,
          noiseQ: 1.15,
          noiseGain: 0.24,
          noiseDecay: 0.052,
          tickFreq: 3900,
          tickGain: 0.075,
          bodyFreq: 166,
          bodyGain: 0.19,
          bodyDecay: 0.145,
          midFreq: 620,
          midGain: 0.1,
          releaseGain: 0.04,
          reverb: 0.16,
        },
        clicky: {
          noiseFreq: 3450,
          noiseQ: 1.8,
          noiseGain: 0.31,
          noiseDecay: 0.032,
          tickFreq: 5400,
          tickGain: 0.16,
          bodyFreq: 186,
          bodyGain: 0.14,
          bodyDecay: 0.115,
          midFreq: 1180,
          midGain: 0.11,
          releaseGain: 0.048,
          reverb: 0.18,
        },
      };
    }

    ensure() {
      if (this.ctx) {
        if (this.ctx.state === "suspended") this.ctx.resume();
        return;
      }
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) return;

      this.ctx = new AudioContext();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.58;

      const compressor = this.ctx.createDynamicsCompressor();
      compressor.threshold.value = -20;
      compressor.knee.value = 22;
      compressor.ratio.value = 4;
      compressor.attack.value = 0.002;
      compressor.release.value = 0.2;
      this.master.connect(compressor).connect(this.ctx.destination);

      this.bus = this.ctx.createGain();
      this.bus.gain.value = 0.9;

      const dry = this.ctx.createGain();
      dry.gain.value = 0.95;
      this.bus.connect(dry).connect(this.master);

      // A tiny algorithmic room makes the key sound less like a dry beep.
      const reverb = this.ctx.createConvolver();
      reverb.buffer = this.createImpulse();
      const wet = this.ctx.createGain();
      wet.gain.value = 0.11;
      const reverbTone = this.ctx.createBiquadFilter();
      reverbTone.type = "lowpass";
      reverbTone.frequency.value = 3800;
      this.bus.connect(wet).connect(reverb).connect(reverbTone).connect(this.master);

      this.noiseBuffer = this.createNoise(0.22);
    }

    createNoise(seconds) {
      const ctx = this.ctx;
      const length = Math.floor(ctx.sampleRate * seconds);
      const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i += 1) {
        data[i] = Math.random() * 2 - 1;
      }
      return buffer;
    }

    createImpulse() {
      const ctx = this.ctx;
      const duration = 0.34;
      const length = Math.floor(ctx.sampleRate * duration);
      const buffer = ctx.createBuffer(2, length, ctx.sampleRate);

      for (let channel = 0; channel < 2; channel += 1) {
        const data = buffer.getChannelData(channel);
        for (let i = 0; i < length; i += 1) {
          const progress = i / length;
          const falloff = Math.pow(1 - progress, 3.6);
          const early = i % Math.floor(ctx.sampleRate * 0.014) < 2 ? 1.8 : 1;
          data[i] = (Math.random() * 2 - 1) * falloff * early;
        }
      }
      return buffer;
    }

    envelope(param, time, attack, peak, decay) {
      param.cancelScheduledValues(time);
      param.setValueAtTime(0.0001, time);
      param.linearRampToValueAtTime(Math.max(0.0002, peak), time + attack);
      param.exponentialRampToValueAtTime(0.0001, time + attack + decay);
    }

    noiseBurst(destination, time, settings) {
      const ctx = this.ctx;
      const source = ctx.createBufferSource();
      source.buffer = this.noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = settings.type || "bandpass";
      filter.frequency.setValueAtTime(settings.frequency, time);
      if (settings.q) filter.Q.value = settings.q;
      const gain = ctx.createGain();
      this.envelope(gain.gain, time, settings.attack || 0.0015, settings.gain, settings.decay);
      source.connect(filter).connect(gain).connect(destination);
      source.start(time, Math.random() * 0.04);
      source.stop(time + (settings.attack || 0.0015) + settings.decay + 0.02);
    }

    play(type = "linear", options = 1) {
      if (!this.enabled) return;
      this.ensure();
      if (!this.ctx || !this.bus) return;

      const ctx = this.ctx;
      const opts = typeof options === "number" ? { pitch: options } : (options || {});
      const profile = this.profiles[type] || this.profiles.linear;
      const keyWidth = clamp(Number(opts.width) || 1, 1, 6);
      const wide = keyWidth >= 1.75;
      const pitch = clamp(Number(opts.pitch) || 1, 0.55, 1.55);
      const pan = clamp(Number(opts.pan) || 0, -0.75, 0.75);
      const t = ctx.currentTime + 0.002;
      const variation = 0.965 + Math.random() * 0.07;
      const bodyPitch = profile.bodyFreq * pitch * variation * (wide ? 0.85 : 1);

      let destination = this.bus;
      if (typeof ctx.createStereoPanner === "function") {
        const panner = ctx.createStereoPanner();
        panner.pan.value = pan;
        panner.connect(this.bus);
        destination = panner;
      }

      // 1. Broad filtered noise transient — the physical impact.
      this.noiseBurst(destination, t, {
        frequency: profile.noiseFreq * (0.94 + Math.random() * 0.12) * (wide ? 0.82 : 1),
        q: profile.noiseQ,
        gain: profile.noiseGain * (wide ? 0.84 : 1) * variation,
        decay: profile.noiseDecay * (0.9 + Math.random() * 0.2),
      });

      // 2. High-frequency tick — the sharp edge of the press.
      this.noiseBurst(destination, t + 0.001, {
        type: "highpass",
        frequency: profile.tickFreq * (0.93 + Math.random() * 0.14),
        gain: profile.tickGain * variation,
        attack: 0.0006,
        decay: 0.014,
      });

      // 3. Low case/plate resonance — the "thock".
      const body = ctx.createOscillator();
      body.type = "sine";
      body.frequency.setValueAtTime(bodyPitch * 1.34, t);
      body.frequency.exponentialRampToValueAtTime(bodyPitch * 0.67, t + 0.095);
      const bodyGain = ctx.createGain();
      this.envelope(bodyGain.gain, t, 0.002, profile.bodyGain * variation, profile.bodyDecay);
      body.connect(bodyGain).connect(destination);
      body.start(t);
      body.stop(t + profile.bodyDecay + 0.04);

      // 4. A mid resonance for the plate / switch housing.
      const mid = ctx.createOscillator();
      mid.type = "triangle";
      mid.frequency.setValueAtTime(profile.midFreq * pitch * variation, t);
      mid.frequency.exponentialRampToValueAtTime(profile.midFreq * pitch * 0.72, t + 0.07);
      const midGain = ctx.createGain();
      this.envelope(midGain.gain, t, 0.0015, profile.midGain * variation, 0.085);
      mid.connect(midGain).connect(destination);
      mid.start(t);
      mid.stop(t + 0.13);

      // 5. Clicky switches get a metallic ping with a little more decay.
      if (type === "clicky") {
        for (const [offset, gain] of [[0, 0.042], [0.008, 0.022]]) {
          const ping = ctx.createOscillator();
          ping.type = "triangle";
          ping.frequency.setValueAtTime((2350 + Math.random() * 160) * pitch, t + offset);
          const pingGain = ctx.createGain();
          this.envelope(pingGain.gain, t + offset, 0.0008, gain, 0.055);
          ping.connect(pingGain).connect(destination);
          ping.start(t + offset);
          ping.stop(t + offset + 0.08);
        }
      }

      // 6. Larger keys have stabilizer rattle, the detail that sells the size.
      if (wide) {
        for (let i = 0; i < 2; i += 1) {
          const when = t + 0.014 + i * 0.026;
          this.noiseBurst(destination, when, {
            frequency: 3500 + i * 700 + Math.random() * 400,
            q: 3.2,
            gain: 0.027,
            attack: 0.0008,
            decay: 0.022,
          });
        }
      }

      // 7. A soft release / spring return shortly after the press.
      const releaseAt = t + (wide ? 0.085 : 0.07);
      this.noiseBurst(destination, releaseAt, {
        type: "lowpass",
        frequency: (wide ? 520 : 760) * pitch,
        gain: profile.releaseGain * (wide ? 0.8 : 1),
        attack: 0.004,
        decay: 0.06,
      });

      if (wide) {
        const spring = ctx.createOscillator();
        spring.type = "sine";
        spring.frequency.setValueAtTime(2150 + Math.random() * 260, releaseAt);
        const springGain = ctx.createGain();
        this.envelope(springGain.gain, releaseAt, 0.002, 0.008, 0.04);
        spring.connect(springGain).connect(destination);
        spring.start(releaseAt);
        spring.stop(releaseAt + 0.07);
      }

      // 8. Diffuse room tail, controlled per switch type.
      const tailLevel = profile.reverb * 0.16;
      const tail = ctx.createGain();
      tail.gain.value = tailLevel;
      const tailFilter = ctx.createBiquadFilter();
      tailFilter.type = "bandpass";
      tailFilter.frequency.value = bodyPitch * 2.8;
      tailFilter.Q.value = 0.7;
      const tailSource = ctx.createBufferSource();
      tailSource.buffer = this.noiseBuffer;
      tail.connect(tailFilter).connect(destination);
      this.envelope(tail.gain, t + 0.012, 0.004, tailLevel, 0.19);
      tailSource.connect(tail);
      tailSource.start(t + 0.012, Math.random() * 0.03);
      tailSource.stop(t + 0.22);
    }

    setEnabled(enabled) {
      this.enabled = enabled;
      if (enabled) this.ensure();
    }
  }

  const sound = new SoundEngine();
  let wavePulse = 0;

  function formatTime(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  function toastMessage(message) {
    toast.textContent = message;
    toast.classList.add("is-visible");
    clearTimeout(toastMessage._timer);
    toastMessage._timer = setTimeout(() => toast.classList.remove("is-visible"), 2800);
  }

  /* ==========================================================
     KEYBOARD DATA + RENDER
     ========================================================== */
  const functionRow = [
    { l: "ESC", w: 1.25, code: "Escape", cls: "key--mod key--accent" },
    ...Array.from({ length: 12 }, (_, i) => ({
      l: `F${i + 1}`,
      w: 1,
      code: `F${i + 1}`,
      cls: "key--tiny",
    })),
    { l: "DEL", w: 1.25, code: "Delete", cls: "key--mod" },
    { l: "", w: 0.5, spacer: true },
  ];

  const numberRow = [
    { l: "~", code: "Backquote" },
    ...["1", "2", "3", "4", "5", "6", "7", "8", "9", "0"].map((l, i) => ({
      l,
      code: `Digit${i + 1}`,
    })),
    { l: "-", code: "Minus" },
    { l: "=", code: "Equal" },
    { l: "⌫", w: 2, code: "Backspace", cls: "key--mod" },
  ];

  const qRow = [
    { l: "TAB", w: 1.5, code: "Tab", cls: "key--mod" },
    ..."QWERTYUIOP".split("").map((l) => ({ l, code: `Key${l}` })),
    { l: "[", code: "BracketLeft" },
    { l: "]", code: "BracketRight" },
    { l: "\\", w: 1.5, code: "Backslash" },
  ];

  const aRow = [
    { l: "CAPS", w: 1.75, code: "CapsLock", cls: "key--mod" },
    ..."ASDFGHJKL".split("").map((l) => ({ l, code: `Key${l}` })),
    { l: ";", code: "Semicolon" },
    { l: "'", code: "Quote" },
    { l: "ENTER", w: 2.25, code: "Enter", cls: "key--mod key--brand" },
  ];

  const zRow = [
    { l: "SHIFT", w: 2.25, code: "ShiftLeft", cls: "key--mod" },
    ..."ZXCVBNM".split("").map((l) => ({ l, code: `Key${l}`, cls: l === "K" ? "key--brand" : "" })),
    { l: ",", code: "Comma" },
    { l: ".", code: "Period" },
    { l: "/", code: "Slash" },
    { l: "SHIFT", w: 1.75, code: "ShiftRight", cls: "key--mod" },
    { l: "↑", code: "ArrowUp", cls: "key--brand" },
  ];

  const bottomRow = [
    { l: "CTRL", w: 1.25, code: "ControlLeft", cls: "key--mod" },
    { l: "WIN", w: 1.25, code: "MetaLeft", cls: "key--mod" },
    { l: "ALT", w: 1.25, code: "AltLeft", cls: "key--mod" },
    { l: "KINETIC", w: 5.75, code: "Space", cls: "key--mod key--space" },
    { l: "ALT", w: 1.25, code: "AltRight", cls: "key--mod" },
    { l: "FN", w: 1.25, code: "Fn", cls: "key--mod" },
    { l: "←", code: "ArrowLeft", cls: "key--brand" },
    { l: "↓", code: "ArrowDown", cls: "key--brand" },
    { l: "→", code: "ArrowRight", cls: "key--brand" },
  ];

  const KEYBOARD_ROWS = [functionRow, numberRow, qRow, aRow, zRow, bottomRow];

  function buildKeyboard(root) {
    const inner = document.createElement("div");
    inner.className = "keyboard__inner";

    const meta = document.createElement("div");
    meta.className = "keyboard__meta";
    meta.innerHTML = `
      <div class="kb-brandplate"><b>KINETIC</b><span>K-01</span></div>
      <div class="kb-meta-right">
        <div class="kb-leds"><i></i><i></i><i></i></div>
        <span>SIGNATURE 75 / TRI-MODE</span>
        <div class="kb-knob"></div>
      </div>
    `;

    const rows = document.createElement("div");
    rows.className = "kb-rows";

    KEYBOARD_ROWS.forEach((rowData, rowIndex) => {
      const row = document.createElement("div");
      row.className = "kb-row";

      rowData.forEach((data, colIndex) => {
        const slot = document.createElement("div");
        slot.className = "key-slot";
        slot.style.setProperty("--w", data.w || 1);
        slot.style.setProperty("--row", rowIndex);
        slot.style.setProperty("--col", colIndex);

        if (data.spacer) {
          slot.classList.add("key-slot--spacer");
          slot.setAttribute("aria-hidden", "true");
          row.append(slot);
          return;
        }

        const width = data.w || 1;
        const wide = width >= 1.75;
        const key = document.createElement("div");
        key.className = `key ${data.cls || ""}`.trim();
        key.classList.toggle("key--wide", wide);
        if (data.l === "F" || data.l === "J") key.classList.add("key--home");
        key.style.setProperty("--w", width);
        key.dataset.code = data.code || "";
        key.dataset.label = data.l || "SPACE";
        key.dataset.width = String(width);
        key.dataset.row = String(rowIndex);
        key.dataset.col = String(colIndex);

        const label = document.createElement("span");
        label.textContent = data.l;
        key.append(label);
        key.setAttribute("role", "button");
        key.setAttribute("aria-label", `试听 ${data.l || "空格"} 键`);
        key.setAttribute("tabindex", "-1");

        const switchUnit = document.createElement("span");
        switchUnit.className = "switch-unit";
        switchUnit.setAttribute("aria-hidden", "true");
        switchUnit.innerHTML = `
          <span class="switch-unit__housing"></span>
          <span class="switch-unit__stem"></span>
          ${wide ? '<span class="switch-unit__stab switch-unit__stab--a"></span><span class="switch-unit__stab switch-unit__stab--b"></span>' : ""}
        `;

        slot.append(switchUnit, key);
        row.append(slot);
      });

      rows.append(row);
    });

    const screwLayer = document.createElement("div");
    screwLayer.className = "kb-screws";
    screwLayer.setAttribute("aria-hidden", "true");
    ["tl", "tr", "bl", "br"].forEach((position) => {
      const screw = document.createElement("span");
      screw.className = `kb-screw kb-screw--${position}`;
      screwLayer.append(screw);
    });

    const serial = document.createElement("span");
    serial.className = "kb-serial";
    serial.textContent = "KINETIC LABS / SN 0001 / MADE IN CN";
    serial.setAttribute("aria-hidden", "true");

    const topFrame = document.createElement("span");
    topFrame.className = "kb-top-frame";
    topFrame.setAttribute("aria-hidden", "true");

    inner.append(meta, rows);
    root.append(inner, topFrame, screwLayer, serial);
  }

  $$(".keyboard").forEach(buildKeyboard);

  const switchStemColors = {
    linear: "#ff5f4b",
    tactile: "#c58957",
    clicky: "#6fa8ff",
  };
  document.documentElement.style.setProperty("--switch-stem", switchStemColors.linear);

  function setupExplodeViews() {
    $$("[data-explode-stage]").forEach((stage) => {
      const keyboard = $(".keyboard", stage);
      if (!keyboard) return;

      const toggle = $("[data-explode-toggle]", stage);
      const toggleText = toggle ? $(".explode-toggle__text", toggle) : null;
      let pinned = false;

      const updateToggle = (exploded) => {
        if (!toggle) return;
        toggle.setAttribute("aria-pressed", String(exploded));
        toggle.setAttribute(
          "aria-label",
          pinned ? "合拢键盘 / Assemble keyboard" : exploded ? "固定拆解视图 / Pin exploded view" : "拆解键盘 / Explode keyboard"
        );
        if (toggleText) {
          toggleText.textContent = exploded
            ? pinned
              ? "ASSEMBLE / 合拢"
              : "PIN / 固定"
            : "EXPLODE / 拆解";
        }
      };

      const setExploded = (exploded) => {
        stage.classList.toggle("is-exploded", exploded);
        keyboard.classList.toggle("is-exploded", exploded);
        const inspecting = $$("[data-explode-stage]").some((item) => item.classList.contains("is-exploded"));
        body.classList.toggle("is-inspecting", inspecting);
        updateToggle(exploded);
      };

      if (!reducedMotion) {
        stage.addEventListener("pointerenter", (event) => {
          if (event.pointerType === "mouse") setExploded(true);
        });
        stage.addEventListener("pointerleave", (event) => {
          if (event.pointerType === "mouse" && !pinned) setExploded(false);
        });
      }

      if (toggle) {
        toggle.addEventListener("click", (event) => {
          event.preventDefault();
          event.stopPropagation();
          if (pinned) {
            pinned = false;
            setExploded(false);
          } else {
            pinned = true;
            setExploded(true);
          }
        });
      }
    });
  }

  setupExplodeViews();

  function keyPitch(key) {
    const label = key.dataset.label || "";
    if (/^[A-Z]$/.test(label)) {
      return 0.93 + ((label.charCodeAt(0) - 65) / 25) * 0.14;
    }
    if (/^[0-9]$/.test(label)) {
      return 1.02 + (Number(label) / 9) * 0.08;
    }
    if (label === "KINETIC") return 0.9;
    return 0.98;
  }

  let readoutTimer;

  function triggerKey(key, { playSound = true, readout = true } = {}) {
    if (!key || key.classList.contains("key--spacer")) return;
    key.classList.remove("is-pressed");
    // Restart the CSS animation even when a key is hit rapidly.
    void key.offsetWidth;
    key.classList.add("is-pressed");
    window.setTimeout(() => key.classList.remove("is-pressed"), 125);

    if (state.sound && playSound) {
      const width = Number(key.dataset.width) || 1;
      const col = Number(key.dataset.col) || 0;
      const pan = ((col / 14) - 0.5) * 0.72;
      sound.play(state.switchType, {
        pitch: keyPitch(key),
        width,
        pan,
        velocity: 0.9,
      });
    }
    wavePulse = 1;

    if (readout) {
      const readoutEl = $("#keyReadout");
      if (readoutEl) {
        readoutEl.textContent = key.dataset.label === "KINETIC" ? "SPACE" : key.dataset.label.slice(0, 3);
        readoutEl.classList.add("is-pressed");
        clearTimeout(readoutTimer);
        readoutTimer = window.setTimeout(() => readoutEl.classList.remove("is-pressed"), 150);
      }
    }
  }

  function findKeysByLabel(label) {
    return $$(".keyboard").flatMap((keyboard) => $$(`.key[data-label="${label}"]`, keyboard));
  }

  let demoRunning = false;
  async function playDemoSequence() {
    if (demoRunning) return;
    demoRunning = true;
    if (!state.sound) setSound(true);
    sound.ensure();

    const word = ["K", "I", "N", "E", "T", "I", "C"];
    for (const letter of word) {
      const keys = findKeysByLabel(letter);
      keys.forEach((key) => triggerKey(key, { playSound: true, readout: false }));
      await formatTime(112);
    }

    await formatTime(300);
    toastMessage("SOUND SIGNATURE / LINEAR — KINETIC K-01");
    demoRunning = false;
  }

  document.addEventListener("pointerdown", (event) => {
    const key = event.target.closest(".key");
    if (!key) return;
    event.preventDefault();
    triggerKey(key);
  });

  document.addEventListener("keydown", (event) => {
    if (event.repeat || event.metaKey || event.ctrlKey || event.altKey) return;
    const target = event.target;
    if (
      target instanceof HTMLInputElement ||
      target instanceof HTMLTextAreaElement ||
      target.isContentEditable
    ) {
      return;
    }
    const code = event.code;
    if (!code) return;
    const keys = $$(`.key[data-code="${code}"]`);
    keys.forEach((key) => triggerKey(key, { playSound: true, readout: true }));
  });

  /* ==========================================================
     SOUND TOGGLE
     ========================================================== */
  function setSound(enabled) {
    state.sound = enabled;
    sound.setEnabled(enabled);
    soundToggle.classList.toggle("is-muted", !enabled);
    soundToggle.setAttribute("aria-pressed", String(enabled));
    const label = $(".sound-toggle__label", soundToggle);
    if (label) label.textContent = enabled ? "SOUND ON" : "SOUND OFF";
    if (enabled) sound.play("linear", 1);
  }

  soundToggle.addEventListener("click", () => {
    setSound(!state.sound);
    toastMessage(state.sound ? "AUDIO ENABLED / 声音已开启" : "AUDIO MUTED / 声音已关闭");
  });

  const playSoundButton = $("#playSound");
  if (playSoundButton) {
    playSoundButton.addEventListener("click", playDemoSequence);
  }

  /* ==========================================================
     CUSTOM CURSOR
     ========================================================== */
  if (finePointer && !reducedMotion) {
    body.classList.add("has-cursor");
    const cursor = $("#cursor");
    const ring = $("#cursorRing");
    const label = $(".cursor__label", ring);
    let mouseX = window.innerWidth / 2;
    let mouseY = window.innerHeight / 2;
    let ringX = mouseX;
    let ringY = mouseY;

    document.addEventListener("pointermove", (event) => {
      mouseX = event.clientX;
      mouseY = event.clientY;
      cursor.style.opacity = "1";
      ring.style.opacity = "1";
    });

    document.addEventListener("mouseleave", () => {
      cursor.style.opacity = "0";
      ring.style.opacity = "0";
    });

    const renderCursor = () => {
      cursor.style.transform = `translate3d(${mouseX}px, ${mouseY}px, 0) translate(-50%, -50%)`;
      ringX += (mouseX - ringX) * 0.16;
      ringY += (mouseY - ringY) * 0.16;
      ring.style.transform = `translate3d(${ringX}px, ${ringY}px, 0) translate(-50%, -50%)`;
      requestAnimationFrame(renderCursor);
    };
    requestAnimationFrame(renderCursor);

    $$("[data-cursor]").forEach((el) => {
      el.addEventListener("mouseenter", () => {
        ring.classList.add("is-hover");
        label.textContent = el.dataset.cursor || "VIEW";
      });
      el.addEventListener("mouseleave", () => {
        ring.classList.remove("is-hover");
        label.textContent = "";
      });
    });
  }

  /* ==========================================================
     KEYBOARD 3D TILT
     ========================================================== */
  $$("[data-tilt]").forEach((container) => {
    const keyboard = $(".keyboard", container);
    if (!keyboard) return;
    let raf = null;

    const reset = () => {
      keyboard.style.setProperty("--tilt-x", "0deg");
      keyboard.style.setProperty("--tilt-y", "0deg");
      keyboard.style.setProperty("--light-x", "58%");
      keyboard.style.setProperty("--light-y", "26%");
    };

    container.addEventListener("pointermove", (event) => {
      if (event.pointerType === "touch") return;
      const rect = container.getBoundingClientRect();
      const nx = clamp((event.clientX - rect.left) / rect.width - 0.5, -0.5, 0.5);
      const ny = clamp((event.clientY - rect.top) / rect.height - 0.5, -0.5, 0.5);
      if (raf) cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        keyboard.style.setProperty("--tilt-x", `${(-ny * 8).toFixed(2)}deg`);
        keyboard.style.setProperty("--tilt-y", `${(nx * 10).toFixed(2)}deg`);
        keyboard.style.setProperty("--light-x", `${(58 + nx * 52).toFixed(1)}%`);
        keyboard.style.setProperty("--light-y", `${(26 + ny * 44).toFixed(1)}%`);
      });
    });

    container.addEventListener("pointerleave", reset);
    container.addEventListener("blur", reset);
  });

  /* ==========================================================
     CARD SPOTLIGHT
     ========================================================== */
  $$(".tilt-card").forEach((card) => {
    card.addEventListener("pointermove", (event) => {
      const rect = card.getBoundingClientRect();
      card.style.setProperty("--mx", `${event.clientX - rect.left}px`);
      card.style.setProperty("--my", `${event.clientY - rect.top}px`);
    });
  });

  /* ==========================================================
     MAGNETIC BUTTONS
     ========================================================== */
  if (finePointer && !reducedMotion) {
    $$(".magnetic").forEach((element) => {
      element.addEventListener("pointermove", (event) => {
        const rect = element.getBoundingClientRect();
        const x = (event.clientX - rect.left - rect.width / 2) * 0.14;
        const y = (event.clientY - rect.top - rect.height / 2) * 0.2;
        element.style.translate = `${x.toFixed(1)}px ${y.toFixed(1)}px`;
      });
      element.addEventListener("pointerleave", () => {
        element.style.translate = "0px 0px";
      });
    });
  }

  /* ==========================================================
     LOADER
     ========================================================== */
  function finishBoot() {
    body.classList.add("is-loaded");
    body.classList.remove("is-locked");
    window.setTimeout(() => {
      if (loader) loader.style.display = "none";
    }, 1400);
  }

  function bootSequence() {
    if (reducedMotion || !loader || new URLSearchParams(window.location.search).has("skipintro")) {
      finishBoot();
      return;
    }
    body.classList.add("is-locked");
    const duration = 1850;
    const started = performance.now();

    const tick = (now) => {
      const progress = clamp((now - started) / duration, 0, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      const value = Math.round(eased * 100);
      loaderCount.textContent = String(value).padStart(2, "0");
      loaderBar.style.width = `${value}%`;

      if (progress < 1) {
        requestAnimationFrame(tick);
      } else {
        loaderCount.textContent = "100";
        loaderBar.style.width = "100%";
        window.setTimeout(finishBoot, 320);
      }
    };
    requestAnimationFrame(tick);
  }

  /* ==========================================================
     REVEALS + COUNTERS
     ========================================================== */
  function setupReveals() {
    const revealElements = $$(".reveal, .reveal-split");
    if (reducedMotion || !("IntersectionObserver" in window)) {
      revealElements.forEach((el) => el.classList.add("is-visible"));
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          entry.target.classList.add("is-visible");
          observer.unobserve(entry.target);
        });
      },
      { threshold: 0.12, rootMargin: "0px 0px -40px 0px" }
    );
    revealElements.forEach((el) => observer.observe(el));

    const counters = $$("[data-count]");
    const counterObserver = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          animateCounter(entry.target);
          counterObserver.unobserve(entry.target);
        });
      },
      { threshold: 0.6 }
    );
    counters.forEach((counter) => counterObserver.observe(counter));
  }

  function animateCounter(element) {
    const target = Number(element.dataset.count) || 0;
    if (reducedMotion) {
      element.textContent = String(target);
      return;
    }
    const duration = 1600;
    const started = performance.now();
    const tick = (now) => {
      const progress = clamp((now - started) / duration, 0, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      element.textContent = String(Math.round(target * eased));
      if (progress < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  /* ==========================================================
     CUSTOMIZER
     ========================================================== */
  const colorwayMeta = {
    bone: "BONE",
    noir: "NOIR",
    volt: "VOLT",
    chrome: "CHROME",
  };

  const switchMeta = {
    linear: {
      name: "LINEAR",
      description: "顺滑、安静、从一而终。适合长时间输入与深夜游戏。",
      profile: [8, 18, 40, 68, 92, 60, 34, 22, 14, 26, 44, 32, 20, 12, 8],
    },
    tactile: {
      name: "TACTILE",
      description: "55g 段落，在触发点给你一个清晰的确认。写作时最上瘾。",
      profile: [10, 22, 16, 34, 58, 86, 74, 48, 30, 20, 28, 38, 24, 14, 8],
    },
    clicky: {
      name: "CLICKY",
      description: "清脆、明亮、有存在感。每一次按下都像在打字机上落下一行字。",
      profile: [12, 46, 82, 40, 18, 60, 95, 52, 22, 70, 42, 18, 30, 12, 6],
    },
  };

  const builderStage = $("#builderStage");
  const stageCode = $("#stageCode");
  const colorwayName = $("#colorwayName");
  const switchName = $("#switchName");
  const switchDesc = $("#switchDesc");
  const profileBars = $$("#profileBars i");
  const colorwayButtons = $$(".swatch[data-colorway]");
  const switchTabs = $$("[data-switch]");

  function updateStageCode() {
    if (!stageCode) return;
    stageCode.textContent = `${colorwayMeta[state.colorway]} / ${switchMeta[state.switchType].name}`;
  }

  function setColorway(colorway) {
    if (!colorwayMeta[colorway] || !builderStage) return;
    state.colorway = colorway;
    builderStage.dataset.colorway = colorway;
    builderStage.classList.remove("is-switching");
    void builderStage.offsetWidth;
    builderStage.classList.add("is-switching");

    colorwayButtons.forEach((button) => {
      const active = button.dataset.colorway === colorway;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-pressed", String(active));
    });

    if (colorwayName) colorwayName.textContent = colorwayMeta[colorway];
    updateStageCode();
    window.setTimeout(() => builderStage.classList.remove("is-switching"), 600);
    if (state.sound) sound.play("tactile", 1.08);
  }

  function setSwitchType(type) {
    if (!switchMeta[type]) return;
    state.switchType = type;
    switchName.textContent = switchMeta[type].name;
    switchDesc.textContent = switchMeta[type].description;

    switchTabs.forEach((tab) => {
      const active = tab.dataset.switch === type;
      tab.classList.toggle("is-active", active);
      tab.setAttribute("aria-pressed", String(active));
    });

    profileBars.forEach((bar, index) => {
      const height = switchMeta[type].profile[index] ?? 20;
      bar.style.setProperty("--h", height);
    });

    document.documentElement.style.setProperty("--switch-stem", switchStemColors[type]);
    updateStageCode();
    if (state.sound) sound.play(type, { pitch: 1, width: 1.25, pan: 0 });
    wavePulse = 1;
  }

  colorwayButtons.forEach((button) => {
    button.addEventListener("click", () => setColorway(button.dataset.colorway));
  });

  switchTabs.forEach((tab) => {
    tab.addEventListener("click", () => setSwitchType(tab.dataset.switch));
  });

  /* ==========================================================
     WAVEFORM CANVAS
     ========================================================== */
  function setupWaveform() {
    const canvas = $("#waveCanvas");
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let width = 0;
    let height = 0;
    let dpr = 1;
    let visible = false;
    let time = 0;

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = rect.width;
      height = rect.height;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    new ResizeObserver(resize).observe(canvas);
    resize();

    if ("IntersectionObserver" in window) {
      new IntersectionObserver(
        (entries) => entries.forEach((entry) => { visible = entry.isIntersecting; }),
        { threshold: 0.1 }
      ).observe(canvas);
    } else {
      visible = true;
    }

    const drawWave = (timeMs) => {
      requestAnimationFrame(drawWave);
      if (!visible || !width || !height) return;

      time = timeMs * 0.001;
      wavePulse *= 0.965;
      ctx.clearRect(0, 0, width, height);

      ctx.strokeStyle = "rgba(238,233,223,0.08)";
      ctx.lineWidth = 1;
      for (let i = 1; i < 5; i += 1) {
        const y = (height / 5) * i;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(width, y);
        ctx.stroke();
      }

      const center = height / 2;
      const amplitude = height * 0.32 * (1 + wavePulse * 0.55);
      const waves = [
        { color: "#d8ff3e", speed: 1.45, factor: 0.025, offset: 0 },
        { color: "#ff4d1e", speed: 1.05, factor: 0.038, offset: 1.4 },
      ];

      waves.forEach((wave, waveIndex) => {
        ctx.beginPath();
        for (let x = 0; x <= width; x += 2) {
          const nx = x / width;
          const envelope = Math.sin(nx * Math.PI) ** 0.75;
          const oscillation =
            Math.sin(nx * width * wave.factor + time * wave.speed + wave.offset) * 0.55 +
            Math.sin(nx * width * wave.factor * 0.43 - time * 1.4 + waveIndex) * 0.45 +
            Math.sin(nx * 7 + time * 3 + waveIndex) * 0.08 * (1 + wavePulse);
          const y = center + oscillation * amplitude * envelope;
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.strokeStyle = wave.color;
        ctx.lineWidth = waveIndex === 0 ? 1.6 : 1;
        ctx.globalAlpha = waveIndex === 0 ? 0.75 : 0.45;
        ctx.shadowColor = wave.color;
        ctx.shadowBlur = waveIndex === 0 ? 10 : 6;
        ctx.stroke();
      });
      ctx.globalAlpha = 1;
      ctx.shadowBlur = 0;
    };
    requestAnimationFrame(drawWave);
  }

  /* ==========================================================
     NAV / SCROLL UI
     ========================================================== */
  function updateScrollUI() {
    const scrollTop = window.scrollY || document.documentElement.scrollTop;
    const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
    const progress = maxScroll > 0 ? clamp(scrollTop / maxScroll, 0, 1) : 0;
    if (scrollFill) scrollFill.style.height = `${progress * 100}%`;
    if (scrollPercent) scrollPercent.textContent = String(Math.round(progress * 100)).padStart(2, "0");
    nav.classList.toggle("is-scrolled", scrollTop > 42);
  }

  let scrollTicking = false;
  window.addEventListener(
    "scroll",
    () => {
      if (scrollTicking) return;
      scrollTicking = true;
      requestAnimationFrame(() => {
        updateScrollUI();
        scrollTicking = false;
      });
    },
    { passive: true }
  );
  updateScrollUI();

  /* ==========================================================
     MENU
     ========================================================== */
  function openMenu() {
    state.menuOpen = true;
    menuOverlay.classList.add("is-open");
    menuOverlay.setAttribute("aria-hidden", "false");
    menuBtn.setAttribute("aria-expanded", "true");
    menuBtn.setAttribute("aria-label", "关闭菜单");
    body.classList.add("is-locked");
  }

  function closeMenu() {
    state.menuOpen = false;
    menuOverlay.classList.remove("is-open");
    menuOverlay.setAttribute("aria-hidden", "true");
    menuBtn.setAttribute("aria-expanded", "false");
    menuBtn.setAttribute("aria-label", "打开菜单");
    if (!state.transitioning) body.classList.remove("is-locked");
  }

  menuBtn.addEventListener("click", () => {
    if (state.menuOpen) closeMenu();
    else openMenu();
  });
  menuClose.addEventListener("click", closeMenu);
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && state.menuOpen) closeMenu();
  });

  /* ==========================================================
     PAGE TRANSITION + ANCHOR NAVIGATION
     ========================================================== */
  function jumpTo(top) {
    const root = document.documentElement;
    const previous = root.style.scrollBehavior;
    root.style.scrollBehavior = "auto";
    window.scrollTo(0, top);
    root.style.scrollBehavior = previous;
  }

  function navigateTo(target, label) {
    if (state.transitioning) return;
    state.transitioning = true;
    if (state.menuOpen) closeMenu();
    body.classList.add("is-locked");

    if (reducedMotion) {
      jumpTo(target ? target.offsetTop : 0);
      body.classList.remove("is-locked");
      state.transitioning = false;
      return;
    }

    veilWord.textContent = label || "KINETIC";
    veil.classList.add("is-active");
    requestAnimationFrame(() => {
      veil.classList.add("is-covering");
    });

    window.setTimeout(() => {
      const top = target ? Math.max(0, target.offsetTop) : 0;
      body.classList.remove("is-locked");
      jumpTo(top);
      updateScrollUI();
      veil.classList.remove("is-covering");
      veil.classList.add("is-revealing");

      window.setTimeout(() => {
        veil.classList.remove("is-active", "is-revealing");
        body.classList.remove("is-locked");
        state.transitioning = false;
      }, 980);
    }, 760);
  }

  $$("[data-nav]").forEach((link) => {
    link.addEventListener("click", (event) => {
      const href = link.getAttribute("href");
      if (!href || !href.startsWith("#")) return;
      event.preventDefault();
      const target = href === "#top" ? document.querySelector("#top") : document.querySelector(href);
      if (!target) return;
      navigateTo(target, link.dataset.nav || "KINETIC");
    });
  });

  $$('a[href="#"]').forEach((link) => {
    link.addEventListener("click", (event) => {
      event.preventDefault();
      toastMessage("LINK / DEMO — 此链接为页面演示占位");
    });
  });

  const toTop = $("#toTop");
  if (toTop) {
    toTop.addEventListener("click", () => {
      navigateTo(document.querySelector("#top"), "TOP");
    });
  }

  /* ==========================================================
     SIGNUP + CLOCK
     ========================================================== */
  const signup = $("#signup");
  if (signup) {
    const email = $("#email");
    const message = $("#signupMsg");

    signup.addEventListener("submit", (event) => {
      event.preventDefault();
      const value = email.value.trim();
      const valid = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value);

      if (!valid) {
        signup.classList.add("is-error");
        message.textContent = "请检查邮箱格式 / INVALID EMAIL";
        email.focus();
        return;
      }

      signup.classList.remove("is-error");
      signup.classList.add("is-success");
      message.textContent = "已加入 / YOU'RE ON THE LIST. SEE YOU ON 12.12.";
      toastMessage("WELCOME TO THE DROP / 已加入 K-01 候补名单");
      email.value = "";
      window.setTimeout(() => {
        signup.classList.remove("is-success");
        message.textContent = "";
      }, 6500);
    });

    email.addEventListener("input", () => {
      signup.classList.remove("is-error");
      if (message.textContent) message.textContent = "";
    });
  }

  const clock = $("#clock");
  const timeFormatter = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Shanghai",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });

  function updateClock() {
    if (!clock) return;
    clock.textContent = timeFormatter.format(new Date());
  }
  updateClock();
  window.setInterval(updateClock, 1000);

  /* ==========================================================
     SPEC DOWNLOAD (DEMO)
     ========================================================== */
  const specDownload = $(".spec-download");
  if (specDownload) {
    specDownload.addEventListener("click", (event) => {
      event.preventDefault();
      toastMessage("K-01 SPEC SHEET / PDF — DEMO DOWNLOAD");
    });
  }

  /* ==========================================================
     INIT
     ========================================================== */
  setupReveals();
  setupWaveform();
  updateStageCode();
  bootSequence();
})();
