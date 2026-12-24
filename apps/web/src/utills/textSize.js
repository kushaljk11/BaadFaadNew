/** "Bigger text" preference: scales the whole app, because every size is in rem. */
const KEY = "baadfaad:text-size";

export const isBigText = () => {
  try { return localStorage.getItem(KEY) === "big"; } catch { return false; }
};

export function setBigText(big) {
  document.documentElement.toggleAttribute("data-text", big);
  if (big) document.documentElement.setAttribute("data-text", "big");
  try { localStorage.setItem(KEY, big ? "big" : "normal"); } catch { /* storage unavailable */ }
}
