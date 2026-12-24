/** Validate decoded pixels before replacing a currently displayed image. */
export async function decodeImage(
  url: string,
  signal: AbortSignal,
): Promise<void> {
  signal.throwIfAborted();
  const image = new Image();
  let abort!: () => void;
  const cancelled = new Promise<never>((_, reject) => {
    abort = () => reject(signal.reason);
    signal.addEventListener("abort", abort, { once: true });
  });
  try {
    image.src = url;
    await Promise.race([image.decode(), cancelled]);
    if (!image.naturalWidth || !image.naturalHeight)
      throw new Error("Image unavailable");
  } finally {
    signal.removeEventListener("abort", abort);
    image.removeAttribute("src");
  }
}
