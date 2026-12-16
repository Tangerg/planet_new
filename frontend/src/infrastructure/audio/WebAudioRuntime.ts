import { asyncDisposeSymbol } from "dougong";
import type { AudioRuntimePort } from "@core";

/** Browser implementation of the kernel's audio resource port. */
export class WebAudioRuntime implements AudioRuntimePort, AsyncDisposable {
  readonly audioElement: HTMLAudioElement;
  readonly audioContext: AudioContext;
  private closing?: Promise<void>;

  constructor() {
    this.audioElement = new Audio();
    this.audioContext = new AudioContext();
  }

  createAnalysisElement(): HTMLAudioElement {
    if (this.closing) throw new Error("audio runtime is disposed");
    return new Audio();
  }

  [asyncDisposeSymbol](): Promise<void> {
    if (this.closing) return this.closing;

    this.audioElement.pause();
    this.audioElement.removeAttribute("src");
    this.audioElement.load();
    this.closing = this.audioContext.close();
    return this.closing;
  }
}
