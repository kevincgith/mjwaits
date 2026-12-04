// The audio started afresh when an iPhone leaves it stuck or frozen - and
// only then (see audio in sound.ts).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

class FakeContext {
  static made: FakeContext[] = [];
  state: string = "running";
  currentTime = 0;
  onstatechange: (() => void) | null = null;
  constructor() {
    FakeContext.made.push(this);
  }
  resume() {
    return Promise.resolve();
  }
  close() {
    this.state = "closed";
    return Promise.resolve();
  }
  set(state: string) {
    this.state = state;
    this.onstatechange?.();
  }
}

let now = 0;
let visibility = "visible";
const onVisibility: (() => void)[] = [];
const session = { type: "auto" };

async function load() {
  vi.resetModules();
  return import("./sound");
}

beforeEach(() => {
  FakeContext.made = [];
  now = 0;
  visibility = "visible";
  onVisibility.length = 0;
  session.type = "auto";
  vi.stubGlobal("window", { AudioContext: FakeContext });
  vi.stubGlobal("document", {
    get visibilityState() {
      return visibility;
    },
    addEventListener: (_: string, fn: () => void) => onVisibility.push(fn),
  });
  vi.stubGlobal("navigator", { audioSession: session });
  vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {} });
  vi.spyOn(performance, "now").mockImplementation(() => now);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const latest = () => FakeContext.made[FakeContext.made.length - 1];
const hide = () => {
  visibility = "hidden";
  onVisibility.forEach((fn) => fn());
};
const show = () => {
  visibility = "visible";
  onVisibility.forEach((fn) => fn());
};

describe("the audio started afresh", () => {
  it("keeps healthy audio, its clock moving between taps", async () => {
    const { wakeAudio } = await load();
    wakeAudio();
    now = 5000;
    latest().currentTime = 5;
    wakeAudio();
    expect(FakeContext.made).toHaveLength(1);
  });

  it("starts afresh after taps that find it still asleep", async () => {
    const { wakeAudio } = await load();
    wakeAudio();
    latest().state = "interrupted";
    wakeAudio();
    wakeAudio();
    expect(FakeContext.made).toHaveLength(1);
    wakeAudio();
    expect(FakeContext.made).toHaveLength(2);
  });

  it("starts afresh when it says running with its clock stood still", async () => {
    const { wakeAudio } = await load();
    wakeAudio();
    now = 3000;
    wakeAudio();
    expect(FakeContext.made).toHaveLength(2);
  });

  it("doesn't take a clock stopped off screen for frozen", async () => {
    const { wakeAudio } = await load();
    wakeAudio();
    hide();
    now = 60_000;
    show();
    wakeAudio();
    expect(FakeContext.made).toHaveLength(1);
    // (Still frozen at the next tap after that: then it is.)
    now = 62_000;
    wakeAudio();
    expect(FakeContext.made).toHaveLength(2);
  });

  it("doesn't take a clock stopped while asleep for frozen", async () => {
    const { wakeAudio } = await load();
    wakeAudio();
    latest().set("suspended");
    now = 30_000;
    latest().set("running");
    wakeAudio();
    expect(FakeContext.made).toHaveLength(1);
  });

  it("never starts afresh under an open microphone", async () => {
    const { wakeAudio, audioSession, usualAudioSession } = await load();
    wakeAudio();
    audioSession("play-and-record");
    now = 3000;
    wakeAudio();
    expect(FakeContext.made).toHaveLength(1);
    usualAudioSession();
    now = 6000;
    wakeAudio();
    expect(FakeContext.made).toHaveLength(2);
  });
});

describe("the iPhone's audio session", () => {
  it("plays as media only at an online table", async () => {
    const { wakeAudio, playLoud } = await load();
    wakeAudio();
    expect(session.type).toBe("ambient");
    playLoud(true);
    expect(session.type).toBe("playback");
    playLoud(false);
    expect(session.type).toBe("ambient");
  });

  it("leaves an open microphone's session alone, and the mic closing puts it right", async () => {
    const { audioSession, playLoud, usualAudioSession } = await load();
    playLoud(true);
    audioSession("play-and-record");
    playLoud(false);
    expect(session.type).toBe("play-and-record");
    usualAudioSession();
    expect(session.type).toBe("ambient");
  });
});
