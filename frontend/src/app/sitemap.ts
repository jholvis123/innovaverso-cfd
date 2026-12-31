import type { MetadataRoute } from 'next';
import { currentOrg, orgUrl, platformUrl } from '@/lib/org';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const org = await currentOrg();
  return org ? [{ url: orgUrl(org.slug) }] : [{ url: platformUrl }, { url: `${platformUrl}/crear` }];
}
