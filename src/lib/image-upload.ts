"use client";
// Re-encode in the browser before uploading. This strips EXIF/GPS and bounds
// pixels and bytes without depending on a paid image transformation service.
export async function compactPhoto(
  file: File,
  maxEdge = 960,
  maxBytes = 180000,
  allowSvg = false,
): Promise<Blob> {
  if (
    ![
      "image/jpeg",
      "image/png",
      "image/webp",
      ...(allowSvg ? ["image/svg+xml"] : []),
    ].includes(file.type) ||
    file.size > 12 * 1024 * 1024
  )
    throw new Error(
      `Choose a JPEG, PNG, WebP${allowSvg ? " or SVG" : ""} under 12 MB.`,
    );
  let bitmap: ImageBitmap;
  if (file.type === "image/svg+xml") {
    // SVG is loaded as a non-interactive image and rasterized; its source is
    // never inserted into the DOM or stored as executable markup.
    const url = URL.createObjectURL(file);
    try {
      const image = new Image();
      image.src = url;
      await image.decode();
      bitmap = await createImageBitmap(image);
    } finally {
      URL.revokeObjectURL(url);
    }
  } else bitmap = await createImageBitmap(file);
  try {
    let scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    for (let attempt = 0; attempt < 5; attempt++) {
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("This browser cannot prepare the photo.");
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, "image/webp", 0.78 - attempt * 0.08),
      );
      if (blob?.type === "image/webp" && blob.size <= maxBytes) return blob;
      scale *= 0.75;
    }
    throw new Error("Could not reduce this photo. Try a smaller image.");
  } finally {
    bitmap.close();
  }
}
