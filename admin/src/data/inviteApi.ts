import type { InviteCode } from '../types/models';
import { apiGet, apiPatch, apiPost } from './apiClient';

export const inviteApi = {
  listInvites(): Promise<InviteCode[]> {
    return apiGet<InviteCode[]>('/invites');
  },

  createInvite(payload: { note: string; maxUses: number; expiresInDays: number }): Promise<InviteCode> {
    return apiPost<InviteCode>('/invites', payload);
  },

  disableInvite(id: string): Promise<InviteCode> {
    return apiPatch<InviteCode>('/invites/' + encodeURIComponent(id), { status: 'disabled' });
  },
};
