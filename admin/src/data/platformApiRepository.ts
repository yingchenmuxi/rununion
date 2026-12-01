import type {
  ClubApplicationReviewInput,
  ClubApplicationReviewResult,
  ClubSettingsInput,
  CreatedPlatformClub,
  NewPlatformAccountInput,
  NewPlatformClubInput,
  PlatformAccount,
  PlatformAuditLog,
  PlatformClub,
  PlatformClubApplication,
  PlatformClubStatus,
  PlatformContentItem,
  PlatformContentStatus,
  PlatformOverviewData,
  PlatformReport,
  PlatformUser,
  PlatformUserStatus,
  RecordUpdateInput,
  RunRecord,
} from '../types/models';
import type { PlatformRepository } from './platformRepository';
import { ApiError, apiGet, apiPatch, apiPost } from './apiClient';

function unsupported(action: string): never {
  throw new ApiError(action + '将在下一版开放，当前版本先保证社团、成员和记录的真实数据可用。', 501, 'not_implemented');
}

function normalizeRun(row: RunRecord & { title?: string; clubName?: string }): RunRecord {
  return { ...row, note: row.note || row.title || '' };
}

export const apiPlatformRepository: PlatformRepository = {
  getOverview(): Promise<PlatformOverviewData> {
    return apiGet<PlatformOverviewData>('/platform/overview');
  },

  listClubs(): Promise<PlatformClub[]> {
    return apiGet<PlatformClub[]>('/platform/clubs');
  },

  createClub(input: NewPlatformClubInput): Promise<CreatedPlatformClub> {
    return apiPost<CreatedPlatformClub>('/platform/clubs', input);
  },

  listClubApplications(): Promise<PlatformClubApplication[]> {
    return apiGet<PlatformClubApplication[]>('/platform/club-applications');
  },

  reviewClubApplication(id: string, input: ClubApplicationReviewInput): Promise<ClubApplicationReviewResult> {
    return apiPost<ClubApplicationReviewResult>('/platform/club-applications/' + encodeURIComponent(id) + '/review', input);
  },

  async getClub(id: string): Promise<PlatformClub | null> {
    try {
      return await apiGet<PlatformClub>('/platform/clubs/' + encodeURIComponent(id));
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) return null;
      throw error;
    }
  },

  updateClubStatus(id: string, status: PlatformClubStatus): Promise<PlatformClub> {
    return apiPatch<PlatformClub>('/platform/clubs/' + encodeURIComponent(id), { status });
  },

  updateClubSettings(id: string, input: ClubSettingsInput): Promise<PlatformClub> {
    return apiPatch<PlatformClub>('/platform/clubs/' + encodeURIComponent(id), {
      gradeOptions: input.gradeOptions,
      guardianConsent: input.guardianConsent,
    });
  },

  listUsers(): Promise<PlatformUser[]> {
    return apiGet<PlatformUser[]>('/platform/users');
  },

  async getUser(id: string): Promise<PlatformUser | null> {
    const users = await apiGet<PlatformUser[]>('/platform/users');
    return users.find((user) => user.id === id) || null;
  },

  updateUserStatus(id: string, status: PlatformUserStatus): Promise<PlatformUser> {
    return unsupported('暂停或恢复账号');
  },

  listContent(): Promise<PlatformContentItem[]> {
    return apiGet<PlatformContentItem[]>('/platform/content');
  },

  updateContentStatus(id: string, status: PlatformContentStatus): Promise<PlatformContentItem> {
    return unsupported('内容下架与恢复');
  },

  listReports(): Promise<PlatformReport[]> {
    return apiGet<PlatformReport[]>('/platform/reports');
  },

  resolveReport(id: string, resolution: string): Promise<PlatformReport> {
    return unsupported('举报处理');
  },

  dismissReport(id: string, resolution?: string): Promise<PlatformReport> {
    return unsupported('举报忽略');
  },

  listAccounts(): Promise<PlatformAccount[]> {
    return apiGet<PlatformAccount[]>('/platform/accounts');
  },

  createAccount(input: NewPlatformAccountInput): Promise<PlatformAccount> {
    return apiPost<PlatformAccount>('/platform/accounts', input);
  },

  toggleAccountStatus(id: string): Promise<PlatformAccount> {
    return apiPatch<PlatformAccount>('/platform/accounts/' + encodeURIComponent(id), {});
  },

  listLogs(): Promise<PlatformAuditLog[]> {
    return apiGet<PlatformAuditLog[]>('/platform/logs');
  },

  async listRecords(): Promise<RunRecord[]> {
    const rows = await apiGet<RunRecord[]>('/platform/records');
    return rows.map(normalizeRun);
  },

  async updateRecord(id: string, input: RecordUpdateInput): Promise<RunRecord> {
    const row = await apiPatch<RunRecord>('/platform/records/' + encodeURIComponent(id), input);
    return normalizeRun(row);
  },
};
