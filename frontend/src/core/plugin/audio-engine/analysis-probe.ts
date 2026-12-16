import { disposeSymbol, type CancellationSignal } from "dougong";
import { waitForResult } from "dougong/advanced";

import type { AudioRuntimePort } from "../../kernel";

/**
 * Visualization-only audio probe. It owns the hidden media element and Web Audio
 * graph used for frequency analysis, keeping the audible playback element out
 * of createMediaElementSource so provider playback stays reliable.
 */
export class AudioAnalysisProbe {
  private graph?: {
    probe: HTMLAudioElement;
    source: MediaElementAudioSourceNode;
    analyser: AnalyserNode;
    silentSink: GainNode;
  };
  private lastClockSyncAt = 0;

  constructor(
    private readonly audio: AudioRuntimePort,
    private readonly clock: Pick<Performance, "now"> = performance,
  ) {}

  analyser(): AnalyserNode {
    const { probe, analyser } = this.ensureGraph();
    this.syncProbeClock(probe);
    return analyser;
  }

  load(url: string | undefined): void {
    if (!url) {
      this.clear();
      return;
    }
    const { probe } = this.ensureGraph();
    if (probe.src !== url) {
      probe.src = url;
      probe.load();
    }
    this.syncProbeClock(probe, true);
  }

  async play(signal: CancellationSignal): Promise<void> {
    const probe = this.graph?.probe;
    if (!probe?.src || signal.aborted) return;
    this.syncProbeClock(probe, true);
    if (this.audio.audioContext.state === "suspended") {
      await waitForResult(signal, () => this.audio.audioContext.resume());
    }
    try {
      await waitForResult(signal, () => probe.play());
    } catch (error) {
      // A native load or seek can interrupt play independently of the task.
      if (!(error instanceof DOMException) || error.name !== "AbortError") throw error;
    }
  }

  pause(): void {
    this.graph?.probe.pause();
  }

  clear(): void {
    if (!this.graph) return;
    const { probe } = this.graph;
    probe.pause();
    probe.removeAttribute("src");
    probe.load();
  }

  [disposeSymbol](): void {
    if (!this.graph) return;
    this.clear();
    this.graph.source.disconnect();
    this.graph.analyser.disconnect();
    this.graph.silentSink.disconnect();
    this.graph = undefined;
  }

  private ensureGraph() {
    if (this.graph) return this.graph;
    const { audioContext } = this.audio;
    const probe = this.audio.createAnalysisElement();
    probe.preload = "auto";
    probe.crossOrigin = "anonymous";
    const source = audioContext.createMediaElementSource(probe);
    const analyser = audioContext.createAnalyser();
    const silentSink = audioContext.createGain();
    silentSink.gain.value = 0;
    source.connect(analyser);
    analyser.connect(silentSink);
    silentSink.connect(audioContext.destination);
    this.graph = { probe, source, analyser, silentSink };
    return this.graph;
  }

  private syncProbeClock(probe: HTMLAudioElement, force = false): void {
    const now = this.clock.now();
    if (!force && now - this.lastClockSyncAt < 1000) return;
    this.lastClockSyncAt = now;
    const main = this.audio.audioElement;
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
