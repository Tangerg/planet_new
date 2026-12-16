import {
  createCancellation,
  isCancellationReason,
  type CancellationSignal,
  type CancellationSource,
} from "dougong";
import { waitForResult } from "dougong/advanced";
import { errorMessage, warn } from "@shared/debug";

import {
  directMediaAnalysisSource,
  resolveAnalysisSourceUrl,
  type MediaAnalysisSourceResolver,
} from "../media-source";

export type AudioAnalysisProbeClock = {
  now(): number;
};

export type AudioAnalysisProbeOptions = {
  audioContext: AudioContext;
  playbackElement: HTMLAudioElement;
  resolveAnalysisSource?: MediaAnalysisSourceResolver;
  createProbeElement: () => HTMLAudioElement;
  clock?: AudioAnalysisProbeClock;
};

const performanceClock: AudioAnalysisProbeClock = {
  now: () => performance.now(),
};

/**
 * Visualization-only audio probe. It owns the hidden media element and Web Audio
 * graph used for frequency analysis, keeping the audible playback element out
 * of createMediaElementSource so provider playback stays reliable.
 */
export class AudioAnalysisProbe {
  private readonly resolveAnalysisSource: MediaAnalysisSourceResolver;
  private readonly createProbeElement: () => HTMLAudioElement;
  private readonly clock: AudioAnalysisProbeClock;
  private node: AnalyserNode | null = null;
  private source: MediaElementAudioSourceNode | null = null;
  private silentSink: GainNode | null = null;
  private probe: HTMLAudioElement | null = null;
  private pendingPlay?: CancellationSource;
  private lastClockSyncAt = 0;

  constructor(private readonly options: AudioAnalysisProbeOptions) {
    this.resolveAnalysisSource = options.resolveAnalysisSource ?? directMediaAnalysisSource;
    this.createProbeElement = options.createProbeElement;
    this.clock = options.clock ?? performanceClock;
  }

  analyser(): AnalyserNode {
    const probe = this.ensureProbe();
    const node = this.ensureGraph(probe);
    this.syncProbeClock(probe);
    return node;
  }

  /**
   * Point the probe at a track. Staleness is the caller's to declare: resolving
   * an analysis URL can outlive the track that asked for it, and the owner of
   * that race is the plugin whose Lifetime spawned the load, not this element.
   */
  async load(
    playUrl: string | undefined,
    shouldPlay: () => boolean,
    signal: CancellationSignal,
  ): Promise<void> {
    if (signal.aborted) return;
    if (!playUrl) {
      this.clear();
      return;
    }

    this.pause();
    try {
      const analysisUrl = await waitForResult(signal, () =>
        resolveAnalysisSourceUrl(this.resolveAnalysisSource, playUrl),
      );
      signal.throwIfAborted();
      this.loadProbe(analysisUrl);
      if (shouldPlay()) await this.play(signal);
    } catch (error) {
      if (isCancellationReason(signal, error)) return;
      this.pause();
      warn(`audio analysis probe load failed: ${errorMessage(error)}`);
    }
  }

  async play(signal: CancellationSignal): Promise<void> {
    const probe = this.probe;
    if (!probe?.src || signal.aborted) return;
    this.pendingPlay?.abort();
    this.ensureGraph(probe);
    this.syncProbeClock(probe, true);
    // Pause can supersede a pending resume without cancelling the track load.
    using request = createCancellation(signal);
    this.pendingPlay = request;
    try {
      if (this.options.audioContext.state === "suspended") {
        await waitForResult(request.signal, () => this.options.audioContext.resume());
      }
      await waitForResult(request.signal, () => probe.play());
    } catch (error) {
      if (isCancellationReason(request.signal, error)) return;
      // A native load or seek can also interrupt play independently of the task.
      if (!(error instanceof DOMException) || error.name !== "AbortError") throw error;
    } finally {
      if (this.pendingPlay === request) this.pendingPlay = undefined;
    }
  }

  pause(): void {
    this.pendingPlay?.abort();
    this.probe?.pause();
  }

  clear(): void {
    this.pause();
    this.probe?.removeAttribute("src");
    this.probe?.load();
  }

  dispose(): void {
    this.clear();
    this.source?.disconnect();
    this.node?.disconnect();
    this.silentSink?.disconnect();
    this.probe = null;
    this.source = null;
    this.node = null;
    this.silentSink = null;
  }

  private loadProbe(url: string): void {
    const probe = this.ensureProbe();
    this.ensureGraph(probe);
    if (probe.src !== url) {
      probe.pause();
      probe.crossOrigin = "anonymous";
      probe.src = url;
      probe.load();
    }
    this.syncProbeClock(probe, true);
  }

  private ensureProbe(): HTMLAudioElement {
    if (this.probe) return this.probe;
    const probe = this.createProbeElement();
    probe.preload = "auto";
    probe.crossOrigin = "anonymous";
    this.probe = probe;
    return probe;
  }

  private ensureGraph(probe: HTMLAudioElement): AnalyserNode {
    if (this.node) return this.node;
    const source = this.options.audioContext.createMediaElementSource(probe);
    const analyser = this.options.audioContext.createAnalyser();
    const silentSink = this.options.audioContext.createGain();
    silentSink.gain.value = 0;
    source.connect(analyser);
    analyser.connect(silentSink);
    silentSink.connect(this.options.audioContext.destination);
    this.source = source;
    this.node = analyser;
    this.silentSink = silentSink;
    return analyser;
  }

  private syncProbeClock(probe: HTMLAudioElement, force = false): void {
    const now = this.clock.now();
    if (!force && now - this.lastClockSyncAt < 1000) return;
    this.lastClockSyncAt = now;
    const main = this.options.playbackElement;
    if (!Number.isFinite(main.currentTime) || !Number.isFinite(probe.currentTime)) return;
    if (force || Math.abs(probe.currentTime - main.currentTime) > 1.25) {
      try {
        probe.currentTime = main.currentTime;
      } catch {
        // Some remote streams are not seekable until metadata arrives. Sampling
        // still works; exact clock sync catches up once the probe allows it.
      }
    }
  }
}
