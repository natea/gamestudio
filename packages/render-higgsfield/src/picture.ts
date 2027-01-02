import { cutout, isPlainPng, readPicture, seeThrough, shrink, writePicture } from "@studio/core";

/**
 * Finishing for makers that can't do it themselves: clear the plain background, then shrink to the longest side.
 * A picture that is not a plain 8-bit PNG is returned as it came, and the studio's own checks then decide.
 */
export function finish(data: Uint8Array, wanted: { cutout?: boolean; longest?: number }): Uint8Array {
  let picture = isPlainPng(data) ? readPicture(data) : null;
  if (!picture) return data;
  const small = !wanted.longest || Math.max(picture.width, picture.height) <= wanted.longest;
  // A model that already cleared the background did it better than a cutout by color can.
  const cut = wanted.cutout === true && !seeThrough(picture);
  if (!cut && small) return data;
  if (cut) cutout(picture);
  if (!small) picture = shrink(picture, wanted.longest!);
  return writePicture(picture);
}
