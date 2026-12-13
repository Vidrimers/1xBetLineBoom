// ===== Модалка управления иконками команд (админка) =====

import { fillTeamIcons, openIconUploadForTeam } from './teamIcon.js';

let modalEl = null;

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

function getSourceLabel(source) {
  if (source === 'alias') return '<span style="color:#7ab0e0">сопоставлено</span>';
  if (source === 'manual') return '<span style="color:#4caf50">своя иконка</span>';
  return '<span style="color:#8a94a6">словарь</span>';
}

function getFilteredItems() {
  const items = modalEl._items || [];
  const q = (document.getElementById('teamIconsSearch')?.value || '').toLowerCase().trim();
  const onlyStubs = !!document.getElementById('teamIconsOnlyStubs')?.checked;
  const tabIdx = modalEl._activeTab ?? -1;

  let filtered = items;

  // Таб по турниру: -1 = все
  if (tabIdx >= 0) {
    const tournament = (modalEl._tournaments || [])[tabIdx];
    if (tournament) {
      const set = new Set(tournament.teams);
      filtered = filtered.filter((it) => set.has(it.ru_name));
    }
  }

  if (onlyStubs) filtered = filtered.filter((it) => !it.has_icon);
  if (q) {
    filtered = filtered.filter((it) =>
      it.ru_name.toLowerCase().includes(q) ||
      String(it.team_key || '').toLowerCase().includes(q) ||
      String(it.team_name_canonical || '').toLowerCase().includes(q));
  }
  return filtered;
}

function renderTabs() {
  const wrap = document.getElementById('teamIconsTabs');
  if (!wrap) return;
  const tournaments = modalEl._tournaments || [];
  const active = modalEl._activeTab ?? -1;

  const tabs = [
    `<button class="standings-tab${active === -1 ? ' active' : ''}" data-tab="-1">Все</button>`,
    ...tournaments.map((t, i) =>
      `<button class="standings-tab${active === i ? ' active' : ''}" data-tab="${i}" title="${esc(t.name)}">${esc(t.name)}</button>`),
  ];
  wrap.innerHTML = tabs.join('');
}

function renderRows() {
  const filtered = getFilteredItems();
  const tbody = document.getElementById('teamIconsBody');
  if (!tbody) return;

  if (filtered.length === 0) {
    tbody.innerHTML = '<tr><td colspan="5" style="padding:16px;text-align:center;color:#8a94a6">Ничего не найдено</td></tr>';
    return;
  }

  tbody.innerHTML = filtered.map((it) => `
    <tr data-team-key="${esc(it.team_key || '')}">
      <td style="text-align:center">
        <img src="${esc(it.icon)}?t=${Date.now()}" alt="" class="team-icon-preview" loading="lazy"
          title="Клик — посмотреть крупно" data-lightbox-src="${esc(it.icon)}" data-lightbox-name="${esc(it.ru_name)}">
      </td>
      <td style="text-align:left">${esc(it.ru_name)}</td>
      <td style="text-align:left;color:#8a94a6">${it.team_key ? esc(it.team_key) : '—'}</td>
      <td>${it.has_icon
        ? '<span style="color:#4caf50">иконка</span>'
        : '<span style="color:#e8a33d">заглушка</span>'}<div style="font-size:0.75em;margin-top:2px">${getSourceLabel(it.source)}</div></td>
      <td style="white-space:nowrap">
        <button class="team-icon-btn map" data-action="map" data-name="${esc(it.ru_name)}" data-target="${esc(it.team_key || '')}">Сопоставить</button>
        <button class="team-icon-btn upload" data-action="upload" data-key="${esc(it.team_key || it.ru_name)}" data-name="${esc(it.ru_name)}">Загрузить</button>
        ${it.source === 'alias' ? `<button class="team-icon-btn remove" data-action="unalias" data-name="${esc(it.ru_name)}">Сбросить</button>` : ''}
      </td>
    </tr>
  `).join('');
}

function updateCount() {
  const counter = document.getElementById('teamIconsCount');
  if (!counter || !modalEl._stats) return;
  const { total, with_icon, stubs } = modalEl._stats;
  const filtered = getFilteredItems().length;
  counter.textContent = `Показано: ${filtered} · всего: ${total} · с иконкой: ${with_icon} · заглушек: ${stubs}`;
}

async function loadIcons() {
  const body = document.getElementById('teamIconsBody');
  if (body) body.innerHTML = '<tr><td colspan="5" style="padding:16px;text-align:center;color:#8a94a6">Загрузка...</td></tr>';
  try {
    const resp = await fetch('/api/admin/team-icons');
    if (!resp.ok) throw new Error('Ошибка загрузки');
    const data = await resp.json();
    modalEl._items = data.items || [];
    modalEl._teams = data.teams || [];
    modalEl._tournaments = data.tournaments || [];
    modalEl._stats = data.stats || null;
    renderTabs();
    renderRows();
    updateCount();
  } catch (err) {
    if (body) body.innerHTML = `<tr><td colspan="5" style="padding:16px;text-align:center;color:#f44336">Ошибка: ${esc(err.message)}</td></tr>`;
  }
}

function updateClearBtn() {
  const input = document.getElementById('teamIconsSearch');
  const btn = document.getElementById('teamIconsClear');
  if (!input || !btn) return;
  btn.style.display = input.value ? 'inline-flex' : 'none';
}

// ===== Сопоставление имени с командой =====
function openMapDialog(ruName, currentKey) {
  const teams = modalEl._teams || [];

  const box = document.createElement('div');
  box.className = 'modal';
  box.style.display = 'flex';
  box.innerHTML = `
    <div class="modal-content" style="max-width: 460px">
      <div class="modal-header">
        <h2>Сопоставить имя</h2>
        <button class="modal-close" data-act="cancel">×</button>
      </div>
      <div class="modal-body">
        <p style="color:#b0b8c8;font-size:0.85em;margin:0 0 10px">
          Имя <b style="color:#e0e6f0">${esc(ruName)}</b> будет показывать иконку выбранной команды
          (сейчас: ${currentKey ? esc(currentKey) : 'не сопоставлено'}).
        </p>
        <input type="text" id="teamMapSearch" placeholder="Найти команду..."
          style="width:100%;padding:8px 12px;border:1px solid rgba(90,159,212,0.3);border-radius:6px;background:rgba(255,255,255,0.05);color:#e0e6f0;font-size:0.9em;box-sizing:border-box;">
        <div id="teamMapList" class="team-map-list"></div>
        <div class="form-actions" style="margin-top:14px">
          ${currentKey ? '<button class="form-btn-cancel" data-act="unbind">Отвязать</button>' : ''}
          <button class="form-btn-cancel" data-act="cancel">Закрыть</button>
        </div>
      </div>
    </div>
  `;
  document.body.appendChild(box);

  const listEl = box.querySelector('#teamMapList');

  const renderList = () => {
    const q = (box.querySelector('#teamMapSearch').value || '').toLowerCase().trim();
    const shown = teams.filter((t) => !q ||
      t.team_name_ru.toLowerCase().includes(q) || t.team_key.toLowerCase().includes(q)).slice(0, 60);
    listEl.innerHTML = shown.length
      ? shown.map((t) => `
          <button class="team-map-item${t.team_key === currentKey ? ' selected' : ''}" data-key="${esc(t.team_key)}">
            <img src="/img/teams/_stub.svg" data-team-icon="${esc(t.team_name_ru)}" alt="" width="20" height="20" style="width:20px;height:20px;object-fit:contain;">
            <span>${esc(t.team_name_ru)}</span>
            <small style="color:#8a94a6;margin-left:auto">${esc(t.team_key)}</small>
          </button>`).join('')
      : '<div style="padding:12px;color:#8a94a6;text-align:center">Ничего не найдено</div>';
    fillTeamIcons(listEl);
  };

  renderList();
  box.querySelector('#teamMapSearch').addEventListener('input', renderList);

  box.addEventListener('click', async (e) => {
    const item = e.target.closest('.team-map-item');
    const act = e.target.closest('[data-act]')?.dataset.act;

    if (item) {
      try {
        const resp = await fetch('/api/admin/team-icons/alias', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ru_name: ruName, team_key: item.dataset.key }),
        });
        const data = await resp.json().catch(() => ({}));
        if (!resp.ok) throw new Error(data.error || 'Ошибка сопоставления');
        box.remove();
        await loadIcons();
      } catch (err) {
        alert('Ошибка: ' + err.message);
      }
      return;
    }

    if (act === 'cancel') return box.remove();
    if (act === 'unbind') {
      try {
        await fetch(`/api/admin/team-icons/alias/${encodeURIComponent(ruName)}`, { method: 'DELETE' });
        box.remove();
        await loadIcons();
      } catch (err) {
        alert('Ошибка: ' + err.message);
      }
    }
  });

  box.querySelector('#teamMapSearch').focus();
}

function showLargeIcon(src, teamName) {
  const box = document.createElement('div');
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

export function openTeamIconsModal() {
  if (!modalEl) {
    modalEl = document.createElement('div');
    modalEl.id = 'teamIconsModal';
    modalEl.className = 'modal';
    modalEl.style.display = 'none';
    modalEl.onclick = (e) => { if (e.target.id === 'teamIconsModal') modalEl.style.display = 'none'; };
    modalEl.innerHTML = `
      <div class="modal-content" style="max-width: 900px">
        <div class="modal-header">
          <h2><svg class="icon" aria-hidden="true"><use href="#icon-stats"></use></svg> Иконки команд</h2>
          <button class="modal-close" onclick="document.getElementById('teamIconsModal').style.display='none'">×</button>
        </div>
        <div class="modal-body">
          <p style="color:#b0b8c8;font-size:0.85em;margin:0 0 10px">
            Иконка привязана к команде и действует во всех турнирах.
            Если имя не находит иконку — <b>Сопоставить</b> привяжет его к команде.
            Форматы: <b>PNG</b>, <b>SVG</b>. PNG ужимается до 200×200.
          </p>
          <div class="standings-tabs" id="teamIconsTabs" style="margin-bottom:10px"></div>
          <div style="display:flex;gap:10px;align-items:center;margin-bottom:12px;flex-wrap:wrap">
            <div class="team-icons-searchwrap">
              <input type="text" id="teamIconsSearch" placeholder="Поиск по названию...">
              <button id="teamIconsClear" class="team-icons-clear" title="Очистить" type="button">×</button>
            </div>
            <label class="team-icons-filter">
              <input type="checkbox" id="teamIconsOnlyStubs"> только заглушки
            </label>
            <span id="teamIconsCount" style="color:#8a94a6;font-size:0.82em;white-space:nowrap;margin-left:auto"></span>
          </div>
          <div style="max-height:55vh;overflow:auto;border:1px solid rgba(255,255,255,0.08);border-radius:8px">
            <table class="team-icons-table">
              <thead>
                <tr>
                  <th style="width:56px">Иконка</th>
                  <th style="text-align:left">Имя (RU)</th>
                  <th style="text-align:left">Команда (EN)</th>
                  <th style="width:110px">Статус</th>
                  <th style="width:230px">Действия</th>
                </tr>
              </thead>
              <tbody id="teamIconsBody"></tbody>
            </table>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(modalEl);

    modalEl.addEventListener('click', async (e) => {
      const preview = e.target.closest('.team-icon-preview');
      if (preview && preview.dataset.lightboxSrc) {
        showLargeIcon(preview.dataset.lightboxSrc, preview.dataset.lightboxName || '');
        return;
      }

      const tab = e.target.closest('#teamIconsTabs .standings-tab');
      if (tab) {
        modalEl._activeTab = parseInt(tab.dataset.tab, 10);
        renderTabs();
        renderRows();
        updateCount();
        return;
      }

      const btn = e.target.closest('.team-icon-btn');
      if (!btn) return;
      const action = btn.dataset.action;
      if (action === 'upload') {
        const uploaded = await openIconUploadForTeam(btn.dataset.name, btn.dataset.key);
        if (uploaded) await loadIcons();
      } else if (action === 'map') {
        openMapDialog(btn.dataset.name, btn.dataset.target);
      } else if (action === 'unalias') {
        if (!confirm('Убрать сопоставление?')) return;
        try {
          await fetch(`/api/admin/team-icons/alias/${encodeURIComponent(btn.dataset.name)}`, { method: 'DELETE' });
          await loadIcons();
        } catch (err) {
          alert('Ошибка: ' + err.message);
        }
      }
    });

    modalEl.addEventListener('input', (e) => {
      if (e.target.id === 'teamIconsSearch') {
        updateClearBtn();
        renderRows();
        updateCount();
      }
    });

    modalEl.addEventListener('change', (e) => {
      if (e.target.id === 'teamIconsOnlyStubs') {
        renderRows();
        updateCount();
      }
    });

    modalEl.querySelector('#teamIconsClear').addEventListener('click', () => {
      const input = document.getElementById('teamIconsSearch');
      input.value = '';
      updateClearBtn();
      renderRows();
      updateCount();
      input.focus();
    });
  }

  modalEl._activeTab = -1;
  modalEl.style.display = 'flex';
  updateClearBtn();
  loadIcons();
}

// Экспорт для onclick из админ-панели
export function initTeamIconsExport() {
  window.openTeamIconsModal = openTeamIconsModal;
}
