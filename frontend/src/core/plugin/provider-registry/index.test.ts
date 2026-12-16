import { describe, expect, it } from "vitest";

import { createHost } from "dougong";
import { ProviderId, type MusicSource } from "@domain";
import { musicSourcePlugin, PROVIDER_REGISTRY, providerRegistryPlugin } from ".";

function provider(id: string, name: string): MusicSource {
  return { providerId: ProviderId.of(id), name } as unknown as MusicSource;
}

describe("provider registry", () => {
  it("selects by stable id and ignores unknown or unchanged ids", async () => {
    const netease = provider("netease", "Netease Cloud Music");
    const qqmusic = provider("qqmusic", "QQ Music");
    const host = createHost({ name: "registry-test" });
    const initial = host.change();
    initial.install("netease", { plugin: musicSourcePlugin(netease) });
    initial.install("qqmusic", { plugin: musicSourcePlugin(qqmusic) });
    initial.install("registry", {
      plugin: providerRegistryPlugin,
      configuration: { defaultActive: netease.providerId },
    });
    await host.apply(await host.plan(initial));
    await host.start();

    await host.use(PROVIDER_REGISTRY, (registry) => {
      expect(registry.active).toBe(netease);
      expect(registry.get(qqmusic.providerId)).toBe(qqmusic);
      expect(registry.get(ProviderId.of("unknown"))).toBeNull();
      expect(registry.setActive(ProviderId.of("unknown"))).toBe(false);
      expect(registry.active).toBe(netease);

      expect(registry.setActive(qqmusic.providerId)).toBe(true);
      expect(registry.active).toBe(qqmusic);

      expect(registry.setActive(qqmusic.providerId)).toBe(false);
    });
    await host.stop();
  });

  it("sees a source installed after startup without restarting", async () => {
    const netease = provider("netease", "Netease Cloud Music");
    const local = provider("local", "Local Music");
    const host = createHost({ name: "registry-test" });
    const initial = host.change();
    initial.install("netease", { plugin: musicSourcePlugin(netease) });
    initial.install("registry", {
      plugin: providerRegistryPlugin,
      configuration: { defaultActive: netease.providerId },
    });
    await host.apply(await host.plan(initial));
    await host.start();

    await host.use(PROVIDER_REGISTRY, async (registry) => {
      expect(registry.providers).toHaveLength(1);

      const add = host.change();
      const installation = add.install("local", { plugin: musicSourcePlugin(local) });
      await host.apply(await host.plan(add));

      await host.use(PROVIDER_REGISTRY, (current) => expect(current).toBe(registry));
      expect(registry.get(local.providerId)).toBe(local);
      expect(registry.setActive(local.providerId)).toBe(true);

      const remove = host.change();
      remove.remove(installation);
      await host.apply(await host.plan(remove));
      expect(registry.get(local.providerId)).toBeNull();
      expect(registry.active).toBe(netease);
    });
    await host.stop();
  });
});
