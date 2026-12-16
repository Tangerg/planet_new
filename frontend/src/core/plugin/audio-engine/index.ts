import { asyncDisposeSymbol, definePlugin, type Task } from "dougong";
import { waitForResult } from "dougong/advanced";
import { service } from "dougong/contracts";
import { errorMessage } from "@shared/debug";

import { PlayState } from "@domain/model/play-state";
import { AUDIO_RUNTIME, CURRENT_TRACK_CHANGED, PLAY_STATE_CHANGED } from "../../kernel";
import {
  directMediaAnalysisSource,
  resolveAnalysisSourceUrl,
  type MediaAnalysisSourceResolver,
} from "../media-source";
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
    setup({ dependencies: { audio }, events, lifetime, logger }) {
      const probe = lifetime.use(new AudioAnalysisProbe(audio));
      const resolve = config.resolveAnalysisSource ?? directMediaAnalysisSource;
      let loading: Task | undefined;
      let playing: Task | undefined;
      let shouldPlay = false;

      // Pause interrupts a pending resume, but the new track can still finish loading.
      function syncPlayback() {
        void playing?.[asyncDisposeSymbol]();
        if (loading || !shouldPlay) {
          probe.pause();
          return;
        }
        playing = lifetime.spawn(async (signal) => {
          try {
            await probe.play(signal);
          } catch (error) {
            signal.throwIfAborted();
            probe.pause();
            logger.warn(`audio analysis probe play failed: ${errorMessage(error)}`);
          }
        });
      }

      events.on(CURRENT_TRACK_CHANGED, (track) => {
        void loading?.[asyncDisposeSymbol]();
        const url = track?.playUrl;
        loading = lifetime.spawn(async (signal) => {
          const source =
            url && (await waitForResult(signal, () => resolveAnalysisSourceUrl(resolve, url)));
          signal.throwIfAborted();
          loading = undefined;
          try {
            probe.load(source);
          } catch (error) {
            probe.clear();
            logger.warn(`audio analysis probe load failed: ${errorMessage(error)}`);
            return;
          }
          if (shouldPlay) syncPlayback();
        });
        syncPlayback();
      });

      events.on(PLAY_STATE_CHANGED, (state) => {
        shouldPlay = state === PlayState.PLAYING;
        syncPlayback();
      });

      return { analyser: probe };
    },
  });
}
