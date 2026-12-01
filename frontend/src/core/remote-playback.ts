import { CLIENT_PROFILE } from "./client-profile";

interface AirPlayVideo extends HTMLVideoElement {
  webkitShowPlaybackTargetPicker?(): void;
}

const REMOTE_PLAYBACK_SOURCE_ATTRIBUTE = "data-wzc-remote-playback-source";

/** Standards-based remote playback capability used by Cast-capable browsers. */
export function remotePlaybackSupported(
  video?: HTMLVideoElement,
  isIOS = CLIENT_PROFILE.isIOS,
): boolean {
  return (
    !isIOS &&
    remotePlaybackSourceAvailable(video) &&
    typeof video?.remote?.prompt === "function"
  );
}

export async function promptRemotePlayback(
  video?: HTMLVideoElement,
  isIOS = CLIENT_PROFILE.isIOS,
): Promise<void> {
  const remote = video?.remote;
  if (
    isIOS ||
    !remotePlaybackSourceAvailable(video) ||
    !remote ||
    typeof remote.prompt !== "function"
  ) {
    throw new Error("Remote playback is not supported on this device.");
  }
  await remote.prompt();
}

/** WebKit's native AirPlay route-picker capability. */
export function airPlaySupported(
  video?: HTMLVideoElement,
  sourceAvailable = remotePlaybackSourceAvailable(video),
): boolean {
  return sourceAvailable && airPlayPickerSupported(video);
}

/** Whether this media element exposes WebKit's AirPlay route picker. */
export function airPlayPickerSupported(video?: HTMLVideoElement): boolean {
  return (
    typeof (video as AirPlayVideo | undefined)
      ?.webkitShowPlaybackTargetPicker === "function"
  );
}

/** AirPlay video requires a URL the receiver can load, not a local MSE blob. */
export function remotePlaybackSourceAvailable(
  video?: HTMLVideoElement,
): boolean {
  if (!video || video.disableRemotePlayback) return false;
  const sources = [
    video.currentSrc,
    video.getAttribute("src") ?? "",
    ...[...video.querySelectorAll("source")].map((candidate) => candidate.src),
  ];
  return sources.some(
    (source) => source.length > 0 && !source.startsWith("blob:"),
  );
}

/** Adds the receiver-loadable URL required beside a ManagedMediaSource. */
export interface RemotePlaybackSourceAlternative {
  readonly contentType: string;
  readonly url: string;
}

export function setRemotePlaybackSourceAlternatives(
  video: HTMLVideoElement,
  alternatives: readonly RemotePlaybackSourceAlternative[],
): void {
  clearRemotePlaybackSourceAlternative(video);
  alternatives.forEach(({ contentType, url }) => {
    const source = document.createElement("source");
    source.setAttribute(REMOTE_PLAYBACK_SOURCE_ATTRIBUTE, "");
    source.src = url;
    source.type = contentType;
    video.append(source);
  });
  video.disableRemotePlayback = false;
  if (airPlayPickerSupported(video)) {
    video.setAttribute("x-webkit-airplay", "allow");
  }
}

export function clearRemotePlaybackSourceAlternative(
  video: HTMLVideoElement,
): void {
  video
    .querySelectorAll(`source[${REMOTE_PLAYBACK_SOURCE_ATTRIBUTE}]`)
    .forEach((source) => source.remove());
}

export function showAirPlayPicker(video?: HTMLVideoElement): void {
  const picker = (video as AirPlayVideo | undefined)
    ?.webkitShowPlaybackTargetPicker;
  if (
    !video ||
    !airPlayPickerSupported(video) ||
    typeof picker !== "function"
  ) {
    throw new Error("AirPlay is not supported on this device.");
  }
  video.disableRemotePlayback = false;
  video.setAttribute("x-webkit-airplay", "allow");
  picker.call(video);
}

/** Keep an existing system AirPlay route from claiming a new local video. */
export function suspendAirPlay(video?: HTMLVideoElement): void {
  if (!video || !airPlayPickerSupported(video)) return;
  video.disableRemotePlayback = true;
  video.setAttribute("x-webkit-airplay", "deny");
}
