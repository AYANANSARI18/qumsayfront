// ===== Helpers =====
const FULL_DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const SHORT_DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const HOUR_H = 68; // pixels per hour (matches --hour-h in CSS)
const TICK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12l5 5 9-10"/></svg>';
const $ = id => document.getElementById(id);
const pad = n => String(n).padStart(2, '0');
const todayIndex = () => (new Date().getDay() + 6) % 7; // Monday = 0
const toMin = text => { const [h, m] = text.split(':').map(Number); return h * 60 + m; };
const toText = min => pad(Math.floor(min / 60)) + ':' + pad(min % 60);
const nowMin = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes() + d.getSeconds() / 60; };
const isDone = task => task.doneOn === new Date().toDateString();
const hms = s => `${pad(Math.floor(s / 3600))}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}`;
const dateOf = i => { const d = new Date(); d.setDate(d.getDate() - todayIndex() + i); return d; };

// Map older categories to new ones
function normalizeCat(cat) {
  if (['study', 'tuition'].includes(cat)) return 'work';
  if (['chores', 'personal'].includes(cat)) return 'life';
  return cat;
}

// Tasks saved before categories existed get one from their title
function catOf(task) {
  let cat = task.cat ? normalizeCat(task.cat) : '';
  if (cat) return cat;
  const name = task.task.toLowerCase();
  if (/tuition|teach|tutor|study|coding|work|job/.test(name)) return 'work';
  if (/chore|clean|cook|home|personal|relax|buy|shop/.test(name)) return 'life';
  if (/gym|exercise|dumbbell|cricket|run|walk|yoga|sport/.test(name)) return 'health';
  if (/morning|routine|fresh|breakfast|lunch|dinner|rest|sleep/.test(name)) return 'routine';
  return 'other';
}

function el(tag, cls = '', text = '') {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text) node.textContent = text;
  return node;
}

// ===== State =====
let week = [];
let day = todayIndex();
let view = 'week';
let editing = null;
let editingDay = 0;
let spanStart = 7 * 60;
let lastMinute = '';
const notified = new Set();
const store = {
  get: key => { try { return localStorage.getItem(key); } catch (e) { return null; } },
  set: (key, value) => { try { localStorage.setItem(key, value); } catch (e) {} }
};

// Drag state
let dragTask = null;
let dragSourceDay = null;
let dragSourceIndex = null;
let dragGhost = null;

// ===== Toast =====
function toast(text, actionLabel, action) {
  const box = el('div', 'toast');
  box.append(el('span', '', text));
  if (action) {
    const button = el('button', 'toast-action', actionLabel);
    button.type = 'button';
    button.onclick = () => { action(); box.remove(); };
    box.append(button);
  }
  $('toast-container').append(box);
  requestAnimationFrame(() => box.classList.add('show'));
  setTimeout(() => box.remove(), action ? 6000 : 3500);
}

async function persist() {
  try { await saveWeek(week); } catch (error) {
    if (error.message && error.message.includes('401')) {
      logout();
      toast('Session expired. Please sign in again.');
      showAuthDialog();
    } else {
      toast('Could not save. Please try again.');
    }
  }
  renderAll();
}

// ===== Auth =====
function updateAuthUI() {
  const loggedIn = isLoggedIn();
  $('user-menu').style.display = loggedIn ? 'flex' : 'none';
  $('auth-open-btn').style.display = loggedIn ? 'none' : 'inline-flex';
  $('add-task-btn').style.display = loggedIn ? 'inline-flex' : 'none';
  $('week-grid').style.display = loggedIn ? 'block' : 'none';
  $('empty-state').style.display = loggedIn ? 'none' : 'none';
  $('hero-panel').style.display = loggedIn ? 'grid' : 'none';
  $('timetable-section').style.display = loggedIn ? 'flex' : 'none';
  $('legend').style.display = loggedIn ? 'flex' : 'none';
  if (loggedIn) {
    const email = getEmail();
    $('user-email').textContent = email;
    $('user-avatar').textContent = email ? email[0].toUpperCase() : '?';
  }
}

function showAuthDialog(mode = 'login') {
  const form = $('auth-form');
  const title = $('auth-title');
  const submitBtn = $('auth-submit-btn');
  const switchText = $('auth-switch');
  const switchBtn = $('auth-switch-btn');
  const errorBox = $('auth-error');

  errorBox.style.display = 'none';
  form.reset();

  if (mode === 'login') {
    title.textContent = 'Sign in to QUMSAY:S';
    submitBtn.textContent = 'Sign in';
    switchText.innerHTML = '<span>Don\'t have an account?</span> <button id="auth-switch-btn" type="button">Sign up</button>';
  } else {
    title.textContent = 'Create your account';
    submitBtn.textContent = 'Sign up';
    switchText.innerHTML = '<span>Already have an account?</span> <button id="auth-switch-btn" type="button">Sign in</button>';
  }

  $('auth-dialog').showModal();
  $('auth-email-input').focus();
}

function hideAuthDialog() {
  $('auth-dialog').close();
}

async function handleAuthSubmit(event) {
  event.preventDefault();
  const email = $('auth-email-input').value.trim().toLowerCase();
  const password = $('auth-password-input').value;
  const submitBtn = $('auth-submit-btn');
  const isSignup = submitBtn.textContent === 'Sign up';
  const errorBox = $('auth-error');

  errorBox.style.display = 'none';
  submitBtn.disabled = true;
  submitBtn.textContent = isSignup ? 'Creating...' : 'Signing in...';

  try {
    if (isSignup) {
      await register(email, password);
      toast('Account created! Welcome to QUMSAY:S');
    } else {
      await login(email, password);
      toast('Signed in!');
    }
    hideAuthDialog();
    updateAuthUI();
    loadAndRender();
  } catch (error) {
    errorBox.textContent = error.message || 'Something went wrong';
    errorBox.style.display = 'block';
  } finally {
    submitBtn.disabled = false;
    submitBtn.textContent = isSignup ? 'Sign up' : 'Sign in';
  }
}

function logout() {
  clearAuth();
  week = starterWeek();
  updateAuthUI();
  renderAll();
  showAuthDialog('login');
}

// ===== Theme and view =====
function setTheme(name) {
  document.documentElement.dataset.theme = name;
  document.querySelectorAll('.theme-opt').forEach(b => {
    const on = b.dataset.themeVal === name;
    b.classList.toggle('active', on);
    b.setAttribute('aria-pressed', on);
  });
  store.set('qumsays-theme', name);
}

function setView(name) {
  view = name;
  $('view-week-btn').classList.toggle('active', name === 'week');
  $('view-day-btn').classList.toggle('active', name === 'day');
  $('day-nav').style.display = name === 'day' ? 'flex' : 'none';
  $('mobile-week-view').style.display = name === 'week' && innerWidth < 720 ? 'flex' : 'none';
  store.set('qumsays-view', name);
  renderAll();
}

// ===== The weekly grid =====
function statusOf(task, dayIndex, next) {
  if (dayIndex !== todayIndex()) return 'status-scheduled';
  const t = nowMin();
  if (isDone(task)) return 'status-done';
  if (t >= toMin(task.end)) return 'status-missed';
  if (t >= toMin(task.start)) return 'status-live';
  return task === next ? 'status-next' : 'status-scheduled';
}

function computeSpan(days) {
  const all = days.flatMap(i => week[i]);
  if (!all.length) { spanStart = 7 * 60; return 19 * 60; }
  let start = Math.floor((Math.min(...all.map(t => toMin(t.start))) - 60) / 60) * 60;
  let end = Math.ceil((Math.max(...all.map(t => toMin(t.end))) + 60) / 60) * 60;
  start = Math.max(0, start); end = Math.min(1440, end);
  if (end - start < 600) { end = Math.min(1440, start + 600); start = Math.max(0, end - 600); }
  spanStart = start;
  return end;
}

function buildBlock(task, dayIndex, next) {
  const block = el('article', `task-block cat-${catOf(task)} ${statusOf(task, dayIndex, next)}`);
  block.style.top = (toMin(task.start) - spanStart) * HOUR_H / 60 + 'px';
  block.style.height = Math.max(36, (toMin(task.end) - toMin(task.start)) * HOUR_H / 60) + 'px';
  block.tabIndex = 0;
  block.setAttribute('role', 'button');
  block.setAttribute('aria-label', `${task.task}, ${task.start} to ${task.end}. Press Enter to edit, Space to toggle done.`);
  block.draggable = true;
  block.dataset.taskIndex = week[dayIndex].indexOf(task);
  block.dataset.day = dayIndex;

  const check = el('button', 'task-check');
  check.type = 'button';
  check.setAttribute('role', 'checkbox');
  check.setAttribute('aria-checked', isDone(task));
  check.setAttribute('aria-label', 'Done: ' + task.task);
  check.innerHTML = TICK;
  if (dayIndex === todayIndex()) {
    check.onclick = event => { event.stopPropagation(); task.doneOn = isDone(task) ? '' : new Date().toDateString(); persist(); };
  } else { check.disabled = true; check.title = 'You can tick a task on its own day'; check.onclick = e => e.stopPropagation(); }

  const info = el('div', 'task-info');
  info.append(el('span', 'task-title', task.task), el('span', 'task-time', `${task.start} – ${task.end}`));

  if (task.recurring) {
    const badge = el('span', 'recurring-badge', task.recurring === 'daily' ? 'Daily' : task.recurring === 'weekdays' ? 'Mon–Fri' : 'Weekly');
    info.append(badge);
  }

  const cal = el('button', 'task-cal');
  cal.type = 'button';
  cal.title = 'Add to Google Calendar';
  cal.innerHTML = '&#128197;';
  cal.onclick = event => { event.stopPropagation(); openGoogleCalendarEvent(task, dayIndex); };
  block.append(check, info, cal);

  // Resize handle
  const resizeHandle = el('div', 'task-resize-handle');
  resizeHandle.onmousedown = startResize;
  resizeHandle.ontouchstart = startResize;
  block.append(resizeHandle);

  // Drag events
  block.ondragstart = handleDragStart;
  block.ondragend = handleDragEnd;
  block.ondragover = handleDragOver;
  block.ondragleave = handleDragLeave;
  block.ondrop = handleDrop;

  block.onclick = () => openDialog(task, dayIndex);
  block.onkeydown = event => {
    if (event.key === 'Enter') openDialog(task, dayIndex);
    if (event.key === ' ') { event.preventDefault(); check.click(); }
    if (event.key === 'Delete' || event.key === 'Backspace') {
      if (confirm('Delete this task?')) {
        week[dayIndex].splice(week[dayIndex].indexOf(task), 1);
        persist();
        toast('Task deleted');
      }
    }
  };
  return block;
}

function renderGrid() {
  const days = view === 'week' ? [0, 1, 2, 3, 4, 5, 6] : [day];
  const spanEnd = computeSpan(days);
  const hours = (spanEnd - spanStart) / 60;
  const grid = $('week-grid');
  grid.style.setProperty('--cols', days.length);
  grid.style.setProperty('--hour-h', HOUR_H + 'px');

  const head = el('div', 'grid-head');
  head.append(el('div', 'gh-corner'));
  days.forEach(i => {
    const cell = el('div', 'gh-day' + (i === todayIndex() ? ' is-today' : ''));
    cell.append(el('span', 'gh-name', SHORT_DAYS[i]), el('span', 'gh-num', String(dateOf(i).getDate())));
    head.append(cell);
  });

  const body = el('div', 'grid-body');
  const times = el('div', 'gb-times');
  for (let m = spanStart; m < spanEnd; m += 60) times.append(el('div', 'hour-label', toText(m)));
  body.append(times);

  days.forEach(i => {
    const column = el('div', 'gb-col' + (i === todayIndex() ? ' is-today' : ''));
    column.style.height = hours * HOUR_H + 'px';
    column.dataset.day = i;
    const next = i === todayIndex() ? week[i].find(t => !isDone(t) && toMin(t.start) > nowMin()) : null;
    week[i].forEach(task => column.append(buildBlock(task, i, next)));
    if (i === todayIndex()) {
      const line = el('div', 'now-indicator-line');
      line.id = 'now-line';
      line.append(el('span', 'now-badge', 'NOW'));
      column.append(line);
    }
    // Drop zone events
    column.ondragover = handleColumnDragOver;
    column.ondragleave = handleColumnDragLeave;
    column.ondrop = handleColumnDrop;

    // Click empty slot to add
    column.onclick = event => {
      if (event.target !== column) return;
      const y = event.clientY - column.getBoundingClientRect().top;
      const minutes = Math.min(1410, spanStart + Math.floor(y / HOUR_H * 2) * 30);
      openDialog(null, i, toText(minutes), toText(Math.min(1439, minutes + 60)));
    };
    body.append(column);
  });
  grid.replaceChildren(head, body);

  const empty = week.every(list => !list.length);
  $('empty-state').style.display = empty ? 'flex' : 'none';
  grid.style.display = empty ? 'none' : 'block';
  updateNowLine();
}

// Mobile week view (horizontal cards)
function renderMobileWeek() {
  if (innerWidth >= 720 || view !== 'week') {
    $('mobile-week-view').style.display = 'none';
    return;
  }
  $('mobile-week-view').style.display = 'flex';
  const container = $('mobile-week-view');
  container.innerHTML = '';
  for (let i = 0; i < 7; i++) {
    const card = el('div', 'mobile-day-card');
    const isToday = i === todayIndex();
    card.innerHTML = `
      <div class="mobile-day-header ${isToday ? 'is-today' : ''}">
        <div>
          <div class="mobile-day-name ${isToday ? 'is-today' : ''}">${FULL_DAYS[i]}</div>
          <div class="mobile-day-date ${isToday ? 'is-today' : ''}">${dateOf(i).getDate()} ${dateOf(i).toLocaleDateString('en-GB', { month: 'short' })}</div>
        </div>
      </div>
      <div class="mobile-day-tasks" data-day="${i}"></div>
    `;
    const tasksContainer = card.querySelector('.mobile-day-tasks');
    if (week[i].length === 0) {
      tasksContainer.innerHTML = '<p style="color:var(--text-muted);text-align:center;padding:1rem">No tasks</p>';
    } else {
      week[i].forEach((task, taskIndex) => {
        const taskEl = el('div', `mobile-task cat-${catOf(task)}`);
        taskEl.innerHTML = `
          <span class="mobile-task-time">${task.start} – ${task.end}</span>
          <div class="mobile-task-info">
            <div class="mobile-task-title">${task.task}</div>
            <div class="mobile-task-cat">${catOf(task)}${task.recurring ? ' • ' + (task.recurring === 'daily' ? 'Daily' : task.recurring === 'weekdays' ? 'Mon–Fri' : 'Weekly') : ''}</div>
          </div>
          <div class="mobile-task-actions">
            <button type="button" aria-label="Edit" title="Edit">✎</button>
            <button type="button" aria-label="Google Calendar" title="Google Calendar">📅</button>
            <button type="button" aria-label="Delete" title="Delete" class="danger">🗑</button>
          </div>
        `;
        const [editBtn, calBtn, delBtn] = taskEl.querySelectorAll('button');
        editBtn.onclick = () => openDialog(task, i);
        calBtn.onclick = () => openGoogleCalendarEvent(task, i);
        delBtn.onclick = () => {
          if (confirm('Delete this task?')) {
            week[i].splice(taskIndex, 1);
            persist();
          }
        };
        tasksContainer.append(taskEl);
      });
    }
    container.append(card);
  }
}

function updateNowLine() {
  const line = $('now-line');
  if (!line) return;
  const t = nowMin();
  const total = document.querySelectorAll('.hour-label').length * 60;
  const inside = t >= spanStart && t <= spanStart + total;
  line.style.display = inside ? 'block' : 'none';
  if (inside) line.style.top = (t - spanStart) * HOUR_H / 60 + 'px';
}

function renderToolbar() {
  const mon = dateOf(0), sun = dateOf(6);
  const fmt = (d, withYear) => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', ...(withYear ? { year: 'numeric' } : {}) });
  $('week-label').textContent = `${fmt(mon)} – ${fmt(sun, true)}`;
  $('day-label').textContent = FULL_DAYS[day] + (day === todayIndex() ? ' · Today' : '');
}

// ===== Today strip (railway signature) =====
function updateHero() {
  const list = week[todayIndex()];
  const t = nowMin();
  const live = list.find(x => !isDone(x) && toMin(x.start) <= t && t < toMin(x.end));
  const next = list.find(x => !isDone(x) && toMin(x.start) > t);
  let headline, label = 'TODAY', countdown = '--:--:--';
  if (live) { headline = 'In progress: ' + live.task; label = 'ENDS IN'; countdown = hms(Math.round((toMin(live.end) - t) * 60)); }
  else if (next) { headline = 'Up next: ' + next.task; label = 'STARTS IN'; countdown = hms(Math.round((toMin(next.start) - t) * 60)); }
  else if (!list.length) headline = 'Nothing planned today';
  else headline = list.every(isDone) ? 'All done for today' : 'No more tasks today';
  $('hero-headline').textContent = headline;
  $('timer-label').textContent = label;
  $('hero-countdown').textContent = countdown;
  const missed = list.some(x => !isDone(x) && toMin(x.end) < t);
  $('hero-panel').classList.toggle('is-stalled', missed && !live);
  $('hero-status-pill').textContent = live ? '● LIVE (ON TRACK)' : (missed ? '⚠ DELAYED' : '● TODAY\'S LINE');
  $('hero-panel').classList.toggle('is-running', !!live);

  const done = list.filter(isDone).length;
  const percent = list.length ? Math.round(done / list.length * 100) : 0;
  const hours = list.reduce((sum, x) => sum + toMin(x.end) - toMin(x.start), 0) / 60;
  $('hero-progress-fill').style.width = percent + '%';
  $('hero-progress-aria').setAttribute('aria-valuenow', percent);
  $('hero-stats-text').textContent = `${done}/${list.length} done · ${Math.round(hours * 10) / 10} hrs`;

  if (!list.length) { $('train-vehicle').style.left = '0%'; return; }
  const first = Math.min(...list.map(x => toMin(x.start))), last = Math.max(...list.map(x => toMin(x.end)));
  $('train-vehicle').style.left = Math.min(100, Math.max(0, (t - first) / (last - first) * 100)) + '%';
  $('station-dots-container').querySelectorAll('.station-dot').forEach((dot, i) => {
    dot.classList.toggle('passed', t >= toMin(list[i].start));
    dot.classList.toggle('current', i === list.findIndex(x => !isDone(x) && toMin(x.start) > t) - 1);
  });
}

function renderStations() {
  const list = week[todayIndex()];
  const first = list.length ? Math.min(...list.map(x => toMin(x.start))) : 0;
  const last = list.length ? Math.max(...list.map(x => toMin(x.end))) : 1;
  $('station-dots-container').replaceChildren(...list.map((task, i) => {
    const dot = el('span', 'station-dot');
    dot.dataset.day = SHORT_DAYS[i];
    dot.style.left = (toMin(task.start) - first) / (last - first) * 100 + '%';
    return dot;
  }));
}

function renderAll() {
  renderToolbar();
  renderGrid();
  renderStations();
  updateHero();
  renderMobileWeek();
}

// ===== Add, edit, delete =====
function showError(text) { const box = $('dialog-error'); box.textContent = text; box.style.display = 'block'; }

function openDialog(task = null, dayIndex = day, start = '', end = '') {
  editing = task;
  editingDay = dayIndex;
  $('dialog-title').textContent = task ? 'Edit task' : 'Add task';
  $('dialog-save-btn').textContent = task ? 'Save changes' : 'Save task';
  $('dialog-delete-btn').style.display = task ? 'inline-flex' : 'none';
  $('task-name-input').value = task ? task.task : '';
  $('task-day-input').value = String(dayIndex);
  $('task-cat-input').value = task ? catOf(task) : 'work';
  $('task-start-input').value = task ? task.start : start;
  $('task-end-input').value = task ? task.end : end;
  $('task-recurring').value = task?.recurring || '';
  $('dialog-error').style.display = 'none';
  $('char-count').textContent = $('task-name-input').value.length + ' / 60';
  $('task-dialog').showModal();
  $('task-name-input').focus();
}

$('task-form').onsubmit = event => {
  event.preventDefault();
  const data = {
    task: $('task-name-input').value.trim(),
    cat: $('task-cat-input').value,
    start: $('task-start-input').value,
    end: $('task-end-input').value,
    recurring: $('task-recurring').value || undefined
  };
  const target = Number($('task-day-input').value);
  if (!data.task) return showError('Please enter a task name.');
  if (!data.start || !data.end) return showError('Please set a start and an end time.');
  if (toMin(data.end) <= toMin(data.start)) return showError('The end time must be after the start time.');
  const wasEditing = !!editing;
  if (editing) {
    Object.assign(editing, data);
    if (target !== editingDay) { week[editingDay].splice(week[editingDay].indexOf(editing), 1); week[target].push(editing); }
  } else week[target].push({ ...data, doneOn: '' });
  week[target].sort((a, b) => a.start.localeCompare(b.start));
  $('task-dialog').close();
  persist();
  toast(wasEditing ? 'Task updated' : 'Task added');
};

$('dialog-delete-btn').onclick = () => {
  if (!editing) return;
  const task = editing, from = editingDay, index = week[from].indexOf(task);
  week[from].splice(index, 1);
  $('task-dialog').close();
  persist();
  toast('Task deleted', 'Undo', () => { week[from].splice(index, 0, task); persist(); });
};

$('add-task-btn').onclick = () => openDialog(null, view === 'day' ? day : todayIndex());
$('dialog-cancel-btn').onclick = $('dialog-close-btn').onclick = () => $('task-dialog').close();
$('task-name-input').oninput = () => { $('char-count').textContent = $('task-name-input').value.length + ' / 60'; };
$('load-sample-btn').onclick = () => { week = starterWeek(); persist(); };
$('view-week-btn').onclick = () => setView('week');
$('view-day-btn').onclick = () => setView('day');
$('day-prev').onclick = () => { day = (day + 6) % 7; renderAll(); };
$('day-next').onclick = () => { day = (day + 1) % 7; renderAll(); };
$('print-btn').onclick = () => window.print();
document.querySelectorAll('.theme-opt').forEach(b => { b.onclick = () => setTheme(b.dataset.themeVal); });

// ===== Auth UI handlers =====
$('auth-form').onsubmit = handleAuthSubmit;

$('auth-switch').onclick = event => {
  if (event.target.id === 'auth-switch-btn') {
    const isLogin = $('auth-submit-btn').textContent === 'Sign in';
    showAuthDialog(isLogin ? 'signup' : 'login');
  }
};

$('auth-cancel-btn').onclick = $('auth-close-btn').onclick = () => hideAuthDialog();

$('user-avatar').onclick = () => {
  $('user-dropdown').classList.toggle('show');
  $('user-avatar').setAttribute('aria-expanded', $('user-dropdown').classList.contains('show'));
};

document.addEventListener('click', event => {
  if (!event.target.closest('#user-menu')) {
    $('user-dropdown').classList.remove('show');
    $('user-avatar').setAttribute('aria-expanded', 'false');
  }
});

$('logout-btn').onclick = () => {
  logout();
  $('user-dropdown').classList.remove('show');
};

// ===== Notifications =====
function syncNotifButton() {
  $('notif-btn').classList.toggle('enabled', 'Notification' in window && Notification.permission === 'granted');
}

$('notif-btn').onclick = async () => {
  if (!('Notification' in window)) return toast('Notifications are not supported here. Alerts show on the page.');
  const answer = await Notification.requestPermission();
  syncNotifButton();
  toast(answer === 'granted' ? 'Alerts are on' : 'Permission was not granted');
};

let audioCtx = null;
function beep() {
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    const now = audioCtx.currentTime;
    [880, 1100].forEach((freq, i) => {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, now + i * 0.18);
      gain.gain.exponentialRampToValueAtTime(0.15, now + i * 0.18 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.18 + 0.16);
      osc.connect(gain).connect(audioCtx.destination);
      osc.start(now + i * 0.18);
      osc.stop(now + i * 0.18 + 0.2);
    });
  } catch (error) { /* sound is optional */ }
}

function checkStartAlerts() {
  const t = nowMin();
  const today = new Date().toDateString();
  for (const task of week[todayIndex()]) {
    const key = today + '|' + task.start + '|' + task.task;
    const start = toMin(task.start);
    if (isDone(task) || notified.has(key)) continue;
    if (t < start || t > start + 5) continue;
    notified.add(key);
    toast('Start now: ' + task.task);
    try {
      if ('Notification' in window && Notification.permission === 'granted') {
        new Notification('QUMSAY:S — it\'s time', { body: task.task + ' (' + task.start + ' – ' + task.end + ')', tag: key });
      }
    } catch (error) { console.warn('Notifications are not supported', error); }
    beep();
  }
}

document.addEventListener('visibilitychange', () => {
  if (!document.hidden && isLoggedIn()) checkStartAlerts();
});

// ===== Drag & Drop =====
function handleDragStart(event) {
  dragTask = event.target;
  dragSourceDay = Number(dragTask.dataset.day);
  dragSourceIndex = Number(dragTask.dataset.taskIndex);
  dragTask.classList.add('dragging');
  event.dataTransfer.effectAllowed = 'move';
  event.dataTransfer.setData('text/plain', ''); // Required for Firefox

  // Create ghost image
  dragGhost = dragTask.cloneNode(true);
  dragGhost.classList.add('drag-preview');
  dragGhost.style.width = dragTask.offsetWidth + 'px';
  document.body.append(dragGhost);
  event.dataTransfer.setDragImage(dragGhost, 40, 20);
}

function handleDragEnd(event) {
  dragTask?.classList.remove('dragging');
  dragGhost?.remove();
  dragGhost = null;
  dragTask = null;
  dragSourceDay = null;
  dragSourceIndex = null;
  document.querySelectorAll('.gb-col').forEach(c => c.classList.remove('drag-over'));
  document.querySelectorAll('.drag-placeholder').forEach(p => p.remove());
}

function handleDragOver(event) {
  event.preventDefault();
  event.dataTransfer.dropEffect = 'move';
}

function handleDragLeave(event) {
  // Only remove placeholder if leaving the block entirely
  if (!event.currentTarget.contains(event.relatedTarget)) {
    const placeholder = event.currentTarget.querySelector('.drag-placeholder');
    if (placeholder) placeholder.remove();
  }
}

function handleDrop(event) {
  event.preventDefault();
  const targetBlock = event.currentTarget;
  const targetDay = Number(targetBlock.dataset.day);
  const targetIndex = Number(targetBlock.dataset.taskIndex);

  if (dragSourceDay !== targetDay || dragSourceIndex !== targetIndex) {
    const [task] = week[dragSourceDay].splice(dragSourceIndex, 1);
    week[targetDay].splice(targetIndex, 0, task);
    persist();
    toast('Task moved');
  }
  const placeholder = targetBlock.querySelector('.drag-placeholder');
  if (placeholder) placeholder.remove();
}

function handleColumnDragOver(event) {
  event.preventDefault();
  event.dataTransfer.dropEffect = 'move';
  event.currentTarget.classList.add('drag-over');
}

function handleColumnDragLeave(event) {
  if (!event.currentTarget.contains(event.relatedTarget)) {
    event.currentTarget.classList.remove('drag-over');
  }
}

function handleColumnDrop(event) {
  event.preventDefault();
  const column = event.currentTarget;
  column.classList.remove('drag-over');
  const targetDay = Number(column.dataset.day);
  const y = event.clientY - column.getBoundingClientRect().top;
  const minutes = Math.min(1410, spanStart + Math.floor(y / HOUR_H * 2) * 30);
  const newStart = toText(minutes);
  const duration = toMin(dragTask.querySelector('.task-time').textContent.split('–')[1].trim()) - toMin(dragTask.querySelector('.task-time').textContent.split('–')[0].trim());
  const newEnd = toText(Math.min(1439, toMin(newStart) + duration));

  const [task] = week[dragSourceDay].splice(dragSourceIndex, 1);
  task.start = newStart;
  task.end = newEnd;
  week[targetDay].push(task);
  week[targetDay].sort((a, b) => a.start.localeCompare(b.start));
  persist();
  toast('Task moved');
}

// Resize handler
let resizeTask = null;
let resizeStartY = 0;
let resizeStartHeight = 0;
let resizeStartTop = 0;

function startResize(event) {
  event.stopPropagation();
  event.preventDefault();
  resizeTask = event.target.closest('.task-block');
  resizeStartY = event.clientY || (event.touches?.[0]?.clientY || 0);
  resizeStartHeight = resizeTask.offsetHeight;
  resizeStartTop = resizeTask.offsetTop;
  document.addEventListener('mousemove', doResize);
  document.addEventListener('mouseup', endResize);
  document.addEventListener('touchmove', doResize, { passive: false });
  document.addEventListener('touchend', endResize);
  document.body.style.cursor = 'ns-resize';
  document.body.style.userSelect = 'none';
}

function doResize(event) {
  if (!resizeTask) return;
  event.preventDefault();
  const clientY = event.clientY || event.touches?.[0]?.clientY;
  const delta = clientY - resizeStartY;
  const newHeight = Math.max(36, resizeStartHeight + delta);
  const newTop = resizeStartTop;
  const newEndMin = spanStart + (newTop + newHeight) / HOUR_H * 60;
  const startMin = spanStart + newTop / HOUR_H * 60;
  if (newEndMin - startMin < 15) return; // Minimum 15 minutes
  resizeTask.style.height = newHeight + 'px';
}

function endResize(event) {
  if (!resizeTask) return;
  document.removeEventListener('mousemove', doResize);
  document.removeEventListener('mouseup', endResize);
  document.removeEventListener('touchmove', doResize);
  document.removeEventListener('touchend', endResize);
  document.body.style.cursor = '';
  document.body.style.userSelect = '';

  const dayIndex = Number(resizeTask.dataset.day);
  const taskIndex = Number(resizeTask.dataset.taskIndex);
  const task = week[dayIndex][taskIndex];
  const newHeight = resizeTask.offsetHeight;
  const newTop = resizeTask.offsetTop;
  const startMin = Math.round(spanStart + newTop / HOUR_H * 60);
  const endMin = Math.round(spanStart + (newTop + newHeight) / HOUR_H * 60);
  task.start = toText(Math.max(0, Math.min(1425, startMin)));
  task.end = toText(Math.max(15, Math.min(1440, endMin)));
  if (toMin(task.end) <= toMin(task.start)) task.end = toText(toMin(task.start) + 15);
  week[dayIndex].sort((a, b) => a.start.localeCompare(b.start));
  persist();
  toast('Task resized');
  resizeTask = null;
}

// ===== Start =====
function tick() {
  $('live-clock').textContent = new Date().toTimeString().slice(0, 8);
  const minute = new Date().toTimeString().slice(0, 5);
  if (minute !== lastMinute) { lastMinute = minute; renderGrid(); checkMissedTasks(); }
  updateHero();
  updateNowLine();
  checkStartAlerts();
}

async function loadAndRender() {
  try {
    week = await loadWeek();
  } catch (error) {
    console.warn('Could not load week:', error);
    week = starterWeek();
  }
  renderAll();
  tick();
  setInterval(tick, 1000);
}

// ===== New Features =====

// 1. Copy Day
$('copy-day-btn').onclick = () => {
  const sourceDay = view === 'day' ? day : todayIndex();
  const tasks = week[sourceDay].map(({ start, end, task, cat, recurring }) => ({ start, end, task, cat, recurring, doneOn: '' }));
  if (!tasks.length) return toast('No tasks to copy from ' + FULL_DAYS[sourceDay]);
  for (let i = 0; i < 7; i++) {
    if (i !== sourceDay) week[i] = tasks.map(t => ({ ...t }));
  }
  persist();
  toast(`Copied ${FULL_DAYS[sourceDay]}'s tasks to all days`);
};

// 2. Export to .ics
const digitizeTime = (timeString, dateObj) => {
  const [hours, minutes] = timeString.split(':').map(Number);
  const d = new Date(dateObj);
  d.setHours(hours, minutes, 0, 0);
  return d;
};

const formatICSDate = (date) => date.toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';

$('export-btn').onclick = () => {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//QUMSAYS//Smart Timetable//EN',
    'CALSCALE:GREGORIAN'
  ];

  const now = new Date();
  const monday = new Date(now);
  monday.setDate(now.getDate() - todayIndex());
  monday.setHours(0, 0, 0, 0);

  week.forEach((dayTasks, dayIndex) => {
    const currentDate = new Date(monday);
    currentDate.setDate(monday.getDate() + dayIndex);

    dayTasks.forEach(task => {
      const dtStart = digitizeTime(task.start, currentDate);
      const dtEnd = digitizeTime(task.end, currentDate);
      const uid = `qumsays-${dayIndex}-${task.start}-${task.task.replace(/\s+/g, '')}@app`;

      lines.push('BEGIN:VEVENT');
      lines.push(`UID:${uid}`);
      lines.push(`DTSTAMP:${formatICSDate(new Date())}`);
      lines.push(`DTSTART:${formatICSDate(dtStart)}`);
      lines.push(`DTEND:${formatICSDate(dtEnd)}`);
      lines.push(`SUMMARY:${task.task}`);
      if (task.recurring) {
        const freq = task.recurring === 'daily' ? 'DAILY' : task.recurring === 'weekdays' ? 'WEEKLY' : 'WEEKLY';
        const byday = task.recurring === 'weekdays' ? 'MO,TU,WE,TH,FR' : '';
        lines.push(`RRULE:FREQ=${freq}${byday ? ';BYDAY=' + byday : ''}`);
      }
      lines.push('END:VEVENT');
    });
  });

  lines.push('END:VCALENDAR');
  const icsData = lines.join('\r\n');
  const blob = new Blob([icsData], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'qumsays-timetable.ics';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  toast('Exported to calendar file (.ics)');
};

// 3. Weekly Stats
$('stats-btn').onclick = () => {
  const totalMinsByCat = { work: 0, life: 0, routine: 0, health: 0, other: 0 };
  let totalTasks = 0, doneTasks = 0, totalMinutes = 0;

  week.forEach(dayTasks => {
    dayTasks.forEach(task => {
      const mins = toMin(task.end) - toMin(task.start);
      const cat = catOf(task);
      totalMinsByCat[cat] = (totalMinsByCat[cat] || 0) + mins;
      totalMinutes += mins;
      totalTasks++;
      if (isDone(task)) doneTasks++;
    });
  });

  const body = $('stats-body');
  body.innerHTML = '';

  const summary = document.createElement('div');
  summary.style.textAlign = 'center';
  summary.style.paddingBottom = '1rem';
  summary.innerHTML = `<div style="font-size:2rem;font-weight:800;color:var(--brand)">${doneTasks} / ${totalTasks}</div><div style="color:var(--muted)">Tasks completed this week</div>`;
  body.appendChild(summary);

  Object.entries(totalMinsByCat).forEach(([cat, mins]) => {
    if (mins === 0) return;
    const hours = (mins / 60).toFixed(1);
    const pct = totalMinutes ? Math.round((mins / totalMinutes) * 100) : 0;

    const row = document.createElement('div');
    row.innerHTML = `
      <div style="display:flex;justify-content:space-between;margin-bottom:4px;font-size:0.9rem">
        <span style="font-weight:700;text-transform:capitalize">${cat}</span>
        <span style="color:var(--muted)">${hours}h (${pct}%)</span>
      </div>
      <div style="height:10px;background:var(--line);border-radius:99px;overflow:hidden">
        <div style="height:100%;width:${pct}%;background:var(--cat-${cat});border-radius:99px"></div>
      </div>
    `;
    body.appendChild(row);
  });

  // Smart Insights
  const insights = [];
  const completion = totalTasks ? Math.round(doneTasks / totalTasks * 100) : 0;
  if (totalTasks === 0) {
    insights.push('Add a few tasks to get personalised insights.');
  } else {
    if (completion >= 80) insights.push(`Excellent! You've completed ${completion}% of tasks this week. Keep the train on track.`);
    else if (completion >= 50) insights.push(`You're halfway there — ${completion}% done. Try finishing the remaining tasks today.`);
    else insights.push(`Only ${completion}% complete this week. Consider moving tasks to tomorrow's gaps or reducing scope.`);

    const mostMissedCat = Object.entries(totalMinsByCat)
      .filter(([, mins]) => mins > 0)
      .sort((a, b) => b[1] - a[1])[0];
    if (mostMissedCat) {
      insights.push(`Most of your time goes to "${mostMissedCat[0]}" (${(mostMissedCat[1] / 60).toFixed(1)}h). Is that your priority?`);
    }
    // Time of day suggestion
    const morning = week.flatMap(d => d).filter(t => toMin(t.start) < 12 * 60).length;
    const evening = week.flatMap(d => d).filter(t => toMin(t.start) >= 17 * 60).length;
    if (evening > morning * 1.5 && evening > 2) {
      insights.push(`Most tasks are in the evening. Try moving 1-2 to the morning for better focus.`);
    }
    // Long tasks
    const longest = week.flatMap(d => d).reduce((m, t) => Math.max(m, toMin(t.end) - toMin(t.start)), 0);
    if (longest > 180) insights.push(`There's a ${(longest / 60).toFixed(1)}h block. Break it into 90-min chunks for better flow.`);
  }

  const insightBox = document.createElement('div');
  insightBox.style.cssText = 'margin-top:1rem;padding:1rem;background:var(--brand-light);border-radius:var(--radius-sm);font-size:.9rem;line-height:1.6;';
  insightBox.innerHTML = '<div style="font-weight:700;color:var(--brand);margin-bottom:.5rem">💡 Smart Insights</div>' +
    insights.map(i => `<div style="margin-bottom:.4rem">• ${i}</div>`).join('');
  body.appendChild(insightBox);

  $('stats-dialog').showModal();
};

$('stats-close-btn').onclick = $('stats-ok-btn').onclick = () => $('stats-dialog').close();

// 4. Add to Google Calendar — no setup needed
function toGCalDate(dayIndex, hmStr) {
  const d = dateOf(dayIndex);
  const [h, m] = hmStr.split(':').map(Number);
  d.setHours(h, m, 0, 0);
  const p = n => String(n).padStart(2, '0');
  return d.getUTCFullYear() + p(d.getUTCMonth() + 1) + p(d.getUTCDate())
    + 'T' + p(d.getUTCHours()) + p(d.getUTCMinutes()) + '00Z';
}

function googleCalendarUrl(task, dayIndex) {
  const dates = toGCalDate(dayIndex, task.start) + '/' + toGCalDate(dayIndex, task.end);
  return 'https://calendar.google.com/calendar/render?action=TEMPLATE'
    + '&text=' + encodeURIComponent(task.task)
    + '&dates=' + dates
    + '&details=' + encodeURIComponent('QUMSAY:S timetable — ' + task.start + ' to ' + task.end);
}

function openGoogleCalendarEvent(task, dayIndex) {
  if (!task || !task.start || !task.end) return;
  window.open(googleCalendarUrl(task, dayIndex), '_blank');
  toast('Opening Google Calendar...');
}

$('google-sync-btn').onclick = () => {
  const count = week.reduce((n, tasks) => n + tasks.length, 0);
  if (!count) return toast('No tasks to sync');
  if (!confirm('Open ' + count + ' tasks in Google Calendar? (Allow popups for this site)')) return;
  week.forEach((tasks, dayIndex) => {
    tasks.forEach(task => window.open(googleCalendarUrl(task, dayIndex), '_blank'));
  });
  toast('Opened ' + count + ' calendar events');
};

// 5. Task Templates
const TEMPLATES = [
  { name: 'Deep Work', cat: 'work', start: '09:00', end: '11:00', icon: '💻' },
  { name: 'Gym', cat: 'health', start: '07:00', end: '08:00', icon: '💪' },
  { name: 'Morning Routine', cat: 'routine', start: '06:00', end: '07:30', icon: '🌅' },
  { name: 'Lunch Break', cat: 'life', start: '13:00', end: '14:00', icon: '🍽️' },
  { name: 'Study', cat: 'work', start: '19:00', end: '21:00', icon: '📚' },
  { name: 'Walk', cat: 'health', start: '18:00', end: '18:45', icon: '🚶' },
  { name: 'Reading', cat: 'life', start: '21:00', end: '22:00', icon: '📖' },
  { name: 'Meal Prep', cat: 'routine', start: '17:00', end: '18:00', icon: '🥗' },
];

function renderTemplates() {
  const grid = $('templates-grid');
  grid.innerHTML = '';
  TEMPLATES.forEach(t => {
    const btn = el('button', 'template-btn');
    btn.innerHTML = `<span class="template-icon">${t.icon}</span><div class="template-info"><span class="template-name">${t.name}</span><span class="template-meta">${t.start} – ${t.end} · ${t.cat}</span></div>`;
    btn.style.borderLeft = `3px solid var(--cat-${t.cat})`;
    btn.onclick = () => {
      openDialog(null, view === 'day' ? day : todayIndex(), t.start, t.end);
      $('task-name-input').value = t.name;
      $('task-cat-input').value = t.cat;
      $('char-count').textContent = t.name.length + ' / 60';
      closeTemplates();
    };
    grid.append(btn);
  });
}

function openTemplates() { $('templates-dialog').showModal(); renderTemplates(); }
function closeTemplates() { $('templates-dialog').close(); }

$('templates-btn').onclick = openTemplates;
$('open-templates-btn').onclick = openTemplates;
$('templates-close-btn').onclick = $('templates-cancel-btn').onclick = closeTemplates;

// 6. Share UI
function openShare() { $('share-dialog').showModal(); renderShare(); }
function closeShare() { $('share-dialog').close(); }

function renderShare() {
  // Tab switching
  document.querySelectorAll('.share-tab').forEach(tab => {
    tab.onclick = () => {
      document.querySelectorAll('.share-tab').forEach(t => {
        t.classList.remove('active');
        t.setAttribute('aria-selected', 'false');
      });
      document.querySelectorAll('.share-panel').forEach(p => p.classList.remove('active'));
      tab.classList.add('active');
      tab.setAttribute('aria-selected', 'true');
      $(`share-panel-${tab.dataset.tab}`).classList.add('active');
    };
  });

  // Invite form
  $('invite-form').onsubmit = async event => {
    event.preventDefault();
    const email = $('invite-email').value.trim().toLowerCase();
    const role = $('invite-role').value;
    // In real app: call API to send invite
    toast(`Invite sent to ${email} as ${role}`);
    $('invite-email').value = '';
    renderInviteList();
  };

  renderInviteList();
}

function renderInviteList() {
  // Mock data - in real app fetch from backend
  const invites = [
    { email: 'mom@example.com', role: 'viewer', status: 'pending' },
    { email: 'partner@example.com', role: 'editor', status: 'accepted' }
  ];
  const list = $('invite-list');
  list.innerHTML = '';
  if (!invites.length) {
    list.innerHTML = '<p style="color:var(--text-muted);text-align:center;padding:1rem">No pending invites</p>';
    return;
  }
  invites.forEach(inv => {
    const item = el('div', 'invite-item');
    item.innerHTML = `
      <div class="invite-info">
        <div class="invite-email">${inv.email}</div>
        <div class="invite-role">${inv.role} · ${inv.status}</div>
      </div>
      <div class="invite-actions">
        ${inv.status === 'pending' ? `<button class="btn btn-danger btn-sm" onclick="toast('Cancelled')">Cancel</button>` : ''}
      </div>
    `;
    list.append(item);
  });
}

$('share-btn').onclick = openShare;
$('share-close-btn').onclick = $('share-ok-btn').onclick = closeShare;

// 7. Onboarding
function checkOnboarding() {
  const seen = store.get('qumsays-onboarding');
  if (!seen) {
    setTimeout(() => { $('onboarding-overlay').style.display = 'flex'; }, 300);
  }
}

function completeOnboarding() {
  store.set('qumsays-onboarding', 'done');
  $('onboarding-overlay').style.display = 'none';
}

$('onboarding-close-btn').onclick = completeOnboarding;
$('onboarding-overlay').onclick = event => { if (event.target === $('onboarding-overlay')) completeOnboarding(); };
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && $('onboarding-overlay').style.display === 'flex') completeOnboarding();
});

$('onboarding-next-1').onclick = () => {
  document.querySelectorAll('.onboarding-step')[0].classList.remove('active');
  document.querySelectorAll('.onboarding-step')[1].classList.add('active');
  document.querySelectorAll('.onboarding-dot')[0].classList.remove('active');
  document.querySelectorAll('.onboarding-dot')[1].classList.add('active');
};

$('onboarding-load-sample').onclick = () => {
  week = starterWeek();
  persist();
  completeOnboarding();
};

$('onboarding-skip-sample').onclick = () => {
  completeOnboarding();
};

$('onboarding-back-1').onclick = () => {
  document.querySelectorAll('.onboarding-step')[1].classList.remove('active');
  document.querySelectorAll('.onboarding-step')[0].classList.add('active');
  document.querySelectorAll('.onboarding-dot')[1].classList.remove('active');
  document.querySelectorAll('.onboarding-dot')[0].classList.add('active');
};

$('onboarding-enable-notif').onclick = async () => {
  if ('Notification' in window) await Notification.requestPermission();
  syncNotifButton();
  document.querySelectorAll('.onboarding-step')[1].classList.remove('active');
  document.querySelectorAll('.onboarding-step')[2].classList.add('active');
  document.querySelectorAll('.onboarding-dot')[1].classList.remove('active');
  document.querySelectorAll('.onboarding-dot')[2].classList.add('active');
};

$('onboarding-skip-notif').onclick = () => {
  document.querySelectorAll('.onboarding-step')[1].classList.remove('active');
  document.querySelectorAll('.onboarding-step')[2].classList.add('active');
  document.querySelectorAll('.onboarding-dot')[1].classList.remove('active');
  document.querySelectorAll('.onboarding-dot')[2].classList.add('active');
};

$('onboarding-back-2').onclick = () => {
  document.querySelectorAll('.onboarding-step')[2].classList.remove('active');
  document.querySelectorAll('.onboarding-step')[1].classList.add('active');
  document.querySelectorAll('.onboarding-dot')[2].classList.remove('active');
  document.querySelectorAll('.onboarding-dot')[1].classList.add('active');
};

// 8. Quick Command — type "Gym 7pm to 8pm" and press Enter
function parseQuickCommand(text) {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  const timeRe = /(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/i;
  const rangeRe = new RegExp('^(.+?)\\s+' + timeRe.source + '\\s*(?:to|-|–|@)\\s*' + timeRe.source + '$', 'i');
  const m = cleaned.match(rangeRe);
  if (!m) return null;
  const [, name, h1, m1, ap1, h2, m2, ap2] = m;
  const to24 = (h, min, ap) => {
    let H = Number(h); const M = Number(min || 0);
    if (ap && ap.toLowerCase() === 'pm' && H < 12) H += 12;
    if (ap && ap.toLowerCase() === 'am' && H === 12) H = 0;
    return H * 60 + M;
  };
  const startMin = to24(h1, m1, ap1), endMin = to24(h2, m2, ap2);
  if (startMin < 0 || startMin >= 1440 || endMin <= startMin || endMin > 1440) return null;
  const taskName = name.trim();
  if (!taskName) return null;
  return { task: taskName, start: toText(startMin), end: toText(endMin), cat: catOf({ task: taskName }), doneOn: '' };
}

$('quick-cmd-input').onkeydown = event => {
  if (event.key !== 'Enter') return;
  const val = $('quick-cmd-input').value.trim();
  if (!val) return;
  const parsed = parseQuickCommand(val);
  if (!parsed) {
    toast('Try: "Gym 7pm to 8pm"');
    return;
  }
  week[todayIndex()].push(parsed);
  week[todayIndex()].sort((a, b) => a.start.localeCompare(b.start));
  $('quick-cmd-input').value = '';
  persist();
  toast(`Added "${parsed.task}" at ${parsed.start}`);
};

// 9. Smart Recovery — move missed tasks into free gaps later today
function findGaps(dayIndex, durationMin, afterMin = nowMin()) {
  const tasks = [...week[dayIndex]].sort((a, b) => a.start.localeCompare(b.start));
  const dayEnd = 23 * 60;
  const gaps = [];
  let cursor = Math.max(afterMin, 5 * 60);
  for (const t of tasks) {
    const s = toMin(t.start), e = toMin(t.end);
    if (s > cursor && s - cursor >= durationMin) gaps.push({ start: cursor, end: s });
    cursor = Math.max(cursor, e);
  }
  if (dayEnd - cursor >= durationMin) gaps.push({ start: cursor, end: dayEnd });
  return gaps;
}

function rescheduleMissed() {
  const today = todayIndex();
  const missed = week[today].filter(t => !isDone(t) && toMin(t.end) < nowMin());
  if (!missed.length) { toast('No missed tasks to recover'); $('smart-banner').style.display = 'none'; return; }
  const moved = [];
  for (const task of missed.slice()) {
    const duration = toMin(task.end) - toMin(task.start);
    const gaps = findGaps(today, duration);
    if (!gaps.length) continue;
    const gap = gaps[0];
    const idx = week[today].indexOf(task);
    if (idx === -1) continue;
    week[today].splice(idx, 1);
    task.start = toText(gap.start);
    task.end = toText(gap.start + duration);
    task.doneOn = '';
    week[today].push(task);
    moved.push(task.task);
  }
  if (!moved.length) { toast('No free gaps left today — try tomorrow'); return; }
  week[today].sort((a, b) => a.start.localeCompare(b.start));
  persist();
  toast(`Rescheduled ${moved.length} task${moved.length > 1 ? 's' : ''} into free gaps`);
  $('smart-banner').style.display = 'none';
}

function checkMissedTasks() {
  const missed = week[todayIndex()].filter(t => !isDone(t) && toMin(t.end) < nowMin());
  const autoPilotEnabled = store.get('qumsays-autopilot') !== 'off';
  if (missed.length > 0) {
    $('smart-banner-icon').textContent = '⚠️';
    $('smart-banner-title').textContent = 'Smart Recovery';
    $('smart-banner-desc').textContent = `You have ${missed.length} missed task${missed.length > 1 ? 's' : ''} today. Auto-pilot can fit ${missed.length > 1 ? 'them' : 'it'} into your free gaps.`;
    $('smart-banner-action').textContent = 'Reschedule Train';
    $('smart-banner-action').onclick = rescheduleMissed;
    $('smart-banner').style.display = 'flex';
    return;
  }
  if (autoPilotEnabled) {
    // Auto-Pilot: suggest a template for an empty gap later today
    const gaps = findGaps(todayIndex(), 45, Math.max(nowMin(), 8 * 60));
    const bigGap = gaps.sort((a, b) => (b.end - b.start) - (a.end - a.start))[0];
    if (bigGap && bigGap.end - bigGap.start >= 60 && bigGap.start < 22 * 60) {
      const gapHours = ((bigGap.end - bigGap.start) / 60).toFixed(1).replace(/\.0$/, '');
      const tpl = TEMPLATES[Math.floor(Math.random() * TEMPLATES.length)];
      $('smart-banner-icon').textContent = '🤖';
      $('smart-banner-title').textContent = 'Auto-Pilot Suggestion';
      $('smart-banner-desc').textContent = `You have a ${gapHours}-hour gap at ${toText(bigGap.start)}. Add a "${tpl.name}" session there?`;
      $('smart-banner-action').textContent = 'Add Suggestion';
      $('smart-banner-action').onclick = () => {
        const duration = Math.min(toMin(tpl.end) - toMin(tpl.start), bigGap.end - bigGap.start);
        week[todayIndex()].push({ task: tpl.name, start: toText(bigGap.start), end: toText(bigGap.start + duration), cat: tpl.cat, doneOn: '' });
        week[todayIndex()].sort((a, b) => a.start.localeCompare(b.start));
        persist();
        toast(`Added "${tpl.name}" at ${toText(bigGap.start)}`);
        $('smart-banner').style.display = 'none';
      };
      $('smart-banner').style.display = 'flex';
      return;
    }
  }
  $('smart-banner').style.display = 'none';
}
$('smart-banner-dismiss').onclick = () => $('smart-banner').style.display = 'none';
let shortcutsVisible = false;

function showShortcuts() {
  shortcutsHint.classList.add('visible');
  shortcutsVisible = true;
  setTimeout(() => { shortcutsHint.classList.remove('visible'); shortcutsVisible = false; }, 4000);
}

document.addEventListener('keydown', event => {
  // Don't trigger shortcuts when typing in inputs
  if (['INPUT', 'TEXTAREA', 'SELECT'].includes(event.target.tagName)) return;

  if (event.key === '?') { event.preventDefault(); showShortcuts(); return; }
  if (event.key === 'n' || event.key === 'N') { event.preventDefault(); $('add-task-btn').click(); return; }
  if (event.key === 'w' || event.key === 'W') { event.preventDefault(); setView('week'); return; }
  if (event.key === 'd' || event.key === 'D') { event.preventDefault(); setView('day'); return; }
  if (event.key === 'ArrowLeft') { event.preventDefault(); if (view === 'day') $('day-prev').click(); return; }
  if (event.key === 'ArrowRight') { event.preventDefault(); if (view === 'day') $('day-next').click(); return; }
  if (event.key === ' ') { event.preventDefault(); /* handled in task block */ return; }
  if (event.key === 't' || event.key === 'T') { event.preventDefault(); openTemplates(); return; }
  if (event.key === 's' || event.key === 'S') { event.preventDefault(); $('stats-btn').click(); return; }
  if (event.key === 'g' || event.key === 'G') { event.preventDefault(); $('google-sync-btn').click(); return; }
  if (event.key === 'c' || event.key === 'C') { event.preventDefault(); $('copy-day-btn').click(); return; }
  if (event.key === 'e' || event.key === 'E') { event.preventDefault(); $('export-btn').click(); return; }
});

// 9. PWA Service Worker
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(console.warn);
  });
}

// ===== Boot =====
setTheme(store.get('qumsays-theme') || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'));
const savedView = store.get('qumsays-view');
view = savedView === 'day' || savedView === 'week' ? savedView : (innerWidth < 720 ? 'day' : 'week');
$('view-week-btn').classList.toggle('active', view === 'week');
$('view-day-btn').classList.toggle('active', view === 'day');
$('day-nav').style.display = view === 'day' ? 'flex' : 'none';
$('mobile-week-view').style.display = view === 'week' && innerWidth < 720 ? 'flex' : 'none';
$('auth-open-btn').onclick = () => showAuthDialog('login');
syncNotifButton();
updateAuthUI();
checkOnboarding();

if (isLoggedIn()) {
  loadAndRender();
} else {
  showAuthDialog('login');
}

// Handle window resize for mobile week view
window.addEventListener('resize', () => {
  if (view === 'week') {
    $('mobile-week-view').style.display = innerWidth < 720 ? 'flex' : 'none';
  }
});