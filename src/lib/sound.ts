// The Play table's sounds, made on the spot with Web Audio (no files to
// load): a tile's clack for a draw or a discard, a deeper knock for a call,
// a bell for 叮 and a little chime for a win or a bonus - with a short
// buzz on phones that allow it (Android; an iPhone page can't vibrate).
// iPhones only let a page make sound after a tap, so a tap on the page wakes
// the audio up - the first, and any after the phone has put it to sleep (a
// call, Siri, the lock screen, another app). Muting is remembered on this phone.
//
// Two ways an iPhone went quiet for good: a page's Web Audio is "ambient"
// sound, which the ring/silent switch mutes (so a friend's walkie-talkie
// wasn't heard at all) - at an online table the page asks to be played as
// media instead (playLoud; Play on its own stays ambient: quiet with the
// switch on, and mixed with another app's music); and,
// back from another app, an audio context the phone won't wake again - after
// a couple of taps that don't, a fresh one is made.

export type Sound = "draw" | "discard" | "call" | "riichi" | "win" | "bonus";

const MUTE_KEY = "mjwaits.soundOff";

let ctx: AudioContext | null = null;
let muted = (() => {
  try {
    return localStorage.getItem(MUTE_KEY) === "1";
  } catch {
    return false;
  }
})();

export const isMuted = () => muted;

export function setMuted(m: boolean) {
  muted = m;
  try {
    localStorage.setItem(MUTE_KEY, m ? "1" : "0");
  } catch {
    // Private mode: just this visit.
  }
}

// The page's sound as an iPhone plays it (Safari's audio session; nothing
// elsewhere): "ambient", Play on its own - muted by the silent switch, and
// mixed with other apps' sound (YouTube, music keep playing; "auto" left
// Safari to choose, and it could pause them); "playback", heard with the silent switch on, like a video (it
// pauses other apps' music); "play-and-record" while the walkie-talkie's
// microphone is open.
type SessionType = "ambient" | "playback" | "play-and-record";
// (The walkie-talkie's microphone open: the audio's never started afresh
// under it - that would cut this phone's talking off.)
let recording = false;
export function audioSession(type: SessionType) {
  recording = type === "play-and-record";
  const session = (navigator as unknown as { audioSession?: { type: string } }).audioSession;
  if (!session || session.type === type) return;
  try {
    session.type = type;
  } catch {
    // Not allowed just now: it stays as it was.
  }
}

// At an online table (OnlineTable): played as media, so friends are heard
// with the silent switch on. Anywhere else, the usual.
let loud = false;
export function playLoud(on: boolean) {
  loud = on;
  // (Talking just now: the microphone, closing, puts it right.)
  if (!recording) usualAudioSession();
}
// Back to the page's sound for where it is (the microphone closed, say).
export function usualAudioSession() {
  audioSession(loud ? "playback" : "ambient");
}

// Taps in a row that tried to wake the audio and found it still asleep.
let stuck = 0;
const STUCK_TAPS = 2;
// An iPhone back from another app can say "running" with its clock stood
// still - and no sound. Where the clock was at the last tap, and when.
let lastTap: { clock: number; at: number } | null = null;
const frozen = (a: AudioContext) => !!lastTap && a.state === "running" && performance.now() - lastTap.at > 1000 && a.currentTime - lastTap.clock < 0.05;
// Off screen, or put to sleep, the clock stops as it should: a tap from
// before then says nothing about it now (or the first tap back would take
// healthy audio for frozen and start it afresh, cutting off whatever's playing).
if (typeof document !== "undefined") {
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible") lastTap = null;
  });
}
// Others told when the audio wakes or sleeps (the walkie-talkie's "tap to hear").
const listeners = new Set<() => void>();
export function onAudioState(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
const told = () => listeners.forEach((fn) => fn());

// Called on a tap (see wakeAudio): the audio context, made and resumed
// inside a user gesture as iOS requires. `tap`: from a tap - one that finds
// it still asleep after the last counts towards starting afresh.
function audio(tap: boolean): AudioContext | null {
  if (typeof window === "undefined") return null;
  const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  if (ctx && (ctx.state === "closed" || (tap && !recording && ((stuck >= STUCK_TAPS && ctx.state !== "running") || frozen(ctx))))) {
    void ctx.close().catch(() => {});
    ctx = null;
    stuck = 0;
    lastTap = null;
  }
  if (!ctx) {
    usualAudioSession();
    const made = new AC();
    ctx = made;
    // Put to sleep by the phone (a call, another app): woken again where it
    // can be without a tap - on screen.
    made.onstatechange = () => {
      if (made !== ctx) return;
      if (made.state === "running") stuck = 0;
      else {
        lastTap = null;
        if (document.visibilityState === "visible") void made.resume().catch(() => {});
      }
      told();
    };
  }
  // Anything but running: "suspended", or what an iPhone leaves it in after
  // a call, Siri or the lock screen ("interrupted" - not in the type yet).
  if ((ctx.state as string) !== "running") {
    if (tap) stuck++;
    void ctx.resume().catch(() => {});
  } else stuck = 0;
  if (tap) lastTap = ctx.state === "running" ? { clock: ctx.currentTime, at: performance.now() } : null;
  return ctx;
}

// From a tap: the audio made, or woken.
export function wakeAudio() {
  audio(true);
}

// Back on screen (no tap): woken where the phone allows it.
export function resumeAudio() {
  if (ctx) audio(false);
}

// The audio context once a tap has woken it (null before), for other
// sounds to play through - the bots' voices (see voice.ts).
export const awakeAudio = (): AudioContext | null => (ctx && ctx.state === "running" ? ctx : null);
// The audio context if a tap has made it, woken yet or not (clips can be
// decoded ahead while it wakes).
export const madeAudio = (): AudioContext | null => ctx;

// A short burst of filtered noise: the click of tile on tile. Each kind's
// noise is made once and reused.
const noises = new Map<string, AudioBuffer>();
function noise(a: AudioContext, freq: number, length: number): AudioBuffer {
  const key = `${freq}/${length}`;
  let buffer = noises.get(key);
  if (buffer && buffer.sampleRate === a.sampleRate) return buffer;
  buffer = a.createBuffer(1, Math.ceil(a.sampleRate * length), a.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 3;
  noises.set(key, buffer);
  return buffer;
}
function clack(a: AudioContext, at: number, { freq, q, length, gain }: { freq: number; q: number; length: number; gain: number }) {
  const buffer = noise(a, freq, length);
  const src = a.createBufferSource();
  src.buffer = buffer;
  const band = a.createBiquadFilter();
  band.type = "bandpass";
  band.frequency.value = freq;
  band.Q.value = q;
  const g = a.createGain();
  g.gain.value = gain;
  src.connect(band).connect(g).connect(a.destination);
  src.start(at);
}

// A soft sine note with a quick attack and a ringing tail.
function tone(a: AudioContext, at: number, freq: number, length: number, gain: number) {
  const osc = a.createOscillator();
  osc.type = "sine";
  osc.frequency.value = freq;
  const g = a.createGain();
  g.gain.setValueAtTime(0, at);
  g.gain.linearRampToValueAtTime(gain, at + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, at + length);
  osc.connect(g).connect(a.destination);
  osc.start(at);
  osc.stop(at + length + 0.05);
}

const BUZZ: Record<Sound, number | number[]> = {
  draw: 0,
  discard: 8,
  call: 25,
  riichi: [15, 40, 15],
  win: [30, 50, 60],
  bonus: 12,
};

export function play(sound: Sound) {
  if (muted) return;
  const buzz = BUZZ[sound];
  if (buzz && "vibrate" in navigator) navigator.vibrate(buzz);
  if (!ctx || ctx.state !== "running") return; // not woken by a tap yet
  const a = ctx;
  const t = a.currentTime + 0.005;
  switch (sound) {
    case "draw":
      clack(a, t, { freq: 2600, q: 2.5, length: 0.05, gain: 0.35 });
      break;
    case "discard":
      clack(a, t, { freq: 1900, q: 1.8, length: 0.09, gain: 0.8 });
      clack(a, t + 0.035, { freq: 2400, q: 3, length: 0.05, gain: 0.3 });
      break;
    case "call":
      clack(a, t, { freq: 900, q: 1.4, length: 0.12, gain: 1 });
      clack(a, t + 0.06, { freq: 1300, q: 2, length: 0.1, gain: 0.7 });
      break;
    case "riichi":
      tone(a, t, 1318.5, 0.9, 0.18);
      tone(a, t, 2637, 0.5, 0.05);
      break;
    case "win":
      [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone(a, t + i * 0.09, f, 0.7, 0.16));
      break;
    case "bonus":
      tone(a, t, 987.77, 0.35, 0.12);
      tone(a, t + 0.07, 1318.5, 0.4, 0.1);
      break;
  }
}
