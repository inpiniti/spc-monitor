import { useEffect, useMemo, useState } from 'react';

const API_BASE = import.meta.env.VITE_API_BASE || 'http://localhost:3000';

async function api(path, options = {}, token = '') {
  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(options.headers || {}),
    },
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.message || body.error || 'request failed');
  return body;
}

export default function App() {
  const [devices, setDevices] = useState([]);
  const [alarms, setAlarms] = useState([]);
  const [token, setToken] = useState('');
  const [me, setMe] = useState(null);
  const [email, setEmail] = useState('admin@spc.local');
  const [password, setPassword] = useState('demo1234');
  const [message, setMessage] = useState('');

  const summary = useMemo(() => {
    const total = devices.length;
    const online = devices.filter((d) => d.connected).length;
    return { total, online, offline: total - online };
  }, [devices]);

  async function login() {
    try {
      const res = await api('/api/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) });
      setToken(res.data.token);
      const meRes = await api('/api/me', {}, res.data.token);
      setMe(meRes.data);
      setMessage('로그인 성공');
    } catch (e) {
      setMessage(`로그인 실패: ${e.message}`);
    }
  }

  async function refresh() {
    try {
      if (!token || !me?.id) {
        setDevices([]);
        setAlarms([]);
        setMessage('로그인 후 할당된 장비를 조회할 수 있습니다.');
        return;
      }

      const devicePath = me.role === 'admin'
        ? '/api/devices'
        : `/api/devices?assignedAccountId=${me.id}`;
      const alarmPath = me.role === 'admin'
        ? '/api/alarms?acknowledged=false&limit=20'
        : `/api/alarms?acknowledged=false&limit=20&assignedAccountId=${me.id}`;

      const [d, a] = await Promise.all([
        api(devicePath, {}, token),
        api(alarmPath, {}, token),
      ]);
      setDevices(d.data || []);
      setAlarms(a.data || []);
      setMessage(`업데이트 완료 ${new Date().toLocaleTimeString('ko-KR')}`);
    } catch (e) {
      setMessage(`조회 실패: ${e.message}`);
    }
  }

  useEffect(() => {
    void refresh();
    const id = setInterval(() => void refresh(), 5000);
    return () => clearInterval(id);
  }, [token, me?.id]);

  async function sendControl(deviceId, operation) {
    try {
      await api(`/api/devices/${deviceId}/control`, {
        method: 'POST',
        body: JSON.stringify({ operation }),
      }, token);
      setMessage(`${deviceId} 제어 전송 완료`);
      await refresh();
    } catch (e) {
      setMessage(`제어 실패: ${e.message}`);
    }
  }

  async function ackAlarm(id) {
    try {
      await api(`/api/alarms/${id}/ack`, { method: 'POST' }, token);
      setMessage(`알람 ${id} 확인 처리`);
      await refresh();
    } catch (e) {
      setMessage(`알람 확인 실패: ${e.message}`);
    }
  }

  return (
    <div className="page">
      <header>
        <h1>SPC Monitor</h1>
        <p>{message || '장비 상태와 미확인 알람을 간단하게 모니터링합니다.'}</p>
        <p>{me ? `로그인 계정: ${me.name} (${me.email}) / role=${me.role}` : '로그인 필요'}</p>
        <p>{me?.role === 'admin' ? '관리자는 전체 장비를 볼 수 있습니다.' : '운영자는 본인에게 할당된 장비만 볼 수 있습니다.'}</p>
      </header>

      <section className="card login">
        <h2>운영자 로그인</h2>
        <div className="row">
          <input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="email" />
          <input value={password} onChange={(e) => setPassword(e.target.value)} type="password" placeholder="password" />
          <button onClick={login}>로그인</button>
          <button onClick={refresh}>새로고침</button>
        </div>
      </section>

      <section className="grid3">
        <div className="stat">전체 {summary.total}</div>
        <div className="stat">온라인 {summary.online}</div>
        <div className="stat">오프라인 {summary.offline}</div>
      </section>

      <section className="card">
        <h2>장비 상태</h2>
        <table>
          <thead>
            <tr>
              <th>장비</th>
              <th>이름</th>
              <th>상태</th>
              <th>현재압력</th>
              <th>제어</th>
            </tr>
          </thead>
          <tbody>
            {devices.map((d) => (
              <tr key={d.device_id}>
                <td>{d.device_id}</td>
                <td>{d.name || '-'}</td>
                <td>{d.connected ? 'online' : 'offline'}</td>
                <td>{d.last_pt_cur ?? '-'}</td>
                <td>
                  <button disabled={!token} onClick={() => sendControl(d.device_id, '1')}>운전</button>
                  <button disabled={!token} onClick={() => sendControl(d.device_id, '2')}>정지</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="card">
        <h2>미확인 알람</h2>
        <table>
          <thead>
            <tr>
              <th>ID</th>
              <th>장비</th>
              <th>코드</th>
              <th>수신시간</th>
              <th>처리</th>
            </tr>
          </thead>
          <tbody>
            {alarms.map((a) => (
              <tr key={a.id}>
                <td>{a.id}</td>
                <td>{a.device_id}</td>
                <td>{a.alarm_code}</td>
                <td>{new Date(a.received_at).toLocaleString('ko-KR')}</td>
                <td><button disabled={!token} onClick={() => ackAlarm(a.id)}>ACK</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}
