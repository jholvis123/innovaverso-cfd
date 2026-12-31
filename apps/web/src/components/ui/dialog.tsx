'use client';

import { X } from 'lucide-react';
import { AlertDialog as RadixAlert, Dialog as RadixDialog } from 'radix-ui';
import { type ReactNode, useState } from 'react';
import { ApiError } from '@/lib/api';
import { cn } from '@/lib/cn';
import { Button, IconButton } from './button';
import { Notice } from './notice';

const overlay = 'fixed inset-0 z-40 overflow-y-auto bg-[rgb(5_4_17/.8)] px-3.5 py-6 sm:py-14';
const panel =
  'animate-appear relative mx-auto w-full overflow-hidden rounded-[22px] border border-line bg-panel outline-none';

/** Ventana sobre la página. El teclado queda dentro y vuelve a su sitio al cerrar. */
export function Dialog(props: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  /** Va sobre el título, en letra pequeña. */
  above?: ReactNode;
  /** Va a la derecha del título. */
  aside?: ReactNode;
  wide?: boolean;
  children: ReactNode;
}) {
  const { open, onClose, title, above, aside, wide, children } = props;
  return (
    <RadixDialog.Root open={open} onOpenChange={(next) => !next && onClose()}>
      <RadixDialog.Portal>
        <RadixDialog.Overlay className={overlay}>
          <RadixDialog.Content
            aria-describedby={undefined}
            className={cn(panel, wide ? 'max-w-[740px]' : 'max-w-[520px]')}
          >
            <div className="flex items-start gap-4 bg-glow py-5 pr-4 pl-5 sm:gap-5 sm:pt-6 sm:pr-5.5 sm:pb-4.5 sm:pl-7.5">
              <div className="min-w-0 flex-1">
                {above && <div className="text-muted">{above}</div>}
                <RadixDialog.Title className="display mt-0.5 text-[26px] leading-[1.14] wrap-anywhere sm:text-[31px]">
                  {title}
                </RadixDialog.Title>
              </div>
              {aside}
              <RadixDialog.Close asChild>
                <IconButton label="Cerrar">
                  <X aria-hidden className="size-5" />
                </IconButton>
              </RadixDialog.Close>
            </div>
            <div className="px-5 pt-4.5 pb-6 sm:px-7.5 sm:pb-7.5">{children}</div>
          </RadixDialog.Content>
        </RadixDialog.Overlay>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  );
}

/** Pregunta antes de un cambio que no se puede deshacer o que afecta a otras personas. */
export function ConfirmButton(props: {
  title: string;
  description: ReactNode;
  confirm: string;
  /** Si falla, la ventana queda abierta con el motivo. */
  onConfirm: () => Promise<unknown>;
  danger?: boolean;
  children: ReactNode;
  look?: 'plain' | 'danger' | 'link' | 'primary';
  size?: 'sm' | 'md';
  className?: string;
  disabled?: boolean;
}) {
  const {
    title,
    description,
    confirm,
    onConfirm,
    danger = true,
    children,
    look = 'plain',
    size = 'sm',
  } = props;
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');

  const accept = async () => {
    setPending(true);
    setError('');
    try {
      await onConfirm();
      setOpen(false);
    } catch (failure) {
      if (!(failure instanceof ApiError)) throw failure;
      setError(failure.message);
    } finally {
      setPending(false);
    }
  };

  return (
    <RadixAlert.Root
      open={open}
      onOpenChange={(next) => {
        if (pending) return;
        setError('');
        setOpen(next);
      }}
    >
      <RadixAlert.Trigger asChild>
        <Button look={look} size={size} className={props.className} disabled={props.disabled}>
          {children}
        </Button>
      </RadixAlert.Trigger>
      <RadixAlert.Portal>
        <RadixAlert.Overlay className={cn(overlay, 'grid items-center')}>
          <RadixAlert.Content className={cn(panel, 'max-w-[480px] p-6 sm:p-7.5')}>
            <RadixAlert.Title className="display text-2xl leading-tight">{title}</RadixAlert.Title>
            <RadixAlert.Description asChild>
              <div className="mt-2 text-muted">{description}</div>
            </RadixAlert.Description>
            {error && (
              <Notice tone="bad" className="mt-4">
                {error}
              </Notice>
            )}
            <div className="mt-6 flex flex-wrap justify-end gap-2.5">
              <RadixAlert.Cancel asChild>
                <Button disabled={pending}>Cancelar</Button>
              </RadixAlert.Cancel>
              <Button look={danger ? 'danger' : 'primary'} pending={pending} onClick={accept}>
                {confirm}
              </Button>
            </div>
          </RadixAlert.Content>
        </RadixAlert.Overlay>
      </RadixAlert.Portal>
    </RadixAlert.Root>
  );
}
