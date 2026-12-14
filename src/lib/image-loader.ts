// next/image's loader (next.config.ts): Cloudinary resizes and compresses each image for the width
// the browser asks for and picks the best format it supports, so phones on slow networks get small
// files and Vercel's image optimization isn't used. Other addresses are passed through unchanged.
const UPLOAD = "/image/upload/";

export default function cloudinaryLoader({ src, width, quality }: { src: string; width: number; quality?: number }): string {
  if (!src.startsWith("https://res.cloudinary.com/") || !src.includes(UPLOAD)) return src;
  const transform = `f_auto,q_${quality ?? "auto"},c_limit,w_${width}`;
  return src.replace(UPLOAD, `${UPLOAD}${transform}/`);
}
