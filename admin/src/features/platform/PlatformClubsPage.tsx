import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { platformRepository } from '../../data';
import { formatKm, relativeTime } from '../../lib/format';
import { Button, Card, EmptyState, Field, PageHeader, Spinner } from '../../components/ui/primitives';
import { Icon } from '../../components/ui/Icon';
import { Modal } from '../../components/ui/Modal';
import { useToast } from '../../components/ui/Toast';
import type { CreatedPlatformClub, NewPlatformClubInput, PlatformClub, PlatformClubStatus } from '../../types/models';
import { ClubStatusBadge, RiskBadge } from './platformUi';
import { PlatformPager, usePagedRows } from './paging';

type ClubFilter = 'all' | PlatformClubStatus;

const emptyForm: NewPlatformClubInput = {
  name: '',
  school: '',
  province: '北京',
  city: '北京',
  kind: 'school',
  description: '',
  ownerName: '',
  ownerEmail: '',
};

export function PlatformClubsPage() {
  const toast = useToast();
  const [clubs, setClubs] = useState<PlatformClub[]>([]);
  const [filter, setFilter] = useState<ClubFilter>('all');
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState<NewPlatformClubInput>(emptyForm);
  const [created, setCreated] = useState<CreatedPlatformClub | null>(null);

  const load = async () => {
    const items = await platformRepository.listClubs();
    setClubs(items);
    setLoading(false);
  };

  useEffect(() => {
    let alive = true;
    platformRepository.listClubs().then((items) => {
      if (alive) setClubs(items);
    }).finally(() => {
      if (alive) setLoading(false);
    });
    return () => { alive = false; };
  }, []);

  const createClub = async (event?: FormEvent) => {
    event?.preventDefault();
    setBusy(true);
    try {
      const result = await platformRepository.createClub(form);
      setCreated(result);
      setCreating(false);
      setForm(emptyForm);
      await load();
    } catch (reason) {
      toast(reason instanceof Error ? reason.message : '社团创建失败，请检查后重试。', 'error');
    } finally {
      setBusy(false);
    }
  };

  const counts = useMemo(() => ({
    all: clubs.length,
    active: clubs.filter((club) => club.status === 'active').length,
    pending: clubs.filter((club) => club.status === 'pending').length,
    paused: clubs.filter((club) => club.status === 'paused').length,
    rejected: clubs.filter((club) => club.status === 'rejected').length,
  }), [clubs]);

  const rows = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return clubs.filter((club) => {
      if (filter !== 'all' && club.status !== filter) return false;
      if (!needle) return true;
      return [club.name, club.school, club.city, club.ownerName].join(' ').toLowerCase().includes(needle);
    });
  }, [clubs, filter, query]);
  const paged = usePagedRows(rows, filter + '|' + query);

  if (loading) return <Spinner label="正在读取社团名册" />;

  const filters: { key: ClubFilter; label: string; count: number }[] = [
    { key: 'all', label: '全部', count: counts.all },
    { key: 'active', label: '运行中', count: counts.active },
    { key: 'pending', label: '待审核', count: counts.pending },
    { key: 'paused', label: '已暂停', count: counts.paused },
    { key: 'rejected', label: '未通过', count: counts.rejected },
  ];

  return (
    <>
      <PageHeader
        title="学校与社团"
        description="平台掌握全部社团的入驻状态、负责人、规模和安全风险。进入详情后才能改动数据。"
        actions={(
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
            <span className="soft-chip"><Icon name="shield" size={14} /> {counts.active} 个运行中 · {counts.pending} 个待审核</span>
            <Button variant="primary" icon="plus" onClick={() => setCreating(true)}>新增社团</Button>
          </span>
        )}
      />

      <Card className="table-card">
        <div className="table-toolbar">
          <div className="filter-tabs">
            {filters.map((item) => (
              <button
                key={item.key}
                type="button"
                className={'filter-tab' + (filter === item.key ? ' filter-tab-active' : '')}
                onClick={() => setFilter(item.key)}
              >
                {item.label}<span>{item.count}</span>
              </button>
            ))}
          </div>
          <div className="search-box">
            <Icon name="search" size={16} />
            <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="搜索社团、学校、城市或负责人" />
          </div>
        </div>

        {rows.length === 0 ? (
          <EmptyState
            icon={clubs.length === 0 ? 'users' : 'search'}
            title={clubs.length === 0 ? '还没有入驻社团' : '没有匹配的社团'}
            description={clubs.length === 0 ? '新社团提交入驻申请后，会出现在这里。' : '换个筛选条件或关键词再试。'}
          />
        ) : (
          <div className="table-wrap">
            <table className="data-table platform-table">
              <thead>
                <tr>
                  <th>社团</th>
                  <th>地区 / 类型</th>
                  <th>负责人</th>
                  <th>规模</th>
                  <th>本周里程</th>
                  <th>风险</th>
                  <th>状态</th>
                  <th className="align-right">操作</th>
                </tr>
              </thead>
              <tbody>
                {paged.pageRows.map((club) => (
                  <tr key={club.id}>
                    <td>
                      <div className="person-cell club-cell">
                        <span className="club-mark">{club.name.slice(0, 1)}</span>
                        <div>
                          <div className="person-name">{club.name}{club.verified ? <span className="verified-mark"><Icon name="check" size={11} /></span> : null}</div>
                          <span>{club.school}</span>
                        </div>
                      </div>
                    </td>
                    <td><div className="stacked-cell"><strong>{club.province} · {club.city}</strong><span>{club.kind === 'school' ? '学校社团' : '社区跑团'}</span></div></td>
                    <td><div className="stacked-cell"><strong>{club.ownerName}</strong><span>{club.ownerTitle} · {club.ownerPhone}</span></div></td>
                    <td><div className="stacked-cell"><strong>{club.memberCount} 人</strong><span>累计 {formatKm(club.totalKm)}</span></div></td>
                    <td className="nowrap"><strong>{formatKm(club.weeklyKm)}</strong></td>
                    <td><RiskBadge level={club.riskLevel} /></td>
                    <td><ClubStatusBadge status={club.status} /></td>
                    <td className="align-right">
                      <Link to={'/platform/clubs/' + club.id}><Button size="sm" variant="secondary" icon="eye">详情</Button></Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <PlatformPager page={paged.page} pageCount={paged.pageCount} total={rows.length} pageSize={paged.pageSize} onChange={paged.setPage} />
        <div className="table-footnote">共 {rows.length} 个社团 · 列表按入驻时间倒序 · 最近更新 {clubs[0] ? relativeTime(clubs[0].createdAt) : '—'}</div>
      </Card>

      <Modal
        open={creating}
        title="新增社团"
        description="平台开通社团时会同时创建负责人账号。负责人用邮箱和一次性初始密码登录后台，密码只显示一次。"
        onClose={() => setCreating(false)}
        footer={(
          <>
            <Button variant="ghost" onClick={() => setCreating(false)}>取消</Button>
            <Button variant="primary" loading={busy} onClick={() => createClub()}>开通社团</Button>
          </>
        )}
      >
        <form className="form-grid" onSubmit={createClub}>
          <Field label="社团名称" required htmlFor="club-name">
            <input id="club-name" className="input" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} placeholder="例如：康福外国语学校长跑社" />
          </Field>
          <Field label="学校" required htmlFor="club-school">
            <input id="club-school" className="input" value={form.school} onChange={(event) => setForm({ ...form, school: event.target.value })} placeholder="例如：康福外国语学校" />
          </Field>
          <Field label="省份" required htmlFor="club-province">
            <input id="club-province" className="input" value={form.province} onChange={(event) => setForm({ ...form, province: event.target.value })} placeholder="北京" />
          </Field>
          <Field label="城市" required htmlFor="club-city">
            <input id="club-city" className="input" value={form.city} onChange={(event) => setForm({ ...form, city: event.target.value })} placeholder="北京" />
          </Field>
          <Field label="类型" required htmlFor="club-kind">
            <select id="club-kind" className="input" value={form.kind} onChange={(event) => setForm({ ...form, kind: event.target.value as NewPlatformClubInput['kind'] })}>
              <option value="school">学校社团</option>
              <option value="community">社区跑团</option>
            </select>
          </Field>
          <Field label="负责人姓名" required htmlFor="club-owner">
            <input id="club-owner" className="input" value={form.ownerName} onChange={(event) => setForm({ ...form, ownerName: event.target.value })} placeholder="例如：王老师" />
          </Field>
          <Field label="负责人邮箱" required htmlFor="club-email" hint="负责人用这个邮箱登录后台。邮箱不能与已有账号重复。">
            <input id="club-email" className="input" type="email" value={form.ownerEmail} onChange={(event) => setForm({ ...form, ownerEmail: event.target.value })} placeholder="owner@school.edu.cn" />
          </Field>
          <Field label="社团简介" htmlFor="club-description">
            <input id="club-description" className="input" value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} placeholder="面向本校学生开放（选填）" />
          </Field>
        </form>
      </Modal>

      <Modal
        open={created !== null}
        title="社团已开通"
        description="请立即把下面的一次性初始密码交给负责人。关闭后密码不会再显示，只能重置或重新创建账号。"
        onClose={() => setCreated(null)}
        footer={<Button variant="primary" onClick={() => setCreated(null)}>我已保存</Button>}
      >
        {created ? (
          <div className="form-grid">
            <Field label="社团"><strong>{created.club.name}</strong></Field>
            <Field label="负责人"><strong>{created.owner.name}</strong></Field>
            <Field label="登录邮箱"><strong>{created.owner.email}</strong></Field>
            <Field label="初始密码"><strong>{created.initialPassword}</strong></Field>
            <Field label="后台地址"><strong>https://admin.rununion.club</strong></Field>
            <Field label="本机备用"><span>http://127.0.0.1:8081（服务器本机）</span></Field>
            <Field label="下一步"><span>负责人登录后可审批成员、发布活动、生成邀请码；首次登录后请尽快修改密码。</span></Field>
          </div>
        ) : null}
      </Modal>
    </>
  );
}
