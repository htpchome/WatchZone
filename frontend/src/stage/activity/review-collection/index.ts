export type { ReviewCollection } from "./reviews";

let definitionPromise: Promise<void> | undefined;

/** Shared review collection; Stage modules own their independently placeable policies. */
export function defineReviewCollection(): Promise<void> {
  return (definitionPromise ??= import("./reviews").then(() => undefined));
}
