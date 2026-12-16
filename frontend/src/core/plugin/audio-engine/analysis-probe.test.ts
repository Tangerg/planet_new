import { describe, expect, it, vi } from "vitest";
import { createCancellation } from "dougong";

import type { MediaAnalysisSourceResolver } from "../media-source";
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
  resolveAnalysisSource,
}: {
  state?: AudioContextState;
  mainTime?: number;
  probeTime?: number;
  resolveAnalysisSource?: MediaAnalysisSourceResolver;
} = {}) {
  const createdProbe = makeProbeElement(probeTime);
  const playbackElement = { currentTime: mainTime } as HTMLAudioElement;
  const audio = makeAudioContext(state);
  const subject = new AudioAnalysisProbe({
    audioContext: audio.audioContext,
    playbackElement,
    resolveAnalysisSource,
    createProbeElement: () => createdProbe,
    clock: { now: () => 2_000 },
  });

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

  it("loads the resolved analysis URL and plays only when playback is active", async () => {
    const resolveAnalysisSource: MediaAnalysisSourceResolver = vi.fn<
      (playUrl: string) => Promise<string>
    >(async () => "loopback:track");
    const { subject, createdProbe, audioContext } = makeFixture({
      state: "suspended",
      mainTime: 12,
      resolveAnalysisSource,
    });

    using owner = createCancellation();
    await subject.load("provider:track", () => true, owner.signal);

    expect(resolveAnalysisSource).toHaveBeenCalledWith("provider:track");
    expect(createdProbe.src).toBe("loopback:track");
    expect(createdProbe.crossOrigin).toBe("anonymous");
    expect(createdProbe.load).toHaveBeenCalled();
    expect(audioContext.resume).toHaveBeenCalled();
    expect(createdProbe.play).toHaveBeenCalled();
    expect(createdProbe.currentTime).toBe(12);
  });

  it("falls back to the provider URL when analysis URL resolution fails", async () => {
    const resolveAnalysisSource: MediaAnalysisSourceResolver = vi.fn<
      (playUrl: string) => Promise<string>
    >(async () => {
      throw new Error("proxy unavailable");
    });
    const { subject, createdProbe } = makeFixture({ resolveAnalysisSource });

    using owner = createCancellation();
    await subject.load("provider:track", () => false, owner.signal);

    expect(createdProbe.src).toBe("provider:track");
    expect(createdProbe.play).not.toHaveBeenCalled();
  });

  it("does not resolve an analysis URL after cancellation", async () => {
    const resolveAnalysisSource = vi.fn<MediaAnalysisSourceResolver>();
    const { subject, createdProbe } = makeFixture({ resolveAnalysisSource });
    using owner = createCancellation();
    owner.abort();
    await subject.load("provider:first", () => true, owner.signal);
    expect(resolveAnalysisSource).not.toHaveBeenCalled();
    expect(createdProbe.load).not.toHaveBeenCalled();
  });

  it("does not let a superseded async load overwrite the newest source", async () => {
    const first = Promise.withResolvers<string>();
    const resolveAnalysisSource: MediaAnalysisSourceResolver = vi
      .fn<(playUrl: string) => Promise<string>>()
      .mockReturnValueOnce(first.promise)
      .mockResolvedValueOnce("loopback:second");
    const { subject, createdProbe } = makeFixture({ resolveAnalysisSource });

    // The owner of the race declares it: superseding aborts the older load.
    using superseded = createCancellation();
    using current = createCancellation();
    const firstLoad = subject.load("provider:first", () => false, superseded.signal);
    superseded.abort();
    await subject.load("provider:second", () => false, current.signal);

    expect(createdProbe.src).toBe("loopback:second");
    first.resolve("loopback:first");
    await firstLoad;

    expect(createdProbe.src).toBe("loopback:second");
  });

  it("abandons a pending load once its signal is aborted", async () => {
    const first = Promise.withResolvers<string>();
    const resolveAnalysisSource: MediaAnalysisSourceResolver = vi.fn<
      (playUrl: string) => Promise<string>
    >(() => first.promise);
    const { subject, createdProbe } = makeFixture({ resolveAnalysisSource });

    // What a Lifetime does at teardown: abort the spawned load, then release
    // the probe. The kernel disposes tasks before cleanups, so this is the order.
    using owner = createCancellation();
    const load = subject.load("provider:first", () => true, owner.signal);
    owner.abort();
    subject.dispose();
    first.resolve("loopback:first");
    await load;

    expect(createdProbe.src).toBe("");
    expect(createdProbe.load).not.toHaveBeenCalled();
    expect(createdProbe.play).not.toHaveBeenCalled();
  });

  it("does not start stale playback when the audio context resumes after cancellation", async () => {
    const { subject, createdProbe, audioContext } = makeFixture({ state: "suspended" });
    const resuming = Promise.withResolvers<void>();
    const ready = Promise.withResolvers<void>();
    vi.mocked(audioContext.resume).mockImplementationOnce(() => {
      resuming.resolve();
      return ready.promise;
    });
    using owner = createCancellation();
    const load = subject.load("provider:first", () => true, owner.signal);
    await resuming.promise;
    owner.abort(new Error("track changed"));
    ready.resolve();
    await load;
    expect(createdProbe.play).not.toHaveBeenCalled();
  });

  it("keeps a paused probe silent if its audio context resumes late", async () => {
    const { subject, createdProbe, audioContext } = makeFixture({ state: "suspended" });
    using owner = createCancellation();
    await subject.load("provider:first", () => false, owner.signal);
    const ready = Promise.withResolvers<void>();
    vi.mocked(audioContext.resume).mockReturnValueOnce(ready.promise);

    const play = subject.play(owner.signal);
    expect(audioContext.resume).toHaveBeenCalledOnce();
    subject.pause();
    ready.resolve();
    await play;
    expect(createdProbe.play).not.toHaveBeenCalled();
  });

  it("clears media and disconnects graph on dispose", () => {
    const { subject, createdProbe, source, analyser, gain } = makeFixture();

    subject.analyser();
    subject.dispose();

    expect(createdProbe.pause).toHaveBeenCalled();
    expect(createdProbe.removeAttribute).toHaveBeenCalledWith("src");
    expect(createdProbe.load).toHaveBeenCalled();
    expect(source.disconnect).toHaveBeenCalled();
    expect(analyser.disconnect).toHaveBeenCalled();
    expect(gain.disconnect).toHaveBeenCalled();
  });
});
