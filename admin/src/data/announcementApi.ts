import { apiDelete, apiGet, apiPatch, apiPost } from './apiClient';

export type AnnouncementCategory = 'notice' | 'training' | 'safety';

export interface AdminAnnouncement {
  id: string;
  title: string;
  content: string;
  category: AnnouncementCategory;
  pinned: boolean;
  author: string;
  status: 'draft' | 'published';
  createdAt: string;
  publishedAt?: string;
  readCount: number;
}

export interface AnnouncementInput {
  title: string;
  content: string;
  category: AnnouncementCategory;
  pinned: boolean;
}

export const announcementApi = {
  listAnnouncements(): Promise<AdminAnnouncement[]> {
    return apiGet<AdminAnnouncement[]>('/announcements');
  },

  createAnnouncement(input: AnnouncementInput): Promise<AdminAnnouncement> {
    return apiPost<AdminAnnouncement>('/announcements', input);
  },

  setStatus(id: string, status: 'draft' | 'published'): Promise<AdminAnnouncement> {
    return apiPatch<AdminAnnouncement>('/announcements/' + encodeURIComponent(id), { status });
  },

  setPinned(id: string, pinned: boolean): Promise<AdminAnnouncement> {
    return apiPatch<AdminAnnouncement>('/announcements/' + encodeURIComponent(id), { pinned });
  },

  removeAnnouncement(id: string): Promise<{ ok: boolean }> {
    return apiDelete<{ ok: boolean }>('/announcements/' + encodeURIComponent(id));
  },
};
