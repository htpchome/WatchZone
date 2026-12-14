import { afterEach, describe, expect, it, vi } from "vitest";
import type { ReactiveControllerHost } from "lit";
import { HomeAssistantEditorBridge } from "../src/editor/home-assistant-editor-bridge";

const cleanups: (() => void)[] = [];
afterEach(() => {
  cleanups.splice(0).forEach((cleanup) => cleanup());
  document.body.replaceChildren();
});

function install() {
  const host = document.createElement("div") as unknown as HTMLElement &
    ReactiveControllerHost;
  const requestUpdate = vi.fn();
  Object.assign(host, {
    addController: () => undefined,
    removeController: () => undefined,
    requestUpdate,
    updateComplete: Promise.resolve(true),
  });
  const root = host.attachShadow({ mode: "open" });
  const task = document.createElement("dialog");
  task.className = "camera-editor-dialog";
  task.open = true;
  task.close = vi.fn(() => {
    task.open = false;
  });
  const opener = document.createElement("button");
  opener.textContent = "Add target";
  task.append(opener);
  root.append(task);
  document.body.append(host);
  const bridge = new HomeAssistantEditorBridge(host, () => true);
  bridge.hostConnected();
  cleanups.push(() => bridge.hostDisconnected());
  return { host, task, opener, bridge, requestUpdate };
}
function show(
  owner: HTMLElement,
  dialogTag: string,
  dialogImport?: () => Promise<unknown>,
) {
  const detail = { dialogTag, dialogImport };
  owner.dispatchEvent(
    new CustomEvent("show-dialog", { detail, bubbles: true, composed: true }),
  );
  return detail;
}
function closed(dialog: string, owner: HTMLElement = document.body) {
  owner.dispatchEvent(
    new CustomEvent("dialog-closed", {
      detail: { dialog },
      bubbles: true,
      composed: true,
    }),
  );
}

describe("HA root dialog coordination", () => {
  it("lets HA capture the focused opener, then suspends only the native camera task", async () => {
    const { opener, task, bridge, requestUpdate } = install();
    const record = vi.fn(() => expect(task.open).toBe(true));
    document.body.addEventListener("show-dialog", record, { once: true });
    show(opener, "ha-target-picker");
    expect(record).toHaveBeenCalledOnce();
    expect(bridge.nestedDialogSuspended).toBe(true);
    await Promise.resolve();
    expect(task.close).toHaveBeenCalledOnce();
    expect(task.contains(opener)).toBe(true);
    closed("ha-unrelated-dialog");
    expect(requestUpdate).not.toHaveBeenCalled();
    closed("ha-target-picker");
    expect(bridge.nestedDialogSuspended).toBe(false);
    expect(requestUpdate).toHaveBeenCalledOnce();
  });

  it("retains suspension until all child dialogs close, even if HA stops their close events", async () => {
    const { opener, bridge, requestUpdate } = install();
    show(opener, "ha-target-picker");
    await Promise.resolve();
    show(document.body, "ha-entity-picker");
    document.body.addEventListener(
      "dialog-closed",
      (event) => event.stopPropagation(),
      { once: true },
    );
    closed("ha-target-picker");
    expect(bridge.nestedDialogSuspended).toBe(true);
    expect(requestUpdate).not.toHaveBeenCalled();
    closed("ha-entity-picker");
    expect(bridge.nestedDialogSuspended).toBe(false);
    expect(requestUpdate).toHaveBeenCalledOnce();
  });

  it("recovers a rejected HA child import rather than stranding the camera draft", async () => {
    const { opener, bridge, requestUpdate } = install();
    const failure = new Error("target picker unavailable");
    const request = show(opener, "ha-target-picker", async () => {
      throw failure;
    });
    await expect(request.dialogImport!()).rejects.toBe(failure);
    expect(bridge.nestedDialogSuspended).toBe(false);
    expect(requestUpdate).toHaveBeenCalledOnce();
  });

  it("ignores non-modal notifications and unrelated requests, and cleans queued work on disconnect", async () => {
    const { opener, bridge, task, requestUpdate } = install();
    show(document.body, "ha-target-picker");
    show(opener, "notification-manager");
    expect(bridge.nestedDialogSuspended).toBe(false);
    show(opener, "ha-target-picker");
    bridge.hostDisconnected();
    await Promise.resolve();
    expect(task.close).not.toHaveBeenCalled();
    closed("ha-target-picker");
    expect(requestUpdate).not.toHaveBeenCalled();
    expect(bridge.nestedDialogSuspended).toBe(false);
  });
});
