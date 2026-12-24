/** Reading a QR code out of a picture, on this device. */
import jsQR from "jsqr";

const read = (image, scale) => {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(image.width * scale));
  canvas.height = Math.max(1, Math.round(image.height * scale));
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  // Transparent pictures would otherwise read as black.
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  const { data, width, height } = ctx.getImageData(0, 0, canvas.width, canvas.height);
  return jsQR(data, width, height)?.data?.trim() || "";
};

/** The text inside the QR, or "" when there is none. Big photos are tried at several sizes. */
export async function readQrPicture(file) {
  const image = await createImageBitmap(file);
  const longest = Math.max(image.width, image.height);
  const sizes = [1000, 1800, 600].filter((size) => size < longest);
  if (longest <= 2500) sizes.unshift(longest);
  for (const size of sizes) {
    const text = read(image, size / longest);
    if (text) return text;
  }
  return "";
}
