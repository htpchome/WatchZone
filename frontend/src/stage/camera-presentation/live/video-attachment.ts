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

/** Owns only the extra player needed for a simultaneous WebRTC presentation. */
export class WebRtcVideoAttachment {
  private _mirror?: HTMLVideoElement;
  private _stream?: MediaStream;

  public resolve(
    video: HTMLVideoElement | undefined,
    stream: MediaStream | undefined,
    host: HTMLElement | null,
  ): HTMLVideoElement | undefined {
    if (!video || !host || !canAttachLiveVideo(video, host)) {
      this.release();
      return undefined;
    }
    if (
      !stream ||
      !video.isConnected ||
      video.getRootNode() === host.getRootNode() ||
      (cardEditorDialog(host) && !cardEditorDialog(video))
    ) {
      this.release();
      return video;
    }
    if (this._stream !== stream) {
      this.release();
      const mirror = host.ownerDocument.createElement("video");
      mirror.autoplay = true;
      mirror.playsInline = true;
      setMediaElementMuted(mirror, true);
      // The retained player owns audio. Reuse its incoming video track only.
      mirror.srcObject = new MediaStream(stream.getVideoTracks());
      this._mirror = mirror;
      this._stream = stream;
    }
    return this._mirror;
  }

  public release(): void {
    if (!this._mirror) return;
    this._mirror.pause();
    this._mirror.srcObject = null;
    this._mirror.remove();
    this._mirror = undefined;
    this._stream = undefined;
  }
}
