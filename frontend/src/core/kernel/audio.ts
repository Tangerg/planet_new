import { definePlugin, type Resource } from "dougong";
import { service } from "dougong/contracts";

/**
 * Browser-audio resources required by the kernel plugins. Concrete DOM/Web
 * Audio construction belongs to an outer infrastructure adapter; the kernel
 * only receives the finished runtime.
 */
export interface AudioRuntimePort {
  readonly audioElement: HTMLAudioElement;
  readonly audioContext: AudioContext;
  createAnalysisElement(): HTMLAudioElement;
}

export type AudioRuntimeFactory = () => AudioRuntimePort & Resource;

/** The shared audible element + Web Audio context every player plugin drives. */
export const AUDIO_RUNTIME = service<AudioRuntimePort>("planet/audio-runtime");

/** Acquire only during setup, after the host has validated the entire plan. */
export function audioRuntimePlugin(createAudio: AudioRuntimeFactory) {
  return definePlugin({
    name: "planet.audio-runtime",
    provides: { audio: AUDIO_RUNTIME },
    setup({ lifetime }) {
      return { audio: lifetime.use(createAudio()) };
    },
  });
}
