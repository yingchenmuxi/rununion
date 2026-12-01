import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { platformRepository } from '../../data';
import { relativeTime } from '../../lib/format';
import { Button, Card, EmptyState, Field, PageHeader, Spinner } from '../../components/ui/primitives';
import { Icon } from '../../components/ui/Icon';
import { Modal } from '../../components/ui/Modal';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { useToast } from '../../components/ui/Toast';
import type { ClubApplicationReviewResult, ClubApplicationStatus, PlatformClubApplication } from '../../types/models';
import { ClubApplicationStatusBadge } from './platformUi';

type ApplicationFilter = 'all' | ClubApplicationStatus;

const filters: { key: ApplicationFilter; label: string }[] = [
  { key: 'all', label: '全部' },
  { key: 'pending', label: '待审核' },
  { key: 'approved', label: '已通过' },
  { key: 'rejected', label: '已退回' },
];

export function PlatformApplicationsPage() {
  const toast = useToast();
  const [items, setItems] = useState<PlatformClubApplication[]>([]);
  const [filter, setFilter] = useState<ApplicationFilter>('pending');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [approveTarget, setApproveTarget] = useState<PlatformClubApplication | null>(null);
  const [rejectTarget, setRejectTarget] = useState<PlatformClubApplication | null>(null);
  const [reviewNote, setReviewNote] = useState('');
  const [result, setResult] = useState<ClubApplicationReviewResult | null>(null);

  const load = async () => {
    const rows = await platformRepository.listClubApplications();
    setItems(rows);
    setLoading(false);
  };

  useEffect(() => {
    let alive = true;
    platformRepository.listClubApplications().then((rows) => {
      if (alive) setItems(rows);
    }).finally(() => {
      if (alive) setLoading(false);
    });
    return () => { alive = false; };
  }, []);

  const counts = useMemo(() => ({
    all: items.length,
    pending: items.filter((item) => item.status === 'pending').length,
    approved: items.filter((item) => item.status === 'approved').length,
    rejected: items.filter((item) => item.status === 'rejected').length,
  }), [items]);

  const rows = useMemo(() => items.filter((item) => filter === 'all' || item.status === filter), [items, filter]);

  const review = async (decision: 'approve' | 'reject') => {
    const target = decision === 'approve' ? approveTarget : rejectTarget;
    if (!target) return;
    if (decision === 'reject' && reviewNote.trim().length < 2) {
      toast('请写一句退回原因，申请人会在消息中心看到。', 'error');
      return;
    }
    setBusy(true);
    try {
      const response = await platformRepository.reviewClubApplication(target.id, {
        decision,
        reviewNote: decision === 'reject' ? reviewNote.trim() : undefined,
      });
      if (decision === 'approve') {
        setApproveTarget(null);
        setResult(response);
      } else {
        setRejectTarget(null);
        setReviewNote('');
        toast('已退回申请，申请人会收到原因。', 'success');
      }
      await load();
    } catch (reason) {
      toast(reason instanceof Error ? reason.message : '审核没有完成，请稍后重试。', 'error');
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <Spinner label="正在读取入驻申请" />;

  return (
    <>
      <PageHeader
        title="入驻申请"
        description="学校或社区跑团在手机端提交申请。通过后会立即开通社团，并把申请人现有账号升级为负责人，不需要再发初始密码。"
        actions={<span className="soft-chip"><Icon name="send" size={14} /> {counts.pending} 份申请待审核</span>}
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
                {item.label}<span>{counts[item.key]}</span>
              </button>
            ))}
          </div>
          <span className="soft-chip"><Icon name="shield" size={13} /> 审核动作会写入平台日志</span>
        </div>

        {rows.length === 0 ? (
          <EmptyState
            icon={items.length === 0 ? 'send' : 'search'}
            title={items.length === 0 ? '还没有入驻申请' : '没有这个状态的申请'}
            description={items.length === 0 ? '跑团负责人在手机端提交后，申请会出现在这里。' : '切换上方筛选条件查看其他申请。'}
          />
        ) : (
          <div className="table-wrap">
            <table className="data-table platform-table">
              <thead>
                <tr>
                  <th>申请社团</th>
                  <th>申请人</th>
                  <th>地区 / 类型</th>
                  <th>联系方式</th>
                  <th>提交时间</th>
                  <th>状态</th>
                  <th className="align-right">操作</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((item) => (
                  <tr key={item.id}>
                    <td>
                      <div className="person-cell club-cell">
                        <span className="club-mark">{item.clubName.slice(0, 1)}</span>
                        <div>
                          <div className="person-name">{item.clubName}</div>
                          <span>{item.school}</span>
                          {item.description ? <span className="muted-line">{item.description}</span> : null}
                        </div>
                      </div>
                    </td>
                    <td>
                      <div className="stacked-cell">
                        <strong>{item.applicant.name}</strong>
                        <span>@{item.applicant.username}{item.applicant.grade ? ' · ' + item.applicant.grade : ''}</span>
                      </div>
                    </td>
                    <td><div className="stacked-cell"><strong>{item.province} · {item.city}</strong><span>{item.kind === 'school' ? '学校社团' : '社区跑团'}</span></div></td>
                    <td className="nowrap">{item.contact}</td>
                    <td className="nowrap">{relativeTime(item.createdAt)}</td>
                    <td><ClubApplicationStatusBadge status={item.status} /></td>
                    <td className="align-right">
                      {item.status === 'pending' ? (
                        <span style={{ display: 'inline-flex', gap: 6 }}>
                          <Button size="sm" variant="primary" onClick={() => setApproveTarget(item)}>通过</Button>
                          <Button size="sm" variant="secondary" onClick={() => { setRejectTarget(item); setReviewNote(''); }}>退回</Button>
                        </span>
                      ) : item.status === 'approved' && item.clubId ? (
                        <Link to={'/platform/clubs/' + item.clubId}><Button size="sm" variant="secondary" icon="eye">查看社团</Button></Link>
                      ) : (
                        <span className="muted-line" title={item.reviewNote}>{item.reviewNote || '已退回'}</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="table-footnote">共 {rows.length} 份申请 · 待审核申请优先显示 · 审核记录可在系统日志中追溯</div>
      </Card>

      <ConfirmDialog
        open={approveTarget !== null}
        title="通过这份入驻申请？"
        description=""
        confirmText="通过并开通社团"
        loading={busy}
        onConfirm={() => review('approve')}
        onClose={() => setApproveTarget(null)}
      >
        {approveTarget ? (
          <div className="form-grid">
            <Field label="申请社团"><strong>{approveTarget.clubName}</strong></Field>
            <Field label="学校 / 单位"><strong>{approveTarget.school}</strong></Field>
            <Field label="申请人"><strong>{approveTarget.applicant.name} · @{approveTarget.applicant.username}</strong></Field>
            <Field label="通过后"><span>立即开通社团，并把申请人现有账号升级为负责人。对方用原账号登录即可，不需要初始密码。</span></Field>
          </div>
        ) : null}
      </ConfirmDialog>

      <Modal
        open={rejectTarget !== null}
        title="退回入驻申请"
        description="退回后申请人可以补充资料重新提交。请写清楚原因，免得对方反复猜。"
        onClose={() => setRejectTarget(null)}
        footer={(
          <>
            <Button variant="ghost" onClick={() => setRejectTarget(null)}>取消</Button>
            <Button variant="danger" loading={busy} onClick={() => review('reject')}>确认退回</Button>
          </>
        )}
      >
        {rejectTarget ? (
          <div className="form-grid">
            <Field label="申请社团"><strong>{rejectTarget.clubName}</strong></Field>
            <Field label="申请人"><strong>{rejectTarget.applicant.name} · @{rejectTarget.applicant.username}</strong></Field>
            <Field label="退回原因" required htmlFor="review-note" hint="会显示在申请人的站内消息里，也可以后续再补充。">
              <textarea
                id="review-note"
                className="input textarea"
                value={reviewNote}
                onChange={(event) => setReviewNote(event.target.value)}
                placeholder="例如：请补充指导老师或学校社团备案信息，再重新提交。"
              />
            </Field>
          </div>
        ) : null}
      </Modal>

      <Modal
        open={result !== null}
        title="社团已开通"
        description="申请人的账号已经升级为负责人，登录后即可进入社团后台。"
        onClose={() => setResult(null)}
        footer={<Button variant="primary" onClick={() => setResult(null)}>知道了</Button>}
      >
        {result?.club ? (
          <div className="form-grid">
            <Field label="社团"><strong>{result.club.name}</strong></Field>
            <Field label="负责人"><strong>{result.application.applicant.name} · @{result.application.applicant.username}</strong></Field>
            <Field label="登录方式"><span>使用申请人原来的账号密码登录管理后台，不需要初始密码。</span></Field>
            <Field label="后台地址"><span>https://admin.rununion.club（负责人可在外网登录）</span></Field>
            <Field label="下一步"><span>负责人可以审批成员、发布活动、生成邀请码；建议首次登录后修改密码。</span></Field>
          </div>
        ) : null}
      </Modal>
    </>
  );
}
