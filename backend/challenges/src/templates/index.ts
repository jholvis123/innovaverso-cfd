import type { WebTemplateId } from '@innovaverso/contracts';
import type { CreateSite } from '../site.js';
import { cookies } from './cookies.js';
import { otherAccounts } from './other-accounts.js';
import { sqlInjection } from './sql-injection.js';
import { visibleCode } from './visible-code.js';
import { weakToken } from './weak-token.js';

/** Sitio de cada plantilla del catálogo de `@innovaverso/contracts`. */
export const sites: Record<WebTemplateId, CreateSite> = {
  'visible-code': visibleCode,
  cookies,
  'sql-injection': sqlInjection,
  'other-accounts': otherAccounts,
  'weak-token': weakToken,
};
