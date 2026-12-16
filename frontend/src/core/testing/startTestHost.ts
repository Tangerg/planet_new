import { asyncDisposeSymbol, createHost, type ChangeSet } from "dougong";
import { onTestFinished } from "vitest";

export async function startTestHost(install: (change: ChangeSet) => void) {
  const host = createHost({ name: "test" });
  const change = host.change();
  install(change);
  await host.apply(await host.plan(change));
  await host.start();
  onTestFinished(() => host[asyncDisposeSymbol]());
  return host;
}
