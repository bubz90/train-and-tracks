// Background music, rail clacks and the station chime, made with the Web Audio API (no sound files).
(function (root) {
  "use strict";

  const BEAT = 60 / 112 / 2; // one eighth note, in seconds

  // An original tune, eight eighth notes per bar. MIDI note numbers, 0 is a rest.
  const MELODY = [
    72, 0, 76, 0, 79, 76, 72, 0,
    74, 0, 77, 0, 81, 77, 74, 0,
    76, 0, 79, 0, 84, 79, 76, 79,
    77, 76, 74, 71, 72, 0, 0, 0,
  ];
  // One bass note per half bar.
  const BASS = [48, 55, 50, 57, 52, 55, 55, 48];

  let context = null;
  let musicBus = null;
  let noise = null;
  let musicOn = true;
  let step = 0;
  let nextTime = 0;
  let chimeEnd = 0;

  const frequency = (note) => 440 * 2 ** ((note - 69) / 12);

  // Connects `source` to `output` with a quick attack and a fade over `length` seconds.
  function envelope(source, output, time, length, volume) {
    const gain = context.createGain();
    gain.gain.setValueAtTime(0, time);
    gain.gain.linearRampToValueAtTime(volume, time + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.001, time + length);
    source.connect(gain).connect(output);
    source.start(time);
    source.stop(time + length);
  }

  function tone(type, hertz, output, time, length, volume) {
    const oscillator = context.createOscillator();
    oscillator.type = type;
    oscillator.frequency.value = hertz;
    envelope(oscillator, output, time, length, volume);
  }

  function scheduleMusic() {
    if (!musicOn || context.state !== "running") return;
    if (nextTime < context.currentTime) nextTime = context.currentTime + 0.05;
    while (nextTime < context.currentTime + 0.2) {
      const note = MELODY[step % MELODY.length];
      if (note) tone("triangle", frequency(note), musicBus, nextTime, BEAT * 1.6, 0.18);
      if (step % 4 === 0) tone("sine", frequency(BASS[step / 4]), musicBus, nextTime, BEAT * 3.5, 0.24);
      step = (step + 1) % MELODY.length;
      nextTime += BEAT;
    }
  }

  // Browsers only allow sound after a click or key press, so call this from one.
  function unlock() {
    if (!context) {
      const AudioContext = root.AudioContext || root.webkitAudioContext;
      if (!AudioContext) return;
      context = new AudioContext();
      musicBus = context.createGain();
      musicBus.gain.value = musicOn ? 1 : 0;
      musicBus.connect(context.destination);
      noise = context.createBuffer(1, context.sampleRate * 0.1, context.sampleRate);
      const data = noise.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      setInterval(scheduleMusic, 50);
    }
    if (context.state !== "running" && !document.hidden) context.resume();
  }

  function setMusic(on) {
    musicOn = on;
    if (musicBus) musicBus.gain.value = on ? 1 : 0;
  }

  // "Ka-cha": two wheels hitting a rail joint.
  function clack() {
    if (!context || context.state !== "running") return;
    [[0, 1300], [0.11, 2200]].forEach(([delay, hertz]) => {
      const time = context.currentTime + delay;
      const source = context.createBufferSource();
      source.buffer = noise;
      const filter = context.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.value = hertz;
      filter.connect(context.destination);
      envelope(source, filter, time, 0.07, 0.12);
      tone("sine", hertz / 10, context.destination, time, 0.08, 0.05);
    });
  }

  // "Ding-dong-ding": a train has pulled into a station.
  function chime() {
    if (!context || context.state !== "running" || context.currentTime < chimeEnd) return;
    [76, 72, 79].forEach((note, i) => {
      const time = context.currentTime + i * 0.22;
      tone("sine", frequency(note), context.destination, time, 0.7, 0.25);
      tone("sine", frequency(note + 12), context.destination, time, 0.35, 0.06);
    });
    chimeEnd = context.currentTime + 1.2; // one at a time, however many trains arrive
  }

  // Timers are slowed down in hidden tabs, so pause instead of stuttering.
  document.addEventListener("visibilitychange", () => {
    if (!context) return;
    if (document.hidden) context.suspend();
    else context.resume();
  });

  root.Synth = { unlock, setMusic, clack, chime };
})(this);
