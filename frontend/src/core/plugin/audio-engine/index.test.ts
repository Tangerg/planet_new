import { describe, expect, it, vi } from "vitest";

import { definePlugin, disposeSymbol } from "dougong";
import { PlayState } from "@domain/model/play-state";
import type { Track } from "@domain/model/track";
import { ProviderId } from "@domain/model/provider-id";

import { audioRuntimePlugin, CURRENT_TRACK_CHANGED, PLAY_STATE_CHANGED } from "../../kernel";
import { startTestHost } from "../../testing/startTestHost";
import type { MediaAnalysisSourceResolver } from "../media-source";
import { audioEnginePlugin } from "./index";

function makeProbeElement() {
  const probe = {
    src: "",
    preload: "",
    crossOrigin: "",
    currentTime: 0,
    play: vi.fn<() => Promise<void>>(async () => {}),
    pause: vi.fn<() => void>(),
    load: vi.fn<() => void>(),
    removeAttribute: vi.fn<(name: string) => void>((name) => {
      if (name === "src") probe.src = "";
    }),
  };
  return probe;
}

function makeAudioRuntime() {
  const connect = () => ({
    connect: vi.fn<(node: unknown) => void>(),
    disconnect: vi.fn<() => void>(),
  });
  const node = connect();
  const gain = { gain: { value: 1 }, ...connect() };
  const probes: ReturnType<typeof makeProbeElement>[] = [];
  const runtime = {
    audioElement: { currentTime: 0 } as HTMLAudioElement,
    audioContext: {
      state: "running",
      destination: {},
      resume: vi.fn<() => Promise<void>>(async () => {}),
      createMediaElementSource: () => node,
      createAnalyser: () => node,
      createGain: () => gain,
    } as unknown as AudioContext,
    createAnalysisElement: () => {
      const probe = makeProbeElement();
      probes.push(probe);
      return probe as unknown as HTMLAudioElement;
    },
    [disposeSymbol]: () => undefined,
  };
  return { runtime, probes };
}

const track = (id: string, playUrl: string): Track => ({
  providerId: ProviderId.of("test"),
  id,
  playbackId: id,
  name: id,
  durationMs: 1000,
  artists: [],
  playUrl,
});

/** Drain the microtask queue that carries a spawned load. */
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

async function mount(resolveAnalysisSource: MediaAnalysisSourceResolver) {
  const { runtime, probes } = makeAudioRuntime();
  let announce!: (current: Track | undefined) => Promise<void>;
  let play!: () => Promise<void>;
  let pause!: () => Promise<void>;

  const host = await startTestHost((initial) => {
    initial.install("audio", { plugin: audioRuntimePlugin(() => runtime) });
    initial.install("analyser", { plugin: audioEnginePlugin({ resolveAnalysisSource }) });
    initial.install("driver", {
      plugin: definePlugin({
        name: "test.track-driver",
        setup({ events }) {
          announce = (current) => events.emit(CURRENT_TRACK_CHANGED, current);
          play = () => events.emit(PLAY_STATE_CHANGED, PlayState.PLAYING);
          pause = () => events.emit(PLAY_STATE_CHANGED, PlayState.PAUSED);
        },
      }),
    });
  });

  return { host, probes, announce, play, pause, audioContext: runtime.audioContext };
}

describe("audio engine plugin", () => {
  it("does not request a URL for a track cancelled before the task starts", async () => {
    const resolve = vi.fn<MediaAnalysisSourceResolver>((url) => url);
    const { probes, announce } = await mount(resolve);
    await Promise.all([announce(track("first", "provider:first")), announce(undefined)]);
    await flush();
    expect(resolve).not.toHaveBeenCalled();
    expect(probes).toHaveLength(0);
  });

  it("falls back to the provider URL when analysis URL resolution fails", async () => {
    const { probes, announce } = await mount(async () => {
      throw new Error("proxy unavailable");
    });
    await announce(track("first", "provider:first"));
    await flush();
    expect(probes[0].src).toBe("provider:first");
    expect(probes[0].play).not.toHaveBeenCalled();
  });

  it("follows a play event that arrived before the track", async () => {
    const resolve = vi.fn<MediaAnalysisSourceResolver>(() => "loopback:track");
    const { probes, announce, play } = await mount(resolve);
    await play();
    await announce(track("song", "provider:track"));
    await flush();
    expect(resolve).toHaveBeenCalledWith("provider:track");
    expect(probes[0].src).toBe("loopback:track");
    expect(probes[0].play).toHaveBeenCalledOnce();
  });

  it("waits for the new analysis URL before following a play event", async () => {
    const pending = Promise.withResolvers<string>();
    const { probes, announce, play } = await mount((url) =>
      url === "provider:second" ? pending.promise : url,
    );
    await announce(track("first", "provider:first"));
    await flush();
    const probe = probes[0];

    await announce(track("second", "provider:second"));
    await play();
    await flush();
    expect(probe.play).not.toHaveBeenCalled();

    pending.resolve("loopback:second");
    await flush();
    expect(probe.src).toBe("loopback:second");
    expect(probe.play).toHaveBeenCalledOnce();
  });

  it("keeps a paused probe silent when the audio context resumes late", async () => {
    const { probes, announce, play, pause, audioContext } = await mount((url) => url);
    await announce(track("first", "provider:first"));
    await flush();
    const ready = Promise.withResolvers<void>();
    Object.defineProperty(audioContext, "state", { value: "suspended" });
    vi.mocked(audioContext.resume).mockReturnValueOnce(ready.promise);
    await play();
    expect(audioContext.resume).toHaveBeenCalledOnce();
    await pause();
    ready.resolve();
    await flush();
    expect(probes[0].play).not.toHaveBeenCalled();
  });

  it("lets a newer track supersede a load whose analysis URL is still resolving", async () => {
    const first = Promise.withResolvers<string>();
    const resolveAnalysisSource = vi
      .fn<MediaAnalysisSourceResolver>()
      .mockReturnValueOnce(first.promise)
      .mockResolvedValueOnce("loopback:second");
    const { probes, announce } = await mount(resolveAnalysisSource);

    await announce(track("first", "provider:first"));
    await announce(track("second", "provider:second"));
    await flush();

    expect(probes).toHaveLength(1);
    expect(probes[0].src).toBe("loopback:second");

    // The stale resolve lands late; disposing its Task already aborted the signal.
    first.resolve("loopback:first");
    await flush();
    expect(probes[0].src).toBe("loopback:second");
  });

  it("abandons a load still in the air when the graph stops", async () => {
    const pending = Promise.withResolvers<string>();
    const { host, probes, announce } = await mount(() => pending.promise);

    await announce(track("first", "provider:first"));
    await flush();
    // The probe element is only built once a URL resolves, so nothing yet.
    expect(probes).toHaveLength(0);

    // Lifetime teardown disposes spawned tasks before running cleanups, so the
    // resolve that lands afterwards must not reach the released probe. Were the
    // signal not aborted, this would build an element and load it.
    await host.stop();
    pending.resolve("loopback:first");
    await flush();

    expect(probes).toHaveLength(0);
  });

  it("ignores a failed play after the probe and plugin logger have been released", async () => {
    const pending = Promise.withResolvers<void>();
    const { host, probes, announce, play } = await mount(async (url) => url);
    await announce(track("first", "provider:first"));
    await flush();
    const probe = probes[0];
    probe.play.mockReturnValueOnce(pending.promise);
    await play();
    expect(probe.play).toHaveBeenCalledOnce();

    await host.stop();
    probe.pause.mockClear();
    pending.reject(new Error("device closed"));
    await flush();
    expect(probe.pause).not.toHaveBeenCalled();
  });
});
