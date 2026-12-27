import { CAMERA_NATIVE_FULLSCREEN_CHANGE_EVENT } from "./constants";

interface FullscreenDocument extends Document {
  webkitExitFullscreen?(): Promise<void> | void;
  webkitFullscreenElement?: Element | null;
}

interface FullscreenElement extends HTMLElement {
  webkitRequestFullscreen?(): Promise<void> | void;
}

interface FullscreenVideo extends HTMLVideoElement {
  readonly webkitDisplayingFullscreen?: boolean;
  readonly webkitPresentationMode?:
    "inline" | "picture-in-picture" | "fullscreen";
  webkitEnterFullScreen?(): void;
  webkitEnterFullscreen?(): void;
}

export interface CameraNativeFullscreenChangeDetail {
  readonly active: boolean;
}

export function dispatchCameraNativeFullscreenChange(
  target: EventTarget,
  active: boolean,
): void {
  target.dispatchEvent(
    new CustomEvent<CameraNativeFullscreenChangeDetail>(
      CAMERA_NATIVE_FULLSCREEN_CHANGE_EVENT,
      { bubbles: true, composed: true, detail: { active } },
    ),
  );
}

/** Shared browser fullscreen capability boundary for live and recorded media. */
export function isMediaFullscreenActive(
  video?: HTMLVideoElement,
  target?: HTMLElement | null,
): boolean {
  const documentObject = document as FullscreenDocument;
  const fullscreenVideo = video as FullscreenVideo | undefined;
  return Boolean(
    (target
      ? target.matches(":is(:fullscreen, :-webkit-full-screen)")
      : document.fullscreenElement || documentObject.webkitFullscreenElement) ||
    (fullscreenVideo?.webkitDisplayingFullscreen &&
      fullscreenVideo.webkitPresentationMode !== "picture-in-picture"),
  );
}

export function mediaFullscreenSupported(
  target?: HTMLElement | null,
  video?: HTMLVideoElement,
): boolean {
  const fullscreenTarget = target as FullscreenElement | null | undefined;
  const fullscreenVideo = video as FullscreenVideo | undefined;
  return Boolean(
    fullscreenTarget?.requestFullscreen ||
    fullscreenTarget?.webkitRequestFullscreen ||
    fullscreenVideo?.webkitEnterFullscreen ||
    fullscreenVideo?.webkitEnterFullScreen,
  );
}

export async function toggleMediaFullscreen(
  target: HTMLElement | null | undefined,
  video?: HTMLVideoElement,
  scopeToTarget = false,
): Promise<boolean> {
  const documentObject = document as FullscreenDocument;
  const fullscreenTarget = target as FullscreenElement | null | undefined;
  if (
    (document.fullscreenElement || documentObject.webkitFullscreenElement) &&
    (!scopeToTarget ||
      fullscreenTarget?.matches(":is(:fullscreen, :-webkit-full-screen)"))
  ) {
    if (document.exitFullscreen) await document.exitFullscreen();
    else await documentObject.webkitExitFullscreen?.();
    return false;
  }
  if (fullscreenTarget?.requestFullscreen) {
    await fullscreenTarget.requestFullscreen();
    return true;
  }
  if (fullscreenTarget?.webkitRequestFullscreen) {
    await fullscreenTarget.webkitRequestFullscreen();
    return true;
  }
  const fullscreenVideo = video as FullscreenVideo | undefined;
  const enter =
    fullscreenVideo?.webkitEnterFullscreen ??
    fullscreenVideo?.webkitEnterFullScreen;
  if (!fullscreenVideo || !enter) {
    throw new Error("Fullscreen is not supported on this device.");
  }
  enter.call(fullscreenVideo);
  return true;
}
