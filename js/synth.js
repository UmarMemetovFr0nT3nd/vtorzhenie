// Мастерская звуков: каждый звук собирается из слоёв по отсчётам, как в студии, и потом проигрывается готовым.
export const RATE = 44100;

// Огибающая: быстрый подъём, полка и затухание
function getEnvelope(t, attack, hold, decay) {
  if (t < attack) return t / attack;
  return t < attack + hold ? 1 : Math.exp(-(t - attack - hold) / decay);
}

export function createTrack(seconds) {
  const samples = new Float32Array(Math.ceil(seconds * RATE));

  // length — дальше этого слой уже не слышен, и считать его незачем
  function each(at, length, paint) {
    const start = Math.floor(at * RATE);
    const end = Math.min(samples.length, start + Math.ceil(length * RATE));
    for (let i = start; i < end; i++) samples[i] += paint((i - start) / RATE, i);
  }

  const track = {
    // Шум через фильтр: шипение, удар, ветер. Частота за время sweep уходит от from к to
    noise({ type = 'low', from, to = from, sweep = 0.1, q = 0.7, gain = 1, at = 0, attack = 0.0005, hold = 0, decay = 0.05, flutter = 0 }) {
      let low = 0;
      let band = 0;
      let g = 0;
      let count = 0;
      each(at, attack + hold + decay * 8, (t) => {
        if (count++ % 16 === 0) {
          const frequency = from * (to / from) ** Math.min(t / sweep, 1);
          g = Math.tan(Math.PI * Math.min(frequency, RATE * 0.45) / RATE);
        }
        const input = Math.random() * 2 - 1;
        const high = (input - (1 / q + g) * band - low) / (1 + g * (g + 1 / q));
        const middle = band + g * high;
        const bottom = low + g * middle;
        band = middle + g * high;
        low = bottom + g * middle;
        const out = type === 'low' ? bottom : type === 'band' ? middle : high;
        const shake = flutter ? 0.6 + 0.4 * Math.sin(t * flutter * Math.PI * 2) : 1;
        return out * gain * shake * getEnvelope(t, attack, hold, decay);
      });
      return track;
    },

    // Тон. rough — насколько он рычит, wobble — дрожание частоты [сколько раз в секунду, доля]
    tone({ wave = 'sine', from, to = from, sweep = 0.1, gain = 1, at = 0, attack = 0.001, hold = 0, decay = 0.1, rough = 0, roughRate = 40, wobble = null }) {
      let phase = 0;
      each(at, attack + hold + decay * 8, (t) => {
        let frequency = from * (to / from) ** Math.min(t / sweep, 1);
        if (wobble) frequency *= 1 + Math.sin(t * wobble[0] * Math.PI * 2) * wobble[1];
        phase += frequency / RATE;
        const turn = phase % 1;
        const bend = rough * Math.sin(t * roughRate * Math.PI * 2);
        const value = wave === 'sine' ? Math.sin((phase + bend) * Math.PI * 2)
          : wave === 'saw' ? turn * 2 - 1 : wave === 'square' ? (turn < 0.5 ? 1 : -1) : Math.abs(turn * 4 - 2) - 1;
        return value * gain * (1 - rough * 0.5 + rough * 0.5 * Math.cos(t * roughRate * Math.PI * 2)) * getEnvelope(t, attack, hold, decay);
      });
      return track;
    },

    // Звон железа: несколько призвуков, которые не складываются в ноту
    metal({ pitch, gain = 1, at = 0, decay = 0.1, ratios = [1, 1.51, 2.32, 2.97, 4.16, 5.43] }) {
      const parts = ratios.map((ratio, i) => [pitch * ratio * (0.99 + Math.random() * 0.02), 1 / (i + 1) ** 0.7, decay / (1 + i * 0.45)]);
      each(at, decay * 8, (t) => {
        let sum = 0;
        for (const [frequency, power, length] of parts) sum += Math.sin(t * frequency * Math.PI * 2) * power * Math.exp(-t / length);
        return sum * gain * 0.4;
      });
      return track;
    },

    // Щелчок механизма: короткий шум и звон
    click(at, pitch, gain) {
      track.noise({ type: 'band', from: pitch * 1.6, q: 1.5, gain, at, decay: 0.006 });
      return track.metal({ pitch, gain: gain * 0.6, at, decay: 0.025 });
    },

    // Перегруз делает удар плотнее, потом громкость выравнивается, а конец плавно гаснет
    finish(drive = 1) {
      let peak = 0;
      for (let i = 0; i < samples.length; i++) {
        samples[i] = Math.tanh(samples[i] * drive);
        peak = Math.max(peak, Math.abs(samples[i]));
      }
      const tail = Math.min(samples.length, Math.floor(0.02 * RATE));
      for (let i = 0; i < samples.length; i++) samples[i] *= Math.min(1, (samples.length - i) / tail) / (peak || 1);
      return samples;
    },
  };
  return track;
}

// Эхо места: seconds — сколько тянется, slaps — отдельные отзвуки от стен
export function renderEcho({ seconds, dark, slaps }) {
  return [0, 1].map((side) => {
    const samples = new Float32Array(Math.ceil(seconds * RATE));
    let smooth = 0;
    for (let i = 0; i < samples.length; i++) {
      const t = i / RATE;
      const blend = Math.max(0.02, 0.5 * Math.exp(-t / seconds * dark)); // высокие звуки гаснут раньше
      smooth += (Math.random() * 2 - 1 - smooth) * blend;
      samples[i] = smooth * Math.exp(-t / seconds * 5) * Math.min(1, t / 0.008);
    }
    for (const [time, power] of slaps) {
      const start = Math.floor((time + side * 0.007) * RATE);
      for (let i = 0; i < 500 && start + i < samples.length; i++) samples[start + i] += (Math.random() * 2 - 1) * power * Math.exp(-i / 120);
    }
    return samples;
  });
}
