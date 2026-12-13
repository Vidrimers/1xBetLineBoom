// ===== Модалка управления иконками команд (админка) =====

import { fillTeamIcons } from './teamIcon.js';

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

function renderRows(items) {
  const q = (document.getElementById('teamIconsSearch')?.value || '').toLowerCase().trim();
  const onlyStubs = !!document.getElementById('teamIconsOnlyStubs')?.checked;

  let filtered = items;
  if (onlyStubs) filtered = filtered.filter((it) => !it.has_icon);
  if (q) {
    filtered = filtered.filter((it) =>
      it.ru_name.toLowerCase().includes(q) ||
      String(it.team_key || '').toLowerCase().includes(q) ||
      String(it.team_name_canonical || '').toLowerCase().includes(q));
  }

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

async function loadIcons() {
  const body = document.getElementById('teamIconsBody');
  if (body) body.innerHTML = '<tr><td colspan="5" style="padding:16px;text-align:center;color:#8a94a6">Загрузка...</td></tr>';
  try {
    const resp = await fetch('/api/admin/team-icons');
    if (!resp.ok) throw new Error('Ошибка загрузки');
    const data = await resp.json();
    modalEl._items = data.items || [];
    modalEl._teams = data.teams || [];
    renderRows(modalEl._items);
    const counter = document.getElementById('teamIconsCount');
    if (counter && data.stats) {
      counter.textContent = `Всего: ${data.stats.total} · с иконкой: ${data.stats.with_icon} · заглушек: ${data.stats.stubs}`;
    }
  } catch (err) {
    if (body) body.innerHTML = `<tr><td colspan="5" style="padding:16px;text-align:center;color:#f44336">Ошибка: ${esc(err.message)}</td></tr>`;
  }
}

// Крестик в поле поиска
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
  box.id = 'teamIconMapModal';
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
      const teamKey = item.dataset.key;
      try {
        const resp = await fetch('/api/admin/team-icons/alias', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ru_name: ruName, team_key: teamKey }),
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

  box.addEventListener('input', (e) => {
    if (e.target.id === 'teamMapSearch') renderList();
  });

  box.querySelector('#teamMapSearch').focus();
}

// ===== Загрузка файла с подтверждением =====

const MAX_ICON_DIM = 200;

// Ужимаем PNG вписыванием в MAX_ICON_DIM (без апскейла). SVG не трогаем — вектор.
async function resizeImageFile(file) {
  const isSvg = /svg/i.test(file.type || '') || /\.svg$/i.test(file.name || '');
  if (isSvg) return { file, origW: null, origH: null, w: null, h: null, resized: false };

  let bitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    return { file, origW: null, origH: null, w: null, h: null, resized: false };
  }

  const origW = bitmap.width;
  const origH = bitmap.height;

  // Мелочь не ужимаем
  if (origW <= MAX_ICON_DIM && origH <= MAX_ICON_DIM) {
    bitmap.close?.();
    return { file, origW, origH, w: origW, h: origH, resized: false };
  }

  const scale = Math.min(MAX_ICON_DIM / origW, MAX_ICON_DIM / origH);
  const w = Math.max(1, Math.round(origW * scale));
  const h = Math.max(1, Math.round(origH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  // Прозрачность сохраняем — canvas по умолчанию прозрачный
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close?.();

  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) return { file, origW, origH, w: origW, h: origH, resized: false };

  const newName = String(file.name || 'icon').replace(/\.\w+$/, '') + '.png';
  const resized = new File([blob], newName, { type: 'image/png' });
  return { file: resized, origW, origH, w, h, resized: true };
}

function pickAndUpload(teamKey, displayName) {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = '.png,.svg,image/png,image/svg+xml';
  input.onchange = async () => {
    const file = input.files && input.files[0];
    if (!file) return;
    let result;
    try {
      result = await resizeImageFile(file);
    } catch (err) {
      console.warn('⚠ Не удалось ужать изображение:', err);
      result = { file, origW: null, origH: null, w: null, h: null, resized: false };
    }
    confirmUpload(teamKey, displayName, result);
  };
  input.click();
}

function confirmUpload(teamKey, displayName, img) {
  const file = img.file;
  const url = URL.createObjectURL(file);
  const sizeKb = (file.size / 1024).toFixed(1);
  const dimNote = img.origW
    ? (img.resized
        ? `будет ${img.w}×${img.h} (было ${img.origW}×${img.origH})`
        : `${img.origW}×${img.origH}`)
    : 'SVG';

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
        <div style="color:#e0e6f0;font-size:0.95em;margin:10px 0 4px">${esc(displayName || teamKey)}</div>
        <div style="color:#8a94a6;font-size:0.8em">${esc(file.name)} · ${sizeKb} КБ · ${dimNote}</div>
        ${img.resized ? '<div style="color:#e8a33d;font-size:0.78em;margin-top:4px">Изображение ужато до максимума ' + MAX_ICON_DIM + '×' + MAX_ICON_DIM + '</div>' : ''}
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
      // Имя команды шлём ДО файла — multer кладёт текстовые поля в req.body
      fd.append('team_name_ru', displayName || teamKey);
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
            Если имя в таблице не находит иконку — нажмите <b>Сопоставить</b> и выберите команду.
            Форматы: <b>PNG</b>, <b>SVG</b>.
          </p>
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

    modalEl.addEventListener('click', (e) => {
      const preview = e.target.closest('.team-icon-preview');
      if (preview && preview.dataset.lightboxSrc) {
        showLargeIcon(preview.dataset.lightboxSrc, preview.dataset.lightboxName || '');
        return;
      }
      const btn = e.target.closest('.team-icon-btn');
      if (!btn) return;
      const action = btn.dataset.action;
      if (action === 'upload') pickAndUpload(btn.dataset.key, btn.dataset.name);
      else if (action === 'map') openMapDialog(btn.dataset.name, btn.dataset.target);
      else if (action === 'unalias') {
        if (!confirm('Убрать сопоставление?')) return;
        fetch(`/api/admin/team-icons/alias/${encodeURIComponent(btn.dataset.name)}`, { method: 'DELETE' })
          .then(() => loadIcons())
          .catch((e) => alert('Ошибка: ' + e.message));
      }
    });

    modalEl.addEventListener('input', (e) => {
      if (e.target.id === 'teamIconsSearch') {
        updateClearBtn();
        renderRows(modalEl._items || []);
      }
    });

    modalEl.addEventListener('change', (e) => {
      if (e.target.id === 'teamIconsOnlyStubs') renderRows(modalEl._items || []);
    });

    modalEl.querySelector('#teamIconsClear').addEventListener('click', () => {
      const input = document.getElementById('teamIconsSearch');
      input.value = '';
      updateClearBtn();
      renderRows(modalEl._items || []);
      input.focus();
    });
  }

  modalEl.style.display = 'flex';
  updateClearBtn();
  loadIcons();
}

// Экспорт для onclick из админ-панели
export function initTeamIconsExport() {
  window.openTeamIconsModal = openTeamIconsModal;
}
