import { css } from "lit";

export const twoWayTalkControlsStyles = css`
  :host {
    --wzc-two-way-talk-control-size: var(--wzc-camera-control-size, 2.75rem);
    display: grid;
    position: relative;
    inline-size: calc(3 * var(--wzc-two-way-talk-control-size));
    min-block-size: var(--wzc-two-way-talk-control-size);
    place-items: center;
    pointer-events: none;
  }

  .talk-controls {
    --wzc-two-way-talk-side-color: var(--wzc-talk-panel-color);
    display: grid;
    position: relative;
    grid-template-columns: repeat(3, var(--wzc-two-way-talk-control-size));
    align-items: center;
    min-block-size: var(--wzc-two-way-talk-control-size);
    color: var(--wzc-talk-panel-color);
    background: var(--wzc-talk-panel-background);
    border: 1px solid var(--wzc-talk-panel-border-color);
    border-radius: var(--wzc-radius-pill);
    overflow: visible;
    pointer-events: auto;
  }

  canvas {
    position: absolute;
    inset: 0;
    inline-size: 100%;
    block-size: 100%;
    border-radius: inherit;
    pointer-events: none;
  }

  .talk-button {
    --wzc-round-button-size: var(--wzc-two-way-talk-control-size);
    --wzc-overlay-control-min-size: var(--wzc-two-way-talk-control-size);
    --wzc-round-button-icon-size: 60%;
    --wzc-round-button-color: var(--wzc-two-way-talk-side-color);
    --wzc-round-button-background: transparent;
    --wzc-round-button-border-color: transparent;
    --wzc-round-button-hover-background: transparent;
  }

  .center {
    transform: scale(1.18);
    --wzc-round-button-color: var(--wzc-color-text-reversed);
    --wzc-round-button-background: var(--wzc-talk-connected-color);
    --wzc-round-button-hover-background: var(--wzc-talk-connected-color);
    --wzc-round-button-border-color: transparent;
    box-shadow: 0 0 0 2px var(--wzc-talk-panel-border-color);
  }

  .center.muted {
    --wzc-round-button-color: var(--wzc-color-on-warning);
    --wzc-round-button-background: var(--wzc-talk-muted-color);
    --wzc-round-button-hover-background: var(--wzc-talk-muted-color);
  }

  :host([presentation="overlay"]) .talk-controls {
    --wzc-two-way-talk-side-color: var(--wzc-media-overlay-color);
    color: var(--wzc-media-overlay-color);
    background: var(--wzc-talk-overlay-panel-background);
    border-color: var(--wzc-talk-overlay-panel-border-color);
  }

  :host([presentation="video_bar"]) {
    inline-size: var(--wzc-two-way-talk-center-width);
    min-block-size: var(--wzc-video-control-size);
  }

  :host([presentation="video_bar"]) .talk-controls {
    grid-template-columns:
      minmax(0, 1fr) var(--wzc-two-way-talk-center-button-size)
      minmax(0, 1fr);
    inline-size: var(--wzc-two-way-talk-center-width);
    min-block-size: var(--wzc-video-control-size);
    color: var(--wzc-video-control-bar-color);
    background: transparent;
    border: 1px solid var(--wzc-media-overlay-border-color);
    border-radius: var(--wzc-radius-small);
  }

  :host([presentation="video_bar"]) .talk-button {
    --wzc-round-button-size: var(--wzc-video-control-size);
    --wzc-overlay-control-min-size: var(--wzc-video-control-size);
    --wzc-round-button-color: var(--wzc-video-control-bar-color);
    inline-size: calc(
      (
          var(--wzc-two-way-talk-center-width) - var(
              --wzc-two-way-talk-center-button-size
            )
        ) /
        2
    );
    min-inline-size: calc(
      (
          var(--wzc-two-way-talk-center-width) - var(
              --wzc-two-way-talk-center-button-size
            )
        ) /
        2
    );
    block-size: var(--wzc-video-control-size);
    min-block-size: var(--wzc-video-control-size);
  }

  :host([presentation="video_bar"]) .center {
    inline-size: var(--wzc-two-way-talk-center-button-size);
    block-size: var(--wzc-two-way-talk-center-button-size);
    min-inline-size: var(--wzc-two-way-talk-center-button-size);
    min-block-size: var(--wzc-two-way-talk-center-button-size);
    transform: none;
  }

  :host([presentation="video_bar"]) .inactive-button {
    --wzc-round-button-size: var(--wzc-two-way-talk-center-button-size);
    --wzc-overlay-control-min-size: var(--wzc-two-way-talk-center-button-size);
    --wzc-round-button-color: var(--wzc-color-text-reversed);
    --wzc-round-button-background: var(--wzc-talk-connected-color);
    --wzc-round-button-border-color: transparent;
    pointer-events: auto;
  }

  .inactive-button {
    --wzc-round-button-color: var(--wzc-capability-control-color);
    --wzc-round-button-background: var(--wzc-capability-control-background);
    --wzc-round-button-border-color: var(--wzc-capability-control-border-color);
    --wzc-round-button-hover-background: var(
      --wzc-capability-control-hover-background
    );
    pointer-events: auto;
  }

  :host([presentation="overlay"]) .inactive-button {
    --wzc-round-button-color: var(--wzc-media-overlay-color);
    --wzc-round-button-background: var(--wzc-media-overlay-background);
    --wzc-round-button-border-color: var(--wzc-media-overlay-border-color);
  }

  .connecting-spinner {
    position: absolute;
    inset: -0.35rem;
    border: 2px solid
      color-mix(in srgb, var(--wzc-talk-connecting-color) 30%, transparent);
    border-block-start-color: var(--wzc-talk-connecting-color);
    border-radius: 50%;
    pointer-events: none;
  }

  @media (hover: hover) and (pointer: fine) {
    :host([presentation="overlay"]) .inactive-button:hover {
      --wzc-round-button-hover-background: var(
        --wzc-neutral-control-hover-background
      );
    }

    :host([presentation="video_bar"]) .inactive-button:hover:not(:disabled),
    :host([presentation="video_bar"])
      .talk-controls
      .talk-button:hover:not(:disabled) {
      --wzc-round-button-hover-background: var(
        --wzc-video-control-hover-background
      );
    }

    :host(:not([presentation="overlay"]))
      .inactive-button:hover:not(:disabled) {
      color: var(--wzc-capability-control-hover-color);
      --wzc-round-button-hover-background: var(
        --wzc-capability-control-hover-background
      );
    }

    :host(:not([presentation="overlay"]))
      .talk-controls
      .talk-button:not(.center):hover:not(:disabled) {
      color: var(--wzc-capability-control-hover-color);
    }

    :host(:not([presentation="video_bar"])) .center:hover {
      --wzc-round-button-hover-background: var(--wzc-talk-connected-color);
    }

    :host(:not([presentation="video_bar"])) .center.muted:hover {
      --wzc-round-button-hover-background: var(--wzc-talk-muted-color);
    }
  }

  :host(:not([presentation="overlay"])) .inactive-button:active:not(:disabled) {
    color: var(--wzc-capability-control-active-color);
    background: var(--wzc-capability-control-active-background);
  }

  @media (hover: none), (pointer: coarse) {
    :host([presentation="video_bar"]) .talk-button:hover,
    :host([presentation="video_bar"]) .talk-button:active {
      --wzc-round-button-hover-background: transparent;
    }
  }
`;
