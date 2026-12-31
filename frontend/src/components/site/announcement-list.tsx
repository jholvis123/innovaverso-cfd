'use client';

import { type Announcement, hasRole } from '@innovaverso/contracts';
import { useLiveData } from '@/components/live/live-provider';
import { useOrg } from '@/components/org-context';
import { ButtonLink } from '@/components/ui/button';
import { Markdown } from '@/components/ui/markdown';
import { Empty } from '@/components/ui/notice';
import { Panel, PanelTitle } from '@/components/ui/panel';
import { formatMoment } from '@/lib/time';

export function AnnouncementList({ initial }: { initial: Announcement[] }) {
  const { slug, timeZone, viewer } = useOrg();
  const [announcements] = useLiveData(`/o/${slug}/announcements`, initial, ['announcement']);
  if (announcements.length === 0)
    return (
      <Empty
        action={
          hasRole(viewer?.role, 'admin') && (
            <ButtonLink href="/admin/avisos" look="primary">
              Publicar un aviso
            </ButtonLink>
          )
        }
      >
        Todavía no hay avisos. Los nuevos aparecen aquí y en un mensaje al pie de cualquier página.
      </Empty>
    );
  return (
    <div className="flex max-w-[840px] flex-col gap-4">
      {announcements.map((announcement) => (
        <Panel key={announcement.id}>
          <PanelTitle>{announcement.title}</PanelTitle>
          <time dateTime={announcement.at} className="text-muted text-note">
            {formatMoment(announcement.at, timeZone)}
          </time>
          {announcement.body && <Markdown className="mt-3">{announcement.body}</Markdown>}
        </Panel>
      ))}
    </div>
  );
}
