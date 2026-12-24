import { t } from "./i18n.js";
import { formatNPR } from "./formatNPR.js";

/** MANUAL is how bank payments were saved before BANK existed. */
export const METHOD_NAMES = { CASH: "Cash", ESEWA: "eSewa", KHALTI: "Khalti", BANK: "Bank", MANUAL: "Bank" };
export const PAY_METHODS = ["CASH", "ESEWA", "KHALTI", "BANK"];
export const methodName = (method) => t(METHOD_NAMES[method] || method);

export const firstName = (name) => String(name || t("Friend")).split(" ")[0];

/** A kind message to paste into any chat. */
export const reminderText = ({ name, amount, sender, about }) =>
  t("Hi {0}! A small reminder: {1} is left to pay to {2} for {3}.", [firstName(name), formatNPR(amount).replace("\u00a0", " "), sender, about]);
