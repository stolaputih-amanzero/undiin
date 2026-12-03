"use client";

import {
  AlertTriangle,
  CheckCircle2,
  Info,
  ShieldAlert,
  X,
} from "lucide-react";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

type ToastTone = "success" | "error" | "info";

type ToastItem = {
  id: string;
  tone: ToastTone;
  title: string;
  description?: string;
};

type ConfirmOptions = {
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: "primary" | "danger";
};

type ToastApi = {
  success: (title: string, description?: string) => void;
  error: (title: string, description?: string) => void;
  info: (title: string, description?: string) => void;
};

type FeedbackContextValue = {
  toast: ToastApi;
  confirm: (options: ConfirmOptions) => Promise<boolean>;
};

const FeedbackContext = createContext<FeedbackContextValue | null>(null);

export function FeedbackProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [confirmState, setConfirmState] = useState<ConfirmOptions | null>(null);
  const confirmResolverRef = useRef<((accepted: boolean) => void) | null>(null);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const pushToast = useCallback(
    (tone: ToastTone, title: string, description?: string) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      setToasts((prev) => [...prev.slice(-3), { id, tone, title, description }]);
      window.setTimeout(() => {
        dismissToast(id);
      }, 4200);
    },
    [dismissToast],
  );

  const resolveConfirm = useCallback((accepted: boolean) => {
    const resolver = confirmResolverRef.current;
    confirmResolverRef.current = null;
    setConfirmState(null);
    resolver?.(accepted);
  }, []);

  const confirm = useCallback((options: ConfirmOptions) => {
    return new Promise<boolean>((resolve) => {
      confirmResolverRef.current?.(false);
      confirmResolverRef.current = resolve;
      setConfirmState(options);
    });
  }, []);

  useEffect(() => {
    if (!confirmState) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        resolveConfirm(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [confirmState, resolveConfirm]);

  const value = useMemo<FeedbackContextValue>(
    () => ({
      toast: {
        success: (title, description) => pushToast("success", title, description),
        error: (title, description) => pushToast("error", title, description),
        info: (title, description) => pushToast("info", title, description),
      },
      confirm,
    }),
    [confirm, pushToast],
  );

  return (
    <FeedbackContext.Provider value={value}>
      {children}

      {/* Executive Toast Stack */}
      {toasts.length > 0 && (
        <div
          aria-live="polite"
          className="exec-toast-viewport no-print"
          role="region"
          aria-label="Notifikasi sistem"
        >
          {toasts.map((item) => (
            <div
              className={`exec-toast exec-toast-${item.tone}`}
              key={item.id}
              role={item.tone === "error" ? "alert" : "status"}
            >
              <span className="exec-toast-icon">
                {item.tone === "success" ? (
                  <CheckCircle2 size={17} />
                ) : item.tone === "error" ? (
                  <ShieldAlert size={17} />
                ) : (
                  <Info size={17} />
                )}
              </span>
              <div className="exec-toast-copy">
                <strong>{item.title}</strong>
                {item.description && <p>{item.description}</p>}
              </div>
              <button
                aria-label="Tutup notifikasi"
                className="exec-toast-close"
                onClick={() => dismissToast(item.id)}
                type="button"
              >
                <X size={14} />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Executive Confirmation Dialog */}
      {confirmState && (
        <div
          aria-modal="true"
          className="modal-backdrop exec-confirm-backdrop no-print"
          onClick={() => resolveConfirm(false)}
          role="alertdialog"
        >
          <div
            className="modal-card exec-confirm-card"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="exec-confirm-header">
              <span
                className={`exec-confirm-icon ${confirmState.tone === "danger" ? "danger" : "primary"}`}
              >
                <AlertTriangle size={19} />
              </span>
              <div className="exec-confirm-copy">
                <h3>{confirmState.title}</h3>
                <p>{confirmState.description}</p>
              </div>
            </div>
            <div className="exec-confirm-actions">
              <button
                autoFocus
                className="button button-quiet"
                onClick={() => resolveConfirm(false)}
                type="button"
              >
                {confirmState.cancelLabel ?? "Batal"}
              </button>
              <button
                className={
                  confirmState.tone === "danger"
                    ? "button button-danger"
                    : "button button-primary"
                }
                onClick={() => resolveConfirm(true)}
                type="button"
              >
                {confirmState.confirmLabel ?? "Lanjutkan"}
              </button>
            </div>
          </div>
        </div>
      )}
    </FeedbackContext.Provider>
  );
}

export function useToast(): ToastApi {
  const ctx = useContext(FeedbackContext);
  if (!ctx) {
    throw new Error("useToast must be used within FeedbackProvider");
  }
  return ctx.toast;
}

export function useConfirm() {
  const ctx = useContext(FeedbackContext);
  if (!ctx) {
    throw new Error("useConfirm must be used within FeedbackProvider");
  }
  return ctx.confirm;
}

