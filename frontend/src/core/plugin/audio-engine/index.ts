import { asyncDisposeSymbol, definePlugin, type Task } from "dougong";
import { service } from "dougong/contracts";
import { errorMessage } from "@shared/debug";

import type { Track } from "@domain/model/track";
import { PlayState } from "@domain/model/play-state";
import { AUDIO_RUNTIME, CURRENT_TRACK_CHANGED, PLAY_STATE_CHANGED } from "../../kernel";
import { directMediaAnalysisSource, type MediaAnalysisSourceResolver } from "../media-source";
import { AudioAnalysisProbe } from "./analysis-probe";

export interface AnalyserPort {
  /** The shared AnalyserNode reading the visualization-only audio probe. */
  analyser(): AnalyserNode;
}

/** Visualization-only audio analyser probe (visualizers, EQ, …). */
export const AUDIO_ANALYSER = service<AnalyserPort>("planet/audio-analyser");

export type AudioEngineConfig = {
  /** Rewrites provider URLs into Web-Audio-analysis-safe ones; identity by default. */
  readonly resolveAnalysisSource?: MediaAnalysisSourceResolver;
};

/**
 * Owns a visualization-only Web Audio probe. It deliberately does NOT connect
 * the audible playback element to Web Audio: `createMediaElementSource()` can
 * reroute cross-origin provider playback and make the real player go silent.
 *
 * Instead, a hidden HTMLAudioElement loads the same track (or a loopback proxy
 * URL) and feeds an analyser through a muted sink. If that probe cannot play,
 * visualizers simply fall back to idle motion while native playback continues.
 */
export function audioEnginePlugin(config: AudioEngineConfig) {
  return definePlugin({
    name: "planet.audio-engine",
    requires: { audio: AUDIO_RUNTIME },
    provides: { analyser: AUDIO_ANALYSER },
    setup(ctx) {
      let probe: AudioAnalysisProbe | null = null;
      let playbackState = PlayState.STOPPED;

      const ensureProbe = (): AudioAnalysisProbe => {
        probe ??= new AudioAnalysisProbe({
          audioContext: ctx.dependencies.audio.audioContext,
          playbackElement: ctx.dependencies.audio.audioElement,
          resolveAnalysisSource: config.resolveAnalysisSource ?? directMediaAnalysisSource,
          createProbeElement: () => ctx.dependencies.audio.createAnalysisElement(),
        });
        return probe;
      };

      // The probe follows the current-track fact directly — the data source is
      // timing-sensitive and has been broken before by resolving it later or from
      // somewhere else. Only the supersede mechanism is structural now: a newer
      // track disposes the pending load, which aborts its signal synchronously.
      let loading: Task<void> | undefined;
      ctx.events.on(CURRENT_TRACK_CHANGED, (track: Track | undefined) => {
        void loading?.[asyncDisposeSymbol]();
        // Build the probe on the fact, not inside the task: the element and its
        // Web Audio graph must exist as early as they did before, and only the
        // URL resolution is what needs an owner.
        const target = ensureProbe();
        loading = ctx.lifetime.spawn((signal) =>
          target.load(track?.playUrl, () => playbackState === PlayState.PLAYING, signal),
        );
      });

      ctx.events.on(PLAY_STATE_CHANGED, (state: PlayState) => {
        playbackState = state;
        if (state !== PlayState.PLAYING) {
          probe?.pause();
          return;
        }
        void ensureProbe()
          .play()
          .catch((error: unknown) => {
            if (ctx.lifetime.signal.aborted) return;
            probe?.pause();
            ctx.logger.warn(`audio analysis probe play failed: ${errorMessage(error)}`);
          });
      });

      ctx.lifetime.defer(() => {
        probe?.dispose();
        probe = null;
      });

      return { analyser: { analyser: () => ensureProbe().analyser() } };
    },
  });
}
