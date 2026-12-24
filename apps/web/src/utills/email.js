/** Good enough to catch typing mistakes; the server has the final say. */
export const isEmail = (value) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(value || "").trim());

/** The address to show, or "" for the placeholder of someone added by name only. */
export const realEmail = (value) => (value && !/@local$/i.test(value) ? value : "");
