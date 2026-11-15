import React, { useEffect, useId } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { getModalMotion } from '../common/modalMotion';

interface Props {
  open: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}

/** Centered dialog using the shared modal motion contract (same enter/exit for Close, Cancel, Esc and backdrop). */
export const StudioDialog: React.FC<Props> = ({ open, title, onClose, children }) => {
  const reduce = useReducedMotion();
  const motionContract = getModalMotion(reduce);
  const titleId = useId();

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  // Rendered into <body> so a transformed ancestor can never shift or clip the full-screen overlay.
  return createPortal(
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <motion.div className="absolute inset-0 bg-black/50" onClick={onClose} aria-hidden="true" {...motionContract.backdrop} />
          <motion.div
            role="dialog" aria-modal="true" aria-labelledby={titleId}
            className="relative max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-3xl border border-line bg-surface p-5 shadow-xl sm:p-6"
            {...motionContract.panel}
          >
            <h2 id={titleId} className="text-lg font-black">{title}</h2>
            <div className="mt-4">{children}</div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  );
};
