import { css } from "lit";

/** Item pages use programmatic offsets; browser free scrolling is disabled. */
export const pagedCarouselStyles = css`
  .wzc-paged-carousel {
    overflow: hidden;
    overscroll-behavior: none;
    touch-action: none;
    scrollbar-width: none;
  }
  .wzc-paged-carousel::after {
    content: "";
    display: block;
    pointer-events: none;
  }
  .wzc-paged-carousel[data-carousel-orientation="vertical"]::after {
    block-size: var(--wzc-carousel-tail-size, 0px);
  }
  .wzc-paged-carousel[data-carousel-orientation="horizontal"] {
    box-sizing: border-box;
    display: flex;
    inline-size: 100%;
    max-inline-size: 100%;
  }
  .wzc-paged-carousel[data-carousel-orientation="horizontal"]::after {
    flex: 0 0 var(--wzc-carousel-tail-size, 0px);
  }
  .wzc-paged-carousel[data-carousel-orientation="horizontal"]
    .wzc-paged-carousel-track {
    align-items: start;
    display: flex;
    flex: 0 0 auto;
    flex-flow: row nowrap;
    gap: 8px;
    inline-size: max-content;
    margin: 0;
  }
  .wzc-paged-carousel[data-carousel-orientation="horizontal"]
    .wzc-paged-carousel-item {
    block-size: calc(
      var(--wzc-carousel-item-inline-size, 144px) * 9 / 16 + 30px
    );
    flex: 0 0 var(--wzc-carousel-item-inline-size, 144px);
    inline-size: var(--wzc-carousel-item-inline-size, 144px);
    position: relative;
    transform: none;
  }
  .wzc-paged-carousel[data-carousel-orientation="horizontal"]
    .wzc-paged-carousel-item
    time {
    font-variant-numeric: tabular-nums;
  }
  .wzc-paged-carousel .wzc-paged-carousel-item .thumbnail-wrap {
    touch-action: none;
  }
`;
