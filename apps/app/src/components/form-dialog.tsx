import { Button } from '@ssm-usor/ui/components/button';
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@ssm-usor/ui/components/dialog';
import {
  Drawer,
  DrawerBody,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
} from '@ssm-usor/ui/components/drawer';
import { useIsPhone } from '@ssm-usor/ui/hooks/use-mobile';
import { X } from 'lucide-react';
import {
  type ComponentProps,
  createContext,
  type ReactNode,
  type RefObject,
  use,
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';

import { SavingContext, useCloseGuard, useHoldOpen } from './close-guard';
import { ConfirmDialog } from './confirm-dialog';

export function CloseGuard({
  savingRef,
  children,
}: {
  savingRef: RefObject<boolean>;
  children: ReactNode;
}) {
  return <SavingContext value={savingRef}>{children}</SavingContext>;
}

// The form inside calls `useHoldOpen` with its pending state; without that call nothing is held.
export function FormDialog({
  open,
  onClose,
  children,
}: {
  open: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  const { savingRef, onOpenChange } = useCloseGuard(onClose);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <CloseGuard savingRef={savingRef}>{children}</CloseGuard>
    </Dialog>
  );
}

// Keep the form's state above the two different portal trees when the viewport changes.
const ResponsiveContext = createContext<{
  contentRef: RefObject<HTMLDivElement | null>;
  setDirty: (dirty: boolean) => void;
  phone: boolean;
  open: boolean;
  onOpenChange: ReturnType<typeof useCloseGuard>['onOpenChange'];
} | null>(null);

export function ResponsiveFormDialog({
  open,
  onClose,
  children,
}: ComponentProps<typeof FormDialog>) {
  const contentRef = useRef<HTMLDivElement>(null);
  const dirtyRef = useRef(false);
  const setDirty = useCallback((dirty: boolean) => {
    dirtyRef.current = dirty;
  }, []);
  const [confirming, setConfirming] = useState(false);
  const { savingRef, onOpenChange } = useCloseGuard((details) => {
    if (!dirtyRef.current) return onClose();
    details?.cancel();
    setConfirming(true);
  });
  const phone = useIsPhone();
  // Reopening during the exit slide must start a fresh draft, even for the same editing target.
  const [opening, setOpening] = useState(0);
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    setConfirming(false);
    if (open) setOpening((count) => count + 1);
  }

  // Callers drop the editing target on close. The drawer still needs it until the exit transition ends.
  const [shown, setShown] = useState<ReactNode>(null);
  if (phone && open && shown !== children) setShown(children);
  if (!phone && shown !== null) setShown(null);

  return (
    <CloseGuard savingRef={savingRef}>
      <Drawer
        open={phone && open}
        onOpenChangeComplete={(next) => {
          if (!next) setShown(null);
        }}
        onOpenChange={(next, details) => {
          // A Radix popover handles Escape in capture, before the drawer sees the same key.
          if (details.reason === 'escape-key' && details.event.defaultPrevented) {
            details.cancel();
            return;
          }
          onOpenChange(next, details);
        }}
      >
        <ResponsiveContext
          key={opening}
          value={{ phone, open, onOpenChange, setDirty, contentRef }}
        >
          {phone && !open ? shown : children}
        </ResponsiveContext>
      </Drawer>
      <ConfirmDialog
        open={open && confirming}
        testId="discard-changes"
        title="Închizi fără să salvezi?"
        confirmLabel="Închide fără salvare"
        pendingLabel="Se închide…"
        cancelLabel="Rămâi"
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          if (open) contentRef.current?.focus({ preventScroll: true });
        }}
        onClose={() => setConfirming(false)}
        onConfirm={() => {
          setConfirming(false);
          if (!savingRef.current) onClose();
        }}
      >
        Ce ai completat și nu ai salvat se pierde.
      </ConfirmDialog>
    </CloseGuard>
  );
}

export function FormDialogCancel({
  disabled,
  className,
}: Pick<ComponentProps<typeof Button>, 'disabled' | 'className'>) {
  const root = use(ResponsiveContext);
  if (!root) throw new Error('FormDialogCancel needs a ResponsiveFormDialog.');
  return (
    <Button
      type="button"
      variant="ghost"
      className={className}
      disabled={disabled}
      onClick={() => root.onOpenChange(false)}
    >
      Renunță
    </Button>
  );
}

export function FormDialogContent({
  title,
  description,
  children,
  toolbar,
  error,
  footer,
  form,
  dirty = false,
  saving = false,
  className,
  bodyRef,
  'data-testid': testId,
}: {
  title: ReactNode;
  description?: ReactNode;
  children: ReactNode;
  toolbar?: ReactNode;
  error?: ReactNode;
  footer?: ReactNode;
  form?: ComponentProps<'form'>;
  dirty?: boolean;
  saving?: boolean;
  className?: string;
  bodyRef?: RefObject<HTMLDivElement | null>;
  'data-testid'?: string;
}) {
  const root = use(ResponsiveContext);
  useHoldOpen(saving);
  const setDirty = root?.setDirty;
  useLayoutEffect(() => {
    setDirty?.(dirty);
    return () => setDirty?.(false);
  }, [dirty, setDirty]);
  if (!root) throw new Error('FormDialogContent needs a ResponsiveFormDialog.');

  const { phone, open, onOpenChange, contentRef } = root;
  const content = phone ? (
    <>
      <DrawerHeader className="items-start">
        <div className="mr-auto grid min-w-0 gap-1 pt-2 text-left wrap-anywhere">
          <DrawerTitle>{title}</DrawerTitle>
          {description && <DrawerDescription>{description}</DrawerDescription>}
        </div>
        <DrawerClose
          type="button"
          aria-label="Închide"
          disabled={saving}
          className="grid size-11 shrink-0 place-items-center rounded-lg focus-visible:ring-2 focus-visible:ring-ring"
        >
          <X aria-hidden="true" className="size-5" />
        </DrawerClose>
      </DrawerHeader>
      {toolbar && <div className="shrink-0 px-4 py-2">{toolbar}</div>}
      <DrawerBody ref={bodyRef} className="flex-auto pt-2 pb-5">
        {children}
      </DrawerBody>
      {error && <div className="shrink-0 px-4 pb-3">{error}</div>}
      {footer && <DrawerFooter>{footer}</DrawerFooter>}
    </>
  ) : (
    <>
      <DialogHeader className="shrink-0 wrap-anywhere">
        <DialogTitle className="leading-snug">{title}</DialogTitle>
        {description && <DialogDescription>{description}</DialogDescription>}
      </DialogHeader>
      {toolbar && <div className="shrink-0">{toolbar}</div>}
      <DialogBody ref={bodyRef} className="overscroll-contain">
        {children}
      </DialogBody>
      {error && <div className="shrink-0">{error}</div>}
      {footer && <DialogFooter className="shrink-0 items-center">{footer}</DialogFooter>}
    </>
  );
  const wrapped = form ? (
    <form {...form} noValidate aria-busy={saving} className="flex min-h-0 flex-col sm:gap-4">
      {content}
    </form>
  ) : (
    content
  );

  if (phone) {
    return (
      <DrawerContent ref={contentRef} data-testid={testId} className="h-auto max-h-[92dvh]">
        {wrapped}
      </DrawerContent>
    );
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        ref={contentRef}
        data-testid={testId}
        showCloseButton={!saving}
        className={className}
        {...(description ? {} : { 'aria-describedby': undefined })}
      >
        {wrapped}
      </DialogContent>
    </Dialog>
  );
}
