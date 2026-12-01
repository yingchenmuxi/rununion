import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import {
  AppHeader,
  Card,
  Pill,
  PrimaryButton,
  Screen,
  SectionTitle,
} from '@/components/qingrun-ui';
import { colors, radius, space } from '@/constants/qingrun';
import { ADMIN_URL } from '@/lib/apiClient';
import { useAuth } from '@/features/auth/AuthContext';
import {
  applyForClub,
  getMyClubApplication,
  type ClubApplication,
  type ClubApplicationInput,
} from '@/features/auth/memberApi';

const emptyForm: ClubApplicationInput = {
  clubName: '',
  school: '',
  province: '北京',
  city: '北京',
  kind: 'school',
  description: '',
  contact: '',
};

const statusMeta = {
  pending: { label: '审核中', tone: 'gold' as const, title: '入驻申请审核中' },
  approved: { label: '已通过', tone: 'green' as const, title: '入驻申请已通过' },
  rejected: { label: '已退回', tone: 'coral' as const, title: '申请需要补充资料' },
};

export default function ClubApplyScreen() {
  const router = useRouter();
  const { user, refreshApplication } = useAuth();
  const [application, setApplication] = useState<ClubApplication | null>(null);
  const [form, setForm] = useState<ClubApplicationInput>(emptyForm);
  const [editing, setEditing] = useState(true);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    let alive = true;
    getMyClubApplication()
      .then(({ application: current }) => {
        if (!alive) return;
        setApplication(current);
        if (current) {
          setForm({
            clubName: current.clubName,
            school: current.school,
            province: current.province,
            city: current.city,
            kind: current.kind,
            description: current.description,
            contact: current.contact,
          });
          setEditing(current.status === 'rejected');
        }
      })
      .catch((reason) => {
        if (alive) setError(reason instanceof Error ? reason.message : '申请状态加载失败，请稍后再试。');
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => { alive = false; };
  }, []);

  const update = (key: keyof ClubApplicationInput, value: string) => {
    setForm((current) => ({ ...current, [key]: value }));
  };

  const submit = async () => {
    const clubName = form.clubName.trim();
    const school = form.school.trim();
    const province = form.province.trim();
    const city = form.city.trim();
    const contact = form.contact.trim();
    if (clubName.length < 2) { setError('跑团名称至少写 2 个字。'); return; }
    if (school.length < 2) { setError('请填写学校或单位名称。'); return; }
    if (!province || !city) { setError('请填写省份和城市。'); return; }
    if (contact.length < 5) { setError('请填写可联系的手机号或微信号。'); return; }
    setError('');
    setSubmitting(true);
    try {
      const result = await applyForClub({ ...form, clubName, school, province, city, contact, description: form.description.trim() });
      setApplication(result.application);
      setEditing(false);
      setNotice('申请已提交。平台审核结果会发到消息中心。');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '提交失败，请检查网络后再试。');
    } finally {
      setSubmitting(false);
    }
  };

  const syncAccount = async () => {
    setSyncing(true);
    await refreshApplication();
    setSyncing(false);
    setNotice('账号状态已刷新。如果已经通过，首页会显示你的跑团。');
  };

  return (
    <Screen>
      <AppHeader
        title="申请入驻"
        subtitle="学校社团、社区跑团都可以申请。通过后由你来做负责人。"
        onBack={() => router.back()}
      />

      <Card style={styles.introCard}>
        <View style={styles.introTop}>
          <Pill text="公开申请" tone="green" />
          <Text style={styles.introMeta}>面向全国</Text>
        </View>
        <Text style={styles.introTitle}>把你的跑团，接进一张共同的地图</Text>
        <Text style={styles.introBody}>
          用现在登录的账号提交申请。平台审核通过后，会直接开通社团，并把你的账号设为负责人，不需要再记一个初始密码。
        </Text>
      </Card>

      {loading ? (
        <Card style={styles.loadingCard}><ActivityIndicator color={colors.brand} /><Text style={styles.loadingText}>正在读取申请状态…</Text></Card>
      ) : application && !editing ? (
        <>
          <SectionTitle title="申请进度" />
          <Card style={styles.statusCard}>
            <View style={styles.statusTop}>
              <Pill text={statusMeta[application.status].label} tone={statusMeta[application.status].tone} />
              <Text style={styles.statusDate}>{application.createdAt.slice(0, 10)} 提交</Text>
            </View>
            <Text style={styles.statusTitle}>{statusMeta[application.status].title}</Text>
            <Text style={styles.statusClub}>{application.clubName}</Text>
            <Text style={styles.statusMeta}>{application.school} · {application.province}{application.city} · {application.kind === 'school' ? '学校社团' : '社区跑团'}</Text>
            <Text style={styles.statusMeta}>联系人：{application.contact}</Text>
            {application.description ? <Text style={styles.statusBody}>{application.description}</Text> : null}

            {application.status === 'pending' ? (
              <Text style={styles.statusBody}>平台通常会在 1–2 个工作日内处理。审核结果会发到站内消息，也可以回到这里查看。</Text>
            ) : null}
            {application.status === 'approved' ? (
              <View style={styles.approvedBox}>
                <Text style={styles.approvedTitle}>账号已经升级为负责人</Text>
                <Text style={styles.approvedBody}>用电脑浏览器打开 {ADMIN_URL.replace('https://', '')}，用你现在这个账号的密码登录，就能审批成员、发布活动。</Text>
                {notice ? <Text style={styles.notice}>{notice}</Text> : null}
                <PrimaryButton label={syncing ? '正在刷新…' : '刷新账号状态'} variant="light" onPress={syncAccount} disabled={syncing} style={styles.statusButton} />
              </View>
            ) : null}
            {application.status === 'rejected' ? (
              <View style={styles.rejectBox}>
                <Text style={styles.rejectTitle}>平台退回原因</Text>
                <Text style={styles.rejectBody}>{application.reviewNote || '资料还不够完整，请补充后重新提交。'}</Text>
                <PrimaryButton label="修改后重新提交" onPress={() => { setEditing(true); setNotice(''); }} style={styles.statusButton} />
              </View>
            ) : null}
            {notice && application.status !== 'approved' ? <Text style={styles.notice}>{notice}</Text> : null}
          </Card>
        </>
      ) : (
        <>
          {application?.status === 'rejected' ? (
            <Card style={styles.rejectHint}>
              <Text style={styles.rejectTitle}>上次申请被退回</Text>
              <Text style={styles.rejectBody}>{application.reviewNote || '请补充资料后重新提交。'}</Text>
            </Card>
          ) : null}
          <SectionTitle title={application ? '修改申请' : '填写申请'} />
          <Card style={styles.formCard}>
            <View style={styles.field}>
              <Text style={styles.label}>跑团名称 *</Text>
              <TextInput style={styles.input} value={form.clubName} onChangeText={(value) => update('clubName', value)} placeholder="例如：康福外国语学校长跑社" placeholderTextColor={colors.muted} maxLength={60} />
            </View>
            <View style={styles.field}>
              <Text style={styles.label}>学校 / 单位 *</Text>
              <TextInput style={styles.input} value={form.school} onChangeText={(value) => update('school', value)} placeholder="例如：康福外国语学校" placeholderTextColor={colors.muted} maxLength={80} />
            </View>
            <View style={styles.row}>
              <View style={[styles.field, styles.rowField]}>
                <Text style={styles.label}>省份 *</Text>
                <TextInput style={styles.input} value={form.province} onChangeText={(value) => update('province', value)} placeholder="北京" placeholderTextColor={colors.muted} maxLength={20} />
              </View>
              <View style={[styles.field, styles.rowField]}>
                <Text style={styles.label}>城市 *</Text>
                <TextInput style={styles.input} value={form.city} onChangeText={(value) => update('city', value)} placeholder="北京" placeholderTextColor={colors.muted} maxLength={20} />
              </View>
            </View>
            <View style={styles.field}>
              <Text style={styles.label}>跑团类型 *</Text>
              <View style={styles.chips}>
                <Pressable onPress={() => update('kind', 'school')} style={[styles.chip, form.kind === 'school' && styles.chipActive]}>
                  <Text style={[styles.chipText, form.kind === 'school' && styles.chipTextActive]}>学校社团</Text>
                </Pressable>
                <Pressable onPress={() => update('kind', 'community')} style={[styles.chip, form.kind === 'community' && styles.chipActive]}>
                  <Text style={[styles.chipText, form.kind === 'community' && styles.chipTextActive]}>社区跑团</Text>
                </Pressable>
              </View>
            </View>
            <View style={styles.field}>
              <Text style={styles.label}>联系方式 *</Text>
              <TextInput style={styles.input} value={form.contact} onChangeText={(value) => update('contact', value)} placeholder="手机号或微信号，方便平台联系你" placeholderTextColor={colors.muted} maxLength={60} />
            </View>
            <View style={styles.field}>
              <Text style={styles.label}>跑团简介</Text>
              <TextInput
                style={[styles.input, styles.textarea]}
                value={form.description}
                onChangeText={(value) => update('description', value)}
                placeholder="日常怎么跑、大概多少人、一般在哪里活动（选填）"
                placeholderTextColor={colors.muted}
                maxLength={500}
                multiline
              />
            </View>
            <Text style={styles.accountNote}>用 @{user?.username} 这个账号申请。通过后账号会变成负责人，原密码不变。</Text>
            {error ? <Text style={styles.error}>{error}</Text> : null}
            {notice ? <Text style={styles.notice}>{notice}</Text> : null}
            <PrimaryButton label={submitting ? '正在提交…' : application ? '更新并重新提交' : '提交入驻申请'} onPress={submit} disabled={submitting} style={styles.submit} />
            {application ? <PrimaryButton label="取消" variant="outline" onPress={() => setEditing(false)} style={styles.cancel} /> : null}
          </Card>
        </>
      )}

      <Card style={styles.safetyCard}>
        <Text style={styles.safetyTitle}>提交前请确认</Text>
        <Text style={styles.safetyBody}>你确实是这个跑团的负责人或发起人；跑团面向青少年时，线下活动需要监护人知情同意。平台会核对学校和联系方式。</Text>
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  introCard: { padding: space.lg },
  introTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  introMeta: { fontSize: 10, color: colors.muted },
  introTitle: { marginTop: 10, fontSize: 18, fontWeight: '800', lineHeight: 25, color: colors.ink },
  introBody: { marginTop: 8, fontSize: 12, lineHeight: 19, color: colors.muted },
  loadingCard: { marginTop: space.lg, alignItems: 'center', gap: 10, paddingVertical: space.xxl },
  loadingText: { fontSize: 11, color: colors.muted },
  statusCard: { padding: space.lg },
  statusTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  statusDate: { fontSize: 10, color: colors.muted },
  statusTitle: { marginTop: 12, fontSize: 20, fontWeight: '800', color: colors.ink },
  statusClub: { marginTop: 6, fontSize: 16, fontWeight: '800', color: colors.brand },
  statusMeta: { marginTop: 5, fontSize: 11, lineHeight: 17, color: colors.muted },
  statusBody: { marginTop: 10, fontSize: 12, lineHeight: 19, color: colors.inkSoft },
  approvedBox: { marginTop: 16, padding: 14, borderRadius: radius.md, backgroundColor: colors.brandSoft },
  approvedTitle: { fontSize: 13, fontWeight: '800', color: colors.brand },
  approvedBody: { marginTop: 5, fontSize: 11, lineHeight: 18, color: colors.brandDeep },
  rejectBox: { marginTop: 16, padding: 14, borderRadius: radius.md, backgroundColor: colors.accentSoft },
  rejectTitle: { fontSize: 13, fontWeight: '800', color: colors.accent },
  rejectBody: { marginTop: 5, fontSize: 11, lineHeight: 18, color: colors.inkSoft },
  rejectHint: { padding: space.lg, backgroundColor: colors.accentSoft, borderColor: colors.accentSoft },
  statusButton: { marginTop: 12 },
  formCard: { padding: space.lg, gap: 2 },
  field: { marginBottom: 14 },
  label: { marginBottom: 6, fontSize: 11, fontWeight: '700', color: colors.inkSoft },
  input: { minHeight: 44, paddingHorizontal: 13, paddingVertical: 10, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.line, backgroundColor: '#FFFDF8', fontSize: 13, color: colors.ink },
  textarea: { minHeight: 92, textAlignVertical: 'top' },
  row: { flexDirection: 'row', gap: 10 },
  rowField: { flex: 1 },
  chips: { flexDirection: 'row', gap: 8 },
  chip: { paddingHorizontal: 14, paddingVertical: 9, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.card },
  chipActive: { borderColor: colors.brand, backgroundColor: colors.brandSoft },
  chipText: { fontSize: 12, fontWeight: '700', color: colors.muted },
  chipTextActive: { color: colors.brand },
  accountNote: { marginTop: 2, marginBottom: 12, fontSize: 10, lineHeight: 16, color: colors.muted },
  submit: { marginTop: 2 },
  cancel: { marginTop: 8 },
  error: { marginBottom: 10, fontSize: 11, lineHeight: 17, color: colors.danger },
  notice: { marginTop: 10, fontSize: 11, lineHeight: 17, color: colors.brand },
  safetyCard: { marginTop: 16, padding: space.lg, backgroundColor: colors.brandSoft, borderColor: colors.brandSoft },
  safetyTitle: { fontSize: 13, fontWeight: '800', color: colors.brand },
  safetyBody: { marginTop: 5, fontSize: 11, lineHeight: 18, color: colors.brandDeep },
});
