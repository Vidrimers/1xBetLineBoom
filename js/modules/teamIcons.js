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
        <img src="${esc(it.icon)}?t=${Date.now()}" alt="" class="team-icon-preview" loading="lazy"
          title="Клик — посмотреть крупно" data-lightbox-src="${esc(it.icon)}" data-lightbox-name="${esc(it.team_name_ru)}">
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
  input.onchange = () => {
    const file = input.files && input.files[0];
    if (!file) return;
    confirmUpload(teamKey, file);
  };
  input.click();
}

// Превью выбранного файла ДО отправки на сервер
function confirmUpload(teamKey, file) {
  const url = URL.createObjectURL(file);
  const sizeKb = (file.size / 1024).toFixed(1);
  const nameRu = (modalEl._items || []).find((i) => i.team_key === teamKey)?.team_name_ru || teamKey;

  const box = document.createElement('div');
  box.id = 'teamIconConfirmModal';
  box.className = 'modal';
  box.style.display = 'flex';
  box.innerHTML = `
    <div class="modal-content" style="max-width: 380px">
      <div class="modal-header">
        <h2>Загрузить иконку?</h2>
        <button class="modal-close" data-act="cancel">×</button>
      </div>
      <div class="modal-body" style="text-align:center">
        <img src="${url}" alt="" class="team-icon-confirm-preview">
        <div style="color:#e0e6f0;font-size:0.95em;margin:10px 0 4px">${esc(nameRu)}</div>
        <div style="color:#8a94a6;font-size:0.8em">${esc(file.name)} · ${sizeKb} КБ</div>
        <div class="form-actions" style="margin-top:16px;justify-content:center">
          <button class="form-btn-submit" data-act="ok">Загрузить</button>
          <button class="form-btn-cancel" data-act="cancel">Отмена</button>
        </div>
      </div>
    </div>
  `;
  document.body.appendChild(box);

  const close = () => {
    URL.revokeObjectURL(url);
    box.remove();
  };

  box.addEventListener('click', async (e) => {
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (!act) {
      if (e.target === box) close();
      return;
    }
    if (act === 'cancel') return close();
    if (act === 'ok') {
      const fd = new FormData();
      fd.append('icon', file);
      try {
        const resp = await fetch(`/api/admin/team-icons/${encodeURIComponent(teamKey)}`, {
          method: 'POST',
          body: fd,
        });
        const data = await resp.json().catch(() => ({}));
        if (!resp.ok) throw new Error(data.error || 'Ошибка загрузки');
        close();
        await loadIcons();
      } catch (err) {
        alert('Ошибка: ' + err.message);
      }
    }
  });
}

// Крупный просмотр иконки по клику в таблице
function showLargeIcon(src, teamName) {
  const box = document.createElement('div');
  box.id = 'teamIconLightbox';
  box.className = 'modal';
  box.style.display = 'flex';
  box.innerHTML = `
    <div class="modal-content" style="max-width: 320px">
      <div class="modal-header">
        <h2>${esc(teamName)}</h2>
        <button class="modal-close">×</button>
      </div>
      <div class="modal-body" style="text-align:center">
        <img src="${src}" alt="" class="team-icon-lightbox-img">
      </div>
    </div>
  `;
  document.body.appendChild(box);
  const close = () => box.remove();
  box.addEventListener('click', (e) => {
    if (e.target === box || e.target.closest('.modal-close')) close();
  });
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
      const preview = e.target.closest('.team-icon-preview');
      if (preview && preview.dataset.lightboxSrc) {
        showLargeIcon(preview.dataset.lightboxSrc, preview.dataset.lightboxName || '');
        return;
      }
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
