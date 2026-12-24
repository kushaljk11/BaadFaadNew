/**
 * @fileoverview Payment Verification & Success Screen
 * @description Handles wallet callback and performs authoritative verification.
 *              Guaranteed Behaviors:
 *              - Shows explicit "Verifying your payment..." loading state
 *              - Only displays success after backend API verifies the transaction
 *              - Navigates to failure screen if verification fails or is rejected
 *              - Shows transaction details with formatNPR
 *
 * @module components/layout/Payment/success
 */

import { useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import api from "../../../config/config";
import { base64Decode } from "../../../utills/helper";
import { formatNPR } from "../../../utills/formatNPR";
import LoadingButton from "../../common/LoadingButton";
import ResultPage from "./ResultPage";
import { t } from "../../../utills/i18n";

const Row = ({ label, strong, children }) => (
  <div className="flex items-baseline justify-between gap-4">
    <dt className="shrink-0 text-muted">{label}</dt>
    <dd className={`min-w-0 text-right wrap-anywhere ${strong ? "text-xl font-bold" : "font-medium"}`}>{children}</dd>
  </div>
);

export default function PaymentSuccess() {
  const [isLoading, setIsLoading] = useState(true);
  const [verificationError, setVerificationError] = useState(false);
  const [verifiedPayment, setVerifiedPayment] = useState(null);
  const navigate = useNavigate();
  const location = useLocation();

  const queryParams = useMemo(
    () => new URLSearchParams(location.search),
    [location.search]
  );

  const token = queryParams.get("data");
  const decoded = token ? base64Decode(token) : null;
  const productId =
    decoded?.transaction_uuid ||
    queryParams.get("purchase_order_id") ||
    sessionStorage.getItem("current_transaction_id");

  useEffect(() => {
    let isMounted = true;
    const verify = async () => {
      if (!productId) {
        if (isMounted) {
          setIsLoading(false);
          setVerificationError(true);
        }
        return;
      }

      try {
        const response = await api.post("/payment/payment-status", {
          product_id: productId,
          pidx: queryParams.get("pidx"),
        });

        if (!isMounted) return;
        setIsLoading(false);

        if (response.data.status === "COMPLETED") {
          setVerifiedPayment(response.data);
        } else {
          navigate(`/payment-failure?purchase_order_id=${productId}`);
        }
      } catch (error) {
        console.error("Payment confirmation error:", error);
        if (!isMounted) return;
        setIsLoading(false);
        setVerificationError(true);
        if (error.response?.status === 400) {
          navigate(`/payment-failure?purchase_order_id=${productId}`);
        }
      }
    };

    verify();
    return () => {
      isMounted = false;
    };
  }, [navigate, productId, queryParams]);

  if (isLoading) {
    return (
      <ResultPage tone="wait" title={t("Checking your payment...")}>
        {t("Please keep this page open. It only takes a moment.")}
      </ResultPage>
    );
  }

  if (verificationError) {
    return (
      <ResultPage
        tone="warn"
        title={t("We could not check this payment")}
        actions={<LoadingButton fullWidth size="lg" onClick={() => navigate("/dashboard")}>{t("Go to home")}</LoadingButton>}
      >
        {t("Do not pay again yet. Look in your wallet first. If the money has left, contact us with this number: {0}", [<strong className="break-all">{productId || t("Unknown")}</strong>])}
      </ResultPage>
    );
  }

  const gateway = verifiedPayment?.gateway && String(verifiedPayment.gateway);
  return (
    <ResultPage
      tone="good"
      title={t("Payment done")}
      art="party"
      actions={<LoadingButton fullWidth size="lg" onClick={() => navigate("/dashboard")}>{t("Go to home")}</LoadingButton>}
      details={
        <dl className="transaction-details mt-6 space-y-3 border-t border-dashed border-line pt-5 text-left text-base">
          <Row label={t("You paid")} strong>
            {verifiedPayment?.currency ? `${verifiedPayment.currency} ${verifiedPayment.amount}` : formatNPR(verifiedPayment?.amount || 0)}
          </Row>
          {gateway && <Row label={t("With")}>{gateway.toLowerCase() === "esewa" ? t("eSewa") : gateway.charAt(0).toUpperCase() + gateway.slice(1)}</Row>}
          <Row label={t("Payment number")}>{productId}</Row>
        </dl>
      }
    >
      {t("Your friends can see that you have paid.")}
    </ResultPage>
  );
}
