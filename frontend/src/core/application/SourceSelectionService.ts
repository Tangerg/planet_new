import type { Host } from "dougong";
import type { ProviderId } from "@domain";
import { PROVIDER_REGISTRY } from "../plugin/provider-registry";

/** Application use cases for listing and selecting the browse source. */
export class SourceSelectionService {
  constructor(private readonly host: Pick<Host, "useSync">) {}

  get activeId(): ProviderId | null {
    return this.host.useSync(PROVIDER_REGISTRY, (sources) => sources.active?.providerId ?? null);
  }

  get ids(): readonly ProviderId[] {
    return this.host.useSync(PROVIDER_REGISTRY, (sources) =>
      sources.providers.map(({ providerId }) => providerId),
    );
  }

  select(providerId: ProviderId): boolean {
    return this.host.useSync(PROVIDER_REGISTRY, (sources) => sources.setActive(providerId));
  }
}
