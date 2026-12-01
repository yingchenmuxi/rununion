import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import {
  AppHeader,
  Card,
  DemoNote,
  HeaderProfile,
  Pill,
  PrimaryButton,
  Screen,
  SectionTitle,
} from '@/components/qingrun-ui';
import { colors, radius, space } from '@/constants/qingrun';
import { ADMIN_URL } from '@/lib/apiClient';
import { useActivities } from '@/features/activities/ActivityContext';
import { useAnnouncements } from '@/features/announcements/AnnouncementContext';
import { ANNOUNCEMENT_META, formatAnnouncementDate } from '@/features/announcements/announcementData';
import { useAuth } from '@/features/auth/AuthContext';
import {
  getMyClubApplication,
  listClubs,
  type ClubApplication,
  type ClubSummary,
} from '@/features/auth/memberApi';

export default function SchoolScreen() {
  const router = useRouter();
  const { profile, memberships, joinClub } = useAuth();
  const { activities, upcomingActivities, getSignupStatus, signupCount } = useActivities();
  const { announcements, refresh: refreshAnnouncements } = useAnnouncements();
  const [clubs, setClubs] = useState<ClubSummary[]>([]);
  const [application, setApplication] = useState<ClubApplication | null>(null);
  const [clubsLoading, setClubsLoading] = useState(true);
  const [joiningId, setJoiningId] = useState('');
  const [notice, setNotice] = useState('');

  const loadClubs = useCallback(async () => {
    try {
      setClubs(await listClubs());
    } catch {
      setNotice('跑团列表加载失败，请稍后再试。');
    } finally {
      setClubsLoading(false);
    }
  }, []);

  const loadApplication = useCallback(async () => {
    try {
      const result = await getMyClubApplication();
      setApplication(result.application);
    } catch {
      // Application status is supplementary; keep the rest of the page usable.
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void refreshAnnouncements();
      void loadClubs();
      void loadApplication();
    }, [refreshAnnouncements, loadClubs, loadApplication]),
  );

  const activeMembership = memberships.find((item) => item.status === 'active');
  const pendingMembership = memberships.find((item) => item.status === 'pending');
  const myClub = clubs.find((item) => item.id === activeMembership?.clubId);
  const pendingClub = clubs.find((item) => item.id === pendingMembership?.clubId);
  const hasActiveClub = Boolean(activeMembership);
  const ownedMembership = memberships.find((item) => item.status === 'active' && item.role === 'owner');
  const applicationPending = application?.status === 'pending';
  const applicationApproved = application?.status === 'approved';
  const applicationRejected = application?.status === 'rejected';
  const entryPill = applicationPending ? '审核中' : applicationApproved ? '已通过' : applicationRejected ? '已退回' : ownedMembership ? '负责人' : '公开申请';
  const entryPillTone = applicationPending ? 'gold' : applicationApproved ? 'green' : applicationRejected ? 'coral' : 'green';

  const handleJoin = async (club: ClubSummary) => {
    setJoiningId(club.id);
    setNotice('');
    const error = await joinClub(club.id, '');
    setJoiningId('');
    setNotice(error || '申请已提交，团长审核通过后就能看到跑团内容。');
    await loadClubs();
  };

  return (
    <Screen>
      <AppHeader
        title="跑团"
        subtitle="找到身边一起跑的人，互通消息、共享资源。"
        right={<HeaderProfile label={profile?.nickname.slice(0, 1) ?? '同'} onPress={() => router.push('/profile')} />}
      />

      {myClub ? (
        <Card style={styles.hero}>
          <View style={styles.heroTop}>
            <View style={styles.clubMark}>
              <Text style={styles.clubMarkText}>{myClub.name.slice(0, 1)}</Text>
            </View>
            <View style={styles.heroInfo}>
              <View style={styles.nameRow}>
                <Text style={styles.clubName} numberOfLines={1}>
                  {myClub.name}
                </Text>
                {myClub.verified ? <Pill text="已认证" tone="green" /> : null}
              </View>
              <Text style={styles.clubMeta}>
                {myClub.memberCount > 0 ? myClub.memberCount + ' 名成员' : '还没有成员加入'} · 本周 {myClub.weeklyKm.toFixed(1)} km · {activities.length} 场活动
              </Text>
            </View>
          </View>
          {myClub.description ? <Text style={styles.clubDescription}>{myClub.description}</Text> : null}
          <View style={styles.heroBottom}>
            <Text style={styles.emptyText}>团长 {myClub.ownerName || '待补充'}</Text>
            <PrimaryButton label="查看跑团" variant="light" onPress={() => router.push('/club')} style={styles.heroButton} />
          </View>
        </Card>
      ) : pendingClub ? (
        <Card style={styles.hero}>
          <View style={styles.heroTop}>
            <View style={styles.clubMark}>
              <Text style={styles.clubMarkText}>{pendingClub.name.slice(0, 1)}</Text>
            </View>
            <View style={styles.heroInfo}>
              <View style={styles.nameRow}>
                <Text style={styles.clubName} numberOfLines={1}>{pendingClub.name}</Text>
                <Pill text="审核中" tone="gold" />
              </View>
              <Text style={styles.clubMeta}>加入申请已提交，团长通过后这里会显示成员和活动。</Text>
            </View>
          </View>
          <Text style={styles.notice}>等待审核期间，可以先去“开跑”记录自己的跑步。</Text>
        </Card>
      ) : (
        <Card style={styles.hero}>
          <Text style={styles.heroEmptyTitle}>还没有加入跑团</Text>
          <Text style={styles.heroEmptyBody}>
            先注册账号，再从下面的跑团列表提交加入申请。团长通过后，活动、公告和挑战都会出现在这里。
          </Text>
        </Card>
      )}

      {notice ? <Text style={styles.notice}>{notice}</Text> : null}

      <SectionTitle title="跑团公告" action="全部公告" onAction={() => router.push('/announcements')} />
      {announcements.length === 0 ? (
        <Card><Text style={styles.emptyText}>还没有跑团公告，团长发布后会出现在这里。</Text></Card>
      ) : announcements.slice(0, 2).map((item) => {
        const meta = ANNOUNCEMENT_META[item.category];
        return (
          <Card
            key={item.id}
            onPress={() => router.push('/announcements/' + item.id)}
            style={styles.announcementCard}>
            <View style={styles.announcementTop}>
              <View style={styles.announcementBadges}>
                {item.pinned ? <Pill text="置顶" tone="gold" /> : null}
                <Pill text={meta.label} tone={meta.tone} />
              </View>
              {!item.read ? <View style={styles.announcementDot} /> : null}
            </View>
            <Text style={styles.announcementTitle} numberOfLines={2}>{item.title}</Text>
            <Text style={styles.announcementMeta}>{item.author} · {formatAnnouncementDate(item.publishedAt)}</Text>
          </Card>
        );
      })}

      <SectionTitle
        title="全部跑团"
        action={hasActiveClub ? '已加入 1 个' : '申请入驻'}
        onAction={hasActiveClub ? undefined : () => router.push('/club-apply')}
      />
      {clubsLoading ? (
        <Card style={styles.loadingCard}><ActivityIndicator color={colors.brand} /><Text style={styles.emptyText}>正在读取跑团列表…</Text></Card>
      ) : clubs.length === 0 ? (
        <Card><Text style={styles.emptyText}>平台上还没有跑团，等平台开通后就会出现在这里。</Text></Card>
      ) : (
        <View style={styles.clubList}>
          {clubs.map((club) => {
            const membership = memberships.find((item) => item.clubId === club.id);
            const isActive = membership?.status === 'active';
            const isPending = membership?.status === 'pending';
            const isRejected = membership?.status === 'rejected';
            const disabled = hasActiveClub || isPending || joiningId === club.id;
            const label = isActive
              ? '已加入'
              : isPending
                ? '待审核'
                : hasActiveClub
                  ? '已加入其他跑团'
                  : isRejected
                    ? '重新申请'
                    : joiningId === club.id
                      ? '提交中…'
                      : '申请加入';
            return (
              <Card key={club.id} style={styles.clubCard}>
                <View style={styles.clubCardTop}>
                  <View style={styles.clubInitial}>
                    <Text style={styles.clubInitialText}>{club.name.slice(0, 1)}</Text>
                  </View>
                  <View style={styles.clubCardInfo}>
                    <Text style={styles.clubCardName} numberOfLines={1}>{club.name}</Text>
                    <Text style={styles.clubCardMeta}>
                      {club.city || club.school || '地点待补充'} · {club.memberCount} 名成员 · 本周 {club.weeklyKm.toFixed(1)} km
                    </Text>
                  </View>
                  {club.verified ? <Pill text="已认证" tone="green" /> : null}
                </View>
                {club.description ? <Text style={styles.clubCardNote}>{club.description}</Text> : null}
                <View style={styles.clubCardFooter}>
                  <Text style={styles.clubCardHint}>
                    {isActive ? '当前所在跑团' : isPending ? '等待团长审核' : hasActiveClub ? '同时只能加入一个跑团' : '团长审核后即可查看团内内容'}
                  </Text>
                  <Pressable
                    style={[styles.textButton, disabled && styles.textButtonDisabled]}
                    disabled={disabled}
                    onPress={() => void handleJoin(club)}>
                    <Text style={[styles.textButtonText, disabled && styles.textButtonTextDisabled]}>{label}</Text>
                  </Pressable>
                </View>
              </Card>
            );
          })}
        </View>
      )}

      <SectionTitle title="近期活动" action="全部活动" onAction={() => router.push('/activities')} />
      <View style={styles.activityList}>
        {upcomingActivities.length === 0 ? (
          <Card><Text style={styles.emptyText}>近期还没有活动，等团长发布后就能报名。</Text></Card>
        ) : upcomingActivities.map((activity) => {
          const status = getSignupStatus(activity.id);
          const active = status === 'pending' || status === 'approved';
          const label = status === 'pending' ? '待确认' : status === 'approved' ? '已报名' : '报名';
          return (
            <Card
              key={activity.id}
              onPress={() => router.push('/activity/' + activity.id)}
              style={styles.activityCard}>
              <View style={styles.dateBlock}>
                <Text style={styles.dateDay}>{activity.dateISO.slice(5, 7)}/{activity.dateISO.slice(8, 10)}</Text>
                <Text style={styles.dateTime}>{activity.startTime}</Text>
              </View>
              <View style={styles.activityInfo}>
                <View style={styles.activityTitleRow}>
                  <Text style={styles.activityTitle}>{activity.title}</Text>
                  <Pill text={activity.tag} tone="neutral" />
                </View>
                <Text style={styles.activityMeta}>
                  {activity.meetingArea} · {signupCount(activity)} 人已报名
                </Text>
              </View>
              <View style={[styles.joinBtn, active && styles.joinBtnDone]}>
                <Text style={[styles.joinText, active && styles.joinTextDone]}>{label}</Text>
              </View>
            </Card>
          );
        })}
      </View>

      <SectionTitle title="全国跑团入驻" />
      <Card style={styles.entryCard}>
        <View style={styles.entryTop}>
          <Pill text={entryPill} tone={entryPillTone} />
          <Text style={styles.entryMeta}>面向全国</Text>
        </View>
        <Text style={styles.entryTitle}>
          {applicationPending
            ? '入驻申请审核中'
            : applicationApproved
              ? '你的跑团已经开通'
              : applicationRejected
                ? '申请还需要补充资料'
                : ownedMembership
                  ? '你正在负责 ' + ownedMembership.clubName
                  : '把你的跑团，接进一张共同的地图'}
        </Text>
        <Text style={styles.entryBody}>
          {applicationPending
            ? '「' + application?.clubName + '」已提交，平台正在核对学校和联系方式。审核结果会发到消息中心。'
            : applicationApproved
              ? '「' + application?.clubName + '」已经开通，你现在是负责人。用电脑打开 ' + ADMIN_URL.replace('https://', '') + '，用当前账号登录即可管理成员和活动。'
              : applicationRejected
                ? '「' + application?.clubName + '」的申请被退回：' + (application?.reviewNote || '资料还不够完整。') + ' 补充后可以重新提交。'
                : ownedMembership
                  ? '社团管理请用电脑打开 ' + ADMIN_URL.replace('https://', '') + '，用当前账号登录。手机端继续记录跑步、查看活动和公告。'
                  : '用当前账号填写跑团名称、学校和联系方式。平台审核通过后直接开通，你的账号就是负责人，不需要初始密码。'}
        </Text>
        <PrimaryButton
          label={applicationPending ? '查看申请进度' : applicationApproved ? '查看入驻结果' : applicationRejected ? '修改并重新提交' : ownedMembership ? '查看跑团' : '申请入驻'}
          variant={application || ownedMembership ? 'light' : 'brand'}
          onPress={() => router.push(application || ownedMembership ? (ownedMembership && !application ? '/club' : '/club-apply') : '/club-apply')}
          style={styles.entryButton}
        />
      </Card>

      <Card style={styles.safetyCard}>
        <Text style={styles.safetyTitle}>一起跑，也要安全地跑</Text>
        <Text style={styles.safetyBody}>
          参加线下活动请注意安全；活动页默认不公开精确集合位置，仅报名成功后可见。
        </Text>
      </Card>

      <DemoNote />
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: { padding: space.lg },
  heroTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  clubMark: {
    width: 48,
    height: 48,
    borderRadius: 15,
    backgroundColor: colors.brandSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  clubMarkText: { fontSize: 20, fontWeight: '800', color: colors.brand },
  heroInfo: { flex: 1, gap: 4 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  clubName: { flex: 1, fontSize: 16, fontWeight: '800', color: colors.ink },
  clubMeta: { fontSize: 11, lineHeight: 16, color: colors.muted },
  clubDescription: { marginTop: 10, fontSize: 12, lineHeight: 19, color: colors.inkSoft },
  heroEmptyTitle: { fontSize: 18, fontWeight: '800', color: colors.ink },
  heroEmptyBody: { marginTop: 8, fontSize: 12, lineHeight: 20, color: colors.muted },
  notice: { marginTop: 10, paddingHorizontal: 12, paddingVertical: 9, borderRadius: radius.md, backgroundColor: colors.brandSoft, fontSize: 11, lineHeight: 17, color: colors.brand },
  heroBottom: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 16,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
  heroButton: { minHeight: 38, paddingHorizontal: 14 },
  announcementCard: { padding: space.lg, marginBottom: space.sm, borderWidth: 1, borderColor: colors.line },
  announcementTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  announcementBadges: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  announcementDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.accent },
  announcementTitle: { marginTop: 8, fontSize: 15, fontWeight: '800', lineHeight: 22, color: colors.ink },
  announcementMeta: { marginTop: 6, fontSize: 11, color: colors.muted },
  loadingCard: { padding: space.lg, alignItems: 'center', gap: 8 },
  clubList: { gap: 10 },
  clubCard: { padding: space.lg },
  clubCardTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  clubInitial: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: colors.goldSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  clubInitialText: { fontSize: 16, fontWeight: '800', color: colors.gold },
  clubCardInfo: { flex: 1, gap: 3 },
  clubCardName: { fontSize: 14, fontWeight: '800', color: colors.ink },
  clubCardMeta: { fontSize: 11, color: colors.muted },
  clubCardNote: { marginTop: 10, fontSize: 12, lineHeight: 18, color: colors.inkSoft },
  clubCardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: colors.line,
    gap: 8,
  },
  clubCardHint: { flex: 1, fontSize: 10, lineHeight: 15, color: colors.muted },
  textButton: { paddingVertical: 4, paddingLeft: 8 },
  textButtonDisabled: { opacity: 0.5 },
  textButtonText: { fontSize: 12, fontWeight: '800', color: colors.brand },
  textButtonTextDisabled: { color: colors.muted },
  activityList: { gap: 10 },
  activityCard: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 14 },
  dateBlock: {
    width: 52,
    paddingVertical: 8,
    borderRadius: 13,
    backgroundColor: colors.brandSoft,
    alignItems: 'center',
  },
  dateDay: { fontSize: 10, fontWeight: '700', color: colors.brand },
  dateTime: { fontSize: 12, fontWeight: '800', color: colors.brand, marginTop: 2 },
  activityInfo: { flex: 1, gap: 4 },
  activityTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  activityTitle: { flexShrink: 1, fontSize: 14, fontWeight: '800', color: colors.ink },
  activityMeta: { fontSize: 10, lineHeight: 15, color: colors.muted },
  joinBtn: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: radius.pill, backgroundColor: colors.brand },
  joinBtnDone: { backgroundColor: colors.brandSoft },
  joinText: { fontSize: 11, fontWeight: '800', color: colors.white },
  joinTextDone: { color: colors.brand },
  entryCard: { padding: space.lg },
  entryTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  entryMeta: { fontSize: 10, color: colors.muted },
  entryTitle: { marginTop: 10, fontSize: 18, fontWeight: '800', lineHeight: 25, color: colors.ink },
  entryBody: { marginTop: 8, fontSize: 12, lineHeight: 19, color: colors.muted },
  entryButton: { marginTop: 16 },
  safetyCard: { marginTop: 16, padding: space.lg, backgroundColor: colors.brandSoft, borderColor: colors.brandSoft },
  safetyTitle: { fontSize: 13, fontWeight: '800', color: colors.brand },
  safetyBody: { marginTop: 5, fontSize: 11, lineHeight: 18, color: colors.brandDeep },
  emptyText: { fontSize: 12, lineHeight: 19, color: colors.muted, paddingVertical: 8 },
});
