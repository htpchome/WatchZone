/** Card-scoped navigation between camera presentations. */
export interface StageNavigationContext {
  readonly previewAvailable: boolean;
  readonly previewActive: boolean;
  readonly summaryCameraIds?: readonly string[];
  openSummary?(cameraIds: readonly string[]): boolean;
  openPreview(): boolean;
  openCamera(entityId?: string, presentation?: boolean): boolean;
}
