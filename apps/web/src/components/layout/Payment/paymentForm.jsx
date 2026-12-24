/**
 * @fileoverview Payment Form Component
 * @description Secure settlement payment form for eSewa and Khalti.
 *              Key Features:
 *              - Clean provider choice cards
 *              - Amount display formatted via formatNPR and MoneyInput
 *              - Double-click protected LoadingButton
 *
 * @module components/layout/Payment/paymentForm
 */

import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import toast from "react-hot-toast";
import api from "../../../config/config";
import { useAuth } from "../../../context/authState";
import { generateUniqueId, queryParam } from "../../../utills/helper";
import { formatNPR } from "../../../utills/formatNPR";
import DashboardShell from "../Dashboard/DashboardShell";
import { ActionBar, Choice, PageTitle } from "../../common/kit";
import LoadingButton from "../../common/LoadingButton";
import MoneyInput from "../../common/MoneyInput";
import esewaLogo from "@root-assets/esewa.png";
import khaltiLogo from "@root-assets/khalti.png";
import { t } from "../../../utills/i18n";

/** eSewa takes the customer through a form their own browser submits. */
function submitForm(url, fields) {
  const form = document.createElement("form");
  form.method = "POST";
  form.action = url;
  Object.entries(fields).forEach(([name, value]) => {
    const input = document.createElement("input");
    input.type = "hidden";
    input.name = name;
    input.value = value;
    form.appendChild(input);
  });
  document.body.appendChild(form);
  form.submit();
}

export default function PaymentForm() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { user } = useAuth();

  const amountFromQuery = searchParams.get("amount") || "";
  const gatewayFromQuery = searchParams.get("gateway") || "esewa";
  const splitIdFromQuery = queryParam(searchParams, "splitId") || "";

  const [formData, setFormData] = useState({
    customerName: user?.name || "",
    customerEmail: user?.email || "",
    customerPhone: user?.phone || "",
    productName: "Split Settlement",
    amount: amountFromQuery,
    paymentGateway: gatewayFromQuery,
  });

  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const amtNum = parseFloat(formData.amount);
    if (!formData.amount || isNaN(amtNum) || amtNum <= 0) {
      toast.error(t("Type how much to pay first"));
      return;
    }

    setIsSubmitting(true);
    try {
      const productId = generateUniqueId();
      sessionStorage.setItem("current_transaction_id", productId);

      const response = await api.post("/payment/initiate-payment", {
        ...formData,
        amount: amtNum,
        productId,
        splitId: splitIdFromQuery || undefined,
      });

      if (response.data.method === "POST") {
        submitForm(response.data.url, response.data.fields);
      } else if (response.data.url) {
        window.location.href = response.data.url;
      } else {
        toast.error(t("The wallet did not open. Please try again."));
      }
    } catch (error) {
      console.error("Payment initiation error:", error);
      const msg =
        error?.response?.data?.error ||
        error?.response?.data?.message ||
        "The wallet did not open. Please try again.";
      toast.error(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <DashboardShell hideBottomNav onBack={() => navigate(-1)}>
      <PageTitle title={t("Pay your friend")}>{t("You will finish paying in the wallet app or website.")}</PageTitle>

      <form onSubmit={handleSubmit} className="space-y-6">
        <section className="card">
          <MoneyInput
            label={t("How much?")}
            value={formData.amount}
            onChange={(val) => setFormData((prev) => ({ ...prev, amount: val }))}
            required
          />
        </section>

        <section className="card" role="group" aria-labelledby="wallet">
          <h2 id="wallet" className="text-xl">{t("Pay with")}</h2>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {[{ id: "esewa", name: "eSewa", logo: esewaLogo }, { id: "khalti", name: "Khalti", logo: khaltiLogo }].map((w) => (
              <Choice key={w.id} title={w.name} selected={formData.paymentGateway === w.id} onClick={() => setFormData((prev) => ({ ...prev, paymentGateway: w.id }))}>
                <img src={w.logo} alt="" className="h-11 w-11 shrink-0 object-contain" />
              </Choice>
            ))}
          </div>
        </section>

        <section className="card space-y-4">
          <div>
            <label htmlFor="customerName" className="mb-1.5 block text-base font-bold">{t("Your name")}</label>
            <input id="customerName" name="customerName" type="text" autoComplete="name" required value={formData.customerName} onChange={handleChange} className="field" />
          </div>
          <div>
            <label htmlFor="customerEmail" className="mb-1.5 block text-base font-bold">{t("Your email")}</label>
            <input id="customerEmail" name="customerEmail" type="email" autoComplete="email" required value={formData.customerEmail} onChange={handleChange} className="field" />
          </div>
        </section>

        <ActionBar>
          <LoadingButton type="submit" fullWidth size="lg" loading={isSubmitting} loadingText={t("Opening your wallet...")}>
            {t("Pay {0}", [formData.amount ? formatNPR(formData.amount) : t("now")])}
          </LoadingButton>
        </ActionBar>
      </form>
    </DashboardShell>
  );
}
