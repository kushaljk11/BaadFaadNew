/**
 * @fileoverview Step 3 of splitting a bill: photograph it or type it in, then
 *               check it. Only the person who made the split can change it.
 * @module pages/split/ScanBill
 */

import { useState, useEffect, useCallback, useRef } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import DashboardShell from "../../components/layout/Dashboard/DashboardShell";
import {
  FaCamera,
  FaImages,
  FaMinus,
  FaPlus,
  FaTrash,
  FaSpinner,
} from "react-icons/fa";
import api from "../../config/config";
import { useAuth } from "../../context/authState";
import useSessionSocket, { emitItemsUpdate, emitHostNavigate } from "../../hooks/useSessionSocket";
import { formatNPR } from "../../utills/formatNPR";
import { useWaitForBill } from "../../hooks/useAutoRefresh";
import BillItemRow from "../../components/split/BillItemRow";
import MoneyInput from "../../components/common/MoneyInput";
import LoadingButton from "../../components/common/LoadingButton";
import PersonToggle from "../../components/common/PersonToggle";
import { ActionBar, FlowSteps, Notice, PageTitle } from "../../components/common/kit";
import { queryParam, buildPath } from "../../utills/helper";
import { t } from "../../utills/i18n";

const stepButton = "flex h-13 w-13 shrink-0 items-center justify-center rounded-[0.875rem] border-2 border-line text-lg text-leaf hover:border-leaf disabled:opacity-40";

const toBase64 = (file) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = () => resolve(reader.result);
    reader.onerror = (error) => reject(error);
  });

const MAX_UPLOAD_DIMENSION = 1600;
const JPEG_QUALITY = 0.8;
const COMPRESSION_THRESHOLD_BYTES = 1.2 * 1024 * 1024;

const compressImageForUpload = (file) =>
  new Promise((resolve) => {
    if (!file?.type?.startsWith("image/") || file.size <= COMPRESSION_THRESHOLD_BYTES) {
      resolve(file);
      return;
    }

    const img = new Image();
    const objectUrl = URL.createObjectURL(file);

    img.onload = () => {
      try {
        const scale = Math.min(
          1,
          MAX_UPLOAD_DIMENSION / Math.max(img.width || 1, img.height || 1)
        );
        const targetWidth = Math.max(1, Math.round(img.width * scale));
        const targetHeight = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement("canvas");
        canvas.width = targetWidth;
        canvas.height = targetHeight;

        const ctx = canvas.getContext("2d");
        if (!ctx) {
          URL.revokeObjectURL(objectUrl);
          resolve(file);
          return;
        }

        ctx.drawImage(img, 0, 0, targetWidth, targetHeight);
        canvas.toBlob(
          (blob) => {
            URL.revokeObjectURL(objectUrl);
            if (!blob) {
              resolve(file);
              return;
            }
            const compressedFile = new File(
              [blob],
              file.name.replace(/\.\w+$/, ".jpg"),
              { type: "image/jpeg" }
            );
            resolve(compressedFile);
          },
          "image/jpeg",
          JPEG_QUALITY
        );
      } catch {
        URL.revokeObjectURL(objectUrl);
        resolve(file);
      }
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(file);
    };
    img.src = objectUrl;
  });

export default function ScanBill() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { user } = useAuth();

  const fileInputRef = useRef(null);
  const cameraInputRef = useRef(null);

  const [isProcessing, setIsProcessing] = useState(false);
  const [processingStage, setProcessingStage] = useState("");
  const [scannedData, setScannedData] = useState(null);
  const [manualItems, setManualItems] = useState([]);
  const [_participantsList, setParticipantsList] = useState([]);
  const [itemName, setItemName] = useState("");
  const [itemAssigned, setItemAssigned] = useState([]);
  const [itemPrice, setItemPrice] = useState("");
  const [itemQuantity, setItemQuantity] = useState("1");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [isHost, setIsHost] = useState(false);
  const [hostLoading, setHostLoading] = useState(true);

  const sessionId = queryParam(searchParams, "sessionId");
  const splitId = queryParam(searchParams, "splitId");
  const type = searchParams.get("type");
  const groupId = queryParam(searchParams, "groupId");
  const roomId = type === "group" ? groupId : sessionId;

  useEffect(() => {
    const detectHost = async () => {
      if (type === "group" && groupId) {
        try {
          const groupRes = await api.get(`/groups/${groupId}`);
          const grp = groupRes.data.data || groupRes.data;
          const members = grp.members || [];
          const normalized = members.map((m) => {
            const id = m._id || m.id || m;
            const name =
              m.fullName ||
              m.name ||
              m.email ||
              (m.user && (m.user.fullName || m.user.name)) ||
              `User`;
            return { id: String(id), name };
          });
          let people = normalized;
          // Any member can add a bill to a group; the one who did fills it in.
          let ownerId = String(grp.createdBy?._id || grp.createdBy || "");
          try {
            // The split also lists friends without an account.
            const split = (await api.get(`/splits/${splitId}`)).data?.split;
            ownerId = String(split?.createdBy || ownerId);
            const rows = split?.breakdown || [];
            if (rows.length) people = rows.map((b) => ({ id: String(b.user?._id || b.participant?._id || b._id), name: b.name || "Participant" }));
          } catch { /* members are enough */ }
          setParticipantsList(people);
          const currentUserId = String(user?._id || user?.id || "");
          setIsHost(ownerId === currentUserId);
        } catch (err) {
          console.error("Failed to load group for ScanBill:", err);
          setIsHost(false);
        } finally {
          setHostLoading(false);
        }
        return;
      }

      // Direct (non-session) bill: whoever is here is setting it up.
      if (!splitId) {
        setIsHost(true);
        setHostLoading(false);
        return;
      }

      try {
        // The host is the split's creator; never assume host on failure.
        const splitRes = await api.get(`/splits/${splitId}`);
        const split = splitRes.data?.split || splitRes.data;
        const currentUserId = String(user?._id || user?.id || "");
        setIsHost(String(split?.createdBy || "") === currentUserId);
        // People to assign items to: live session members (the split's
        // breakdown is empty until the bill is saved).
        let people = (split?.breakdown || []).map((b) => ({ id: String(b.user?._id || b.participant?._id || b._id), name: b.name || "Participant" }));
        if (sessionId) {
          try {
            const sessionRes = await api.get(`/session/${sessionId}`);
            const rows = sessionRes.data?.participants || sessionRes.data?.session?.participants || [];
            if (rows.length) {
              people = rows.map((p) => ({
                id: String(p.user?._id || p.user?.id || p.participant?._id || p._id || p.id),
                name: p.name || p.user?.name || p.participant?.name || "Participant",
              }));
            }
          } catch { /* assignment list is optional */ }
        }
        setParticipantsList(people);
      } catch (err) {
        console.error("Failed to load split for ScanBill:", err);
        setIsHost(false);
      } finally {
        setHostLoading(false);
      }
    };

    detectHost();
  }, [sessionId, splitId, user, type, groupId]);

  const onItemsUpdate = useCallback((data) => {
    if (!data) return;
    setScannedData(data.scannedData && Array.isArray(data.scannedData.items) ? data.scannedData : null);
    setManualItems(Array.isArray(data.manualItems) ? data.manualItems : []);
  }, []);

  // Latest bill state, so the host can re-broadcast it to late joiners.
  const billRef = useRef({ scannedData: null, manualItems: [] });
  useEffect(() => {
    billRef.current = { scannedData, manualItems };
  }, [scannedData, manualItems]);

  const onParticipantJoined = useCallback(() => {
    if (!isHost || !roomId) return;
    const { scannedData: sd, manualItems: mi } = billRef.current;
    if (sd || mi.length) emitItemsUpdate(roomId, sd, mi);
  }, [isHost, roomId]);

  const onHostNavigate = useCallback(
    (data) => {
      if (data?.path) navigate(data.path);
    },
    [navigate]
  );

  useSessionSocket(roomId, onParticipantJoined, onHostNavigate, onItemsUpdate);
  useWaitForBill(splitId, !hostLoading && !isHost, () =>
    navigate(buildPath("/split/breakdown", { splitId, sessionId, type, groupId }))
  );

  const handleFileUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      setError(t("Please choose a picture of the bill"));
      return;
    }

    setError("");
    setIsProcessing(true);
    setProcessingStage(t("Getting the picture ready..."));

    try {
      const uploadFile = await compressImageForUpload(file);
      const image = await toBase64(uploadFile);

      setProcessingStage(t("Reading your bill..."));
      const response = await api.post("/bills/parse", { image }, { timeout: 60000 });
      const parsed = response.data || {};

      setProcessingStage(t("Almost done..."));

      const parsedItems = Array.isArray(parsed.items)
        ? parsed.items.map((item) => {
          const quantity = Number(item.quantity) > 0 ? Number(item.quantity) : 1;
          const unitPrice = Number(item.unit_price) || 0;
          const totalPrice = Number(item.total_price) || unitPrice * quantity;

          return {
            name: `${quantity}x ${item.name || "Item"}`,
            price: totalPrice,
            quantity,
            unitPrice,
          };
        })
        : [];

      const parsedTotal =
        Number(parsed.grand_total) ||
        parsedItems.reduce((sum, item) => sum + item.price, 0);

      const newScannedData = {
        restaurant: parsed.restaurant || "Your bill",
        items: parsedItems,
        total: parsedTotal,
      };

      setScannedData(newScannedData);

      if (roomId) {
        emitItemsUpdate(roomId, newScannedData, manualItems);
      }
    } catch (err) {
      console.error("OCR parse failed:", err);
      setError(
        t(err.response?.data?.message) ||
        t("We could not read that picture. Try a clearer one, or type the bill below.")
      );
    } finally {
      setIsProcessing(false);
      setProcessingStage("");
      if (fileInputRef.current) fileInputRef.current.value = "";
      if (cameraInputRef.current) cameraInputRef.current.value = "";
    }
  };

  const handleAddManualItem = () => {
    const trimmed = itemName.trim();
    const priceNum = parseFloat(itemPrice);

    if (!trimmed) {
      setError(t("Type what it was first"));
      return;
    }
    if (isNaN(priceNum) || priceNum <= 0) {
      setError(t("Type the price first"));
      return;
    }

    const qty = parseInt(itemQuantity, 10) || 1;
    const newItem = {
      name: qty > 1 ? `${qty}x ${trimmed}` : trimmed,
      price: priceNum * qty,
      quantity: qty,
      unitPrice: priceNum,
      assigned: itemAssigned.length > 0 ? itemAssigned : [],
    };

    const updated = [...manualItems, newItem];
    setManualItems(updated);
    setItemName("");
    setItemPrice("");
    setItemQuantity("1");
    setItemAssigned([]);
    setError("");

    if (roomId) {
      emitItemsUpdate(roomId, scannedData, updated);
    }
  };

  // `item` replaces the line at `index`; leave it out to remove the line.
  const replaceAt = (items, index, item) => items.flatMap((row, idx) => (idx === index ? (item ? [item] : []) : [row]));

  const handleManualItem = (index, item) => {
    const updated = replaceAt(manualItems, index, item);
    setManualItems(updated);
    if (roomId) emitItemsUpdate(roomId, scannedData, updated);
  };

  const updateScanned = (next) => {
    setScannedData(next);
    if (roomId) emitItemsUpdate(roomId, next, manualItems);
  };

  // Correcting a line moves the total with it, so charges and discounts stay as printed.
  const handleScannedItem = (index, item) => {
    const items = replaceAt(scannedData.items, index, item);
    const change = (item?.price || 0) - scannedData.items[index].price;
    const total = items.length ? Math.max(0, Math.round((scannedData.total + change) * 100) / 100) : 0;
    updateScanned({ ...scannedData, items, total });
  };

  // Receipts printed in Nepal usually add 13% VAT and a 10% service charge on
  // top of the line items. When the parsed grand total is higher than the sum
  // of parsed items, carry the difference as an explicit charges line so the
  // split covers what was actually paid.
  const scannedItemsSum = (scannedData?.items || []).reduce((sum, item) => sum + (Number(item.price) || 0), 0);
  const extraCharges = scannedData?.total
    ? Math.round((Number(scannedData.total) - scannedItemsSum) * 100) / 100
    : 0;
  const discount = extraCharges < -0.009 ? -extraCharges : 0;
  const chargeItems = extraCharges > 0.009
    ? [{ name: "VAT & service charge", price: extraCharges, quantity: 1, unitPrice: extraCharges, isCharge: true }]
    : [];
  const allItemsList = [...(scannedData?.items || []), ...chargeItems, ...manualItems];
  const billTotal = Math.round((allItemsList.reduce((sum, item) => sum + (Number(item.price) || 0), 0) - discount) * 100) / 100;
  const quantity = Math.max(1, parseInt(itemQuantity, 10) || 1);
  const hasItems = allItemsList.length > 0;
  const adjustment = discount
    ? { name: "Discount", price: -discount }
    : chargeItems[0];

  // Hand "Assign To" choices to the breakdown screen, keyed by receipt line.
  const rememberAssignments = (id) => {
    const assignments = Object.fromEntries(
      allItemsList.flatMap((item, index) => (item.assigned?.length ? [[index, item.assigned]] : []))
    );
    try {
      if (Object.keys(assignments).length) {
        localStorage.setItem(`itemAssignments:${id}`, JSON.stringify(assignments));
        localStorage.setItem(`splitMethod:${id}`, "item_based");
      } else localStorage.removeItem(`itemAssignments:${id}`);
    } catch { /* storage unavailable */ }
  };

  const handleContinue = async () => {
    if (!hasItems) {
      setError(t("Add something to the bill first"));
      return;
    }

    setSaving(true);
    setError("");

    try {
      const receiptRes = await api.post("/receipts", {
        restaurant: scannedData?.restaurant || "Manual Bill",
        totalAmount: billTotal,
        // The API stores `price` as the unit price (line total = price × quantity).
        items: allItemsList.map((item) => {
          const quantity = Number(item.quantity) > 0 ? Number(item.quantity) : 1;
          const unit = Number(item.unitPrice) > 0 ? Number(item.unitPrice) : (Number(item.price) || 0) / quantity;
          return { name: String(item.name || "Item").slice(0, 200), price: Math.round(unit * 100) / 100, quantity };
        }),
      });

      const receiptId =
        receiptRes.data?.receipt?._id ||
        receiptRes.data?.receipt?.id ||
        receiptRes.data?.data?.id ||
        receiptRes.data?.id;

      if (splitId) {
        const updateRes = await api.put(`/splits/${splitId}`, {
          receiptId,
          totalAmount: billTotal,
          splitType: "equal",
          ...(sessionId ? { sessionId } : {}),
        });

        localStorage.setItem("currentSplit", JSON.stringify(updateRes.data.split));
        rememberAssignments(splitId);
        const targetPath = buildPath("/split/breakdown", { splitId, sessionId, type, groupId });

        if (roomId) {
          emitHostNavigate(roomId, targetPath);
        }

        navigate(targetPath);
      } else {
        const splitRes = await api.post("/splits", {
          receiptId,
          splitType: "equal",
          totalAmount: billTotal,
          breakdown: [],
        });

        localStorage.setItem("currentSplit", JSON.stringify(splitRes.data.split));
        rememberAssignments(splitRes.data.split._id);
        navigate(
          buildPath("/split/breakdown", { splitId: splitRes.data.split._id, sessionId, type: type || "direct", groupId })
        );
      }
    } catch (err) {
      setError(t(err.response?.data?.message) || t("We could not save the bill. Please try again."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <DashboardShell hideBottomNav backTo="/dashboard">
      <FlowSteps step={3} />
      <PageTitle title={t("Add the bill")}>
        {isHost
          ? t("Take a photo and we will read it for you. Or type it yourself.")
          : t("Your friend is adding the bill. This page moves on by itself.")}
      </PageTitle>

      {isHost && (
        <section aria-label={t("Read the bill from a photo")}>
          <input id="fileUpload" ref={fileInputRef} type="file" accept="image/*" className="hidden" onChange={handleFileUpload} />
          <input id="cameraUpload" ref={cameraInputRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={handleFileUpload} />

          {isProcessing ? (
            <div role="status" className="flex min-h-40 flex-col items-center justify-center gap-3 rounded-3xl bg-leaf p-6 text-center text-white">
              <FaSpinner className="animate-spin text-4xl" aria-hidden="true" />
              <p className="font-display text-2xl font-bold">{processingStage}</p>
              <p className="text-base">{t("This can take up to a minute.")}</p>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              <button type="button" onClick={() => cameraInputRef.current?.click()} className="flex min-h-32 flex-col items-center justify-center gap-2 rounded-3xl bg-leaf p-4 text-center text-lg font-bold text-white hover:bg-leaf-dark">
                <FaCamera className="text-3xl" aria-hidden="true" />
                {t("Take a photo")}
              </button>
              <button type="button" onClick={() => fileInputRef.current?.click()} className="flex min-h-32 flex-col items-center justify-center gap-2 rounded-3xl border-2 border-line bg-white p-4 text-center text-lg font-bold hover:border-leaf">
                <FaImages className="text-3xl text-leaf" aria-hidden="true" />
                {t("Pick a picture")}
              </button>
            </div>
          )}
        </section>
      )}

      {error && <Notice tone="bad" role="alert">{error}</Notice>}

      {/* The bill itself, drawn as the paper slip people know */}
      {hasItems && (
        <section aria-label={t("Your bill")} className="torn rounded-t-3xl bg-white px-4 pt-5 sm:px-6">
          <h2 className="text-center text-2xl wrap-break-word">
            {scannedData?.items.length ? scannedData.restaurant : t("Your bill")}
          </h2>
          {isHost && <p className="text-center text-sm text-muted">{t("Check that it matches the paper.")}</p>}
          <ul className="mt-3 divide-y divide-dashed divide-line border-y border-dashed border-line">
            {(scannedData?.items || []).map((item, idx) => (
              <BillItemRow
                key={`s${idx}-${item.name}`}
                item={item}
                editable={isHost}
                onChange={(next) => handleScannedItem(idx, next)}
                onRemove={() => handleScannedItem(idx)}
              />
            ))}
            {manualItems.map((item, idx) => (
              <BillItemRow
                key={`m${idx}-${item.name}`}
                item={item}
                who={(item.assigned || []).map((id) => _participantsList.find((p) => p.id === id)?.name).filter(Boolean)}
                editable={isHost}
                onChange={(next) => handleManualItem(idx, next)}
                onRemove={() => handleManualItem(idx)}
              />
            ))}
            {adjustment && (
              <li className="flex min-h-14 items-center gap-2 py-1">
                <span className="min-w-0 flex-1 text-base font-medium">{adjustment.name}</span>
                <span className="text-base font-bold">{formatNPR(adjustment.price)}</span>
                {isHost && (
                  <button
                    type="button"
                    onClick={() => updateScanned({ ...scannedData, total: Math.round(scannedItemsSum * 100) / 100 })}
                    aria-label={t("Remove {0}", [adjustment.name])}
                    className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl text-muted hover:bg-chilli-soft hover:text-chilli"
                  >
                    <FaTrash aria-hidden="true" />
                  </button>
                )}
              </li>
            )}
          </ul>
          <p className="flex items-center justify-between gap-3 pt-3 font-display text-2xl font-bold">
            <span>{t("Total")}</span>
            <span>{formatNPR(billTotal)}</span>
          </p>
        </section>
      )}

      {isHost && (
        <section className="card">
          <h2 className="text-xl">{hasItems ? t("Is something missing?") : t("Or type what you bought")}</h2>
          <form
            className="mt-4 space-y-5"
            onSubmit={(e) => { e.preventDefault(); handleAddManualItem(); }}
          >
            <div>
              <label htmlFor="manualItemName" className="mb-1.5 block text-base font-bold">{t("What was it?")}</label>
              <input id="manualItemName" type="text" value={itemName} onChange={(e) => setItemName(e.target.value)} placeholder={t("Momo")} className="field" />
            </div>

            <div className="grid gap-5 sm:grid-cols-2">
              <MoneyInput label={t("Price of one")} value={itemPrice} onChange={setItemPrice} placeholder="0" />
              <div>
                <label htmlFor="manualItemQuantity" className="mb-1.5 block text-base font-bold">{t("How many?")}</label>
                <div className="flex gap-2">
                  <button type="button" aria-label={t("One less")} disabled={quantity <= 1} onClick={() => setItemQuantity(String(quantity - 1))} className={stepButton}>
                    <FaMinus aria-hidden="true" />
                  </button>
                  <input id="manualItemQuantity" type="text" inputMode="numeric" value={itemQuantity} onChange={(e) => setItemQuantity(e.target.value.replace(/\D/g, "").slice(0, 3))} onBlur={() => setItemQuantity(String(quantity))} className="field min-w-0 text-center font-bold!" />
                  <button type="button" aria-label={t("One more")} onClick={() => setItemQuantity(String(quantity + 1))} className={stepButton}>
                    <FaPlus aria-hidden="true" />
                  </button>
                </div>
              </div>
            </div>

            {_participantsList.length > 1 && (
              <div role="group" aria-labelledby="who-had-it">
                <p id="who-had-it" className="text-base font-bold">{t("Who had it?")}</p>
                <p className="mb-2 text-sm text-muted">{t("Tap names. If you tap nobody, everyone shares it.")}</p>
                <div className="flex flex-wrap gap-2">
                  {_participantsList.map((p) => (
                    <PersonToggle
                      key={p.id}
                      name={p.name}
                      on={itemAssigned.includes(p.id)}
                      onClick={() => setItemAssigned((ids) => (ids.includes(p.id) ? ids.filter((id) => id !== p.id) : [...ids, p.id]))}
                    />
                  ))}
                </div>
              </div>
            )}

            <LoadingButton type="submit" fullWidth variant={hasItems ? "outline" : "secondary"} icon={<FaPlus aria-hidden="true" />}>
              {t("Add to the bill")}
            </LoadingButton>
          </form>
        </section>
      )}

      {isHost ? (
        hasItems && (
          <ActionBar note={<p className="leading-tight"><span className="block text-sm text-muted">{t("Total")}</span><span className="font-display text-xl font-bold">{formatNPR(billTotal)}</span></p>}>
            <LoadingButton fullWidth size="lg" loading={saving} loadingText={t("Saving...")} onClick={handleContinue}>
              {t("Next: share it")}
            </LoadingButton>
          </ActionBar>
        )
      ) : (
        !hostLoading && (
          <ActionBar>
            <p role="status" className="flex min-h-13 items-center justify-center gap-3 text-center text-base font-bold">
              <FaSpinner className="shrink-0 animate-spin text-leaf" aria-hidden="true" />
              {t("Only your friend can add items. Please wait.")}
            </p>
          </ActionBar>
        )
      )}
    </DashboardShell>
  );
}
