import { css } from "lit";

export const cameraGroupViewStyles = css`
  :host,
  .group,
  .feeds,
  .feed,
  wzc-camera-view {
    box-sizing: border-box;
    inline-size: 100%;
    block-size: 100%;
    min-inline-size: 0;
    min-block-size: 0;
  }

  :host,
  .group,
  .feed,
  wzc-camera-view {
    display: block;
  }

  .group {
    position: relative;
    aspect-ratio: var(--wzc-camera-stage-aspect-ratio);
    overflow: hidden;
    background: transparent;
  }

  .feeds {
    display: grid;
  }

  .feeds.side-by-side {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .feeds.stacked {
    grid-template-rows: repeat(2, minmax(0, 1fr));
  }

  .feeds.solo {
    display: block;
  }

  .feed {
    position: relative;
    overflow: hidden;
    container-type: size;
  }

  .feed.hidden {
    display: none;
  }

  .feeds.side-by-side .feed + .feed {
    border-inline-start: 1px solid var(--wzc-color-border-subtle);
  }

  .feeds.stacked .feed + .feed {
    border-block-start: 1px solid var(--wzc-color-border-subtle);
  }
`;
