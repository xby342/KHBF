"use client";

import { useState, type FormEvent } from "react";
import { Icon } from "../../components/ui";

export default function LoginPage() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!username.trim() || !password) {
      setError("请输入账号和密码");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        cache: "no-store",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ username: username.trim(), password }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? `登录失败（${res.status}）`);
        setBusy(false);
        return;
      }
      window.location.replace("/");
    } catch {
      setError("网络连接失败，请稍后重试");
      setBusy(false);
    }
  };

  return (
    <div className="login-page">
      <div className="card login-card">
        <div className="login-brand">
          <span className="logo">
            <Icon name="doc" size={24} />
          </span>
          <h1>客户拜访记录</h1>
          <p className="muted">请输入账号密码登录系统</p>
        </div>

        <form className="form" onSubmit={(e) => void onSubmit(e)}>
          <label>
            <span>账号</span>
            <input
              name="username"
              autoComplete="username"
              autoFocus
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="请输入账号"
            />
          </label>
          <label>
            <span>密码</span>
            <input
              name="password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="请输入密码"
            />
          </label>

          {error && (
            <p className="export-hint error" role="alert">
              {error}
            </p>
          )}

          <button className="btn primary login-submit" type="submit" disabled={busy}>
            {busy ? "正在登录…" : "登录"}
          </button>
        </form>
      </div>
    </div>
  );
}
