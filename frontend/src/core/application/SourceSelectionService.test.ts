import { describe, expect, expectTypeOf, it } from "vitest";

import { ProviderId } from "@domain";
import { LocalMusic, QQMusic } from "@providers";
import { musicSourcePlugin, providerRegistryPlugin } from "../plugin/provider-registry";
import { startTestHost } from "../testing/startTestHost";
import { SourceSelectionService } from "./SourceSelectionService";

describe("SourceSelectionService", () => {
  it("publishes identities and selection without exposing source capabilities", async () => {
    const host = await startTestHost((change) => {
      for (const provider of [new LocalMusic(), new QQMusic({ host: "https://qq.test" })]) {
        change.install(provider.providerId, { plugin: musicSourcePlugin(provider.source) });
      }
      change.install("registry", {
        plugin: providerRegistryPlugin,
        configuration: { defaultActive: LocalMusic.ID },
      });
    });
    const service = new SourceSelectionService(host);

    expect(service.ids).toEqual([LocalMusic.ID, QQMusic.ID]);
    expect(service.activeId).toBe(LocalMusic.ID);
    expect(service.select(QQMusic.ID)).toBe(true);
    expect(service.activeId).toBe(QQMusic.ID);
    expect(service.select(QQMusic.ID)).toBe(false);
    expect(service.select(ProviderId.of("missing"))).toBe(false);

    expectTypeOf<SourceSelectionService>().not.toHaveProperty("active");
    expectTypeOf<SourceSelectionService>().not.toHaveProperty("providers");
    expectTypeOf<SourceSelectionService>().not.toHaveProperty("get");
  });
});
