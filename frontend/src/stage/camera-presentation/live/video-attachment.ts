import { setMediaElementMuted } from "../../../core/media-playback";
import { cardEditorDialog } from "../../../features/card-navigation";

/** Let the editor take its retained player while the dashboard remains mounted. */
export function canAttachLiveVideo(
  video: HTMLVideoElement,
  host: HTMLElement,
): boolean {
  return (
    !video.isConnected || !cardEditorDialog(video) || !!cardEditorDialog(host)
  );
}

interface CapturableVideo extends HTMLVideoElement {
  captureStream?(): MediaStream;
  mozCaptureStream?(): MediaStream;
}

/** Owns only the extra player needed for simultaneous presentations. */
export class LiveVideoAttachment {
  private _mirror?: HTMLVideoElement;
  private _stream?: MediaStream;
  private _capture?: MediaStream;
  private _capturedVideo?: HTMLVideoElement;
  private _removeEndedListener?: () => void;

  public resolve(
    video: HTMLVideoElement | undefined,
    stream: MediaStream | undefined,
    host: HTMLElement | null,
  ): HTMLVideoElement | undefined {
    if (!video || !host || !canAttachLiveVideo(video, host)) {
      this.release();
      return undefined;
    }
    if (!stream || !this._needsMirror(video, host)) {
      this.release();
      return video;
    }
    if (this._stream !== stream) {
      this.release();
      // Use the incoming stream so late audio tracks arrive in both views.
      this._mirror = this._createMirror(host, stream);
      this._stream = stream;
    }
    return this._mirror;
  }

  public resolveElement(
    video: CapturableVideo | undefined,
    host: HTMLElement | null,
    selected: boolean,
    requestOutput?: (video: HTMLVideoElement) => void,
  ): HTMLVideoElement | undefined {
    if (!video || !host || !canAttachLiveVideo(video, host)) {
      this.release();
      return undefined;
    }
    if (!this._needsMirror(video, host)) {
      this.release();
      return video;
    }
    if (!selected) {
      this.release();
      return undefined;
    }
    if (this._capturedVideo === video) return this._mirror;

    this.release();
    this._capturedVideo = video;
    try {
      const capture = (video.captureStream ?? video.mozCaptureStream)?.call(
        video,
      );
      this._capture = capture;
      const track = capture?.getVideoTracks()[0];
      if (capture && track) {
        const ended = (): void => requestOutput?.(video);
        track.addEventListener("ended", ended, { once: true });
        this._removeEndedListener = () =>
          track.removeEventListener("ended", ended);
        return (this._mirror = this._createMirror(host, capture));
      }
    } catch {
      // Some browsers expose capture but reject it for certain media sources.
    }
    this._stopCapture();
    requestOutput?.(video);
    return undefined;
  }

  private _needsMirror(video: HTMLVideoElement, host: HTMLElement): boolean {
    return (
      video.isConnected &&
      video.getRootNode() !== host.getRootNode() &&
      !(cardEditorDialog(host) && !cardEditorDialog(video))
    );
  }

  private _createMirror(
    host: HTMLElement,
    stream: MediaStream,
  ): HTMLVideoElement {
    const mirror = host.ownerDocument.createElement("video");
    mirror.autoplay = true;
    mirror.playsInline = true;
    setMediaElementMuted(mirror, true);
    mirror.srcObject = stream;
    return mirror;
  }

  private _stopCapture(): void {
    this._removeEndedListener?.();
    this._removeEndedListener = undefined;
    this._capture?.getTracks().forEach((track) => track.stop());
    this._capture = undefined;
  }

  public release(): void {
    this._stopCapture();
    this._capturedVideo = undefined;
    if (this._mirror) {
      this._mirror.pause();
      this._mirror.srcObject = null;
      this._mirror.remove();
    }
    this._mirror = undefined;
    this._stream = undefined;
  }
}
