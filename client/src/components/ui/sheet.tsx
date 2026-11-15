import * as React from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { X } from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  Dialog,
  DialogClose,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  useDialogOpen,
} from '@/components/ui/dialog';

type SheetSide = 'left' | 'right' | 'bottom';

const SIDE_CLASS: Record<SheetSide, string> = {
  right: 'inset-y-0 right-0 h-full w-[88%] max-w-md border-l',
  left: 'inset-y-0 left-0 h-full w-[88%] max-w-md border-r',
  bottom: 'inset-x-0 bottom-0 max-h-[88dvh] w-full rounded-t-3xl border-t',
};

// Symmetric slide: exit mirrors enter. Reduced motion falls back to a short fade.
const getSheetMotion = (side: SheetSide, reduceMotion: boolean | null) => {
  const offscreen =
    side === 'right' ? { x: '100%' } : side === 'left' ? { x: '-100%' } : { y: '100%' };
  const onscreen = side === 'bottom' ? { y: 0 } : { x: 0 };
  return {
    initial: reduceMotion ? { opacity: 0 } : offscreen,
    animate: reduceMotion ? { opacity: 1 } : onscreen,
    exit: reduceMotion ? { opacity: 0 } : offscreen,
    transition: {
      duration: reduceMotion ? 0.1 : 0.28,
      ease: [0.22, 1, 0.36, 1] as [number, number, number, number],
    },
  };
};

const Sheet = Dialog;
const SheetTrigger = DialogTrigger;
const SheetClose = DialogClose;

const SheetContent = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Content>,
  Omit<React.ComponentPropsWithoutRef<typeof DialogPrimitive.Content>, 'forceMount'> & {
    side?: SheetSide;
    hideClose?: boolean;
  }
>(({ side = 'right', className, children, hideClose = false, ...props }, ref) => {
  const open = useDialogOpen();
  const reduceMotion = useReducedMotion();
  const sheetMotion = getSheetMotion(side, reduceMotion);

  return (
    <AnimatePresence>
      {open && (
        <DialogPrimitive.Portal forceMount>
          <DialogPrimitive.Overlay forceMount asChild>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: reduceMotion ? 0.1 : 0.2, ease: 'easeOut' }}
              className="fixed inset-0 z-[1000] bg-slate-950/50 backdrop-blur-sm"
            />
          </DialogPrimitive.Overlay>
          <DialogPrimitive.Content forceMount asChild ref={ref} {...props}>
            <motion.div
              {...sheetMotion}
              className={cn(
                'fixed z-[1000] flex flex-col gap-4 overflow-y-auto border-line bg-surface p-5 text-content shadow-xl outline-none sm:p-6',
                SIDE_CLASS[side],
                className,
              )}
            >
              {children}
              {!hideClose && (
                <DialogPrimitive.Close className="absolute right-4 top-4 inline-flex h-8 w-8 items-center justify-center rounded-lg text-content-muted transition hover:bg-surface-elevated hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                  <X className="h-4 w-4" />
                  <span className="sr-only">Đóng</span>
                </DialogPrimitive.Close>
              )}
            </motion.div>
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>
      )}
    </AnimatePresence>
  );
});
SheetContent.displayName = 'SheetContent';

export {
  Sheet,
  SheetTrigger,
  SheetClose,
  SheetContent,
  DialogHeader as SheetHeader,
  DialogFooter as SheetFooter,
  DialogTitle as SheetTitle,
  DialogDescription as SheetDescription,
};
