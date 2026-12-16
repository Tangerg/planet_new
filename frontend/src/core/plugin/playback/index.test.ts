import { describe, expect, it, vi } from "vitest";

import { definePlugin } from "dougong";
import type { Event } from "dougong/contracts";
import type { Track, TrackPlayUrl } from "@domain/model/track";
import { PlayState } from "@domain/model/play-state";
import { ProviderId } from "@domain/model/provider-id";
import type { PlaybackResolver } from "@domain/ports/playback";

import { PLAY_STATE_CHANGED, TRACK_ENDED, type Broadcast } from "../../kernel";
import { startTestHost } from "../../testing/startTestHost";
import type { ProviderRegistryPort } from "../provider-registry";
import { AudioPlaybackAdapter } from "./index";

const PROVIDER = ProviderId.of("test");

const track = (id: string, playUrl?: string): Track => ({
  providerId: PROVIDER,
  id,
  playbackId: id,
  name: id,
  durationMs: 1000,
  artists: [],
  playUrl,
});

function makeAudioElement() {
  return {
    src: "",
    currentSrc: "",
    play: vi.fn<() => Promise<void>>(async () => {}),
    pause: vi.fn<() => void>(),
    addEventListener: vi.fn<() => void>(),
    removeEventListener: vi.fn<() => void>(),
  } as unknown as HTMLAudioElement;
}

/** Provider registry stub exposing one full-URL playback resolver. */
function makeProviders(resolve?: PlaybackResolver["resolve"]): ProviderRegistryPort {
  const provider = resolve
    ? {
        playback: {
          providerId: PROVIDER,
          diagnosticName: "test",
          policy: { canResolveFullPlayback: true, canUsePreviewPlayback: false },
          resolve,
        } satisfies PlaybackResolver,
      }
    : null;
  return {
    active: provider,
    providers: provider ? [provider] : [],
    get: (id: ProviderId) => (id === PROVIDER ? provider : null),
    setActive: () => false,
  } as unknown as ProviderRegistryPort;
}

async function mount(opts?: { resolve?: PlaybackResolver["resolve"]; next?: () => void }) {
  const facts: { fact: Event<unknown>; payload: unknown }[] = [];
  const broadcast: Broadcast = (fact, ...payload) => {
    facts.push({ fact: fact as Event<unknown>, payload: payload[0] });
  };
  const audioElement = makeAudioElement();
  let adapter!: AudioPlaybackAdapter;
  const host = await startTestHost((change) => {
    change.install("transport", {
      plugin: definePlugin({
        name: "test.transport",
        setup({ lifetime }) {
          adapter = new AudioPlaybackAdapter({
            audioElement,
            providers: makeProviders(opts?.resolve),
            queue: { next: opts?.next ?? (() => {}) },
            broadcast,
            spawn: lifetime.spawn,
          });
          lifetime.use(adapter);
        },
      }),
    });
  });

  const stated = <T>(fact: Event<T>): T[] =>
    facts.filter((entry) => entry.fact === fact).map((entry) => entry.payload as T);

  return { host, adapter, audioElement, states: () => stated(PLAY_STATE_CHANGED), stated };
}

/** Pull a registered DOM listener off the mocked audio element. */
function listener(audioElement: HTMLAudioElement, event: string): () => void {
  const calls = (
    audioElement.addEventListener as unknown as { mock: { calls: [string, () => void][] } }
  ).mock.calls;
  return calls.find(([name]) => name === event)?.[1] ?? (() => {});
}

/** Flush the async re-resolve chain. */
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("AudioPlaybackAdapter", () => {
  it("loads the provider playUrl directly into the audible audio element", async () => {
    const { adapter, audioElement, states } = await mount();

    adapter.onCurrentChanged(track("song", "provider:url"));
    await Promise.resolve();

    expect(audioElement.src).toBe("provider:url");
    expect(audioElement.play).toHaveBeenCalledTimes(1);
    expect(states().at(-1)).toBe(PlayState.PLAYING);
  });

  it("stops playback when the current track has no playable URL", async () => {
    const { adapter, audioElement, states } = await mount();
    audioElement.src = "provider:url";

    adapter.onCurrentChanged(track("song"));

    expect(audioElement.pause).toHaveBeenCalled();
    expect(audioElement.src).toBe("");
    expect(states().at(-1)).toBe(PlayState.STOPPED);
  });

  it("marks playback stopped before broadcasting that the track ended", async () => {
    const { audioElement, states, stated } = await mount();

    listener(audioElement, "ended")();

    expect(states().at(-1)).toBe(PlayState.STOPPED);
    expect(stated(TRACK_ENDED)).toHaveLength(1);
  });

  it("reports a rejected play request through the playback state", async () => {
    const { adapter, audioElement, states } = await mount();
    audioElement.src = "provider:url";
    vi.mocked(audioElement.play).mockRejectedValueOnce(new Error("playback denied"));

    adapter.resume();
    await flush();

    expect(states()).toEqual([PlayState.STOPPED]);
  });

  it("states nothing further once released, including a pending play continuation", async () => {
    const { host, adapter, audioElement, states } = await mount();
    const pendingPlay = Promise.withResolvers<void>();
    vi.mocked(audioElement.play).mockReturnValueOnce(pendingPlay.promise);
    audioElement.src = "provider:url";

    expect(adapter.resume()).toBeUndefined();
    await host.stop();
    pendingPlay.resolve();

    await flush();
    expect(states()).toEqual([]);
  });

  it("refreshes an expired URL only once per track", async () => {
    const resolve = vi.fn<PlaybackResolver["resolve"]>(async (ids) =>
      ids.map((playbackId) => ({ playbackId, playUrl: `fresh://${playbackId}` })),
    );
    const next = vi.fn<() => void>();
    const { adapter, audioElement } = await mount({ resolve, next });
    adapter.onCurrentChanged(track("song", "stale://song"));
    (audioElement as { currentSrc: string }).currentSrc = "stale://song";

    listener(audioElement, "error")();
    await flush();

    expect(resolve).toHaveBeenCalledWith(["song"]);
    expect(audioElement.src).toBe("fresh://song");
    expect(next).not.toHaveBeenCalled();

    listener(audioElement, "error")();
    await flush();
    expect(resolve).toHaveBeenCalledOnce();
    expect(next).toHaveBeenCalledOnce();

    adapter.onCurrentChanged(track("other", "stale://other"));
    listener(audioElement, "error")();
    await flush();
    expect(audioElement.src).toBe("fresh://other");
  });

  it("drops a completed refresh when the track switches before the task resumes", async () => {
    const pending = Promise.withResolvers<TrackPlayUrl[]>();
    const { adapter, audioElement } = await mount({ resolve: () => pending.promise });
    adapter.onCurrentChanged(track("first", "stale://first"));
    (audioElement as { currentSrc: string }).currentSrc = audioElement.src;
    listener(audioElement, "error")();
    await flush();

    pending.resolve([{ playbackId: "first", playUrl: "fresh://first" }]);
    await pending.promise;
    await Promise.resolve();
    adapter.onCurrentChanged(track("second", "provider:second"));
    await flush();
    expect(audioElement.src).toBe("provider:second");
  });

  it("does not restore an expired stream after a track switch", async () => {
    const pending = Promise.withResolvers<TrackPlayUrl[]>();
    const resolve = vi.fn<PlaybackResolver["resolve"]>(() => pending.promise);
    const next = vi.fn<() => void>();
    const { adapter, audioElement } = await mount({ resolve, next });
    adapter.onCurrentChanged(track("first", "stale://first"));
    (audioElement as { currentSrc: string }).currentSrc = audioElement.src;
    listener(audioElement, "error")();
    await flush();
    expect(resolve).toHaveBeenCalledWith(["first"]);

    adapter.onCurrentChanged(track("second", "provider:second"));
    pending.resolve([{ playbackId: "first", playUrl: "fresh://first" }]);
    await flush();
    expect(audioElement.src).toBe("provider:second");
    expect(next).not.toHaveBeenCalled();
  });

  it("stops without waiting for late stream recovery", async () => {
    const pending = Promise.withResolvers<TrackPlayUrl[]>();
    const resolve = vi.fn<PlaybackResolver["resolve"]>(() => pending.promise);
    const next = vi.fn<() => void>();
    const { host, adapter, audioElement } = await mount({ resolve, next });
    adapter.onCurrentChanged(track("first", "stale://first"));
    (audioElement as { currentSrc: string }).currentSrc = audioElement.src;
    listener(audioElement, "error")();
    await flush();
    expect(resolve).toHaveBeenCalledOnce();

    await host.stop();
    pending.reject(new Error("late failure"));
    await flush();
    expect(audioElement.src).toBe("");
    expect(next).not.toHaveBeenCalled();
  });

  it("skips to the next track when a fresh URL can't be resolved", async () => {
    const next = vi.fn<() => void>();
    const { adapter, audioElement } = await mount({ resolve: async () => [], next });
    adapter.onCurrentChanged(track("dead", "stale://dead"));
    (audioElement as { currentSrc: string }).currentSrc = "stale://dead";

    listener(audioElement, "error")();
    await flush();

    expect(next).toHaveBeenCalledTimes(1);
  });

  it("ignores the empty-source error from a stop() reset", async () => {
    const next = vi.fn<() => void>();
    const resolve = vi.fn<PlaybackResolver["resolve"]>(async () => []);
    const { audioElement } = await mount({ resolve, next }); // currentSrc stays ""

    listener(audioElement, "error")();

    expect(resolve).not.toHaveBeenCalled();
    expect(next).not.toHaveBeenCalled();
  });
});
