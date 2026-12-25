import { AnimatePresence, motion } from 'framer-motion';
import { X } from 'lucide-react';
import { useApp } from '../context/AppContext';

export function NotificationToast() {
  const { toasts, dismissToast } = useApp();

  return (
    <div
      aria-live="polite"
      className="fixed bottom-4 right-4 sm:bottom-5 sm:right-5 z-50 flex flex-col gap-2 w-[calc(100vw-2rem)] max-w-sm pointer-events-none"
    >
      <AnimatePresence initial={false}>
        {toasts.map((toast) => {
          const dotColor =
            toast.severity === 'critical'
              ? 'bg-[#EF4444]'
              : toast.severity === 'warning'
              ? 'bg-[#F59E0B]'
              : 'bg-[#38BDF8]';

          return (
            <motion.div
              key={toast.id}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 6 }}
              transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
              className="pointer-events-auto rounded-lg border border-white/[0.12] bg-[#16181D] p-4"
            >
              <div className="flex items-start gap-3">
                <span className={`mt-1.5 h-2 w-2 rounded-full shrink-0 ${dotColor}`} aria-hidden="true" />
                <div className="flex-1 min-w-0">
                  <div className="text-[13px] font-medium text-[#F4F4F5] leading-snug">{toast.title}</div>
                  <div className="mt-0.5 text-xs text-[#A1A1AA] leading-relaxed">{toast.message}</div>
                </div>
                <button
                  type="button"
                  onClick={() => dismissToast(toast.id)}
                  className="inline-flex h-11 w-11 -mr-2 -mt-2 shrink-0 items-center justify-center text-[#71717A] hover:text-[#F4F4F5] hover:bg-white/[0.04] rounded-md transition-colors"
                  aria-label="Dismiss notification"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
