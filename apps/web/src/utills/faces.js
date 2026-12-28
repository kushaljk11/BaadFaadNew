/** Background and text colour for a person. The same name always gets the same pair. */
const FACE_COLORS = [
  ["#bff3d9", "#064a31"],
  ["#ffe08a", "#5c3d00"],
  ["#ffcdbd", "#7a200b"],
  ["#c9dcff", "#173a7a"],
  ["#e6d2ff", "#4a2180"],
  ["#c4eef2", "#0b4a52"],
];

export const faceColor = (name) =>
  FACE_COLORS[[...String(name)].reduce((sum, ch) => sum + ch.charCodeAt(0), 0) % FACE_COLORS.length];
