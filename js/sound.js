// Звуки игры. Все они собраны кодом в synth.js, аудиофайлов нет.
// Звук приходит с той стороны, где он случился, а издалека глуше. Эхо у каждого уровня своё.
import { createTrack, RATE, renderEcho } from './synth.js';

const VOLUME = 0.95;
const REPEAT_GAP = 0.02;   // секунды: одинаковые звуки в один миг сливаются в один
const MAX_VOICES = 36;
const PAN = 0.75;

// Двор базы, улица между домами, железный зал корабля
const SPACES = {
  1: { wet: 0.16, seconds: 0.7, dark: 5, slaps: [[0.09, 0.5], [0.17, 0.25]] },
  2: { wet: 0.24, seconds: 1.3, dark: 6, slaps: [[0.06, 0.5], [0.13, 0.4], [0.24, 0.2]] },
  3: { wet: 0.3, seconds: 1.9, dark: 3, slaps: [[0.035, 0.4], [0.075, 0.3]] },
};

const track = createTrack;

// gain — громкость, fade — как быстро стихает с расстоянием, count — сколько разных вариантов,
// make — собирает звук
const SOUNDS = {
  // ---------- Оружие игрока ----------
  shot: {
    gain: 0.62, count: 4,
    make: () => track(0.5)
      .noise({ type: 'high', from: 2800, gain: 2.4, decay: 0.007 })
      .noise({ type: 'band', from: 2100, to: 620, sweep: 0.06, q: 0.8, gain: 6, decay: 0.032 })
      .tone({ from: 175, to: 55, sweep: 0.06, gain: 1.1, decay: 0.045 })
      .noise({ from: 2400, to: 420, sweep: 0.25, gain: 1.3, at: 0.012, decay: 0.09 })
      .click(0.052, 2300, 0.22).click(0.078, 1700, 0.16)
      .finish(2.2),
  },
  machineGun: {
    gain: 0.5, count: 4, fade: 0.05,
    make: () => track(0.26)
      .noise({ type: 'high', from: 2400, gain: 1.9, decay: 0.006 })
      .noise({ type: 'band', from: 1600, to: 560, sweep: 0.04, gain: 5.5, decay: 0.024 })
      .tone({ from: 150, to: 58, sweep: 0.05, gain: 1.1, decay: 0.03 })
      .metal({ pitch: 1150, gain: 0.16, decay: 0.03 })
      .finish(2.4),
  },
  laserShot: {
    gain: 0.55, count: 3,
    make: () => track(0.55)
      .noise({ type: 'band', from: 5200, to: 900, sweep: 0.09, q: 2, gain: 1.1, decay: 0.03 })
      .tone({ wave: 'saw', from: 2300, to: 130, sweep: 0.13, gain: 0.55, decay: 0.07 })
      .tone({ from: 1150, to: 62, sweep: 0.16, gain: 1.1, decay: 0.12, rough: 0.25, roughRate: 95 })
      .tone({ from: 62, to: 40, sweep: 0.2, gain: 0.9, decay: 0.11 })
      .noise({ type: 'band', from: 2600, to: 1400, sweep: 0.4, q: 3, gain: 0.25, at: 0.06, decay: 0.13 })
      .finish(1.7),
  },
  launch: {
    gain: 0.8, count: 2, fade: 0.05,
    make: () => track(0.6)
      .tone({ from: 230, to: 55, sweep: 0.09, gain: 1.8, decay: 0.09 })
      .noise({ from: 1500, to: 160, sweep: 0.14, gain: 2, decay: 0.07 })
      .noise({ type: 'band', from: 700, to: 1700, sweep: 0.3, q: 1.2, gain: 0.35, at: 0.04, decay: 0.12 })
      .click(0.17, 900, 0.25)
      .finish(1.8),
  },
  empty: { gain: 0.35, count: 2, make: () => track(0.12).click(0, 2600, 1).click(0.028, 1900, 0.5).finish(1) },
  magazineOut: {
    gain: 0.45,
    make: () => track(0.3).click(0, 1700, 0.8).noise({ type: 'band', from: 2300, to: 1100, sweep: 0.12, q: 1.4, gain: 0.8, at: 0.02, attack: 0.03, decay: 0.05 }).finish(1.2),
  },
  magazineIn: {
    gain: 0.55,
    make: () => track(0.3)
      .noise({ type: 'band', from: 1200, to: 2100, sweep: 0.06, gain: 0.5, attack: 0.03, decay: 0.02 })
      .click(0.065, 980, 1.2).tone({ from: 170, to: 80, sweep: 0.03, gain: 0.8, at: 0.065, decay: 0.025 }).finish(1.4),
  },
  bolt: {
    gain: 0.5,
    make: () => track(0.36)
      .click(0, 1500, 0.8).noise({ type: 'band', from: 3000, to: 1800, sweep: 0.08, q: 1.6, gain: 0.5, at: 0.01, attack: 0.02, decay: 0.03 })
      .click(0.115, 1150, 1.3).tone({ from: 210, to: 90, sweep: 0.03, gain: 0.6, at: 0.115, decay: 0.02 }).finish(1.4),
  },
  aim: { gain: 0.16, make: () => track(0.16).noise({ type: 'band', from: 900, to: 1700, sweep: 0.1, gain: 1, attack: 0.03, decay: 0.03 }).click(0.07, 2400, 0.35).finish(1) },
  impact: {
    gain: 0.4, count: 4, fade: 0.1,
    make: () => track(0.22)
      .noise({ type: 'band', from: 3400, to: 1300, sweep: 0.05, gain: 1.6, decay: 0.014 })
      .metal({ pitch: 1500 + Math.random() * 900, gain: 0.35, decay: 0.04 })
      .noise({ type: 'high', from: 4200, gain: 0.22, at: 0.02, decay: 0.045 }).finish(1.3),
  },

  // ---------- Меч и щит ----------
  swordSwing: {
    gain: 0.5, count: 3, fade: 0.05,
    make: () => track(0.5)
      .noise({ type: 'band', from: 420, to: 2300, sweep: 0.16, q: 1.8, gain: 1.6, attack: 0.1, decay: 0.07 })
      .tone({ wave: 'saw', from: 92, to: 150, sweep: 0.16, gain: 0.28, attack: 0.08, decay: 0.1, rough: 0.3, roughRate: 60 }).finish(1.3),
  },
  swordBlaze: {
    gain: 0.5, fade: 0.04,
    make: () => track(1.2)
      .tone({ wave: 'saw', from: 70, to: 420, sweep: 0.75, gain: 0.5, attack: 0.5, hold: 0.2, decay: 0.12, rough: 0.4, roughRate: 32 })
      .tone({ from: 280, to: 1650, sweep: 0.75, gain: 0.35, attack: 0.6, hold: 0.1, decay: 0.12, wobble: [24, 0.02] })
      .noise({ type: 'band', from: 700, to: 4200, sweep: 0.75, q: 2.5, gain: 0.7, attack: 0.65, hold: 0.05, decay: 0.12, flutter: 27 }).finish(1.3),
  },
  beamHum: {
    gain: 0.42, count: 3, fade: 0.06, gap: 0.1,
    make: () => track(0.42)
      .tone({ wave: 'saw', from: 58, gain: 0.7, attack: 0.05, hold: 0.22, decay: 0.05, rough: 0.35, roughRate: 50 })
      .tone({ wave: 'saw', from: 87.5, gain: 0.45, attack: 0.05, hold: 0.22, decay: 0.05 })
      .noise({ type: 'band', from: 2600, q: 1.2, gain: 0.9, attack: 0.05, hold: 0.22, decay: 0.05, flutter: 50 }).finish(1.5),
  },
  swordReady: { gain: 0.26, make: () => track(0.8).metal({ pitch: 1250, gain: 1, decay: 0.3, ratios: [1, 2.01, 3.02, 4.98] }).tone({ from: 620, to: 1250, sweep: 0.12, gain: 0.5, attack: 0.06, decay: 0.12 }).finish(1) },
  swordShot: {
    gain: 0.85,
    make: () => track(1.1)
      .noise({ type: 'high', from: 2400, gain: 1.2, decay: 0.012 })
      .tone({ wave: 'saw', from: 1500, to: 58, sweep: 0.28, gain: 0.7, decay: 0.2, rough: 0.35, roughRate: 70 })
      .tone({ from: 130, to: 34, sweep: 0.3, gain: 1.7, decay: 0.26 })
      .noise({ from: 3200, to: 170, sweep: 0.4, gain: 1.3, decay: 0.2 }).finish(2),
  },
  shieldUp: {
    gain: 0.36,
    make: () => track(0.6)
      .tone({ from: 120, to: 240, sweep: 0.2, gain: 0.8, attack: 0.05, hold: 0.1, decay: 0.12, rough: 0.3, roughRate: 45 })
      .noise({ type: 'band', from: 900, to: 3200, sweep: 0.2, q: 2.5, gain: 0.9, attack: 0.07, decay: 0.1 }).finish(1.2),
  },
  shieldHit: { gain: 0.45, count: 3, make: () => track(0.4).metal({ pitch: 720, gain: 0.8, decay: 0.12 }).noise({ type: 'band', from: 4200, to: 1500, sweep: 0.08, q: 1.6, gain: 1.1, decay: 0.04, flutter: 90 }).finish(1.4) },

  // ---------- Гравипушка ----------
  gravityGrab: {
    gain: 0.55,
    make: () => track(0.6).tone({ from: 58, to: 170, sweep: 0.22, gain: 1.2, attack: 0.04, hold: 0.12, decay: 0.12, rough: 0.35, roughRate: 28 })
      .noise({ type: 'band', from: 300, to: 1900, sweep: 0.25, q: 2, gain: 0.7, attack: 0.16, decay: 0.06 }).finish(1.4),
  },
  gravityHum: { gain: 0.3, count: 2, gap: 0.1, make: () => makeHum(62) },
  gravityHold: { gain: 0.4, count: 2, gap: 0.1, make: () => makeHum(44) },
  gravityThrow: {
    gain: 0.8,
    make: () => track(0.8).tone({ from: 260, to: 32, sweep: 0.16, gain: 1.8, decay: 0.16 }).noise({ from: 2600, to: 130, sweep: 0.2, gain: 1.6, decay: 0.1 })
      .noise({ type: 'band', from: 2200, to: 300, sweep: 0.4, q: 3, gain: 0.5, at: 0.03, decay: 0.16, flutter: 34 }).finish(1.8),
  },

  // ---------- Оружие врагов ----------
  robotShot: {
    gain: 0.45, count: 4, fade: 0.07,
    make: () => track(0.36)
      .noise({ type: 'band', from: 3600, to: 900, sweep: 0.06, q: 1.4, gain: 2.8, decay: 0.02 })
      .tone({ wave: 'saw', from: 1350, to: 110, sweep: 0.1, gain: 0.6, decay: 0.05, rough: 0.25, roughRate: 120 })
      .tone({ from: 240, to: 60, sweep: 0.1, gain: 1, decay: 0.05 }).finish(1.8),
  },
  saucerShot: {
    gain: 0.4, count: 3, fade: 0.07,
    make: () => track(0.45)
      .tone({ from: 1700, to: 260, sweep: 0.15, gain: 0.9, decay: 0.09, rough: 0.6, roughRate: 210 })
      .noise({ type: 'band', from: 2800, to: 900, sweep: 0.12, q: 4, gain: 0.8, decay: 0.05 })
      .tone({ from: 180, to: 70, sweep: 0.1, gain: 0.8, decay: 0.06 }).finish(1.5),
  },
  cannon: {
    gain: 0.75, count: 2, fade: 0.05,
    make: () => track(0.8)
      .tone({ from: 190, to: 38, sweep: 0.15, gain: 1.8, decay: 0.15 }).noise({ from: 3200, to: 260, sweep: 0.2, gain: 3, decay: 0.09 })
      .tone({ wave: 'saw', from: 720, to: 70, sweep: 0.24, gain: 0.45, decay: 0.14, rough: 0.4, roughRate: 85 }).finish(2),
  },
  strike: {
    gain: 0.75, count: 3,
    make: () => track(0.45).tone({ from: 125, to: 42, sweep: 0.07, gain: 1.8, decay: 0.08 }).noise({ from: 1400, to: 160, sweep: 0.08, gain: 1.6, decay: 0.04 })
      .metal({ pitch: 310, gain: 0.45, decay: 0.12 }).finish(2),
  },
  bite: {
    gain: 0.6, count: 3,
    make: () => track(0.3).noise({ type: 'band', from: 500, to: 1900, sweep: 0.05, gain: 0.7, attack: 0.04, decay: 0.02 })
      .click(0.05, 1300, 1.4).click(0.066, 860, 1).metal({ pitch: 1900, gain: 0.4, at: 0.05, decay: 0.07 }).finish(1.6),
  },

  // ---------- Голоса роботов ----------
  robotAlert: {
    gain: 0.34, count: 3, fade: 0.05,
    make: () => track(0.75)
      .tone({ wave: 'saw', from: 95, to: 150, sweep: 0.12, gain: 0.6, attack: 0.02, hold: 0.12, decay: 0.05, rough: 0.5, roughRate: 38 })
      .tone({ wave: 'saw', from: 165, to: 84, sweep: 0.22, gain: 0.7, at: 0.24, attack: 0.02, hold: 0.16, decay: 0.09, rough: 0.6, roughRate: 31 })
      .noise({ type: 'band', from: 900, to: 1700, sweep: 0.4, q: 5, gain: 1, attack: 0.03, hold: 0.35, decay: 0.08, flutter: 31 }).finish(1.8),
  },
  houndAlert: {
    gain: 0.5, count: 3, fade: 0.05,
    make: () => track(0.9)
      .tone({ wave: 'saw', from: 74, to: 112, sweep: 0.25, gain: 0.9, attack: 0.08, hold: 0.3, decay: 0.12, rough: 0.8, roughRate: 27 })
      .noise({ type: 'band', from: 520, to: 1100, sweep: 0.3, q: 3, gain: 1.5, attack: 0.08, hold: 0.3, decay: 0.12, flutter: 27 }).finish(2),
  },
  spiderAlert: {
    gain: 0.4, count: 2, fade: 0.05,
    make: () => {
      const made = track(0.9);
      for (let i = 0; i < 9; i++) made.click(i * 0.048 + Math.random() * 0.012, 1300 + Math.random() * 900, 0.8);
      return made.tone({ wave: 'saw', from: 62, to: 128, sweep: 0.5, gain: 0.7, attack: 0.1, hold: 0.35, decay: 0.12, rough: 0.6, roughRate: 21 }).finish(1.6);
    },
  },
  saucerAlert: {
    gain: 0.34, fade: 0.04,
    make: () => track(1.3)
      .tone({ from: 170, to: 330, sweep: 0.8, gain: 0.8, attack: 0.25, hold: 0.4, decay: 0.2, wobble: [7, 0.05] })
      .tone({ from: 256, to: 498, sweep: 0.8, gain: 0.5, attack: 0.25, hold: 0.4, decay: 0.2, wobble: [7.6, 0.05] })
      .noise({ type: 'band', from: 400, to: 1000, sweep: 0.8, q: 3, gain: 0.8, attack: 0.3, hold: 0.3, decay: 0.2, flutter: 14 }).finish(1.4),
  },
  wormAlert: {
    gain: 0.75, fade: 0.03,
    make: () => track(1.5)
      .tone({ wave: 'saw', from: 48, to: 92, sweep: 0.3, gain: 1, attack: 0.07, hold: 0.5, decay: 0.25, rough: 0.7, roughRate: 23 })
      .noise({ type: 'band', from: 380, to: 1500, sweep: 0.35, q: 2.2, gain: 1.8, attack: 0.1, hold: 0.45, decay: 0.25, flutter: 23 })
      .metal({ pitch: 240, gain: 0.35, at: 0.05, decay: 0.4 }).finish(2),
  },
  bossAlert: {
    gain: 0.85, count: 2, fade: 0.02,
    make: () => track(2)
      .tone({ wave: 'saw', from: 34, to: 62, sweep: 0.35, gain: 1.1, attack: 0.1, hold: 0.7, decay: 0.35, rough: 0.6, roughRate: 17 })
      .tone({ wave: 'saw', from: 51, to: 90, sweep: 0.4, gain: 0.7, attack: 0.12, hold: 0.7, decay: 0.35, rough: 0.7, roughRate: 19 })
      .noise({ type: 'band', from: 260, to: 820, sweep: 0.5, q: 2, gain: 1.8, attack: 0.15, hold: 0.6, decay: 0.35, flutter: 18 }).finish(2.2),
  },
  overlordWake: {
    gain: 0.9,
    make: () => track(3)
      .tone({ wave: 'saw', from: 26, to: 58, sweep: 1.5, gain: 1.1, attack: 0.9, hold: 0.9, decay: 0.4, rough: 0.5, roughRate: 13 })
      .noise({ type: 'band', from: 160, to: 900, sweep: 1.6, q: 2, gain: 1.6, attack: 1.2, hold: 0.5, decay: 0.4, flutter: 15 })
      .metal({ pitch: 150, gain: 0.6, at: 0.1, decay: 0.9 }).metal({ pitch: 205, gain: 0.5, at: 0.8, decay: 0.9 }).metal({ pitch: 122, gain: 0.7, at: 1.6, decay: 0.8 }).finish(1.8),
  },
  transform: {
    gain: 0.7, fade: 0.03,
    make: () => {
      const made = track(1.8);
      for (let i = 0; i < 11; i++) made.click(i * 0.095 + Math.random() * 0.03, 420 + Math.random() * 900, 0.9);
      return made.tone({ wave: 'saw', from: 55, to: 165, sweep: 1.1, gain: 0.6, attack: 0.2, hold: 0.8, decay: 0.2, rough: 0.5, roughRate: 26 })
        .noise({ type: 'band', from: 700, to: 2600, sweep: 1.1, q: 4, gain: 0.8, attack: 0.2, hold: 0.8, decay: 0.2, flutter: 26 })
        .metal({ pitch: 180, gain: 0.8, at: 1.15, decay: 0.4 }).finish(1.7);
    },
  },
  mimicReveal: {
    gain: 0.65, fade: 0.04,
    make: () => {
      const made = track(0.9);
      for (let i = 0; i < 7; i++) made.click(i * 0.045, 700 + i * 170, 1);
      return made.tone({ wave: 'saw', from: 80, to: 190, sweep: 0.35, gain: 0.7, attack: 0.1, hold: 0.25, decay: 0.12, rough: 0.7, roughRate: 34 }).finish(1.7);
    },
  },

  // ---------- Мир ----------
  explosion: {
    gain: 0.95, count: 3, fade: 0.035,
    make: () => {
      const made = track(1.9)
        .noise({ type: 'high', from: 1800, gain: 1.3, decay: 0.012 })
        .noise({ from: 3800, to: 170, sweep: 0.6, gain: 4.2, decay: 0.24 })
        .noise({ type: 'band', from: 1500, to: 380, sweep: 0.4, gain: 2.2, at: 0.01, decay: 0.14 })
        .tone({ from: 92, to: 30, sweep: 0.35, gain: 1.3, decay: 0.3 })
        .noise({ from: 420, to: 70, sweep: 1, gain: 1.8, at: 0.08, decay: 0.45, flutter: 9 });
      for (let i = 0; i < 9; i++) made.click(0.18 + Math.random() * 0.8, 700 + Math.random() * 1900, 0.16 * Math.random());
      return made.finish(2.2);
    },
  },
  crateBreak: {
    gain: 0.65, count: 3, fade: 0.05,
    make: () => {
      const made = track(0.8).noise({ type: 'band', from: 1500, to: 380, sweep: 0.12, gain: 2.2, decay: 0.05 }).tone({ from: 170, to: 65, sweep: 0.07, gain: 1.1, decay: 0.06 });
      for (let i = 0; i < 11; i++) {
        const at = 0.02 + Math.random() ** 1.6 * 0.5;
        made.noise({ type: 'band', from: 500 + Math.random() * 1500, q: 5, gain: 1.4 * (1 - at), at, decay: 0.014 });
      }
      return made.finish(1.7);
    },
  },
  partBreak: {
    gain: 0.6, count: 3, fade: 0.05,
    make: () => track(1).noise({ type: 'band', from: 3200, to: 600, sweep: 0.1, gain: 1.6, decay: 0.04 }).metal({ pitch: 330, gain: 0.9, decay: 0.24 })
      .metal({ pitch: 540, gain: 0.45, at: 0.16, decay: 0.16 }).metal({ pitch: 460, gain: 0.3, at: 0.34, decay: 0.14 }).finish(1.6),
  },
  clank: { gain: 0.4, count: 4, fade: 0.05, make: () => track(0.45).noise({ type: 'high', from: 3000, gain: 0.7, decay: 0.004 }).metal({ pitch: 820 + Math.random() * 380, gain: 1, decay: 0.11 }).finish(1.3) },
  rumble: {
    gain: 0.95, fade: 0.03,
    make: () => track(1.4).noise({ from: 95, to: 260, sweep: 0.9, gain: 3, attack: 0.35, hold: 0.5, decay: 0.15, flutter: 11 }).tone({ from: 31, to: 44, sweep: 0.9, gain: 1, attack: 0.3, hold: 0.5, decay: 0.15, rough: 0.4, roughRate: 9 }).finish(1.5),
  },
  beam: {
    gain: 0.4, fade: 0.04,
    make: () => track(2.4)
      .tone({ from: 110, to: 164, sweep: 1.6, gain: 0.9, attack: 0.3, hold: 1.4, decay: 0.2, wobble: [5, 0.03], rough: 0.25, roughRate: 23 })
      .tone({ from: 331, to: 492, sweep: 1.6, gain: 0.35, attack: 0.4, hold: 1.3, decay: 0.2, wobble: [6.3, 0.04] })
      .noise({ type: 'band', from: 900, to: 1900, sweep: 1.6, q: 6, gain: 0.7, attack: 0.4, hold: 1.2, decay: 0.2, flutter: 12 }).finish(1.3),
  },
  fuse: {
    gain: 0.35,
    make: () => {
      const made = track(0.55);
      for (let i = 0; i < 7; i++) made.tone({ wave: 'triangle', from: 1500 + i * 90, gain: 1, at: 0.42 * (1 - (1 - i / 7) ** 1.7), attack: 0.002, hold: 0.018, decay: 0.006 });
      return made.finish(1.4);
    },
  },
  waveStart: {
    gain: 0.42,
    make: () => track(2.2)
      .tone({ wave: 'saw', from: 105, to: 158, sweep: 0.5, gain: 0.7, attack: 0.25, hold: 1, decay: 0.25, rough: 0.2, roughRate: 26 })
      .tone({ wave: 'saw', from: 158.5, to: 237, sweep: 0.5, gain: 0.5, attack: 0.25, hold: 1, decay: 0.25 })
      .noise({ type: 'band', from: 480, to: 760, sweep: 0.5, q: 3, gain: 0.7, attack: 0.25, hold: 1, decay: 0.25 }).finish(1.5),
  },
  jetpack: {
    gain: 0.6,
    make: () => track(1.4).noise({ type: 'band', from: 380, to: 1200, sweep: 0.4, gain: 2, attack: 0.05, hold: 0.7, decay: 0.16, flutter: 47 })
      .noise({ from: 240, to: 130, sweep: 0.8, gain: 2.4, attack: 0.02, hold: 0.7, decay: 0.2 }).tone({ from: 60, to: 88, sweep: 0.3, gain: 0.7, attack: 0.05, hold: 0.6, decay: 0.16, rough: 0.5, roughRate: 47 }).finish(1.8),
  },
  pickup: { gain: 0.32, make: () => track(0.45).click(0, 1500, 0.7).noise({ type: 'band', from: 1400, to: 2600, sweep: 0.08, gain: 0.5, at: 0.02, attack: 0.02, decay: 0.03 }).click(0.09, 2100, 0.8).tone({ from: 880, gain: 0.35, at: 0.09, attack: 0.004, decay: 0.09 }).finish(1.1) },
  playerHit: {
    gain: 0.7, count: 3,
    make: () => track(0.4).tone({ from: 140, to: 50, sweep: 0.06, gain: 1.8, decay: 0.07 }).noise({ from: 1100, to: 220, sweep: 0.07, gain: 1.6, decay: 0.035 }).noise({ type: 'band', from: 2700, q: 2, gain: 0.35, decay: 0.03 }).finish(1.7),
  },
  // Шаги: бетон, мокрый асфальт, железный пол
  step1: { gain: 0.13, count: 5, make: () => makeStep().noise({ type: 'high', from: 2500, gain: 0.25, at: 0.012, decay: 0.022 }).finish(1.2) },
  step2: { gain: 0.14, count: 5, make: () => makeStep().noise({ type: 'band', from: 1900, to: 3600, sweep: 0.06, q: 1.6, gain: 0.7, at: 0.01, attack: 0.012, decay: 0.03 }).finish(1.2) },
  step3: { gain: 0.14, count: 5, make: () => makeStep().metal({ pitch: 210 + Math.random() * 50, gain: 0.5, decay: 0.07 }).finish(1.2) },
};

function makeHum(pitch) {
  return track(0.42).tone({ from: pitch, gain: 1, attack: 0.05, hold: 0.22, decay: 0.05, rough: 0.3, roughRate: 25 })
    .tone({ wave: 'triangle', from: pitch * 3.02, gain: 0.3, attack: 0.05, hold: 0.22, decay: 0.05, wobble: [9, 0.02] })
    .noise({ type: 'band', from: pitch * 14, q: 5, gain: 0.5, attack: 0.05, hold: 0.22, decay: 0.05, flutter: 25 }).finish(1.2);
}

function makeStep() {
  return track(0.2).tone({ from: 105 + Math.random() * 20, to: 58, sweep: 0.03, gain: 1, decay: 0.022 })
    .noise({ from: 850 + Math.random() * 300, to: 280, sweep: 0.04, gain: 1.4, decay: 0.02 });
}

export function createSound() {
  const ready = new Map(); // собранные звуки
  const last = {};         // когда звук играл в прошлый раз
  const ear = { x: 0, y: 0, z: 0, rightX: 1, rightZ: 0 };
  let audio = null;
  let output = null;
  let echo = null;
  let echoGain = null;
  let space = 1;
  let voices = 0;

  function getBuffers(name) {
    if (!ready.has(name)) {
      const { make, count = 1 } = SOUNDS[name];
      ready.set(name, Array.from({ length: count }, () => {
        const samples = make();
        const buffer = new AudioBuffer({ length: samples.length, sampleRate: RATE });
        buffer.copyToChannel(samples, 0);
        return buffer;
      }));
    }
    return ready.get(name);
  }

  // Звуки собираются по одному, пока открыто меню: так игра не запнётся на первом выстреле
  const waiting = Object.keys(SOUNDS);
  function prepareNext() {
    if (waiting.length === 0) return;
    getBuffers(waiting.shift());
    setTimeout(prepareNext, 25);
  }
  setTimeout(prepareNext, 400);

  // Браузер разрешает звук только после нажатия, поэтому включаем его по кнопке «Играть»
  function unlock() {
    if (audio) return;
    audio = new AudioContext({ sampleRate: RATE }); // эхо играет только на той частоте, на которой собрано
    const limiter = audio.createDynamicsCompressor(); // не даёт очереди выстрелов хрипеть
    limiter.threshold.value = -10;
    limiter.ratio.value = 8;
    limiter.attack.value = 0.002;
    limiter.release.value = 0.12;
    output = audio.createGain();
    output.gain.value = VOLUME;
    // Самые резкие пики он пропускает, их скругляет изогнутая кривая
    const half = audio.createGain();
    half.gain.value = 0.5;
    const soft = audio.createWaveShaper();
    soft.curve = Float32Array.from({ length: 1025 }, (_, i) => {
      const x = (i / 512 - 1) * 2;
      return Math.sign(x) * (Math.abs(x) < 0.6 ? Math.abs(x) : 0.6 + 0.38 * Math.tanh((Math.abs(x) - 0.6) / 0.38));
    });
    output.connect(limiter).connect(half).connect(soft).connect(audio.destination);
    echo = audio.createConvolver();
    echoGain = audio.createGain();
    echo.connect(echoGain).connect(output);
    updateSpace();
  }

  function updateSpace() {
    if (!audio) return;
    const sides = renderEcho(SPACES[space]);
    const buffer = new AudioBuffer({ length: sides[0].length, numberOfChannels: 2, sampleRate: RATE });
    sides.forEach((samples, i) => buffer.copyToChannel(samples, i));
    echo.buffer = buffer;
    echoGain.gain.value = SPACES[space].wet;
  }

  // place — точка, где раздался звук, или расстояние до него. Без него звук свой, рядом с ухом
  function play(name, place = 0) {
    if (!audio) return;
    const { gain, fade = 0.05, gap = REPEAT_GAP } = SOUNDS[name];
    const now = audio.currentTime;
    if (now - (last[name] ?? -1) < gap || voices >= MAX_VOICES) return;
    last[name] = now;

    let distance = place;
    let pan = 0;
    if (typeof place === 'object') {
      const [x, y, z] = [place.x - ear.x, (place.y ?? 0) - ear.y, place.z - ear.z];
      distance = Math.hypot(x, y, z);
      pan = (x * ear.rightX + z * ear.rightZ) / Math.max(distance, 2) * PAN;
    }
    const buffers = getBuffers(name);
    const source = audio.createBufferSource();
    source.buffer = buffers[Math.floor(Math.random() * buffers.length)];
    source.playbackRate.value = 0.96 + Math.random() * 0.08; // два одинаковых выстрела сразу выдают запись
    const air = audio.createBiquadFilter();
    air.type = 'lowpass';
    air.frequency.value = Math.max(900, 19000 / (1 + distance * 0.09));
    const volume = audio.createGain();
    volume.gain.value = gain / (1 + distance * fade);
    const panner = audio.createStereoPanner();
    panner.pan.value = Math.max(-1, Math.min(1, pan));
    source.connect(air).connect(volume).connect(panner).connect(output);
    const send = audio.createGain();
    send.gain.value = 1 + Math.min(distance * 0.05, 1.5); // издалека эха больше
    volume.connect(send).connect(echo);
    voices++;
    source.onended = () => {
      voices--;
      for (const node of [source, air, volume, panner, send]) node.disconnect();
    };
    source.start();
  }

  const sound = {
    unlock,

    setPaused(paused) {
      if (!audio) return;
      if (paused) audio.suspend();
      else audio.resume();
    },

    // Где стоит игрок и куда смотрит
    listen(camera) {
      const { elements } = camera.matrixWorld;
      Object.assign(ear, { x: elements[12], y: elements[13], z: elements[14], rightX: elements[0], rightZ: elements[2] });
    },

    // Уровень: от него зависят эхо и звук шагов
    setSpace(level) {
      if (space === level) return;
      space = level;
      updateSpace();
    },
  };
  for (const name in SOUNDS) sound[name] = (place) => play(name, place);
  sound.step = () => play(`step${space}`);
  // Гул, пока пушка работает: ниже, если держит робота
  sound.gravityHum = (isHolding) => play(isHolding ? 'gravityHold' : 'gravityHum');
  // Перезарядка: 'out' — магазин вынут, 'in' — вставлен, 'bolt' — затвор
  sound.reload = (part) => play({ out: 'magazineOut', in: 'magazineIn', bolt: 'bolt' }[part]);
  return sound;
}
