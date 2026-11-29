"use client";

/**
 * Makes a photo small before upload, so it loads fast on a weak network.
 * `square` crops to the middle square (item photos); otherwise the longest side is `size` (bill photos).
 */
export async function shrinkPhoto(file: File, size: number, square: boolean): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement("canvas");
  if (square) {
    const side = Math.min(bitmap.width, bitmap.height);
    canvas.width = size;
    canvas.height = size;
    canvas.getContext("2d")!.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, size, size);
  } else {
    const scale = Math.min(1, size / Math.max(bitmap.width, bitmap.height));
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  }
  const webp = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/webp", 0.8));
  if (webp && webp.type === "image/webp") return webp;
  return new Promise<Blob>((resolve, reject) => canvas.toBlob((value) => (value ? resolve(value) : reject(new Error("photo"))), "image/jpeg", 0.8));
}
