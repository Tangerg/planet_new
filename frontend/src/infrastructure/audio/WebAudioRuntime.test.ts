import { afterEach, describe, expect, it, vi } from "vitest";

import { asyncDisposeSymbol } from "dougong";
import { WebAudioRuntime } from "./WebAudioRuntime";

afterEach(() => vi.unstubAllGlobals());

function mockBrowserAudio() {
  const audioElement = {
    pause: vi.fn<() => void>(),
    removeAttribute: vi.fn<(name: string) => void>(),
    load: vi.fn<() => void>(),
  };
  const closed = Promise.withResolvers<void>();
  const audioContext = { close: vi.fn<() => Promise<void>>().mockReturnValue(closed.promise) };
  const AudioConstructor = vi.fn<() => typeof audioElement>(function () {
    return audioElement;
  });
  const AudioContextConstructor = vi.fn<() => typeof audioContext>(function () {
    return audioContext;
  });
  vi.stubGlobal("Audio", AudioConstructor);
  vi.stubGlobal("AudioContext", AudioContextConstructor);
  return { audioElement, audioContext, AudioConstructor, AudioContextConstructor, closed };
}

describe("WebAudioRuntime", () => {
  it("owns browser audio creation and releases both resources once", async () => {
    const { audioElement, audioContext, AudioConstructor, AudioContextConstructor, closed } =
      mockBrowserAudio();
    const runtime = new WebAudioRuntime();

    expect(runtime.audioElement).toBe(audioElement);
    expect(runtime.audioContext).toBe(audioContext);
    expect(AudioConstructor).toHaveBeenCalledTimes(1);
    expect(AudioContextConstructor).toHaveBeenCalledTimes(1);
    expect(runtime.createAnalysisElement()).toBe(audioElement);
    expect(AudioConstructor).toHaveBeenCalledTimes(2);

    const closing = runtime[asyncDisposeSymbol]();
    expect(runtime[asyncDisposeSymbol]()).toBe(closing);

    expect(audioElement.pause).toHaveBeenCalledTimes(1);
    expect(audioElement.removeAttribute).toHaveBeenCalledWith("src");
    expect(audioElement.load).toHaveBeenCalledTimes(1);
    expect(audioContext.close).toHaveBeenCalledTimes(1);
    expect(() => runtime.createAnalysisElement()).toThrow("audio runtime is disposed");
    closed.resolve();
    await closing;
  });

  it("propagates a failed context close to the resource owner", async () => {
    const { closed } = mockBrowserAudio();
    const runtime = new WebAudioRuntime();
    const failure = new Error("context could not close");
    const closing = runtime[asyncDisposeSymbol]();
    closed.reject(failure);
    await expect(closing).rejects.toBe(failure);
  });
});
