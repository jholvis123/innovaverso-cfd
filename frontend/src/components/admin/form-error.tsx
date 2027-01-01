import { Notice } from '@/components/ui/notice';
import type { ApiError } from '@/lib/api';

/** Error de un formulario. Los que son de un campo ya se ven en él, salvo los que no tienen dónde mostrarse. */
export function FormError({ error, shown = [] }: { error: ApiError | null; shown?: string[] }) {
  if (!error) return null;
  const fields = Object.keys(error.fields);
  const isShown = fields.length > 0 && fields.every((field) => shown.includes(field));
  return isShown ? null : <Notice tone="bad">{error.message}</Notice>;
}
