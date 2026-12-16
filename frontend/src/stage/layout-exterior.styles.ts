import { css } from "lit";

export const stageExteriorStyles = css`
  .stage-exterior {
    display: grid;
    padding-inline: var(--wzc-card-padding);
    border-inline: var(
        --wzc-card-border-width,
        var(--wzc-card-native-border-width)
      )
      solid transparent;
  }

  .stage-exterior[data-surface="card-header"] {
    margin-block-end: var(--wzc-stage-module-gap);
  }

  .stage-exterior[data-surface="card-footer"] {
    margin-block-start: var(--wzc-stage-module-gap);
  }

  .stage-exterior:has(+ ha-card.no-outer-padding),
  ha-card.no-outer-padding + .stage-exterior {
    padding-inline: 0;
  }

  :host(
    :is(.height-mode-fill-container, .height-mode-fit-viewport):has(
      .stage-exterior
    )
  ) {
    display: grid;
    grid-template-rows: auto minmax(0, 1fr) auto;
  }

  :host(.height-mode-fit-viewport:has(.stage-exterior)) {
    block-size: var(
      --wzc-fit-viewport-block-size,
      calc(100dvh - var(--wzc-ha-header-height))
    );
  }

  :host(:has(.stage-exterior)) ha-card {
    grid-row: 2;
  }

  :host(.height-mode-fit-viewport:has(.stage-exterior)) ha-card {
    min-block-size: 0;
  }

  .stage-exterior[data-surface="card-footer"] {
    grid-row: 3;
  }

  :host(.companion-landscape-immersive)
    .companion-stage-dialog:has(.stage-exterior) {
    display: grid;
    grid-template-rows: auto minmax(0, 1fr) auto;
  }

  .companion-stage-dialog:has(.stage-exterior) > .shell {
    grid-row: 2;
  }

  .companion-stage-dialog .stage-exterior {
    padding-inline: 0;
    border: 0;
  }
`;
