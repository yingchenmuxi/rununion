import { useState, type FormEvent } from 'react';
import { apiPost } from '../../data/apiClient';
import { useToast } from '../ui/Toast';
import { Button, Field } from '../ui/primitives';
import { Modal } from '../ui/Modal';

interface ChangePasswordDialogProps {
  open: boolean;
  onClose: () => void;
}

const emptyForm = { currentPassword: '', newPassword: '', confirmPassword: '' };

export function ChangePasswordDialog({ open, onClose }: ChangePasswordDialogProps) {
  const toast = useToast();
  const [form, setForm] = useState(emptyForm);
  const [busy, setBusy] = useState(false);

  const submit = async (event?: FormEvent) => {
    event?.preventDefault();
    if (form.newPassword !== form.confirmPassword) {
      toast('两次输入的新密码不一致。', 'error');
      return;
    }
    setBusy(true);
    try {
      await apiPost('/auth/password', { currentPassword: form.currentPassword, newPassword: form.newPassword });
      toast('密码已更新，其他设备上的登录已退出。');
      setForm(emptyForm);
      onClose();
    } catch (reason) {
      toast(reason instanceof Error ? reason.message : '修改密码失败，请稍后重试。', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      title="修改密码"
      description="修改后当前设备保持登录，其他设备上的登录会立即退出。建议使用至少 8 位、包含字母和数字的密码。"
      onClose={onClose}
      footer={(
        <>
          <Button variant="ghost" onClick={onClose}>取消</Button>
          <Button variant="primary" loading={busy} onClick={() => submit()}>保存新密码</Button>
        </>
      )}
    >
      <form className="form-grid" onSubmit={submit}>
        <Field label="当前密码" required htmlFor="password-current">
          <input id="password-current" className="input" type="password" autoComplete="current-password" value={form.currentPassword} onChange={(event) => setForm({ ...form, currentPassword: event.target.value })} />
        </Field>
        <Field label="新密码" required htmlFor="password-new" hint="至少 8 位。">
          <input id="password-new" className="input" type="password" autoComplete="new-password" value={form.newPassword} onChange={(event) => setForm({ ...form, newPassword: event.target.value })} />
        </Field>
        <Field label="确认新密码" required htmlFor="password-confirm">
          <input id="password-confirm" className="input" type="password" autoComplete="new-password" value={form.confirmPassword} onChange={(event) => setForm({ ...form, confirmPassword: event.target.value })} />
        </Field>
      </form>
    </Modal>
  );
}
