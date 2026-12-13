// ===== Модалка управления иконками команд (админка) =====

let modalEl = null;

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

function renderRows(items) {
  const q = (document.getElementById('teamIconsSearch')?.value || '').toLowerCase().trim();
  const filtered = q
    ? items.filter((it) =>
        it.team_name_ru.toLowerCase().includes(q) || it.team_key.toLowerCase().includes(q))
    : items;

  const tbody = document.getElementById('teamIconsBody');
  if (!tbody) return;

  if (filtered.length === 0) {
    tbody.innerHTML = '<tr><td colspan="5" style="padding:16px;text-align:center;color:#8a94a6">Ничего не найдено</td></tr>';
    return;
  }

  tbody.innerHTML = filtered.map((it) => `
    <tr data-team-key="${esc(it.team_key)}">
      <td style="text-align:center">
        <img src="${esc(it.icon)}?t=${Date.now()}" alt="" class="team-icon-preview" loading="lazy">
      </td>
      <td style="text-align:left">${esc(it.team_name_ru)}</td>
      <td style="text-align:left;color:#8a94a6">${esc(it.team_key)}</td>
      <td>${it.has_icon
        ? '<span style="color:#4caf50">иконка</span>'
        : '<span style="color:#e8a33d">заглушка</span>'}</td>
      <td style="white-space:nowrap">
        <button class="team-icon-btn upload" data-action="upload" data-key="${esc(it.team_key)}">Загрузить</button>
        ${it.has_icon ? `<button class="team-icon-btn remove" data-action="remove" data-key="${esc(it.team_key)}">Убрать</button>` : ''}
      </td>
    </tr>
  `).join('');
}

async function loadIcons() {
  const body = document.getElementById('teamIconsBody');
  if (body) body.innerHTML = '<tr><td colspan="5" style="padding:16px;text-align:center;color:#8a94a6">Загрузка...</td></tr>';
  try {
    const resp = await fetch('/api/admin/team-icons');
    if (!resp.ok) throw new Error('Ошибка загрузки');
    const data = await resp.json();
    modalEl._items = data.items || [];
    renderRows(modalEl._items);
    const counter = document.getElementById('teamIconsCount');
    if (counter) {
      const withIcon = modalEl._items.filter((i) => i.has_icon).length;
      counter.textContent = `Всего: ${modalEl._items.length} · с иконкой: ${withIcon} · заглушек: ${modalEl._items.length - withIcon}`;
    }
  } catch (err) {
    if (body) body.innerHTML = `<tr><td colspan="5" style="padding:16px;text-align:center;color:#f44336">Ошибка: ${esc(err.message)}</td></tr>`;
  }
}

function pickAndUpload(teamKey) {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = '.png,.svg,image/png,image/svg+xml';
  input.onchange = async () => {
    const file = input.files && input.files[0];
    if (!file) return;
    const fd = new FormData();
    fd.append('icon', file);
    try {
      const resp = await fetch(`/api/admin/team-icons/${encodeURIComponent(teamKey)}`, {
        method: 'POST',
        body: fd,
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) throw new Error(data.error || 'Ошибка загрузки');
      await loadIcons();
    } catch (err) {
      alert('Ошибка: ' + err.message);
    }
  };
  input.click();
}

async function removeIcon(teamKey) {
  if (!confirm('Убрать иконку и вернуть заглушку?')) return;
  try {
    const resp = await fetch(`/api/admin/team-icons/${encodeURIComponent(teamKey)}`, { method: 'DELETE' });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) throw new Error(data.error || 'Ошибка удаления');
    await loadIcons();
  } catch (err) {
    alert('Ошибка: ' + err.message);
  }
}

export function openTeamIconsModal() {
  if (!modalEl) {
    modalEl = document.createElement('div');
    modalEl.id = 'teamIconsModal';
    modalEl.className = 'modal';
    modalEl.style.display = 'none';
    modalEl.onclick = (e) => { if (e.target.id === 'teamIconsModal') modalEl.style.display = 'none'; };
    modalEl.innerHTML = `
      <div class="modal-content" style="max-width: 860px">
        <div class="modal-header">
          <h2><svg class="icon" aria-hidden="true"><use href="#icon-stats"></use></svg> Иконки команд</h2>
          <button class="modal-close" onclick="document.getElementById('teamIconsModal').style.display='none'">×</button>
        </div>
        <div class="modal-body">
          <p style="color:#b0b8c8;font-size:0.85em;margin:0 0 10px">
            Иконка привязана к команде и действует во всех турнирах.
            Форматы: <b>PNG</b>, <b>SVG</b>. Пустые — показывается заглушка.
          </p>
          <div style="display:flex;gap:10px;align-items:center;margin-bottom:12px">
            <input type="text" id="teamIconsSearch" placeholder="Поиск по названию..."
              style="flex:1;padding:8px 12px;border:1px solid rgba(90,159,212,0.3);border-radius:6px;background:rgba(255,255,255,0.05);color:#e0e6f0;font-size:0.9em;">
            <span id="teamIconsCount" style="color:#8a94a6;font-size:0.82em;white-space:nowrap"></span>
          </div>
          <div style="max-height:55vh;overflow:auto;border:1px solid rgba(255,255,255,0.08);border-radius:8px">
            <table class="team-icons-table">
              <thead>
                <tr>
                  <th style="width:64px">Иконка</th>
                  <th style="text-align:left">Команда</th>
                  <th style="text-align:left">Ключ (EN)</th>
                  <th style="width:90px">Статус</th>
                  <th style="width:160px">Действия</th>
                </tr>
              </thead>
              <tbody id="teamIconsBody"></tbody>
            </table>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(modalEl);

    modalEl.addEventListener('click', (e) => {
      const btn = e.target.closest('.team-icon-btn');
      if (!btn) return;
      const key = btn.dataset.key;
      if (btn.dataset.action === 'upload') pickAndUpload(key);
      else if (btn.dataset.action === 'remove') removeIcon(key);
    });

    modalEl.addEventListener('input', (e) => {
      if (e.target.id === 'teamIconsSearch') renderRows(modalEl._items || []);
    });
  }

  modalEl.style.display = 'flex';
  loadIcons();
}

// Экспорт для onclick из админ-панели
export function initTeamIconsExport() {
  window.openTeamIconsModal = openTeamIconsModal;
}
