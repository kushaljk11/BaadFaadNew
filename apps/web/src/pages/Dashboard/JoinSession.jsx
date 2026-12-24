/**
 * @fileoverview Join a friend's bill: scan their QR code, paste their link,
 *               or pick a picture of the QR code.
 * @module pages/Dashboard/JoinSession
 */
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import DashboardShell from "../../components/layout/Dashboard/DashboardShell";
import LoadingButton from "../../components/common/LoadingButton";
import { Notice, PageTitle } from "../../components/common/kit";
import { FaStop, FaImage } from "react-icons/fa";
import jsQR from "jsqr";
import toast from "react-hot-toast";
import { queryParam } from "../../utills/helper";

export default function JoinSession() {
  const navigate = useNavigate();
  const [sessionLink, setSessionLink] = useState("");
  const [scannerOpen, setScannerOpen] = useState(false);
  const [scannerActive, setScannerActive] = useState(false);
  const [scanError, setScanError] = useState("");
  const [uploadDecoding, setUploadDecoding] = useState(false);

  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const fileInputRef = useRef(null);
  const streamRef = useRef(null);
  const rafRef = useRef(null);

  const parseAndNavigate = (rawLink) => {
    if (!rawLink.trim()) {
      toast.error("Paste the link first");
      return;
    }

    try {
      let url;
      try {
        url = new URL(rawLink.trim());
      } catch {
        url = new URL(rawLink.trim(), window.location.origin);
      }

      const splitId = queryParam(url.searchParams, "splitId");
      const sessionId = queryParam(url.searchParams, "sessionId");
      const groupId = queryParam(url.searchParams, "groupId");
      const inviteToken = url.searchParams.get("invite");
      const type = String(url.searchParams.get("type") || "session").toLowerCase();

      if (groupId || type === "group") {
        if (!groupId || !splitId || !inviteToken) {
          toast.error("This link does not work. Ask your friend to send it again.");
          return;
        }
        navigate(`/group/join?groupId=${encodeURIComponent(groupId)}&splitId=${encodeURIComponent(splitId)}&type=group&invite=${encodeURIComponent(inviteToken)}`);
        return;
      }

      if (!splitId || !sessionId || !inviteToken) {
        toast.error("This link does not work. Ask your friend to send it again.");
        return;
      }

      navigate(`/session/join?splitId=${encodeURIComponent(splitId)}&sessionId=${encodeURIComponent(sessionId)}&type=session&invite=${encodeURIComponent(inviteToken)}`);
    } catch (err) {
      toast.error("This does not look like a BaadFaad link.");
    }
  };

  const handleJoinSession = () => {
    parseAndNavigate(sessionLink);
  };

  const handleImageUpload = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;

    setUploadDecoding(true);
    setScanError("");

    try {
      const imageBitmap = await createImageBitmap(file);
      const canvas = document.createElement("canvas");
      canvas.width = imageBitmap.width;
      canvas.height = imageBitmap.height;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      ctx.drawImage(imageBitmap, 0, 0);

      const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const decoded = jsQR(imageData.data, imageData.width, imageData.height);

      if (!decoded?.data) {
        toast.error("We could not find a QR code in that picture.");
        return;
      }

      const scannedValue = String(decoded.data).trim();
      setSessionLink(scannedValue);
      toast.success("Found the QR code");
      parseAndNavigate(scannedValue);
    } catch (err) {
      toast.error("We could not read that picture. Try a clearer one.");
    } finally {
      setUploadDecoding(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const stopScanner = () => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }

    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }

    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }

    setScannerActive(false);
  };

  const startScanner = async () => {
    setScanError("");

    if (!navigator.mediaDevices?.getUserMedia) {
      setScanError("There is no camera here. Paste the link or use a picture instead.");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: "environment" },
        },
      });

      streamRef.current = stream;

      if (!videoRef.current) return;

      videoRef.current.srcObject = stream;
      await videoRef.current.play();

      const detector =
        "BarcodeDetector" in window
          ? new window.BarcodeDetector({ formats: ["qr_code"] })
          : null;

      const handleScannedValue = (value) => {
        const scanned = String(value || "").trim();
        if (!scanned) return false;

        setSessionLink(scanned);
        stopScanner();
        setScannerOpen(false);
        toast.success("Found the QR code");
        parseAndNavigate(scanned);
        return true;
      };

      setScannerActive(true);

      const scanLoop = async () => {
        if (!videoRef.current || !canvasRef.current) return;

        const video = videoRef.current;
        const canvas = canvasRef.current;

        if (video.readyState >= 2) {
          const ctx = canvas.getContext("2d", { willReadFrequently: true });
          const sourceWidth = video.videoWidth || 640;
          const sourceHeight = video.videoHeight || 480;

          // Keep decode workload reasonable on lower-end phones.
          const maxWidth = 960;
          const scale = sourceWidth > maxWidth ? maxWidth / sourceWidth : 1;

          canvas.width = Math.max(1, Math.floor(sourceWidth * scale));
          canvas.height = Math.max(1, Math.floor(sourceHeight * scale));
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

          try {
            if (detector) {
              const codes = await detector.detect(canvas);
              if (codes?.length && handleScannedValue(codes[0].rawValue)) {
                return;
              }
            }
          } catch {
            // Fall back to jsQR below.
          }

          try {
            const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
            const qr = jsQR(imageData.data, imageData.width, imageData.height);
            if (qr?.data && handleScannedValue(qr.data)) {
              return;
            }
          } catch {
            // Keep scanning unless a valid QR is detected.
          }
        }

        rafRef.current = requestAnimationFrame(scanLoop);
      };

      rafRef.current = requestAnimationFrame(scanLoop);
    } catch (err) {
      setScanError("We cannot open your camera. Allow the camera for this site, then try again.");
      stopScanner();
    }
  };

  useEffect(() => {
    if (scannerOpen) {
      startScanner();
    } else {
      stopScanner();
    }

    return () => stopScanner();
  // Scanner callbacks intentionally restart only when the dialog opens/closes.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scannerOpen]);

  return (
    <DashboardShell>
      <PageTitle title="Join a friend">
        Ask your friend to show you the QR code on their phone.
      </PageTitle>

      <section className="card">
        {scannerOpen ? (
          <>
            <div className="overflow-hidden rounded-2xl bg-ink">
              <video ref={videoRef} autoPlay muted playsInline className="h-72 w-full object-cover" />
              <canvas ref={canvasRef} className="hidden" />
            </div>
            <p className="my-3 text-center text-base font-medium" aria-live="polite">
              {scanError ? "" : scannerActive ? "Point your camera at the QR code" : "Opening your camera..."}
            </p>
            {scanError && <Notice tone="bad" role="alert" className="mb-3">{scanError}</Notice>}
            <LoadingButton fullWidth size="lg" variant="outline" icon={<FaStop aria-hidden="true" />} onClick={() => { setScanError(""); setScannerOpen(false); }}>
              Stop camera
            </LoadingButton>
          </>
        ) : (
          <button
            type="button"
            onClick={() => setScannerOpen(true)}
            className="press flex w-full flex-col items-center gap-3 rounded-2xl bg-leaf px-4 py-9 text-white hover:bg-leaf-dark"
          >
            <img src="/art/phone.webp" alt="" className="h-40 w-auto animate-pop" />
            <span className="font-display text-2xl font-bold">Scan QR code</span>
            <span className="text-base">Opens your camera</span>
          </button>
        )}
      </section>

      <section className="card space-y-5">
        <h2 className="text-xl">No QR code nearby?</h2>
        <form onSubmit={(e) => { e.preventDefault(); handleJoinSession(); }}>
          <label htmlFor="sessionLink" className="mb-2 block text-base font-bold">
            Paste the link your friend sent
          </label>
          <div className="flex flex-col gap-3 sm:flex-row">
            <input
              type="text"
              id="sessionLink"
              value={sessionLink}
              onChange={(e) => setSessionLink(e.target.value)}
              placeholder="https://"
              autoComplete="off"
              className="field"
            />
            <LoadingButton type="submit" variant="secondary" className="shrink-0">Join</LoadingButton>
          </div>
        </form>
        <div className="border-t border-line pt-5">
          <input ref={fileInputRef} type="file" accept="image/*" onChange={handleImageUpload} className="hidden" aria-label="QR picture" />
          <LoadingButton
            fullWidth
            variant="outline"
            loading={uploadDecoding}
            loadingText="Reading the picture..."
            icon={<FaImage aria-hidden="true" />}
            onClick={() => fileInputRef.current?.click()}
          >
            Use a picture of the QR code
          </LoadingButton>
        </div>
      </section>
    </DashboardShell>
  );
}
