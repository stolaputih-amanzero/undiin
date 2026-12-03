"use client";

import { useEffect, useRef, useState } from "react";
import {
  Camera,
  Check,
  Loader2,
  RefreshCw,
  SwitchCamera,
  Video,
  VideoOff,
  X,
} from "lucide-react";

import { useToast } from "@/components/ui/feedback";

type Props = {
  isOpen: boolean;
  onClose: () => void;
  onCapture: (file: File) => Promise<void> | void;
  winnerName?: string | null;
  prizeName?: string;
};

export function WebcamCaptureModal({
  isOpen,
  onClose,
  onCapture,
  winnerName,
  prizeName,
}: Props) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const toast = useToast();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>("");
  const [capturedBlobUrl, setCapturedBlobUrl] = useState<string | null>(null);
  const [capturedFile, setCapturedFile] = useState<File | null>(null);
  const [isCapturing, setIsCapturing] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [cameraLoading, setCameraLoading] = useState(true);

  // Stop media stream tracks cleanly
  const stopStream = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  };

  // Start webcam stream
  const startCamera = async (deviceId?: string) => {
    stopStream();
    setCameraLoading(true);
    setCameraError(null);

    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        throw new Error(
          "Peramban (browser) Anda tidak mendukung fitur akses kamera atau tidak dijalankan di konteks aman (HTTPS/localhost).",
        );
      }

      const constraints: MediaStreamConstraints = {
        video: deviceId
          ? { deviceId: { exact: deviceId } }
          : {
              width: { ideal: 1280 },
              height: { ideal: 720 },
              facingMode: "user",
            },
        audio: false,
      };

      const stream = await navigator.mediaDevices.getUserMedia(constraints);
      streamRef.current = stream;

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }

      // Enumerate camera devices for switching
      const allDevices = await navigator.mediaDevices.enumerateDevices();
      const videoDevices = allDevices.filter((d) => d.kind === "videoinput");
      setDevices(videoDevices);

      if (!deviceId && videoDevices.length > 0) {
        const activeTrack = stream.getVideoTracks()[0];
        const currentId = activeTrack?.getSettings()?.deviceId || videoDevices[0].deviceId;
        setSelectedDeviceId(currentId);
      }
    } catch (err) {
      console.error("Camera access error:", err);
      let message = "Gagal mengakses webcam.";
      if (err instanceof Error) {
        if (err.name === "NotAllowedError" || err.name === "PermissionDeniedError") {
          message = "Izin akses kamera ditolak. Berikan izin webcam pada peramban.";
        } else if (err.name === "NotFoundError" || err.name === "DevicesNotFoundError") {
          message = "Kamera / webcam tidak terdeteksi pada perangkat ini.";
        } else if (err.name === "NotReadableError" || err.name === "TrackStartError") {
          message = "Kamera sedang digunakan oleh aplikasi lain.";
        } else {
          message = err.message;
        }
      }
      setCameraError(message);
    } finally {
      setCameraLoading(false);
    }
  };

  // Mount/unmount lifecycle
  useEffect(() => {
    if (isOpen) {
      setCapturedBlobUrl(null);
      setCapturedFile(null);
      startCamera();
    } else {
      stopStream();
    }

    return () => {
      stopStream();
      if (capturedBlobUrl) {
        URL.revokeObjectURL(capturedBlobUrl);
      }
    };
  }, [isOpen]);

  // Switch camera device
  const handleDeviceChange = (deviceId: string) => {
    setSelectedDeviceId(deviceId);
    startCamera(deviceId);
  };

  // Capture photo from video to canvas
  const handleSnap = () => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas) return;

    setIsCapturing(true);

    const width = video.videoWidth || 1280;
    const height = video.videoHeight || 720;
    canvas.width = width;
    canvas.height = height;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    // Draw current frame from video
    ctx.drawImage(video, 0, 0, width, height);

    // Convert to JPEG blob
    canvas.toBlob(
      (blob) => {
        setIsCapturing(false);
        if (!blob) return;

        const blobUrl = URL.createObjectURL(blob);
        setCapturedBlobUrl(blobUrl);

        const filename = `webcam-winner-${Date.now()}.jpg`;
        const file = new File([blob], filename, { type: "image/jpeg" });
        setCapturedFile(file);

        // Pause stream preview while reviewing snapshot
        stopStream();
      },
      "image/jpeg",
      0.92,
    );
  };

  // Retake photo
  const handleRetake = () => {
    if (capturedBlobUrl) {
      URL.revokeObjectURL(capturedBlobUrl);
    }
    setCapturedBlobUrl(null);
    setCapturedFile(null);
    startCamera(selectedDeviceId);
  };

  // Confirm and upload
  const handleConfirm = async () => {
    if (!capturedFile) return;

    setIsUploading(true);
    try {
      await onCapture(capturedFile);
      handleClose();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Gagal mengunggah foto.",
      );
    } finally {
      setIsUploading(false);
    }
  };

  const handleClose = () => {
    stopStream();
    if (capturedBlobUrl) {
      URL.revokeObjectURL(capturedBlobUrl);
    }
    onClose();
  };

  if (!isOpen) return null;

  return (
    <div
      aria-modal="true"
      className="modal-backdrop webcam-modal-backdrop"
      onClick={handleClose}
      role="dialog"
    >
      <div
        className="modal-card webcam-modal-card"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="webcam-modal-header">
          <div className="webcam-header-title">
            <div className="webcam-icon-circle">
              <Camera size={18} />
            </div>
            <div>
              <h3>Ambil Foto dari Webcam</h3>
              <p>
                Dokumentasi {prizeName ? `${prizeName} — ` : ""}
                {winnerName || "Pemenang Undian"}
              </p>
            </div>
          </div>
          <button
            className="winner-photo-modal-close"
            onClick={handleClose}
            type="button"
            aria-label="Tutup kamera"
          >
            <X size={18} />
          </button>
        </div>

        {/* Modal Body */}
        <div className="webcam-modal-body">
          {/* Device selector if multiple cameras available */}
          {devices.length > 1 && !capturedBlobUrl && (
            <div className="webcam-device-select-bar">
              <SwitchCamera size={15} />
              <span>Pilih Kamera:</span>
              <select
                className="webcam-device-select"
                onChange={(e) => handleDeviceChange(e.target.value)}
                value={selectedDeviceId}
              >
                {devices.map((device, index) => (
                  <option key={device.deviceId} value={device.deviceId}>
                    {device.label || `Kamera ${index + 1}`}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Camera Viewfinder / Preview Display */}
          <div className="webcam-viewfinder-container">
            {cameraLoading && (
              <div className="webcam-loading-overlay">
                <Loader2 className="spin" size={28} />
                <span>Menghubungkan ke kamera webcam...</span>
              </div>
            )}

            {cameraError ? (
              <div className="webcam-error-box">
                <VideoOff size={36} />
                <strong>Tidak Dapat Mengakses Kamera</strong>
                <p>{cameraError}</p>
                <button
                  className="button button-quiet button-sm"
                  onClick={() => startCamera(selectedDeviceId)}
                  type="button"
                >
                  <RefreshCw size={14} /> Coba Lagi
                </button>
              </div>
            ) : capturedBlobUrl ? (
              /* Snapshot Preview */
              <div className="webcam-snapshot-wrap">
                <img
                  alt="Hasil Foto Webcam"
                  className="webcam-snapshot-img"
                  src={capturedBlobUrl}
                />
                <div className="webcam-snapshot-badge">
                  <Check size={14} /> Foto Siap Digunakan
                </div>
              </div>
            ) : (
              /* Live Video Viewfinder */
              <div className="webcam-live-wrap">
                <video
                  autoPlay
                  className="webcam-video-element"
                  muted
                  playsInline
                  ref={videoRef}
                />
                {/* Visual Viewfinder Guides */}
                <div className="webcam-guides">
                  <div className="webcam-guide-corner tl" />
                  <div className="webcam-guide-corner tr" />
                  <div className="webcam-guide-corner bl" />
                  <div className="webcam-guide-corner br" />
                  <span className="webcam-guide-hint">
                    Posisikan pemenang di dalam bingkai
                  </span>
                </div>
              </div>
            )}

            {/* Hidden canvas for snapshot rendering */}
            <canvas ref={canvasRef} style={{ display: "none" }} />
          </div>
        </div>

        {/* Modal Footer Controls */}
        <div className="webcam-modal-footer">
          <button
            className="button button-quiet"
            disabled={isUploading}
            onClick={handleClose}
            type="button"
          >
            Batal
          </button>

          {capturedBlobUrl ? (
            <div className="webcam-footer-actions">
              <button
                className="button button-quiet"
                disabled={isUploading}
                onClick={handleRetake}
                type="button"
              >
                <RefreshCw size={15} /> Ulangi Foto
              </button>
              <button
                className="button button-primary"
                disabled={isUploading}
                onClick={handleConfirm}
                type="button"
              >
                {isUploading ? (
                  <>
                    <Loader2 className="spin" size={15} /> Menyimpan...
                  </>
                ) : (
                  <>
                    <Check size={15} /> Gunakan Foto Ini
                  </>
                )}
              </button>
            </div>
          ) : (
            <button
              className="button button-primary webcam-shutter-btn"
              disabled={cameraLoading || Boolean(cameraError) || isCapturing}
              onClick={handleSnap}
              type="button"
            >
              {isCapturing ? (
                <>
                  <Loader2 className="spin" size={16} /> Menjepret...
                </>
              ) : (
                <>
                  <Camera size={16} /> Jepret Foto
                </>
              )}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

