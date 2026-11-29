import type {
  ActivitySignup,
  AdminUser,
  Announcement,
  AnnouncementStatus,
  Challenge,
  ClubActivity,
  ClubActivitySummary,
  InviteCode,
  Member,
  MemberStatus,
  NewActivityInput,
  NewAnnouncementInput,
  NewChallengeInput,
  NewInviteInput,
  OverviewData,
  RunRecord,
} from '../types/models';
import type { AdminRepository } from './repository';
import { apiGet, apiPatch, apiPost, apiDelete, clearToken, setToken } from './apiClient';
import { activityApi } from './activityApi';

interface LoginResponse {
  token: string;
  user: {
    id: string;
    name: string;
    username: string;
    email: string;
    role: 'owner' | 'platform' | 'member';
    clubId?: string;
    clubName?: string;
  };
  memberships?: Array<{ clubId: string; clubName: string; status: string; role: string }>;
}

const SESSION_KEY = 'qingrun.admin.session.v1';

function sessionClubName(): string {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return '';
    const parsed = JSON.parse(raw) as { clubName?: string };
    return parsed.clubName || '';
  } catch {
    return '';
  }
}

function normalizeRun(row: RunRecord & { title?: string }): RunRecord {
  return {
    ...row,
    note: row.note || row.title || '',
    clubName: row.clubName || sessionClubName(),
  };
}

export const apiAdminRepository: AdminRepository = {
  async login(account: string, password: string): Promise<AdminUser> {
    const result = await apiPost<LoginResponse>('/auth/login', { account, password, admin: true });
    setToken(result.token);
    const active = (result.memberships || []).find((item) => item.status === 'active');
    const role = result.user.role === 'platform' ? 'platform' : 'owner';
    return {
      id: result.user.id,
      name: result.user.name,
      email: result.user.email || account,
      role,
      clubName: role === 'platform' ? '全国社团 · 平台治理' : (result.user.clubName || active?.clubName || ''),
      clubId: role === 'platform' ? undefined : (result.user.clubId || active?.clubId),
      title: role === 'platform' ? '平台管理员' : '社团负责人',
    };
  },

  async getOverview(): Promise<OverviewData> {
    return apiGet<OverviewData>('/overview');
  },

  listMembers(): Promise<Member[]> {
    return apiGet<Member[]>('/members');
  },

  updateMemberStatus(id: string, status: MemberStatus): Promise<Member> {
    return apiPatch<Member>('/members/' + encodeURIComponent(id), { status });
  },

  removeMember(id: string): Promise<Member> {
    return apiPatch<Member>('/members/' + encodeURIComponent(id), { status: 'removed' });
  },

  async resetMemberPassword(id: string): Promise<string> {
    const result = await apiPost<{ password: string }>('/members/' + encodeURIComponent(id) + '/reset-password');
    return result.password;
  },

  listInvites(): Promise<InviteCode[]> {
    return apiGet<InviteCode[]>('/invites');
  },

  createInvite(input: NewInviteInput): Promise<InviteCode> {
    return apiPost<InviteCode>('/invites', input);
  },

  disableInvite(id: string): Promise<InviteCode> {
    return apiPatch<InviteCode>('/invites/' + encodeURIComponent(id), { status: 'disabled' });
  },

  listAnnouncements(): Promise<Announcement[]> {
    return apiGet<Announcement[]>('/announcements');
  },

  createAnnouncement(input: NewAnnouncementInput): Promise<Announcement> {
    return apiPost<Announcement>('/announcements', { ...input, status: 'published' });
  },

  updateAnnouncementStatus(id: string, status: AnnouncementStatus): Promise<Announcement> {
    return apiPatch<Announcement>('/announcements/' + encodeURIComponent(id), { status });
  },

  async deleteAnnouncement(id: string): Promise<void> {
    await apiDelete('/announcements/' + encodeURIComponent(id));
  },

  listChallenges(): Promise<Challenge[]> {
    return apiGet<Challenge[]>('/challenges');
  },

  createChallenge(input: NewChallengeInput): Promise<Challenge> {
    return apiPost<Challenge>('/challenges', input);
  },

  endChallenge(id: string): Promise<Challenge> {
    return apiPatch<Challenge>('/challenges/' + encodeURIComponent(id), { status: 'ended' });
  },

  async listRecords(): Promise<RunRecord[]> {
    const rows = await apiGet<RunRecord[]>('/runs');
    return rows.map(normalizeRun);
  },

  listActivities(): Promise<ClubActivitySummary[]> {
    return activityApi.listActivities();
  },

  getActivity(id: string): Promise<ClubActivity | null> {
    return activityApi.getActivity(id);
  },

  listActivitySignups(activityId: string): Promise<ActivitySignup[]> {
    return activityApi.listActivitySignups(activityId);
  },

  createActivity(input: NewActivityInput): Promise<ClubActivity> {
    return activityApi.createActivity(input);
  },

  publishActivity(id: string): Promise<ClubActivity> {
    return activityApi.publishActivity(id);
  },

  endActivity(id: string): Promise<ClubActivity> {
    return activityApi.endActivity(id);
  },

  reviewActivitySignup(id: string, decision: 'approved' | 'declined', note?: string): Promise<ActivitySignup> {
    return activityApi.reviewActivitySignup(id, decision, note);
  },

  recordGuardianConsent(id: string): Promise<ActivitySignup> {
    return activityApi.recordGuardianConsent(id);
  },

  checkinActivitySignup(id: string, result: 'attended' | 'absent'): Promise<ActivitySignup> {
    return activityApi.checkinActivitySignup(id, result);
  },

  resetActivityCheckin(id: string): Promise<ActivitySignup> {
    return activityApi.resetActivityCheckin(id);
  },
};

export { clearToken };
