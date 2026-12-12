/** Validate decoded pixels before replacing a currently displayed image. */
export async function decodeImage(
  url: string,
  signal: AbortSignal,
): Promise<void> {
  const image = new Image();
  const abort = () => image.removeAttribute("src");
  signal.addEventListener("abort", abort, { once: true });
  image.src = url;
  try {
    await image.decode();
    if (!image.naturalWidth || !image.naturalHeight)
      throw new Error("Image unavailable");
  } finally {
    signal.removeEventListener("abort", abort);
    image.removeAttribute("src");
  }
}
