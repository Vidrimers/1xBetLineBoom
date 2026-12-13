import * as state from './state.js';
import { teamIconImg, fillTeamIcons, openIconUploadForTeam } from './teamIcon.js';
import { isAdmin } from './admin.js';

// ===== Модалка турнирной таблицы =====

const POS_KEY = 'standingsModalPos';

let modalEl = null;
let isDragging = false;
let dragOffsetX = 0, dragOffsetY = 0;
let currentTab = 'total';
let standingsData = null;

function getCompetitionCode() {
  const event = state.events.find(e => e.id === state.currentEventId);
  if (!event?.icon) return null;
  const map = {
    'img/cups/champions-league.png': 'CL',
    'img/cups/european-league.png': 'EL',
    'img/cups/conference-league.png': 'ECL',
    'img/cups/england-premier-league.png': 'PL',
    'img/cups/bundesliga.png': 'BL1',
    'img/cups/spain-la-liga.png': 'PD',
    'img/cups/serie-a.png': 'SA',
    'img/cups/france-league-ligue-1.png': 'FL1',
    'img/cups/rpl.png': 'RPL',
    'img/cups/world-cup.png': 'WC',
    'img/cups/uefa-euro.png': 'EC',
    '🇮🇱': 'DED'
  };
  return map[event.icon] || null;
}

function getSeason() {
  const event = state.events.find(e => e.id === state.currentEventId);
  if (!event) return new Date().getFullYear();
  // Извлекаем год из названия вроде "Серия A 2026-2027"
  const m = (event.name || '').match(/(20\d{2})/);
  return m ? parseInt(m[1]) : new Date().getFullYear();
}

function ensureModal() {
  if (modalEl) return;
  modalEl = document.createElement('div');
  modalEl.id = 'standingsModal';
  modalEl.className = 'standings-modal';
  modalEl.innerHTML = `
    <div class="standings-modal-header" id="standingsDragHandle">
      <svg class="icon" aria-hidden="true"><use href="#icon-stats"></use></svg>
      <span id="standingsModalTitle">Турнирная таблица</span>
      <button class="standings-modal-close" id="standingsModalClose">×</button>
    </div>
    <div class="standings-modal-body" id="standingsModalBody"></div>
    <div class="standings-tooltip" id="standingsTooltip"></div>
  `;
  document.body.appendChild(modalEl);

  document.getElementById('standingsModalClose').addEventListener('click', closeStandingsModal);

  // Клик по заглушке — админ может сразу загрузить иконку команды
  document.getElementById('standingsModalBody').addEventListener('click', async (e) => {
    const img = e.target.closest('img[data-stub]');
    if (!img || !isAdmin()) return;
    const name = img.getAttribute('data-team-icon');
    const uploaded = await openIconUploadForTeam(name);
    if (uploaded) {
      await fillTeamIcons(document);
      modalEl.querySelectorAll('img[data-stub]').forEach((el) => {
        el.classList.add('stub-clickable');
        el.title = 'Загрузить иконку команды';
      });
    }
  });

  const handle = document.getElementById('standingsDragHandle');
  handle.addEventListener('pointerdown', (e) => {
    if (e.target.closest('.standings-modal-close')) return;
    isDragging = true;
    const rect = modalEl.getBoundingClientRect();
    dragOffsetX = e.clientX - rect.left;
    dragOffsetY = e.clientY - rect.top;
    handle.setPointerCapture(e.pointerId);
    handle.style.cursor = 'grabbing';
    e.preventDefault();
  });
  handle.addEventListener('pointermove', (e) => {
    if (!isDragging) return;
    let x = e.clientX - dragOffsetX;
    let y = e.clientY - dragOffsetY;
    x = Math.max(0, Math.min(x, window.innerWidth - 100));
    y = Math.max(0, Math.min(y, window.innerHeight - 50));
    modalEl.style.left = x + 'px';
    modalEl.style.top = y + 'px';
  });
  handle.addEventListener('pointerup', (e) => {
    if (!isDragging) return;
    isDragging = false;
    handle.style.cursor = 'grab';
    handle.releasePointerCapture(e.pointerId);
    savePos();
  });
}

function savePos() {
  localStorage.setItem(POS_KEY, JSON.stringify({ left: modalEl.style.left, top: modalEl.style.top }));
}

function restorePos() {
  try {
    const pos = JSON.parse(localStorage.getItem(POS_KEY) || '{}');
    if (pos.left) modalEl.style.left = pos.left;
    if (pos.top) modalEl.style.top = pos.top;
  } catch {}
}

export function closeStandingsModal() {
  if (modalEl) {
    modalEl.classList.remove('visible');
    hideTooltip();
  }
}

// Вызывается при переключении турнира — обновляем открытую модалку
export function refreshStandingsIfOpen() {
  if (modalEl && modalEl.classList.contains('visible')) {
    openStandingsModal();
  }
}

function hideTooltip() {
  const tip = document.getElementById('standingsTooltip');
  if (tip) tip.classList.remove('visible');
}

function showTooltip(el) {
  const tip = document.getElementById('standingsTooltip');
  if (!tip) return;
  tip.textContent = el.dataset.tooltip || '';
  tip.classList.add('visible');
  const r = el.getBoundingClientRect();
  const tw = tip.offsetWidth;
  const th = tip.offsetHeight;
  let x = r.left + r.width / 2 - tw / 2;
  let y = r.top - th - 8;
  if (y < 8) y = r.bottom + 8;
  x = Math.max(8, Math.min(x, window.innerWidth - tw - 8));
  tip.style.left = x + 'px';
  tip.style.top = y + 'px';
}

function highlightRows(teamName, opponentName) {
  const rows = modalEl.querySelectorAll('.standings-table tbody tr');
  rows.forEach(row => {
    const t = row.dataset.team;
    if (t === teamName || (opponentName && t === opponentName)) {
      row.classList.add('row-linked');
    }
  });
}

function clearHighlights() {
  modalEl.querySelectorAll('.standings-table tbody tr').forEach(row => row.classList.remove('row-linked'));
}

function zoneClass(index, total) {
  if (total < 12) return '';
  if (index < 4) return 'zone-cl';
  if (index === 4) return 'zone-el';
  if (index >= total - 3) return 'zone-rel';
  return '';
}

const RESULT_LETTER = { W: 'В', D: 'Н', L: 'П' };
const RESULT_CLASS = { W: 'form-w', D: 'form-d', L: 'form-l' };

async function renderTable() {
  const body = document.getElementById('standingsModalBody');
  if (!standingsData || !standingsData.standings || standingsData.standings.length === 0) {
    body.innerHTML = '<div class="standings-loading">Нет данных</div>';
    return;
  }

  const tab = currentTab;
  const rows = standingsData.standings.map(t => ({
    ...t,
    stat: tab === 'home' ? t.home : tab === 'away' ? t.away : t
  }));

  rows.sort((a, b) =>
    b.stat.points - a.stat.points ||
    b.stat.gd - a.stat.gd ||
    b.stat.gf - a.stat.gf ||
    a.team.localeCompare(b.team)
  );

  const total = rows.length;
  let html = `
    <div class="standings-tabs">
      <button class="standings-tab${tab === 'total' ? ' active' : ''}" data-tab="total">ИТОГО</button>
      <button class="standings-tab${tab === 'home' ? ' active' : ''}" data-tab="home">ДОМА</button>
      <button class="standings-tab${tab === 'away' ? ' active' : ''}" data-tab="away">В ГОСТЯХ</button>
    </div>
    <table class="standings-table">
      <thead><tr>
        <th>#</th><th>Команда</th><th>И</th><th>В</th><th>Н</th><th>П</th><th>Голы</th><th>±</th><th>О</th><th>Форма</th>
      </tr></thead>
      <tbody>
  `;

  rows.forEach((t, i) => {
    const s = t.stat;
    const zc = zoneClass(i, total);
    // Эталон: [серый квадратик следующего матча] + [новейший → старейший]
    const formSquares = [...(t.form || [])].reverse().map(f => {
      const tip = `${f.score} (${f.homeTeam} - ${f.awayTeam}) ${f.date}`;
      return `<span class="form-cell ${RESULT_CLASS[f.result] || ''}" data-tooltip="${tip}" data-team="${t.team}" data-opponent="${f.opponent}">${RESULT_LETTER[f.result] || '?'}</span>`;
    }).join('');
    const nextSquare = t.next ? `<span class="form-cell form-next" data-tooltip="Следующий: (${t.next.homeTeam} - ${t.next.awayTeam}) ${t.next.date}" data-team="${t.team}" data-opponent="${t.next.opponent}">?</span>` : '';
    const formHtml = nextSquare + formSquares;

    html += `<tr class="${zc}" data-team="${t.team}">
      <td class="standings-pos">${i + 1}</td>
      <td class="standings-team">${teamIconImg(t.team, { size: 22 })} ${t.team}</td>
      <td>${s.played}</td><td>${s.won}</td><td>${s.drawn}</td><td>${s.lost}</td>
      <td>${s.gf}:${s.ga}</td>
      <td>${s.gd > 0 ? '+' : ''}${s.gd}</td>
      <td class="standings-pts">${s.points}</td>
      <td class="standings-form">${formHtml}</td>
    </tr>`;
  });

  html += '</tbody></table>';
  body.innerHTML = html;
  await fillTeamIcons(body);
  // Админу разрешаем клик по заглушке — быстрая загрузка иконки
  if (isAdmin()) {
    body.querySelectorAll('img[data-stub]').forEach((img) => {
      img.classList.add('stub-clickable');
      img.title = 'Загрузить иконку команды';
    });
  }

  body.querySelectorAll('.standings-tab').forEach(btn => {
    btn.addEventListener('click', () => {
      currentTab = btn.dataset.tab;
      renderTable();
    });
  });

  body.querySelectorAll('.form-cell').forEach(cell => {
    cell.addEventListener('mouseenter', () => {
      showTooltip(cell);
      highlightRows(cell.dataset.team, cell.dataset.opponent);
    });
    cell.addEventListener('mouseleave', () => {
      hideTooltip();
      clearHighlights();
    });
  });
}

export async function openStandingsModal() {
  const event = state.events.find(e => e.id === state.currentEventId);
  if (!event) return;

  ensureModal();
  restorePos();

  if (!modalEl.style.left) {
    modalEl.style.left = Math.max(20, (window.innerWidth - 720) / 2) + 'px';
    modalEl.style.top = Math.max(20, (window.innerHeight - 560) / 2) + 'px';
  }

  document.getElementById('standingsModalTitle').textContent = `Таблица: ${event.name}`;
  const body = document.getElementById('standingsModalBody');
  body.innerHTML = '<div class="standings-loading">Загрузка таблицы...</div>';
  modalEl.classList.add('visible');

  // Всегда строим свою таблицу из SStats (ссылка event.standings_url открывается только по СКМ)
  const code = getCompetitionCode();
  if (!code) {
    body.innerHTML = '<div class="standings-loading">Не удалось определить лигу. Укажите ссылку вручную в админке.</div>';
    return;
  }

  try {
    const season = getSeason();
    const resp = await fetch(`/api/standings?competition=${code}&season=${season}`);
    if (!resp.ok) throw new Error('Ошибка загрузки');
    const data = await resp.json();

    if (!data.standings || data.standings.length === 0) {
      body.innerHTML = '<div class="standings-loading">Нет данных</div>';
      return;
    }

    standingsData = data;
    currentTab = 'total';
    renderTable();
  } catch (err) {
    body.innerHTML = `<div class="standings-loading">Ошибка: ${err.message}</div>`;
  }
}

// Клик по заголовку сайта
export function initStandingsTrigger() {
  const link = document.getElementById('standingsHeaderLink');
  if (!link) return;

  // ЛКМ — модалка
  link.addEventListener('click', (e) => {
    e.preventDefault();
    openStandingsModal();
  });

  // СКМ — новая вкладка
  link.addEventListener('auxclick', (e) => {
    if (e.button !== 1) return;
    e.preventDefault();
    const event = state.events.find(ev => ev.id === state.currentEventId);
    const url = event?.standings_url || 'https://www.flashscorekz.com/';
    window.open(url, '_blank');
  });

  // Экспорт для onclick из админки
  window.openStandingsModal = openStandingsModal;
  window.closeStandingsModal = closeStandingsModal;
  window.openStandingsUrlModal = openStandingsUrlModal;
}

// ===== Модалка редактирования URL (админка) =====

export function openStandingsUrlModal() {
  // Незавершённые турниры: активные + предстоящие (как группировка в списке слева)
  const active = state.events.filter(e => !e.locked_reason && e.status !== 'completed');
  if (active.length === 0) {
    alert('Нет активных турниров');
    return;
  }

  let modal = document.getElementById('standingsUrlModal');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'standingsUrlModal';
    modal.className = 'modal';
    modal.style.display = 'none';
    modal.onclick = (e) => { if (e.target.id === 'standingsUrlModal') modal.style.display = 'none'; };
    document.body.appendChild(modal);
  }

  const rows = active.map(e => `
    <div class="standings-url-row" data-event-id="${e.id}" style="display:flex;gap:8px;align-items:center;margin-bottom:10px">
      <div style="flex:0 0 220px;font-size:0.88em;color:#e0e6f0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${e.name}</div>
      <input type="url" class="standings-url-input" data-event-id="${e.id}" value="${e.standings_url || ''}"
        placeholder="https://www.flashscorekz.com/football/..."
        style="flex:1;padding:8px;border:1px solid rgba(90,159,212,0.3);border-radius:6px;background:rgba(255,255,255,0.05);color:#e0e6f0;font-size:0.85em;">
    </div>
  `).join('');

  modal.innerHTML = `
    <div class="modal-content" style="max-width: 760px">
      <div class="modal-header">
        <h2><svg class="icon" aria-hidden="true"><use href="#icon-stats"></use></svg> Ссылки на таблицы</h2>
        <button class="modal-close" onclick="document.getElementById('standingsUrlModal').style.display='none'">×</button>
      </div>
      <div class="modal-body">
        <p style="color:#b0b8c8;font-size:0.85em;margin:0 0 12px">Ссылка для <b>СКМ</b> (открыть внешнюю таблицу). Пустое поле — откроется flashscorekz. По <b>ЛКМ</b> всегда открывается наша модалка.</p>
        ${rows}
        <div class="form-actions" style="margin-top:15px">
          <button class="form-btn-submit" id="standingsUrlSaveAllBtn">
            <svg class="icon" aria-hidden="true"><use href="#icon-correct"></use></svg> Сохранить все
          </button>
          <button class="form-btn-cancel" onclick="document.getElementById('standingsUrlModal').style.display='none'">
            <svg class="icon" aria-hidden="true"><use href="#icon-wrong"></use></svg> Отмена
          </button>
        </div>
      </div>
    </div>
  `;
  modal.style.display = 'flex';

  document.getElementById('standingsUrlSaveAllBtn').onclick = async () => {
    const inputs = modal.querySelectorAll('.standings-url-input');
    let ok = 0, fail = 0;
    for (const input of inputs) {
      const id = input.dataset.eventId;
      const url = input.value.trim();
      try {
        const resp = await fetch(`/api/admin/events/${id}/standings-url`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ standings_url: url || null })
        });
        if (resp.ok) {
          const ev = state.events.find(x => String(x.id) === String(id));
          if (ev) ev.standings_url = url || null;
          ok++;
        } else fail++;
      } catch { fail++; }
    }
    if (fail) alert(`Сохранено: ${ok}, ошибок: ${fail}`);
    modal.style.display = 'none';
  };
}
