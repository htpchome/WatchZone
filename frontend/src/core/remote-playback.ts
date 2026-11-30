interface AirPlayVideo extends HTMLVideoElement {
  webkitShowPlaybackTargetPicker?(): void;
}

/** Standards-based remote playback capability used by Cast-capable browsers. */
export function remotePlaybackSupported(video?: HTMLVideoElement): boolean {
  return typeof video?.remote?.prompt === "function";
}

export async function promptRemotePlayback(
  video?: HTMLVideoElement,
): Promise<void> {
  const remote = video?.remote;
  if (!remote || typeof remote.prompt !== "function") {
    throw new Error("Remote playback is not supported on this device.");
  }
  await remote.prompt();
}

/** WebKit's native AirPlay route-picker capability. */
export function airPlaySupported(video?: HTMLVideoElement): boolean {
  return (
    typeof (video as AirPlayVideo | undefined)
      ?.webkitShowPlaybackTargetPicker === "function"
  );
}

export function showAirPlayPicker(video?: HTMLVideoElement): void {
  const picker = (video as AirPlayVideo | undefined)
    ?.webkitShowPlaybackTargetPicker;
  if (!video || typeof picker !== "function") {
    throw new Error("AirPlay is not supported on this device.");
  }
  picker.call(video);
}
