import { describe, expect, it, vi } from "vitest";

import { definePlugin } from "dougong";
import { AUDIO_ANALYSER } from "../plugin/audio-engine";
import { startTestHost } from "../testing/startTestHost";
import { AudioAnalysisService } from "./AudioAnalysisService";

async function makeService(analyser?: () => Partial<AnalyserNode>) {
  const host = await startTestHost((change) => {
    if (analyser) {
      change.install("analyser", {
        plugin: definePlugin({
          name: "test.analyser",
          provides: { analyser: AUDIO_ANALYSER },
          setup: () => ({ analyser: { analyser: () => analyser() as AnalyserNode } }),
        }),
      });
    }
  });
  return new AudioAnalysisService(host);
}

describe("AudioAnalysisService", () => {
  it("reports a failed sample when the analyser Service is absent", async () => {
    const service = await makeService();

    expect(service.sampleFrequencyData(new Uint8Array(1))).toBe(false);
  });

  it("reports a failed sample when a mounted analyser faults mid-frame", async () => {
    // Distinct from absence: the probe exists but cannot build its graph right
    // now (suspended context, stale stream). Both answer the caller with false.
    const service = await makeService(() => {
      throw new Error("probe unavailable");
    });

    expect(service.sampleFrequencyData(new Uint8Array(1))).toBe(false);
  });

  it("configures and samples the shared analyser", async () => {
    const getByteFrequencyData = vi.fn<(target: Uint8Array<ArrayBuffer>) => void>((target) =>
      target.set([0, 128, 255, 64]),
    );
    const analyser = {
      fftSize: 2048,
      frequencyBinCount: 4,
      smoothingTimeConstant: 0,
      minDecibels: -100,
      maxDecibels: -30,
      getByteFrequencyData,
    };
    const service = await makeService(() => analyser);
    const target = new Uint8Array(4);

    expect(
      service.sampleFrequencyData(target, {
        fftSize: 128,
        smoothingTimeConstant: 0.8,
        minDecibels: -92,
        maxDecibels: -18,
      }),
    ).toBe(true);

    expect(analyser.fftSize).toBe(128);
    expect(analyser.smoothingTimeConstant).toBe(0.8);
    expect(analyser.minDecibels).toBe(-92);
    expect(analyser.maxDecibels).toBe(-18);
    expect([...target]).toEqual([0, 128, 255, 64]);
    expect(getByteFrequencyData).toHaveBeenCalledTimes(1);
  });

  it("does not sample into a mismatched buffer", async () => {
    const getByteFrequencyData = vi.fn<(target: Uint8Array<ArrayBuffer>) => void>();
    const service = await makeService(() => ({
      fftSize: 128,
      frequencyBinCount: 4,
      getByteFrequencyData,
    }));

    expect(service.sampleFrequencyData(new Uint8Array(2), { fftSize: 128 })).toBe(false);
    expect(getByteFrequencyData).not.toHaveBeenCalled();
  });
});
