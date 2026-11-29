import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { Card, Pill, PrimaryButton, Screen } from '@/components/qingrun-ui';
import { colors, radius, space } from '@/constants/qingrun';
import { useAuth } from '@/features/auth/AuthContext';

const GRADES = ['初三', '高一', '高二', '高三', '大学/其他'];

type Mode = 'login' | 'register';

export function AuthScreen() {
  const { login, register } = useAuth();
  const [mode, setMode] = useState<Mode>('login');
  const [account, setAccount] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [grade, setGrade] = useState('高一');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const switchMode = (next: Mode) => {
    setMode(next);
    setError('');
  };

  const handleLogin = async () => {
    setError('');
    setSubmitting(true);
    const message = await login(account, password);
    if (message) {
      setError(message);
      setSubmitting(false);
    }
  };

  const handleRegister = async () => {
    setError('');
    if (password !== confirm) {
      setError('两次输入的密码不一致。');
      return;
    }
    setSubmitting(true);
    const message = await register({ name, username, password, grade });
    if (message) {
      setError(message);
      setSubmitting(false);
    }
  };

  return (
    <Screen contentStyle={styles.screen}>
      <View style={styles.brandRow}>
        <View style={styles.brandMark}>
          <Text style={styles.brandMarkText}>青</Text>
        </View>
        <View>
          <Text style={styles.brandName}>青跑团</Text>
          <Text style={styles.brandClub}>青少年公益长跑</Text>
        </View>
      </View>

      <View style={styles.hero}>
        <Text style={styles.kicker}>跑步 · 成长 · 公益</Text>
        <Text style={styles.title}>先跑起来，<Text style={styles.titleAccent}>再一起走远。</Text></Text>
        <Text style={styles.subtitle}>记录每一次坚持，找到身边的跑团。不追速度，只记录成长。</Text>
      </View>

      <Card style={styles.card}>
        <View style={styles.segment}>
          <Pressable
            onPress={() => switchMode('login')}
            style={[styles.segmentButton, mode === 'login' && styles.segmentButtonActive]}>
            <Text style={[styles.segmentText, mode === 'login' && styles.segmentTextActive]}>登录</Text>
          </Pressable>
          <Pressable
            onPress={() => switchMode('register')}
            style={[styles.segmentButton, mode === 'register' && styles.segmentButtonActive]}>
            <Text style={[styles.segmentText, mode === 'register' && styles.segmentTextActive]}>注册</Text>
          </Pressable>
        </View>

        {mode === 'login' ? (
          <View style={styles.form}>
            <Text style={styles.formTitle}>回到跑道</Text>
            <Text style={styles.formHint}>用用户名或邮箱登录。忘记密码请联系社团负责人重置。</Text>

            <Text style={styles.label}>用户名或邮箱</Text>
            <TextInput
              value={account}
              onChangeText={setAccount}
              placeholder="输入用户名或邮箱"
              placeholderTextColor={colors.muted}
              autoCapitalize="none"
              autoCorrect={false}
              style={styles.input}
            />

            <Text style={styles.label}>密码</Text>
            <TextInput
              value={password}
              onChangeText={setPassword}
              placeholder="输入密码"
              placeholderTextColor={colors.muted}
              secureTextEntry
              style={styles.input}
            />

            {error ? <Text style={styles.error}>{error}</Text> : null}

            <PrimaryButton
              label={submitting ? '正在登录…' : '进入青跑团'}
              onPress={() => void handleLogin()}
              disabled={submitting}
              style={styles.submit}
            />

            <Text style={styles.formFootnote}>还没有账号？切换到「注册」，先创建自己的跑者档案。</Text>
          </View>
        ) : (
          <View style={styles.form}>
            <Text style={styles.formTitle}>创建跑者档案</Text>
            <Text style={styles.formHint}>注册后可以浏览跑团、申请加入，也可以先自己记录跑步。</Text>

            <Text style={styles.label}>昵称</Text>
            <TextInput
              value={name}
              onChangeText={setName}
              placeholder="社团里怎么称呼你"
              placeholderTextColor={colors.muted}
              style={styles.input}
            />

            <Text style={styles.label}>用户名</Text>
            <TextInput
              value={username}
              onChangeText={setUsername}
              placeholder="3–20 位小写字母、数字或下划线"
              placeholderTextColor={colors.muted}
              autoCapitalize="none"
              autoCorrect={false}
              style={styles.input}
            />

            <Text style={styles.label}>年级</Text>
            <View style={styles.gradeRow}>
              {GRADES.map((item) => (
                <Pressable
                  key={item}
                  onPress={() => setGrade(item)}
                  style={[styles.gradeChip, grade === item && styles.gradeChipActive]}>
                  <Text style={[styles.gradeText, grade === item && styles.gradeTextActive]}>{item}</Text>
                </Pressable>
              ))}
            </View>

            <Text style={styles.label}>密码</Text>
            <TextInput
              value={password}
              onChangeText={setPassword}
              placeholder="至少 8 位"
              placeholderTextColor={colors.muted}
              secureTextEntry
              style={styles.input}
            />

            <Text style={styles.label}>确认密码</Text>
            <TextInput
              value={confirm}
              onChangeText={setConfirm}
              placeholder="再输入一次密码"
              placeholderTextColor={colors.muted}
              secureTextEntry
              style={styles.input}
            />

            {error ? <Text style={styles.error}>{error}</Text> : null}

            <PrimaryButton
              label={submitting ? '正在注册…' : '注册并进入'}
              onPress={() => void handleRegister()}
              disabled={submitting}
              style={styles.submit}
            />
            <Text style={styles.formFootnote}>
              注册即表示你同意仅将资料用于跑团活动与成长记录。未满 18 岁参加线下活动需监护人知情同意。
            </Text>
          </View>
        )}
      </Card>

      <Text style={styles.privacy}>青跑团 · 把每一次坚持，变成看得见的成长。</Text>
    </Screen>
  );
}

function AuthBrand() {
  return (
    <View style={styles.brandRow}>
      <View style={styles.brandMark}>
        <Text style={styles.brandMarkText}>青</Text>
      </View>
      <View>
        <Text style={styles.brandName}>青跑团</Text>
        <Text style={styles.brandClub}>青少年公益长跑</Text>
      </View>
    </View>
  );
}

export function PendingScreen() {
  const { profile, pendingClubName, refreshApplication, logout } = useAuth();
  const name = profile?.nickname ?? '新同学';
  const club = pendingClubName || '跑团';

  useEffect(() => {
    const timer = setInterval(() => {
      void refreshApplication();
    }, 3000);
    return () => clearInterval(timer);
  }, [refreshApplication]);

  return (
    <Screen contentStyle={styles.screen}>
      <AuthBrand />
      <Card style={styles.pendingCard}>
        <View style={styles.pendingMark}>
          <Text style={styles.pendingMarkText}>待</Text>
        </View>
        <Pill text="等待负责人审批" tone="gold" />
        <Text style={styles.pendingTitle}>入团申请已提交</Text>
        <Text style={styles.pendingBody}>
          {name + '，你申请加入「' + club + '」。负责人通过后，这里会自动进入跑团首页。'}
        </Text>

        <View style={styles.pendingSteps}>
          <View style={styles.pendingStep}>
            <Text style={styles.pendingStepNumber}>1</Text>
            <Text style={styles.pendingStepText}>账号已创建，资料已提交给负责人</Text>
          </View>
          <View style={styles.pendingStep}>
            <Text style={styles.pendingStepNumber}>2</Text>
            <Text style={styles.pendingStepText}>负责人会在后台「成员」页处理申请</Text>
          </View>
          <View style={styles.pendingStep}>
            <Text style={styles.pendingStepNumber}>3</Text>
            <Text style={styles.pendingStepText}>通过后自动进入，不需要手动刷新</Text>
          </View>
        </View>

        <Text style={styles.statusHint}>正在自动检查审批结果 · 每 3 秒一次</Text>
        <PrimaryButton
          label="手动刷新审批状态"
          variant="outline"
          onPress={() => void refreshApplication()}
          style={[styles.submit, styles.pendingButton]}
        />
        <PrimaryButton label="退出登录" variant="outline" onPress={() => void logout()} style={[styles.secondary, styles.pendingButton]} />
      </Card>
    </Screen>
  );
}

export function ApprovedScreen() {
  const { profile, clubName, enterClub } = useAuth();
  const name = profile?.nickname ?? '新同学';

  return (
    <Screen contentStyle={styles.screen}>
      <AuthBrand />
      <Card style={styles.pendingCard}>
        <View style={styles.pendingMark}>
          <Text style={styles.pendingMarkText}>通</Text>
        </View>
        <Pill text="已通过审批" tone="green" />
        <Text style={styles.pendingTitle}>欢迎加入跑团</Text>
        <Text style={styles.pendingBody}>
          {name + '，你已经是「' + (clubName || '跑团') + '」的成员。先去首页看看本周活动，第一次参加不用追配速。'}
        </Text>
        <PrimaryButton label="进入跑团" onPress={enterClub} style={[styles.submit, styles.pendingButton]} />
      </Card>
    </Screen>
  );
}

export function RejectedScreen() {
  const { profile, reviewNote, startReapply, logout } = useAuth();
  const name = profile?.nickname ?? '新同学';
  const reason = reviewNote || '资料还不完整，请补充后重新申请。';

  return (
    <Screen contentStyle={styles.screen}>
      <AuthBrand />
      <Card style={styles.pendingCard}>
        <View style={styles.pendingMark}>
          <Text style={styles.pendingMarkText}>退</Text>
        </View>
        <Pill text="申请未通过" tone="coral" />
        <Text style={styles.pendingTitle}>这次先补充资料</Text>
        <Text style={styles.pendingBody}>
          {name + '，负责人看过了你的申请，这次没有通过。可以按下面的留言补充后，再申请加入其他跑团。'}
        </Text>
        <View style={styles.reviewBox}>
          <Text style={styles.reviewLabel}>负责人留言</Text>
          <Text style={styles.reviewText}>{reason}</Text>
        </View>
        <PrimaryButton label="返回并重新选择跑团" onPress={startReapply} style={[styles.submit, styles.pendingButton]} />
        <PrimaryButton label="退出登录" variant="outline" onPress={() => void logout()} style={[styles.secondary, styles.pendingButton]} />
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  screen: { paddingBottom: 36 },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  brandMark: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: colors.brand,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandMarkText: { fontSize: 19, fontWeight: '800', color: colors.white },
  brandName: { fontSize: 18, fontWeight: '800', color: colors.ink, letterSpacing: 0.4 },
  brandClub: { marginTop: 2, fontSize: 10, color: colors.muted },
  hero: { marginTop: 34, marginBottom: 22 },
  kicker: { fontSize: 11, fontWeight: '700', letterSpacing: 1.2, color: colors.brand },
  title: { marginTop: 10, fontSize: 34, lineHeight: 44, fontWeight: '800', color: colors.ink },
  titleAccent: { color: colors.brand },
  subtitle: { marginTop: 12, fontSize: 13, lineHeight: 22, color: colors.muted },
  card: { padding: space.lg },
  segment: {
    flexDirection: 'row',
    padding: 3,
    borderRadius: radius.md,
    backgroundColor: colors.bg,
  },
  segmentButton: { flex: 1, alignItems: 'center', paddingVertical: 9, borderRadius: 13 },
  segmentButtonActive: { backgroundColor: colors.card },
  segmentText: { fontSize: 12, fontWeight: '700', color: colors.muted },
  segmentTextActive: { color: colors.brand },
  form: { marginTop: 20 },
  formTitle: { fontSize: 21, fontWeight: '800', color: colors.ink },
  formHint: { marginTop: 5, marginBottom: 14, fontSize: 11, lineHeight: 18, color: colors.muted },
  label: { marginTop: 12, marginBottom: 6, fontSize: 11, fontWeight: '700', color: colors.inkSoft },
  input: {
    minHeight: 44,
    paddingHorizontal: 13,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.sm,
    backgroundColor: colors.card,
    fontSize: 14,
    color: colors.ink,
  },
  error: { marginTop: 10, fontSize: 11, lineHeight: 17, color: colors.danger },
  submit: { marginTop: 16 },
  gradeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  gradeChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.card,
  },
  gradeChipActive: { borderColor: colors.brand, backgroundColor: colors.brandSoft },
  gradeText: { fontSize: 11, color: colors.inkSoft },
  gradeTextActive: { color: colors.brand, fontWeight: '800' },
  formFootnote: { marginTop: 12, fontSize: 9, lineHeight: 15, color: colors.muted },
  privacy: {
    marginTop: 18,
    paddingHorizontal: 4,
    fontSize: 9,
    lineHeight: 15,
    color: colors.muted,
    textAlign: 'center',
  },
  pendingCard: { marginTop: 34, padding: 22, alignItems: 'flex-start' },
  pendingMark: {
    width: 58,
    height: 58,
    borderRadius: 19,
    backgroundColor: colors.brandSoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  pendingMarkText: { fontSize: 26, fontWeight: '800', color: colors.brand },
  pendingTitle: { marginTop: 12, fontSize: 26, fontWeight: '800', color: colors.ink },
  pendingBody: { marginTop: 10, fontSize: 12, lineHeight: 20, color: colors.inkSoft },
  pendingSteps: { alignSelf: 'stretch', marginTop: 20, padding: 14, borderRadius: radius.md, backgroundColor: colors.bg, gap: 10 },
  pendingStep: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  pendingStepNumber: {
    width: 20,
    height: 20,
    borderRadius: 10,
    textAlign: 'center',
    lineHeight: 20,
    fontSize: 10,
    fontWeight: '800',
    color: colors.brand,
    backgroundColor: colors.brandSoft,
    overflow: 'hidden',
  },
  pendingStepText: { flex: 1, fontSize: 11, color: colors.inkSoft },
  pendingButton: { alignSelf: 'stretch' },
  secondary: { marginTop: 9 },
  statusHint: { marginTop: 12, fontSize: 10, lineHeight: 16, color: colors.muted },
  reviewBox: {
    alignSelf: 'stretch',
    marginTop: 16,
    padding: 14,
    borderRadius: radius.md,
    backgroundColor: colors.bg,
    gap: 5,
  },
  reviewLabel: { fontSize: 10, fontWeight: '800', color: colors.muted, letterSpacing: 0.4 },
  reviewText: { fontSize: 12, lineHeight: 20, color: colors.ink },
});
