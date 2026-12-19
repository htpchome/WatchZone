/** Card-scoped navigation between the camera page and camera preview. */
export interface StageNavigationContext {
  readonly previewAvailable: boolean;
  readonly previewActive: boolean;
  openPreview(): boolean;
  openCamera(entityId?: string, presentation?: boolean): boolean;
}
