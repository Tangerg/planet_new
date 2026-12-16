import { createHost, type ChangeSet, type Host } from "dougong";
import { audioRuntimePlugin, type AudioRuntimeFactory } from "@core";
import {
  playbackPlugin,
  playQueuePlugin,
  progressPlugin,
  volumePlugin,
  type RandomSource,
} from "@contexts/playback";
import {
  audioEnginePlugin,
  lyricsPlugin,
  musicSourcePlugin,
  providerRegistryPlugin,
} from "@core/plugin";
import type { MediaAnalysisSourceResolver } from "@core/plugin";
import type { ProviderId } from "@contexts/contracts";
import type { Provider } from "@providers";
import { playQueueStoreBridge, seedPlayQueueStore } from "@/store/bridge";

export type PlanetComposition = Readonly<{
  providers: readonly Provider[];
  activeProviderId: ProviderId;
  createAudio: AudioRuntimeFactory;
  random: RandomSource;
  resolveAnalysisSource: MediaAnalysisSourceResolver;
  extend?: (change: ChangeSet) => void;
}>;

export async function composePlanet(options: PlanetComposition): Promise<Host> {
  const host = createHost({
    name: "planet",
    log({ level, message, instance, details }) {
      if (instance) console[level](message, instance, ...details);
      else console[level](message, ...details);
    },
  });
  const initial = host.change();
  initial.install("audio-runtime", { plugin: audioRuntimePlugin(options.createAudio) });
  initial.install("play-queue-store", { plugin: playQueueStoreBridge });
  for (const provider of options.providers) {
    initial.install(`source/${provider.providerId}`, {
      plugin: musicSourcePlugin(provider.source),
    });
  }
  initial.install("provider-registry", {
    plugin: providerRegistryPlugin,
    configuration: { defaultActive: options.activeProviderId },
  });
  initial.install("play-queue", { plugin: playQueuePlugin({ random: options.random }) });
  initial.install("playback", { plugin: playbackPlugin });
  initial.install("volume", { plugin: volumePlugin });
  initial.install("progress", { plugin: progressPlugin });
  initial.install("audio-engine", {
    plugin: audioEnginePlugin({ resolveAnalysisSource: options.resolveAnalysisSource }),
  });
  initial.install("lyrics", { plugin: lyricsPlugin });

  options.extend?.(initial);

  await host.apply(await host.plan(initial));
  await host.start();
  try {
    seedPlayQueueStore(host);
  } catch (error) {
    await host.stop();
    throw error;
  }
  return host;
}
