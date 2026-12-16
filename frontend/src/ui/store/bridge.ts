import { definePlugin, type Host } from "dougong";
import {
  CURRENT_TRACK_CHANGED,
  DURATION_CHANGED,
  LYRICS_CHANGED,
  POSITION_CHANGED,
  PLAY_STATE_CHANGED,
  PROGRESS,
  QUEUE_CHANGED,
  REPEAT_CHANGED,
  SHUFFLE_CHANGED,
  VOLUME_CONTROL,
  VOLUME_CHANGED,
} from "@contexts/playback";

import { usePlayQueueStore } from "./playqueue";

export function seedPlayQueueStore(host: Pick<Host, "useSync">) {
  const volume = host.useSync(VOLUME_CONTROL, (control) => control.level);
  const timing = host.useSync(PROGRESS, (progress) => ({
    duration: progress.duration,
    progress: progress.current,
  }));
  usePlayQueueStore.setState({ ...usePlayQueueStore.getInitialState(), volume, ...timing });
}

export const playQueueStoreBridge = definePlugin({
  name: "planet.ui.play-queue-store-bridge",
  setup({ events }) {
    events.on(QUEUE_CHANGED, (tracks) => usePlayQueueStore.setState({ tracks }));
    events.on(CURRENT_TRACK_CHANGED, (track) => usePlayQueueStore.setState({ track }));
    events.on(PLAY_STATE_CHANGED, (playState) => usePlayQueueStore.setState({ playState }));
    events.on(DURATION_CHANGED, (duration) => usePlayQueueStore.setState({ duration }));
    events.on(POSITION_CHANGED, (progress) => usePlayQueueStore.setState({ progress }));
    events.on(LYRICS_CHANGED, (lyric) => usePlayQueueStore.setState({ lyric }));
    events.on(SHUFFLE_CHANGED, (shuffle) => usePlayQueueStore.setState({ shuffle }));
    events.on(REPEAT_CHANGED, (repeat) => usePlayQueueStore.setState({ repeat }));
    events.on(VOLUME_CHANGED, (volume) => usePlayQueueStore.setState({ volume }));
  },
});
