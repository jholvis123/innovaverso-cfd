import type { ReactNode } from 'react';
import { EventWatcher } from '@/components/live/event-watcher';
import { LiveProvider } from '@/components/live/live-provider';
import { OrgProvider } from '@/components/org-context';
import { getOrg } from '@/lib/server-api';

export default async function OrgLayout(props: { params: Promise<{ slug: string }>; children: ReactNode }) {
  const org = await getOrg((await props.params).slug);
  const canListen = org.viewer?.role || (org.event.publicScoreboard && !org.viewer?.blocked);
  return (
    <OrgProvider org={org}>
      <LiveProvider path={canListen ? `/api/v1/o/${org.slug}/live` : null}>
        <EventWatcher />
        {props.children}
      </LiveProvider>
    </OrgProvider>
  );
}
