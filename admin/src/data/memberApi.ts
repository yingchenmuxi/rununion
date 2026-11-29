import type { Member, MemberStatus } from '../types/models';
import { apiGet, apiPatch, apiPost } from './apiClient';

export const memberApi = {
  listMembers(): Promise<Member[]> {
    return apiGet<Member[]>('/members');
  },

  updateMemberStatus(id: string, status: MemberStatus, reviewNote?: string): Promise<Member> {
    return apiPatch<Member>('/members/' + encodeURIComponent(id), { status, reviewNote });
  },

  async resetMemberPassword(id: string): Promise<string> {
    const result = await apiPost<{ password: string }>('/members/' + encodeURIComponent(id) + '/reset-password');
    return result.password;
  },
};
