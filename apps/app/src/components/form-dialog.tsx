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
  useState,
} from 'react';

import { SavingContext, useCloseGuard, useHoldOpen } from './close-guard';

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
  phone: boolean;
  open: boolean;
  onOpenChange: ReturnType<typeof useCloseGuard>['onOpenChange'];
} | null>(null);

export function ResponsiveFormDialog({
  open,
  onClose,
  children,
}: ComponentProps<typeof FormDialog>) {
  const { savingRef, onOpenChange } = useCloseGuard(onClose);
  const phone = useIsPhone();
  // Reopening during the exit slide must start a fresh draft, even for the same editing target.
  const [opening, setOpening] = useState(0);
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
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
        <ResponsiveContext key={opening} value={{ phone, open, onOpenChange }}>
          {phone && !open ? shown : children}
        </ResponsiveContext>
      </Drawer>
    </CloseGuard>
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
  saving?: boolean;
  className?: string;
  bodyRef?: RefObject<HTMLDivElement | null>;
  'data-testid'?: string;
}) {
  const root = use(ResponsiveContext);
  useHoldOpen(saving);
  if (!root) throw new Error('FormDialogContent needs a ResponsiveFormDialog.');

  const { phone, open, onOpenChange } = root;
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
      {footer && (
        <DrawerFooter className="flex flex-col-reverse [&>button]:h-11">{footer}</DrawerFooter>
      )}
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
      <DrawerContent data-testid={testId} className="h-auto max-h-[92dvh]">
        {wrapped}
      </DrawerContent>
    );
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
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
