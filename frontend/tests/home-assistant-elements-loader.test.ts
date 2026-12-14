import { afterEach, expect, it, vi } from "vitest";
import { LitElement } from "lit";
import { CameraElementsController } from "../src/ui/home-assistant-elements";
const { load } = vi.hoisted(() => ({ load: vi.fn() }));
vi.mock("../src/ui/home-assistant-elements/elements", () => {
  load();
  throw new Error("Chunk unavailable");
});
class LoaderHost extends LitElement {
  settings?: unknown;
  active = false;
  readonly elements = new CameraElementsController(this, () => ({
    settings: this.settings,
    active: this.active,
    visible: true,
  }));
  protected render() {
    return this.elements.render();
  }
}
customElements.define("test-elements-loader-host", LoaderHost);
afterEach(() => document.body.replaceChildren());
it("defers optional content until active and reports a failed import once without a retry loop", async () => {
  const host = document.createElement(
    "test-elements-loader-host",
  ) as LoaderHost;
  document.body.append(host);
  await host.updateComplete;
  expect(load).not.toHaveBeenCalled();
  host.settings = { elements: [] };
  host.requestUpdate();
  await host.updateComplete;
  expect(load).not.toHaveBeenCalled();
  host.active = true;
  host.requestUpdate();
  await vi.waitFor(() =>
    expect(host.shadowRoot?.querySelector("wzc-toast-region")).toBeInstanceOf(
      HTMLElement,
    ),
  );
  expect(load).toHaveBeenCalledTimes(1);
  const region = host.shadowRoot!.querySelector(
    "wzc-toast-region",
  ) as HTMLElement & { notices: readonly unknown[] };
  expect(region.notices).toHaveLength(1);
  host.requestUpdate();
  await host.updateComplete;
  expect(load).toHaveBeenCalledTimes(1);
  host.active = false;
  host.requestUpdate();
  await host.updateComplete;
  expect(host.shadowRoot!.querySelector("wzc-toast-region")).toBeNull();
});
