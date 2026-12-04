(() => {
  const form = document.getElementById('form');
  const err = document.getElementById('err');
  const btn = document.getElementById('submit');
  const enter = () => location.replace('/api/page' + location.hash);

  fetch('/api/me', { cache: 'no-store' }).then(r => { if (r.ok) enter(); }).catch(() => {});

  form.addEventListener('submit', async e => {
    e.preventDefault();
    err.textContent = '';
    btn.disabled = true;
    try {
      const res = await fetch('/api/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: form.username.value, password: form.password.value })
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) return enter();
      err.textContent = data.error || `登录失败（${res.status}）`;
      form.password.value = '';
      form.password.focus();
    } catch {
      err.textContent = '无法连接服务器，请检查网络';
    } finally {
      btn.disabled = false;
    }
  });
})();
