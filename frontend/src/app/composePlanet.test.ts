import { describe, expect, it, vi } from "vitest";

import { definePlugin, disposeSymbol } from "dougong";
import { service } from "dougong/contracts";
import type { AudioRuntimeFactory } from "@core";
import { AUDIO_ANALYSER, MUSIC_SOURCES, PROVIDER_REGISTRY } from "@core/plugin";
import { PLAY_QUEUE, PROGRESS, RepeatMode, TRANSPORT, VOLUME_CONTROL } from "@contexts/playback";
import { LocalMusic } from "@providers";
import { usePlayQueueStore } from "@/store/playqueue";
import { composePlanet } from "./composePlanet";

class FakeAudioElement extends EventTarget {
  src = "";
  currentTime = 0;
  duration = Number.NaN;
  volume = 1;
  readonly play = vi.fn<() => Promise<void>>().mockResolvedValue(undefined);
  readonly pause = vi.fn<() => void>();
}

function audioRuntime() {
  const audioElement = new FakeAudioElement();
  const dispose = vi.fn<() => void>();
  const runtime = {
    audioElement: audioElement as unknown as HTMLAudioElement,
    audioContext: {} as AudioContext,
    createAnalysisElement: () => new FakeAudioElement() as unknown as HTMLAudioElement,
    [disposeSymbol]: dispose,
  };
  return { audioElement, dispose, runtime };
}

/** Drain the microtask queue that carries an un-awaited kernel broadcast. */
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("application kernel composition", () => {
  it("keeps plugin diagnostics and reports a background failure once", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const failure = new Error("task failed");
    const plugin = definePlugin({
      name: "test.diagnostics",
      setup({ logger, lifetime }) {
        logger.warn("provider warning", "details");
        lifetime.spawn(async () => {
          throw failure;
        });
      },
    });
    const provider = new LocalMusic();
    await using host = await composePlanet({
      providers: [provider],
      activeProviderId: provider.providerId,
      createAudio: () => audioRuntime().runtime,
      random: { next: () => 0.5 },
      resolveAnalysisSource: async (url) => url,
      extend: (change) => change.install("diagnostics", { plugin }),
    });

    await flush();
    expect(host.status).toBe("running");
    expect(warn).toHaveBeenCalledWith(
      "provider warning",
      expect.objectContaining({ installationId: "diagnostics", pluginName: "test.diagnostics" }),
      "details",
    );
    expect(error).toHaveBeenCalledExactlyOnceWith(failure);
  });

  it("pins kernel-seeded playback state into the store before React can subscribe", async () => {
    const audio = audioRuntime();
    audio.audioElement.volume = 0.4;
    const provider = new LocalMusic();
    const host = await composePlanet({
      providers: [provider],
      activeProviderId: provider.providerId,
      createAudio: () => audio.runtime,
      random: { next: () => 0.5 },
      resolveAnalysisSource: async (url) => url,
    });

    expect(usePlayQueueStore.getState().volume).toBe(40);

    host.useSync(PLAY_QUEUE, (queue) => {
      queue.toggleShuffle();
      queue.cycleRepeat();
    });
    await flush();
    expect(usePlayQueueStore.getState().shuffle).toBe(true);
    expect(usePlayQueueStore.getState().repeat).not.toBe(RepeatMode.OFF);

    await host.stop();
  });

  it("assembles the real provider/playback graph and releases it on stop", async () => {
    const audio = audioRuntime();
    const provider = new LocalMusic();
    const addListener = vi.spyOn(audio.audioElement, "addEventListener");
    const removeListener = vi.spyOn(audio.audioElement, "removeEventListener");
    const host = await composePlanet({
      providers: [provider],
      activeProviderId: provider.providerId,
      createAudio: () => audio.runtime,
      random: { next: () => 0.5 },
      resolveAnalysisSource: async (url) => url,
    });

    host.useSync(PROVIDER_REGISTRY, (registry) => {
      expect(registry.providers).toHaveLength(1);
      expect(registry.active?.providerId).toBe(provider.providerId);
    });
    host.useSync(TRANSPORT, (transport) => expect(transport).toBeDefined());
    host.useSync(PLAY_QUEUE, (queue) => expect(queue).toBeDefined());
    host.useSync(VOLUME_CONTROL, (volume) => expect(volume).toBeDefined());
    host.useSync(PROGRESS, (progress) => expect(progress).toBeDefined());
    host.useSync(AUDIO_ANALYSER, (analyser) => expect(analyser).toBeDefined());
    // ended + error (playback) + timeupdate + durationchange (progress).
    expect(addListener).toHaveBeenCalledTimes(4);

    await host.stop();

    const unavailable = expect.objectContaining({ code: "SERVICE_UNAVAILABLE" });
    expect(() => host.useSync(PROVIDER_REGISTRY, (registry) => registry.active)).toThrow(
      unavailable,
    );
    expect(() => host.useSync(TRANSPORT, (transport) => transport.pause())).toThrow(unavailable);
    expect(removeListener).toHaveBeenCalledTimes(4);
    expect(audio.dispose).toHaveBeenCalledTimes(1);
  });

  it("does not acquire audio when a required service is missing from the plan", async () => {
    const createAudio = vi.fn<AudioRuntimeFactory>(() => audioRuntime().runtime);
    const provider = new LocalMusic();
    const extension = definePlugin({
      name: "test.missing-dependency",
      requires: { missing: service<string>("test/missing") },
      setup() {},
    });

    await expect(
      composePlanet({
        providers: [provider],
        activeProviderId: provider.providerId,
        createAudio,
        random: { next: () => 0.5 },
        resolveAnalysisSource: async (url) => url,
        extend: (change) => change.install("extension", { plugin: extension }),
      }),
    ).rejects.toThrow("test/missing");
    expect(createAudio).not.toHaveBeenCalled();
  });

  it("releases the started graph if the initial playback snapshot fails", async () => {
    const audio = audioRuntime();
    const provider = new LocalMusic();
    const before = usePlayQueueStore.getState();
    const failure = new Error("cannot read duration");
    Object.defineProperty(audio.audioElement, "duration", {
      get() {
        throw failure;
      },
    });

    await expect(
      composePlanet({
        providers: [provider],
        activeProviderId: provider.providerId,
        createAudio: () => audio.runtime,
        random: { next: () => 0.5 },
        resolveAnalysisSource: async (url) => url,
      }),
    ).rejects.toBe(failure);

    expect(audio.dispose).toHaveBeenCalledOnce();
    expect(usePlayQueueStore.getState()).toBe(before);
  });

  it("rolls the whole graph back when an app extension fails to start", async () => {
    const before = usePlayQueueStore.getState();
    const audio = audioRuntime();
    audio.audioElement.volume = 0.23;
    const provider = new LocalMusic();
    const failure = new Error("extension startup failed");
    const failing = definePlugin({
      name: "test.failing-app-extension",
      requires: { sources: MUSIC_SOURCES, volume: VOLUME_CONTROL, progress: PROGRESS },
      setup() {
        throw failure;
      },
    });

    await expect(
      composePlanet({
        providers: [provider],
        activeProviderId: provider.providerId,
        createAudio: () => audio.runtime,
        random: { next: () => 0.5 },
        resolveAnalysisSource: async (url) => url,
        extend: (change) => change.install("extension", { plugin: failing }),
      }),
    ).rejects.toMatchObject({
      code: "TRANSITION_FAILED",
      cause: failure,
      details: { outcome: "restored" },
    });
    // The transaction is all-or-nothing: no Instance survives a failed start,
    // so the audio runtime this composition took ownership of is released too.
    expect(audio.dispose).toHaveBeenCalledTimes(1);
    expect(usePlayQueueStore.getState()).toBe(before);
  });
});
