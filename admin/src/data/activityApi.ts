import type {
  ActivitySignup,
  ClubActivity,
  ClubActivitySummary,
  NewActivityInput,
} from '../types/models';
import { apiGet, apiPost, apiRequest } from './apiClient';

export const activityApi = {
  async listActivities(): Promise<ClubActivitySummary[]> {
    return apiGet<ClubActivitySummary[]>('/activities');
  },

  async getActivity(id: string): Promise<ClubActivity | null> {
    try {
      return await apiGet<ClubActivity>('/activities/' + encodeURIComponent(id));
    } catch (error) {
      if (error && typeof error === 'object' && 'status' in error && (error as { status: number }).status === 404) return null;
      throw error;
    }
  },

  async listActivitySignups(activityId: string): Promise<ActivitySignup[]> {
    return apiGet<ActivitySignup[]>('/activities/' + encodeURIComponent(activityId) + '/signups');
  },

  async createActivity(input: NewActivityInput): Promise<ClubActivity> {
    return apiPost<ClubActivity>('/activities', input);
  },

  async updateActivity(id: string, input: NewActivityInput): Promise<ClubActivity> {
    return apiRequest<ClubActivity>('/activities/' + encodeURIComponent(id), {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
  },

  async publishActivity(id: string): Promise<ClubActivity> {
    return apiPost<ClubActivity>('/activities/' + encodeURIComponent(id) + '/publish');
  },

  async endActivity(id: string): Promise<ClubActivity> {
    return apiPost<ClubActivity>('/activities/' + encodeURIComponent(id) + '/end');
  },

  async reviewActivitySignup(id: string, decision: 'approved' | 'declined', note?: string): Promise<ActivitySignup> {
    return apiPost<ActivitySignup>('/signups/' + encodeURIComponent(id) + '/review', { decision, note });
  },

  async recordGuardianConsent(id: string): Promise<ActivitySignup> {
    return apiPost<ActivitySignup>('/signups/' + encodeURIComponent(id) + '/consent');
  },

  async checkinActivitySignup(id: string, result: 'attended' | 'absent'): Promise<ActivitySignup> {
    return apiPost<ActivitySignup>('/signups/' + encodeURIComponent(id) + '/checkin', { result });
  },

  async resetActivityCheckin(id: string): Promise<ActivitySignup> {
    return apiPost<ActivitySignup>('/signups/' + encodeURIComponent(id) + '/reset-checkin');
  },
};
