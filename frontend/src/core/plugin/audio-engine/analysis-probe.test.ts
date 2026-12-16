import { describe, expect, it, vi } from "vitest";
import { createCancellation, disposeSymbol } from "dougong";

import { AudioAnalysisProbe } from "./analysis-probe";

function makeProbeElement(currentTime = 0) {
  const probe = {
    src: "",
    preload: "",
    crossOrigin: "",
    currentTime,
    play: vi.fn<() => Promise<void>>(async () => {}),
    pause: vi.fn<() => void>(),
    load: vi.fn<() => void>(),
    removeAttribute: vi.fn<(name: string) => void>((name) => {
      if (name === "src") probe.src = "";
    }),
  };
  return probe as unknown as HTMLAudioElement;
}

function makeAudioContext(state: AudioContextState = "running") {
  const source = {
    connect: vi.fn<(node: unknown) => void>(),
    disconnect: vi.fn<() => void>(),
  };
  const analyser = {
    connect: vi.fn<(node: unknown) => void>(),
    disconnect: vi.fn<() => void>(),
  };
  const gain = {
    gain: { value: 1 },
    connect: vi.fn<(node: unknown) => void>(),
    disconnect: vi.fn<() => void>(),
  };
  const audioContext = {
    state,
    destination: {},
    resume: vi.fn<() => Promise<void>>(async () => {}),
    createMediaElementSource: vi.fn<(element: HTMLMediaElement) => typeof source>(() => source),
    createAnalyser: vi.fn<() => typeof analyser>(() => analyser),
    createGain: vi.fn<() => typeof gain>(() => gain),
  } as unknown as AudioContext;

  return { audioContext, source, analyser, gain };
}

function makeFixture({
  state = "running",
  mainTime = 0,
  probeTime = 0,
}: {
  state?: AudioContextState;
  mainTime?: number;
  probeTime?: number;
} = {}) {
  const createdProbe = makeProbeElement(probeTime);
  const playbackElement = { currentTime: mainTime } as HTMLAudioElement;
  const audio = makeAudioContext(state);
  const subject = new AudioAnalysisProbe(
    {
      audioContext: audio.audioContext,
      audioElement: playbackElement,
      createAnalysisElement: () => createdProbe,
    },
    { now: () => 2_000 },
  );

  return { subject, createdProbe, playbackElement, ...audio };
}

describe("AudioAnalysisProbe", () => {
  it("creates a silent analysis graph once and syncs to playback time", () => {
    const { subject, createdProbe, audioContext, source, analyser, gain } = makeFixture({
      mainTime: 32,
      probeTime: 0,
    });

    expect(subject.analyser()).toBe(analyser);
    expect(subject.analyser()).toBe(analyser);

    expect(audioContext.createMediaElementSource).toHaveBeenCalledTimes(1);
    expect(audioContext.createMediaElementSource).toHaveBeenCalledWith(createdProbe);
    expect(source.connect).toHaveBeenCalledWith(analyser);
    expect(analyser.connect).toHaveBeenCalledWith(gain);
    expect(gain.gain.value).toBe(0);
    expect(gain.connect).toHaveBeenCalledWith(audioContext.destination);
    expect(createdProbe.currentTime).toBe(32);
  });

  it("loads a source without starting playback until requested", async () => {
    const { subject, createdProbe, audioContext } = makeFixture({
      state: "suspended",
      mainTime: 12,
    });

    subject.load("loopback:track");
    expect(createdProbe.src).toBe("loopback:track");
    expect(createdProbe.crossOrigin).toBe("anonymous");
    expect(createdProbe.load).toHaveBeenCalled();
    expect(createdProbe.play).not.toHaveBeenCalled();

    using owner = createCancellation();
    await subject.play(owner.signal);
    expect(audioContext.resume).toHaveBeenCalled();
    expect(createdProbe.play).toHaveBeenCalled();
    expect(createdProbe.currentTime).toBe(12);
  });

  it("does not start stale playback when the audio context resumes after cancellation", async () => {
    const { subject, createdProbe, audioContext } = makeFixture({ state: "suspended" });
    const ready = Promise.withResolvers<void>();
    vi.mocked(audioContext.resume).mockReturnValueOnce(ready.promise);
    using owner = createCancellation();
    subject.load("provider:first");
    const play = subject.play(owner.signal);
    expect(audioContext.resume).toHaveBeenCalledOnce();
    owner.abort(new Error("track changed"));
    ready.resolve();
    await expect(play).rejects.toBe(owner.signal.reason);
    expect(createdProbe.play).not.toHaveBeenCalled();
  });

  it("ignores a native seek interruption but propagates a real playback failure", async () => {
    const { subject, createdProbe } = makeFixture();
    using owner = createCancellation();
    subject.load("provider:track");
    const denied = new DOMException("denied", "NotAllowedError");
    vi.mocked(createdProbe.play)
      .mockRejectedValueOnce(new DOMException("interrupted", "AbortError"))
      .mockRejectedValueOnce(denied);
    await expect(subject.play(owner.signal)).resolves.toBeUndefined();
    await expect(subject.play(owner.signal)).rejects.toBe(denied);
  });

  it("clears media and disconnects graph on dispose", () => {
    const { subject, createdProbe, source, analyser, gain } = makeFixture();

    subject.analyser();
    subject[disposeSymbol]();

    expect(createdProbe.pause).toHaveBeenCalled();
    expect(createdProbe.removeAttribute).toHaveBeenCalledWith("src");
    expect(createdProbe.load).toHaveBeenCalled();
    expect(source.disconnect).toHaveBeenCalled();
    expect(analyser.disconnect).toHaveBeenCalled();
    expect(gain.disconnect).toHaveBeenCalled();
  });
});
