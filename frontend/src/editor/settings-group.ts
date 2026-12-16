import { html, type TemplateResult } from "lit";

export function renderEditorSettingsGroup(
  headingId: string,
  heading: string,
  content: TemplateResult,
) {
  return html`<section
    class="editor-settings-group"
    aria-labelledby=${headingId}
  >
    <h3 class="editor-settings-group-heading" id=${headingId}>${heading}</h3>
    ${content}
  </section>`;
}
