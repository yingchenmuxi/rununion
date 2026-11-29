import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import {
  fetchMe,
  joinClub as joinClubRequest,
  login as loginRequest,
  logout as logoutRequest,
  register as registerRequest,
  type AuthPayload,
  type AuthUser,
  type Membership,
  type RegisterInput,
} from '@/features/auth/memberApi';
import { clearToken, getToken, setToken } from '@/lib/session';

export type AuthStatus = 'guest' | 'pending' | 'approved' | 'rejected' | 'active';

export type MemberProfile = {
  username: string;
  nickname: string;
  grade: string;
  inviteCode: string;
  clubName: string;
};

type AuthContextValue = {
  status: AuthStatus;
  loading: boolean;
  user: AuthUser | null;
  memberships: Membership[];
  profile: MemberProfile | null;
  clubName: string;
  pendingClubName: string;
  reviewNote: string;
  login: (account: string, password: string) => Promise<string | null>;
  register: (input: RegisterInput) => Promise<string | null>;
  joinClub: (clubId: string, note?: string) => Promise<string | null>;
  refreshApplication: () => Promise<void>;
  enterClub: () => void;
  startReapply: () => void;
  logout: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

function toProfile(user: AuthUser): MemberProfile {
  return {
    username: user.username,
    nickname: user.name,
    grade: user.grade || '年级未填写',
    inviteCode: '',
    clubName: user.clubName || '',
  };
}

function statusFromMemberships(memberships: Membership[]): AuthStatus {
  if (memberships.some((item) => item.status === 'active')) return 'active';
  if (memberships.some((item) => item.status === 'pending')) return 'pending';
  if (memberships.some((item) => item.status === 'rejected')) return 'rejected';
  return 'active';
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>('guest');
  const [loading, setLoading] = useState(true);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [memberships, setMemberships] = useState<Membership[]>([]);

  const applySession = useCallback((payload: AuthPayload) => {
    setUser(payload.user);
    setMemberships(payload.memberships || []);
    setStatus(statusFromMemberships(payload.memberships || []));
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function restore() {
      if (!getToken()) {
        setLoading(false);
        return;
      }
      try {
        const payload = await fetchMe();
        if (!cancelled) applySession(payload);
      } catch {
        if (!cancelled) clearToken();
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void restore();
    return () => {
      cancelled = true;
    };
  }, [applySession]);

  const login = async (account: string, password: string) => {
    const nextAccount = account.trim();
    if (!nextAccount || !password) return '请填写账号和密码。';
    try {
      const payload = await loginRequest(nextAccount, password);
      setToken(payload.token);
      applySession(payload);
      return null;
    } catch (error) {
      return error instanceof Error ? error.message : '登录失败，请稍后再试。';
    }
  };

  const register = async (input: RegisterInput) => {
    const name = input.name.trim();
    const username = input.username.trim().toLowerCase();
    if (name.length < 2) return '昵称至少 2 个字。';
    if (!/^[a-z0-9_]{3,20}$/.test(username)) return '用户名需要 3 到 20 位小写字母、数字或下划线。';
    if (input.password.length < 8) return '密码至少 8 位。';
    try {
      const payload = await registerRequest({ ...input, name, username });
      setToken(payload.token);
      applySession(payload);
      return null;
    } catch (error) {
      return error instanceof Error ? error.message : '注册失败，请稍后再试。';
    }
  };

  const joinClub = async (clubId: string, note = '') => {
    try {
      const result = await joinClubRequest(clubId, note);
      const membership: Membership = {
        clubId: result.membership.clubId,
        clubName: result.membership.clubName,
        status: 'pending',
        role: 'member',
      };
      setMemberships((current) => {
        const next = [...current.filter((item) => item.clubId !== membership.clubId), membership];
        setStatus(statusFromMemberships(next));
        return next;
      });
      return null;
    } catch (error) {
      return error instanceof Error ? error.message : '申请提交失败，请稍后再试。';
    }
  };

  const refreshApplication = useCallback(async () => {
    if (!getToken()) return;
    try {
      const payload = await fetchMe();
      applySession(payload);
    } catch {
      // 网络波动时保留当前页面，轮询会继续重试。
    }
  }, [applySession]);

  const enterClub = () => {
    if (status === 'approved') setStatus('active');
  };

  const startReapply = () => {
    setStatus('active');
  };

  const logout = async () => {
    try {
      await logoutRequest();
    } catch {
      // 本地退出优先，服务端会话过期也无妨。
    }
    clearToken();
    setUser(null);
    setMemberships([]);
    setStatus('guest');
  };

  const profile = user ? toProfile(user) : null;
  const active = memberships.find((item) => item.status === 'active');
  const pending = memberships.find((item) => item.status === 'pending');
  const rejected = memberships.find((item) => item.status === 'rejected');
  const clubName = active?.clubName || user?.clubName || '';
  const pendingClubName = pending?.clubName || '';
  const reviewNote = rejected?.reviewNote || '';

  const value = useMemo(
    () => ({
      status,
      loading,
      user,
      memberships,
      profile,
      clubName,
      pendingClubName,
      reviewNote,
      login,
      register,
      joinClub,
      refreshApplication,
      enterClub,
      startReapply,
      logout,
    }),
    [status, loading, user, memberships, profile, clubName, pendingClubName, reviewNote, refreshApplication],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth must be used inside AuthProvider');
  return value;
}
