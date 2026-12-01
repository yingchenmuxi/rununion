import { apiRequest } from '@/lib/apiClient';

export type AuthUser = {
  id: string;
  name: string;
  username: string;
  email?: string;
  grade: string;
  gender?: string;
  role: 'member' | 'owner' | 'platform';
  status: string;
  clubId: string;
  clubName: string;
};

export type Membership = {
  clubId: string;
  clubName: string;
  status: 'pending' | 'active' | 'rejected' | 'removed';
  role: string;
  joinedAt?: string;
  reviewNote?: string;
  memberCount?: number;
  weeklyKm?: number;
};

export type AuthPayload = {
  token: string;
  user: AuthUser;
  memberships: Membership[];
};

export type ClubSummary = {
  id: string;
  name: string;
  school: string;
  city: string;
  province: string;
  description: string;
  status: string;
  memberCount: number;
  pendingCount: number;
  weeklyKm: number;
  totalKm: number;
  ownerName: string;
  verified: boolean;
  gradeOptions: string[];
};

export type ClubApplicationStatus = 'pending' | 'approved' | 'rejected';

export type ClubApplication = {
  id: string;
  status: ClubApplicationStatus;
  clubName: string;
  school: string;
  province: string;
  city: string;
  kind: 'school' | 'community';
  description: string;
  contact: string;
  reviewNote: string;
  reviewedAt: string | null;
  createdAt: string;
  clubId: string | null;
};

export type ClubApplicationInput = {
  clubName: string;
  school: string;
  province: string;
  city: string;
  kind: 'school' | 'community';
  description: string;
  contact: string;
};

export type RegisterInput = {
  name: string;
  username: string;
  password: string;
  grade: string;
  email?: string;
};

export function login(account: string, password: string) {
  return apiRequest<AuthPayload>('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ account, password }),
  });
}

export function register(input: RegisterInput) {
  return apiRequest<AuthPayload>('/auth/register', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function fetchMe() {
  return apiRequest<AuthPayload>('/auth/me');
}

export function logout() {
  return apiRequest<{ ok: boolean }>('/auth/logout', { method: 'POST', body: '{}' });
}

export function listClubs() {
  return apiRequest<ClubSummary[]>('/clubs');
}

export function joinClub(clubId: string, note = '') {
  return apiRequest<{ ok: boolean; membership: { clubId: string; clubName: string; status: string } }>(
    '/clubs/' + encodeURIComponent(clubId) + '/join',
    { method: 'POST', body: JSON.stringify({ note }) },
  );
}

export function listMyMemberships() {
  return apiRequest<Membership[]>('/me/memberships');
}

export function getMyClubApplication() {
  return apiRequest<{ application: ClubApplication | null }>('/club-applications/mine');
}

export function applyForClub(input: ClubApplicationInput) {
  return apiRequest<{ application: ClubApplication }>('/club-applications', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}
