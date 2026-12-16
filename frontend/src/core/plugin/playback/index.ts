import {
  asyncDisposeSymbol,
  definePlugin,
  disposeSymbol,
  type LifetimeContext,
  type Task,
} from "dougong";
import { waitForResult } from "dougong/advanced";
import { service } from "dougong/contracts";
import type { Track } from "@domain/model/track";
import { PlayState } from "@domain/model/play-state";
import type { AudioOutputPort } from "@domain/ports/playback";
import {
  AUDIO_RUNTIME,
  broadcaster,
  CURRENT_TRACK_CHANGED,
  PLAY_STATE_CHANGED,
  TRACK_ENDED,
  type Broadcast,
} from "../../kernel";
import { PROVIDER_REGISTRY, type ProviderRegistryPort } from "../provider-registry";
import { PLAY_QUEUE, type PlayQueueRuntime } from "../playqueue";

/** Audio transport (resume/pause/stop). */
export const TRANSPORT = service<AudioOutputPort>("planet/transport");

type TransportDeps = {
  readonly audioElement: HTMLAudioElement;
  readonly providers: ProviderRegistryPort;
  readonly queue: Pick<PlayQueueRuntime, "next">;
  readonly broadcast: Broadcast;
  readonly spawn: LifetimeContext["spawn"];
};

/**
 * Drives the shared <audio> element. Transport commands (resume/pause) arrive as
 * direct method calls from PlaybackService. It reacts to the current-track fact
 * by loading + playing the new track, and turns the element's native `ended`
 * into the `TRACK_ENDED` choreography fact the queue auto-advances on.
 */
export class AudioPlaybackAdapter implements AudioOutputPort {
  /** Native play() can settle after a pause, another track, or teardown. */
  private playGeneration = 0;
  /** Current track, kept so an `error` (expired stream URL) can re-resolve it. */
  private current: Track | undefined;
  /** A settled task still counts as this track's one refresh attempt. */
  private recovery?: Task;

  constructor(private readonly deps: TransportDeps) {
    this.deps.audioElement.addEventListener("ended", this.onEnded);
    this.deps.audioElement.addEventListener("error", this.onError);
  }

  resume(): void {
    const audio = this.deps.audioElement;
    const generation = ++this.playGeneration;
    if (!audio.src) {
      this.deps.broadcast(PLAY_STATE_CHANGED, PlayState.STOPPED);
      return;
    }
    const publish = (state: PlayState) => {
      if (generation === this.playGeneration) this.deps.broadcast(PLAY_STATE_CHANGED, state);
    };
    void audio.play().then(
      () => publish(PlayState.PLAYING),
      () => publish(PlayState.STOPPED),
    );
  }

  pause(): void {
    this.playGeneration += 1;
    this.deps.audioElement.pause();
    this.deps.broadcast(PLAY_STATE_CHANGED, PlayState.PAUSED);
  }

  stop(): void {
    this.halt();
    this.deps.broadcast(PLAY_STATE_CHANGED, PlayState.STOPPED);
  }

  /** Load and start whatever the queue just made current. */
  readonly onCurrentChanged = (track: Track | undefined): void => {
    void this.recovery?.[asyncDisposeSymbol]();
    this.recovery = undefined;
    this.current = track;
    // No playable URL (cleared queue, a source with no playback port, or a
    // Spotify track with no preview): stop and bail — the metadata already went out.
    if (!track?.playUrl) {
      this.stop();
      return;
    }

    this.deps.audioElement.src = track.playUrl;
    this.resume();
  };

  [disposeSymbol](): void {
    this.halt();
    this.deps.audioElement.removeEventListener("ended", this.onEnded);
    this.deps.audioElement.removeEventListener("error", this.onError);
  }

  /** Silence the element and invalidate any pending play() continuation. */
  private halt(): void {
    this.playGeneration += 1;
    this.deps.audioElement.pause();
    this.deps.audioElement.src = "";
  }

  private onEnded = (): void => {
    this.deps.broadcast(PLAY_STATE_CHANGED, PlayState.STOPPED);
    this.deps.broadcast(TRACK_ENDED);
  };

  // Provider stream URLs are short-lived, and the whole queue is resolved up front,
  // so a track reached late in a long session can load with an expired URL and fire
  // an `error`. Re-resolve THIS track once and reload; if the fresh URL also fails
  // (or there's nothing to resolve), skip to the next track rather than dead-end the
  // queue. The analysis probe is deliberately untouched.
  private onError = (): void => {
    // Ignore the empty-source `error` from stop()'s reset — only a real loaded
    // source that failed should recover.
    if (!this.deps.audioElement.currentSrc) return;
    const track = this.current;
    if (!track?.playbackId || this.recovery) {
      this.deps.queue.next();
      return;
    }
    this.recovery = this.deps.spawn(async (signal) => {
      const url = await waitForResult(signal, () => this.resolveFreshUrl(track));
      signal.throwIfAborted();
      if (!url) {
        this.deps.queue.next();
        return;
      }
      this.deps.audioElement.src = url;
      this.resume();
    });
  };

  /** Ask the track's own provider for a fresh stream URL (its old one expired). */
  private async resolveFreshUrl(track: Track): Promise<string | undefined> {
    const resolver = this.deps.providers.get(track.providerId)?.playback;
    if (!resolver || !track.playbackId) return undefined;
    try {
      const urls = await resolver.resolve([track.playbackId]);
      return urls.find((entry) => entry.playbackId === track.playbackId)?.playUrl;
    } catch {
      return undefined;
    }
  }
}

export const playbackPlugin = definePlugin({
  name: "planet.playback",
  requires: { audio: AUDIO_RUNTIME, providers: PROVIDER_REGISTRY, queue: PLAY_QUEUE },
  provides: { transport: TRANSPORT },
  setup(ctx) {
    const adapter = new AudioPlaybackAdapter({
      audioElement: ctx.dependencies.audio.audioElement,
      providers: ctx.dependencies.providers,
      queue: ctx.dependencies.queue,
      broadcast: broadcaster(ctx),
      spawn: ctx.lifetime.spawn,
    });
    ctx.lifetime.use(adapter);
    ctx.events.on(CURRENT_TRACK_CHANGED, adapter.onCurrentChanged);
    return { transport: adapter };
  },
});
