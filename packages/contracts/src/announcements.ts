import { z } from 'zod';
import { lineSchema, textSchema } from './common.js';

export const announcementSchema = z.object({
  title: lineSchema(2, 100),
  body: textSchema(4000),
});
export type AnnouncementInput = z.input<typeof announcementSchema>;

export interface Announcement {
  id: string;
  title: string;
  body: string;
  at: string;
}
