import type { MetadataRoute } from 'next';
import { currentOrg, orgUrl, platformUrl } from '@/lib/org';

export default async function robots(): Promise<MetadataRoute.Robots> {
  const org = await currentOrg();
  return {
    rules: { userAgent: '*', disallow: ['/api/', '/o/'] },
    sitemap: `${org ? orgUrl(org.slug) : platformUrl}/sitemap.xml`,
  };
}
