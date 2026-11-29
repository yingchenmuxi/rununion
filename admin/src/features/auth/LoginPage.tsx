import { useState, type FormEvent } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { APP_NAME } from '../../config';
import { Button, Field } from '../../components/ui/primitives';
import { Icon, type IconName } from '../../components/ui/Icon';
import { useToast } from '../../components/ui/Toast';
import { useAuth } from './AuthContext';

export function LoginPage() {
  const { user, login } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (user) return <Navigate to={user.role === 'platform' ? '/platform' : '/'} replace />;

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const nextUser = await login(email, password);
      toast(nextUser.role === 'platform' ? '登录成功，已进入平台总后台。' : '登录成功，欢迎回来。');
      navigate(nextUser.role === 'platform' ? '/platform' : '/', { replace: true });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '登录失败，请稍后重试。');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="login-page">
      <section className="login-intro">
        <div className="login-brand">
          <span className="login-mark">青</span>
          <span>{APP_NAME}</span>
        </div>
        <div className="login-intro-copy">
          <span className="login-eyebrow">社团负责人 · 平台管理员</span>
          <h1>让每一次坚持，<br />都有地方被看见。</h1>
          <p>社团后台负责成员、活动和记录；平台后台负责入驻、内容与风险。手机端注册后由社团负责人审批入团，管理账号登录后进入各自的工作台。</p>
        </div>
        <ul className="login-features">
          <li><span><Icon name="users" size={17} /></span>社团名册、审批与训练记录</li>
          <li><span><Icon name="megaphone" size={17} /></span>公告、活动与线上挑战</li>
          <li><span><Icon name="shield" size={17} /></span>平台审核、举报与操作留痕</li>
        </ul>
        <div className="login-intro-foot">
          <span>青跑团 · 青少年长跑公益生态</span>
          <span>V0.3 · 多社团 · 真实数据</span>
        </div>
      </section>

      <section className="login-panel">
        <div className="login-card">
          <div className="login-card-head">
            <span className="login-card-label">WELCOME BACK</span>
            <h2>登录管理后台</h2>
            <p>社团负责人和平台管理员使用各自账号登录，进入不同的工作台。</p>
          </div>

          <form onSubmit={handleSubmit} className="login-form">
            <Field label="账号" htmlFor="login-email">
              <input
                id="login-email"
                className="input"
                type="text"
                autoComplete="username"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="社团负责人或平台管理员账号"
                required
              />
            </Field>
            <Field label="密码" htmlFor="login-password">
              <div className="input-with-action">
                <input
                  id="login-password"
                  className="input"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="请输入密码"
                  required
                />
                <button
                  type="button"
                  className="input-action"
                  onClick={() => setShowPassword((value) => !value)}
                  aria-label={showPassword ? '隐藏密码' : '显示密码'}
                >
                  <Icon name={showPassword ? 'eye' : 'lock'} size={17} />
                </button>
              </div>
            </Field>

            {error ? <div className="form-error"><Icon name="alert" size={16} /><span>{error}</span></div> : null}

            <Button variant="primary" type="submit" loading={busy} className="login-submit">进入管理后台</Button>
          </form>

          <p className="login-footnote">社团后台只查看社团可见的跑步记录；平台后台仅限授权管理员，所有管理操作写入审计日志。</p>
        </div>
      </section>
    </div>
  );
}