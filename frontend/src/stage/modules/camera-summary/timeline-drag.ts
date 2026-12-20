import { touchDragAxis } from "../../../core/touch-gesture";
import { timelineTrackWidth, type TimelineWindow } from "./timeline";

/** Keeps chart panning separate from page scrolling, marker taps and dashboard swipes. */
export class TimelineDrag {
  private _pointer?: {
    id: number;
    x: number;
    y: number;
    target: HTMLElement;
    center: number;
    dragging: boolean;
    secondsPerPixel: number;
  };

  public start(event: PointerEvent, window: TimelineWindow): void {
    if (!event.isPrimary || event.button !== 0) return;
    const target = event.currentTarget as HTMLElement;
    this._pointer = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      target,
      center: (window.start + window.end) / 2,
      dragging: false,
      secondsPerPixel:
        (window.end - window.start) / timelineTrackWidth(target.clientWidth),
    };
  }

  public move(event: PointerEvent): number | undefined {
    const pointer = this._pointer;
    if (!pointer || pointer.id !== event.pointerId) return;
    const dx = event.clientX - pointer.x;
    if (!pointer.dragging) {
      const axis = touchDragAxis(dx, event.clientY - pointer.y);
      if (axis === "vertical") this.end(event);
      if (axis !== "horizontal") return;
      pointer.dragging = true;
      pointer.target.setPointerCapture(pointer.id);
    }
    return pointer.center - dx * pointer.secondsPerPixel;
  }

  public readonly end = (event?: PointerEvent): void => {
    const pointer = this._pointer;
    if (!pointer || (event && event.pointerId !== pointer.id)) return;
    if (event?.type === "lostpointercapture" && event.target !== pointer.target)
      return;
    this._pointer = undefined;
    if (pointer.target.hasPointerCapture(pointer.id))
      pointer.target.releasePointerCapture(pointer.id);
  };

  public readonly leave = (event: PointerEvent): void => {
    if (!this._pointer?.target.hasPointerCapture(event.pointerId))
      this.end(event);
  };
}
