import { AnimatePresence, motion } from 'framer-motion';
import { Loader2, X } from 'lucide-react';

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  tone?: 'danger' | 'primary' | 'warning';
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  tone = 'danger',
  loading = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const toneBtn =
    tone === 'danger'
      ? 'bg-[#EF4444] hover:bg-[#DC2626] text-white'
      : tone === 'warning'
      ? 'bg-[#F59E0B] hover:bg-[#D97706] text-[#0F1115]'
      : 'bg-[#38BDF8] hover:bg-[#0EA5E9] text-[#0F1115]';

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-dialog-title"
        >
          <motion.button
            type="button"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.14 }}
            onClick={loading ? undefined : onCancel}
            className="fixed inset-0 bg-black/70"
            aria-label="Close confirmation dialog"
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.98, y: 6 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.98, y: 6 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            className="relative z-10 w-full max-w-md rounded-lg border border-white/[0.12] bg-[#16181D] p-5 sm:p-6"
          >
            <div className="flex items-start justify-between gap-4">
              <h3 id="confirm-dialog-title" className="text-base font-semibold tracking-[-0.02em] text-[#F4F4F5]">
                {title}
              </h3>
              <button
                type="button"
                disabled={loading}
                onClick={onCancel}
                className="inline-flex h-11 w-11 -mr-2 -mt-2 items-center justify-center text-[#71717A] hover:text-[#F4F4F5] hover:bg-white/[0.04] rounded-md transition-colors disabled:opacity-40"
                aria-label="Cancel"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="mt-3 text-sm text-[#A1A1AA] leading-relaxed">{description}</p>

            <div className="mt-6 flex flex-col-reverse sm:flex-row sm:items-center justify-end gap-2.5">
              <button
                type="button"
                disabled={loading}
                onClick={onCancel}
                className="inline-flex min-h-[44px] items-center justify-center px-4 py-2 rounded-md border border-white/[0.12] text-xs font-medium text-[#F4F4F5] hover:bg-white/[0.05] transition-colors disabled:opacity-40 whitespace-nowrap"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={loading}
                onClick={onConfirm}
                className={`inline-flex min-h-[44px] items-center justify-center gap-2 px-4 py-2 rounded-md text-xs font-medium transition-colors disabled:opacity-60 whitespace-nowrap ${toneBtn}`}
              >
                {loading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>{confirmLabel}</span>
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
