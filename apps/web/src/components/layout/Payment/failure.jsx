/**
 * @fileoverview Payment Failure Screen
 * @description Informs user of payment failure or cancellation with recovery actions.
 *
 * @module components/layout/Payment/failure
 */

import { useEffect } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import api from "../../../config/config";
import { base64Decode } from "../../../utills/helper";
import LoadingButton from "../../common/LoadingButton";
import ResultPage from "./ResultPage";
import { t } from "../../../utills/i18n";

export default function PaymentFailure() {
  const navigate = useNavigate();
  const location = useLocation();
  const queryParams = new URLSearchParams(location.search);

  const token = queryParams.get("data");
  const decoded = token ? base64Decode(token) : null;
  const productId =
    decoded?.transaction_uuid ||
    queryParams.get("purchase_order_id") ||
    sessionStorage.getItem("current_transaction_id");

  useEffect(() => {
    if (!productId) return;
    const verifyFailure = async () => {
      try {
        await api.post("/payment/payment-status", { product_id: productId });
      } catch (error) {
        // Log non-fatal
      }
    };
    verifyFailure();
  }, [productId]);

  return (
    <ResultPage
      tone="bad"
      title={t("The payment did not work")}
      actions={
        <>
          <LoadingButton fullWidth size="lg" onClick={() => navigate(-1)}>{t("Try again")}</LoadingButton>
          <LoadingButton fullWidth variant="outline" onClick={() => navigate("/dashboard")}>{t("Go to home")}</LoadingButton>
        </>
      }
      details={productId && (
        <p className="failure-details mt-5 text-sm text-muted">{t("Payment number:")} <span className="break-all">{productId}</span></p>
      )}
    >
      {t("You can try again. If money did leave your wallet, the wallet company will send it back in 1 to 3 working days.")}
    </ResultPage>
  );
}
