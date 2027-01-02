// Data layer: connects to the QUMSAY:S backend API
const API_BASE = 'https://qumsay-backend-1.onrender.com/api';

function getToken() {
  return localStorage.getItem('qumsays-token');
}

function setToken(token) {
  if (token) localStorage.setItem('qumsays-token', token);
  else localStorage.removeItem('qumsays-token');
}

function getEmail() {
  return localStorage.getItem('qumsays-email');
}

function setEmail(email) {
  if (email) localStorage.setItem('qumsays-email', email);
  else localStorage.removeItem('qumsays-email');
}

function clearAuth() {
  localStorage.removeItem('qumsays-token');
  localStorage.removeItem('qumsays-email');
}

function authHeaders() {
  const token = getToken();
  return token ? { 'Authorization': `Bearer ${token}` } : {};
}

async function apiFetch(path, options = {}) {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: {
      'Content-Type': 'application/json',
      ...authHeaders(),
      ...options.headers
    },
    ...options
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Request failed');
  return data;
}

const DAY_COUNT = 7;

function starterWeek() {
  const t = (start, end, task, cat) => ({ start, end, task, cat });
  return Array.from({ length: DAY_COUNT }, (_, i) => i === 6 // 6 = Sunday
    ? [t('09:00', '10:30', 'Morning routine', 'routine'),
       t('11:00', '13:00', 'Deep focus block', 'work'),
       t('16:00', '18:00', 'Exercise & walk', 'health')]
    : [t('08:30', '09:30', 'Morning routine', 'routine'),
       t('09:30', '13:00', 'Core work session', 'work'),
       t('13:00', '14:30', 'Lunch & rest', 'life'),
       t('14:30', '17:30', 'Projects & meetings', 'work'),
       t('18:00', '19:30', 'Workout / Sport', 'health')]);
}

async function loadWeek() {
  try {
    const data = await apiFetch('/week');
    if (data.week) return data.week;
  } catch (error) {
    console.warn('Could not load week from backend:', error);
  }
  // Fallback to localStorage for backwards compatibility
  try {
    const saved = JSON.parse(localStorage.getItem('qumsays-v3'));
    if (saved) return saved;
    const old = JSON.parse(localStorage.getItem('qumsays-v2'));
    if (old && old.some(list => list.length)) return old;
  } catch (error) {
    console.warn('Could not read localStorage:', error);
  }
  return starterWeek();
}

async function saveWeek(week) {
  try {
    await apiFetch('/week', { method: 'PUT', body: JSON.stringify({ week }) });
  } catch (error) {
    console.warn('Could not save week to backend:', error);
    throw error;
  }
}

async function register(email, password) {
  const data = await apiFetch('/auth/register', {
    method: 'POST',
    body: JSON.stringify({ email, password })
  });
  setToken(data.token);
  setEmail(data.email);
  return data;
}

async function login(email, password) {
  const data = await apiFetch('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password })
  });
  setToken(data.token);
  setEmail(data.email);
  return data;
}

function logout() {
  clearAuth();
}

function isLoggedIn() {
  return !!getToken();
}