"use client"

import type { PictureSize } from "@/lib/images/size-in-name"

/**
 * A picture file's width and height as the browser draws it (turned by its
 * EXIF orientation, as an <img> is), read before it is uploaded so the name
 * it is stored under can carry it (lib/images/size-in-name.ts). Null when the
 * browser cannot decode it; the upload goes ahead without a size.
 */
export async function pictureSizeOfFile(file: Blob): Promise<PictureSize | null> {
  try {
    if (typeof createImageBitmap !== "function") return null
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" })
    const size = { width: bitmap.width, height: bitmap.height }
    bitmap.close?.()
    return size.width > 0 && size.height > 0 ? size : null
  } catch {
    return null
  }
}
