import { AlertCircle, CheckCircle2, X } from 'lucide-react';

export interface ToastMessage {
  text: string;
  tone: 'success' | 'error';
}

interface ToastBannerProps {
  toast: ToastMessage | null;
  onClose: () => void;
}

export function ToastBanner({ toast, onClose }: ToastBannerProps) {
  if (!toast) return null;

  const isSuccess = toast.tone === 'success';
  return (
    <div
      role="status"
      className={`p-4 rounded-md border flex items-center justify-between gap-4 ${
        isSuccess
          ? 'bg-success-container border-success text-on-success-container'
          : 'bg-light-error-container border-light-error text-light-on-error-container'
      }`}
    >
      <div className="flex items-center gap-2.5">
        {isSuccess ? (
          <CheckCircle2 className="w-5 h-5 shrink-0" aria-hidden="true" />
        ) : (
          <AlertCircle className="w-5 h-5 shrink-0" aria-hidden="true" />
        )}
        <span className="font-body text-body-md">{toast.text}</span>
      </div>
      <button
        type="button"
        onClick={onClose}
        aria-label="Fermer la notification"
        className="p-1 rounded hover:opacity-75 transition-opacity cursor-pointer shrink-0"
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  );
}
