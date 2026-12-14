import type { Page } from "@playwright/test";

/** Exercise HA's public root-dialog protocol, not a confirmation inside the camera task. */
export async function installElementsDialogFixture(page: Page): Promise<void> {
  await page.evaluate(() => {
    if (!customElements.get("ha-icon-button"))
      customElements.define(
        "ha-icon-button",
        class extends HTMLElement {
          connectedCallback() {
            this.style.cssText =
              "display:inline-flex;width:36px;height:36px;align-items:center;justify-content:center";
            this.setAttribute("role", "button");
            this.tabIndex = 0;
          }
        },
      );
    if (!customElements.get("ha-dialog"))
      customElements.define(
        "ha-dialog",
        class extends HTMLElement {
          private _open = false;
          private _heading = "";
          private _dialog?: HTMLDialogElement;
          get open() {
            return this._open;
          }
          set open(value: boolean) {
            this._open = value;
            this._sync();
          }
          get headerTitle() {
            return this._heading;
          }
          set headerTitle(value: string) {
            this._heading = value;
            this._sync();
          }
          connectedCallback() {
            if (this.shadowRoot) return;
            const root = this.attachShadow({ mode: "open" });
            root.innerHTML =
              '<style>dialog{width:min(440px,80vw);padding:20px}header{display:flex;gap:12px;align-items:center}::backdrop{background:rgba(0,0,0,.4)}</style><dialog><header><button aria-label="Close">×</button><h2></h2></header><slot></slot><slot name="footer"></slot></dialog>';
            this._dialog = root.querySelector("dialog")!;
            root.querySelector("button")!.onclick = () => {
              this.open = false;
            };
            this._dialog.oncancel = (event) => {
              event.preventDefault();
              this.open = false;
            };
            this._dialog.onclose = () => {
              this._open = false;
              this.dispatchEvent(
                new CustomEvent("closed", { bubbles: true, composed: true }),
              );
            };
            this._sync();
          }
          private _sync() {
            if (!this._dialog?.isConnected) return;
            this.shadowRoot!.querySelector("h2")!.textContent = this._heading;
            if (this._open && !this._dialog.open) this._dialog.showModal();
            if (!this._open && this._dialog.open) this._dialog.close();
          }
        },
      );
    document.addEventListener("show-dialog", (event: Event) => {
      const { dialogTag, dialogParams } = (
        event as CustomEvent<{ dialogTag: string; dialogParams: unknown }>
      ).detail;
      const node = document.createElement(dialogTag) as HTMLElement & {
        showDialog(params: unknown): void;
      };
      node.addEventListener(
        "dialog-closed",
        () => {
          queueMicrotask(() => node.remove());
        },
        { once: true },
      );
      document.body.append(node);
      node.showDialog(dialogParams);
    });
  });
}
