'use strict';

// ── State ────────────────────────────────────────────────────────────────────
// KEY FIX: chart registry — each result block owns its own Chart instance.
// No more global currentChart that destroys previous charts.
const chartRegistry = {};
let currentDatasets = [];
let currentPage = 'chat';

// ── Init ─────────────────────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  // Theme
  const saved = localStorage.getItem('qai-theme') || 'light';
  document.documentElement.setAttribute('data-theme', saved);

  loadDatasets();
  loadHistory();
  loadSamples();

  // Both file inputs trigger same handler
  document.getElementById('file-input').addEventListener('change', onFileInput);
  document.getElementById('file-input2').addEventListener('change', onFileInput);

  // Drag-drop on chat feed
  const feed = document.getElementById('chat-feed');
  feed.addEventListener('dragover', e => { e.preventDefault(); feed.style.outline = '2px dashed var(--accent)'; });
  feed.addEventListener('dragleave', () => { feed.style.outline = ''; });
  feed.addEventListener('drop', e => {
    e.preventDefault();
    feed.style.outline = '';
    const f = e.dataTransfer.files[0];
    if (f) uploadFile(f);
  });
});

// ── Theme ─────────────────────────────────────────────────────────────────────
function toggleTheme() {
  const html = document.documentElement;
  const next = html.getAttribute('data-theme') === 'light' ? 'dark' : 'light';
  html.setAttribute('data-theme', next);
  localStorage.setItem('qai-theme', next);
  // Redraw all charts so grid lines update
  Object.keys(chartRegistry).forEach(id => {
    const entry = chartRegistry[id];
    if (entry) {
      entry.chart.options.scales && updateChartTheme(entry.chart);
      entry.chart.update();
    }
  });
}

function updateChartTheme(chart) {
  const grid = document.documentElement.getAttribute('data-theme') === 'dark'
    ? 'rgba(255,255,255,.05)' : 'rgba(0,0,0,.06)';
  const tickColor = document.documentElement.getAttribute('data-theme') === 'dark'
    ? '#8b92a9' : '#667085';
  if (chart.options.scales?.x) {
    chart.options.scales.x.grid.color = grid;
    chart.options.scales.x.ticks.color = tickColor;
  }
  if (chart.options.scales?.y) {
    chart.options.scales.y.grid.color = grid;
    chart.options.scales.y.ticks.color = tickColor;
  }
}

// ── Sidebar & pages ────────────────────────────────────────────────────────────
function openSidebar() {
  document.getElementById('sidebar').classList.add('open');
  document.getElementById('sidebar-overlay').classList.add('active');
}
function closeSidebar() {
  document.getElementById('sidebar').classList.remove('open');
  document.getElementById('sidebar-overlay').classList.remove('active');
}

const pageTitles = {
  chat: 'Ask Questions',
  datasets: 'Datasets',
  history: 'Query History',
  samples: 'Sample Data',
};

function switchPage(page, btn) {
  // Hide all pages
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
  // Show target
  document.getElementById('page-' + page).classList.add('active');
  btn.classList.add('active');
  document.getElementById('topbar-title').textContent = pageTitles[page] || page;
  currentPage = page;
  closeSidebar();
  // Refresh data when switching
  if (page === 'datasets') renderDatasets();
  if (page === 'history')  renderHistoryTable();
  if (page === 'samples')  renderSamples();
}

// ── Upload ────────────────────────────────────────────────────────────────────
function onFileInput() {
  const f = this.files[0];
  if (!f) return;
  uploadFile(f);
  this.value = '';
}

async function uploadFile(file) {
  // Show overlay
  const overlay = document.getElementById('upload-overlay');
  document.getElementById('upload-filename').textContent = `Processing "${file.name}"`;
  overlay.style.display = 'flex';

  const fd = new FormData();
  fd.append('file', file);

  try {
    const res = await fetch('/upload', { method: 'POST', body: fd });
    const data = await res.json();
    overlay.style.display = 'none';

    if (data.error) {
      showToast(data.error, 'error');
    } else {
      showToast(`✓ "${data.table_name}" loaded — ${data.row_count.toLocaleString()} rows`, 'success');
      await loadDatasets();
      setHints(data.columns);
      hideWelcome();
    }
  } catch (err) {
    overlay.style.display = 'none';
    showToast('Upload failed: ' + err.message, 'error');
  }
}

// ── Datasets ──────────────────────────────────────────────────────────────────
async function loadDatasets() {
  try {
    const res = await fetch('/datasets');
    currentDatasets = await res.json();
    renderDatasets();
    if (currentDatasets.length > 0) {
      setHints(currentDatasets[0].columns);
      hideWelcome();
    }
  } catch(e) {}
}

function renderDatasets() {
  const grid = document.getElementById('datasets-grid');
  if (!grid) return;
  if (!currentDatasets.length) {
    grid.innerHTML = `<div class="empty-state">
      <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3"/><path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5"/></svg>
      <p>No datasets yet.<br/>Upload a CSV or Excel file to get started.</p>
    </div>`;
    return;
  }
  grid.innerHTML = currentDatasets.map(d => {
    const cols = d.columns || [];
    const shown = cols.slice(0, 6);
    const extra = cols.length - shown.length;
    return `
    <div class="dataset-card">
      <div class="dc-header">
        <div class="dc-icon">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3"/><path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5"/></svg>
        </div>
        <div class="dc-info">
          <div class="dc-name" title="${esc(d.name)}">${esc(d.name)}</div>
          <div class="dc-table">${esc(d.table_name)}</div>
        </div>
        <button class="dc-del" onclick="deleteDataset(${d.id})" title="Delete">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/></svg>
        </button>
      </div>
      <div class="dc-stats">
        <div class="dc-stat">
          <div class="dc-stat-val">${(d.row_count||0).toLocaleString()}</div>
          <div class="dc-stat-lbl">Rows</div>
        </div>
        <div class="dc-stat">
          <div class="dc-stat-val">${cols.length}</div>
          <div class="dc-stat-lbl">Columns</div>
        </div>
      </div>
      <div class="dc-cols">
        ${shown.map(c => `<span class="col-tag">${esc(c.name)}</span>`).join('')}
        ${extra > 0 ? `<span class="col-tag col-tag-more">+${extra} more</span>` : ''}
      </div>
      <button class="dc-ask" onclick="goAsk('${escAttr(d.table_name)}')">
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>
        Ask about this dataset
      </button>
    </div>`;
  }).join('');
}

function goAsk(tableName) {
  // Switch to chat and pre-fill a hint
  switchPage('chat', document.querySelector('[data-page="chat"]'));
  const inp = document.getElementById('query-input');
  inp.value = `Show me the first 10 rows of ${tableName}`;
  autoResize(inp);
  inp.focus();
}

async function deleteDataset(id) {
  if (!confirm('Remove this dataset and its table?')) return;
  const res = await fetch(`/datasets/${id}`, { method: 'DELETE' });
  const data = await res.json();
  if (data.error) { showToast(data.error, 'error'); return; }
  showToast('Dataset removed', 'success');
  await loadDatasets();
}

// ── History ────────────────────────────────────────────────────────────────────
let historyData = [];

async function loadHistory() {
  try {
    const res = await fetch('/history');
    historyData = await res.json();
  } catch(e) {}
}

function renderHistoryTable() {
  const wrap = document.getElementById('history-table-wrap');
  if (!wrap) return;
  if (!historyData.length) {
    wrap.innerHTML = '<div class="empty-state" style="padding:40px;text-align:center;color:var(--muted)">No queries yet. Ask something first!</div>';
    return;
  }
  wrap.innerHTML = `<table class="history-table">
    <thead><tr>
      <th>Question</th>
      <th>Chart</th>
      <th>Result</th>
      <th>Time</th>
      <th></th>
    </tr></thead>
    <tbody>
    ${historyData.map(h => `
      <tr>
        <td class="ht-question">${esc(h.question)}</td>
        <td><span class="chart-badge">${esc(h.chart_type || 'table')}</span></td>
        <td style="color:var(--muted);font-size:12px">${esc(h.result_summary || '—')}</td>
        <td style="color:var(--muted);font-size:12px;white-space:nowrap">${fmtDate(h.created_at)}</td>
        <td><button class="ht-ask-again" onclick="reuseQuery('${escAttr(h.question)}')">↗ Ask again</button></td>
      </tr>`).join('')}
    </tbody>
  </table>`;
}

function reuseQuery(q) {
  switchPage('chat', document.querySelector('[data-page="chat"]'));
  const inp = document.getElementById('query-input');
  inp.value = q;
  autoResize(inp);
  inp.focus();
}

function fmtDate(iso) {
  if (!iso) return '—';
  try {
    const d = new Date(iso);
    return d.toLocaleDateString('en-IN', { day:'numeric', month:'short' }) + ' ' +
           d.toLocaleTimeString('en-IN', { hour:'2-digit', minute:'2-digit' });
  } catch { return '—'; }
}

// ── Samples ────────────────────────────────────────────────────────────────────
let samplesData = [];

async function loadSamples() {
  try {
    const res = await fetch('/sample-data');
    samplesData = await res.json();

    renderSamples();

  } catch(e) {
    console.error(e);
  }
}

function renderSamples() {
  const grid = document.getElementById('samples-grid');
  if (!grid) return;

if (!samplesData.length) {
  grid.innerHTML = `
    <div class="empty-state">
      No sample datasets available.
    </div>
  `;
  return;
}
  grid.innerHTML = samplesData.map(s => `
    <div class="sample-card">
      <div class="sc-name">${esc(s.name)}</div>
      <div class="sc-desc">${esc(s.description)}</div>
      <div class="sc-questions">
        ${(s.suggested_questions || []).map(q =>
          `<div class="sc-q" onclick="useQuestion('${escAttr(q)}')">${esc(q)}</div>`
        ).join('')}
      </div>
      <div class="sc-footer">
        <span class="sc-badge">Free dataset</span>
        <a class="sc-link" href="${esc(s.url)}" target="_blank" rel="noopener">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>
          Kaggle
        </a>
      </div>
    </div>`).join('');
}

function useQuestion(q) {
  switchPage('chat', document.querySelector('[data-page="chat"]'));
  const inp = document.getElementById('query-input');
  inp.value = q;
  autoResize(inp);
  inp.focus();
}

// ── Hints ──────────────────────────────────────────────────────────────────────
function setHints(columns) {
  if (!columns || !columns.length) return;
  const cols = columns.map(c => c.name || c);
  const hints = [
    'Show first 10 rows',
    'How many rows are there?',
    `Unique values in ${cols[0]}`,
    cols.length > 1 ? `Top 10 by ${cols[cols.length - 1]}` : null,
  ].filter(Boolean);
  const el = document.getElementById('query-hints');
  if (el) el.innerHTML = hints.map(h =>
    `<span class="hint-chip" onclick="setQuery('${escAttr(h)}')">${esc(h)}</span>`
  ).join('');
}

// ── Query ──────────────────────────────────────────────────────────────────────
function handleKey(e) {
  if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submitQuery(); }
}

function setQuery(q) {
  const inp = document.getElementById('query-input');
  inp.value = q; autoResize(inp); inp.focus();
}

async function submitQuery() {
  const inp = document.getElementById('query-input');
  const question = inp.value.trim();
  if (!question) return;
  if (!currentDatasets.length) { showToast('Upload a dataset first.', 'error'); return; }

  inp.value = ''; autoResize(inp);
  document.getElementById('send-btn').disabled = true;
  hideWelcome();

  const feed = document.getElementById('chat-feed');

  // Loading block
  const loadId = 'load-' + Date.now();
  const loader = document.createElement('div');
  loader.id = loadId;
  loader.className = 'loading-block';
  loader.innerHTML = `<div class="spinner"></div>
    <div class="loading-text">Thinking about: <em>${esc(question)}</em></div>`;
  feed.appendChild(loader);
  scrollFeed();

  try {
    const res = await fetch('/query', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question }),
    });
    const data = await res.json();
    document.getElementById(loadId)?.remove();

    if (data.error) appendError(feed, question, data.error);
    else            appendResult(feed, question, data);

    await loadHistory();
  } catch (err) {
    document.getElementById(loadId)?.remove();
    appendError(feed, question, err.message);
  } finally {
    document.getElementById('send-btn').disabled = false;
    scrollFeed();
  }
}

// ── Render result ──────────────────────────────────────────────────────────────
function appendResult(feed, question, data) {
  const id = 'r' + Date.now();
  const { sql, columns, rows, viz, row_count } = data;
  const hasChart = viz.chartType !== 'table' && columns.length >= 1 && rows.length > 0;

  const block = document.createElement('div');
  block.className = 'result-block';
  block.id = id;
  block.innerHTML = `
    <div class="result-question">
      <div class="rq-avatar">
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
      </div>
      <div class="rq-text">${esc(question)}</div>
    </div>
    <div class="result-tabs">
      ${hasChart ? `<button class="rtab active" onclick="switchTab('${id}','chart',this)">
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="display:inline;vertical-align:middle;margin-right:5px"><rect x="2" y="3" width="5" height="18" rx="1"/><rect x="9.5" y="8" width="5" height="13" rx="1"/><rect x="17" y="13" width="5" height="8" rx="1"/></svg>
        Chart</button>` : ''}
      <button class="rtab ${!hasChart ? 'active' : ''}" onclick="switchTab('${id}','table',this)">
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="display:inline;vertical-align:middle;margin-right:5px"><rect x="3" y="3" width="18" height="18" rx="2"/><line x1="3" y1="9" x2="21" y2="9"/><line x1="3" y1="15" x2="21" y2="15"/><line x1="9" y1="3" x2="9" y2="21"/></svg>
        Table <span style="opacity:.55;font-size:11px">(${row_count.toLocaleString()})</span>
      </button>
      <button class="rtab" onclick="switchTab('${id}','sql',this)">
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="display:inline;vertical-align:middle;margin-right:5px"><polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/></svg>
        SQL
      </button>
    </div>
    ${hasChart ? `
    <div class="rpanel active" id="${id}-chart">
      <div class="chart-wrap"><canvas id="${id}-canvas"></canvas></div>
      <div class="chart-title">${esc(viz.title || '')}</div>
    </div>` : ''}
    <div class="rpanel ${!hasChart ? 'active' : ''}" id="${id}-table">
      <div class="table-scroll">${buildTable(columns, rows)}</div>
      <div class="table-footer">${row_count.toLocaleString()} row${row_count !== 1 ? 's' : ''} · ${columns.length} column${columns.length !== 1 ? 's' : ''}</div>
    </div>
    <div class="rpanel" id="${id}-sql">
      <div class="sql-pre">${esc(sql)}</div>
      <div class="sql-meta">${row_count.toLocaleString()} rows returned</div>
    </div>`;

  feed.appendChild(block);

  // KEY FIX: render chart AFTER DOM insert, store in registry by block id
  if (hasChart) {
    requestAnimationFrame(() => renderChart(id, columns, rows, viz));
  }
}

function appendError(feed, question, msg) {
  const div = document.createElement('div');
  div.className = 'error-block';
  div.innerHTML = `<strong>Could not answer: "${esc(question)}"</strong>${esc(msg)}`;
  feed.appendChild(div);
}

function switchTab(blockId, tab, btn) {
  const block = document.getElementById(blockId);
  block.querySelectorAll('.rtab').forEach(t => t.classList.remove('active'));
  block.querySelectorAll('.rpanel').forEach(p => p.classList.remove('active'));
  btn.classList.add('active');
  block.querySelector(`#${blockId}-${tab}`).classList.add('active');
  // Resize chart if switching to it (fixes blank chart on tab switch)
  if (tab === 'chart' && chartRegistry[blockId]) {
    chartRegistry[blockId].resize();
  }
}

// ── Chart ──────────────────────────────────────────────────────────────────────
// KEY FIX: each block gets its own Chart instance stored in chartRegistry[id].
// We no longer have a global `currentChart` that gets destroyed on next render.
const PALETTE = ['#6366f1','#10b981','#f59e0b','#ef4444','#3b82f6','#8b5cf6','#14b8a6','#f97316','#06b6d4','#a855f7'];

function renderChart(id, columns, rows, viz) {
  const canvas = document.getElementById(id + '-canvas');
  if (!canvas) return;

  // Destroy existing chart for this block only (e.g. if re-rendered)
  if (chartRegistry[id]) { chartRegistry[id].destroy(); delete chartRegistry[id]; }

  const { chartType, xAxis, yAxis } = viz;
  const xIdx = Math.max(0, xAxis ? columns.indexOf(xAxis) : 0);
  const yIdx = yAxis && columns.indexOf(yAxis) >= 0 ? columns.indexOf(yAxis) : (columns.length > 1 ? 1 : 0);

  const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
  const gridColor = isDark ? 'rgba(255,255,255,.05)' : 'rgba(0,0,0,.06)';
  const tickColor = isDark ? '#8b92a9' : '#667085';

  const labels = rows.map(r => String(r[xIdx] ?? ''));
  const values = rows.map(r => { const v = r[yIdx]; return isNaN(+v) ? 0 : +v; });

  const cfg = {
    type: chartType === 'scatter' ? 'scatter' : chartType,
    data: {
      labels,
      datasets: [{
        label: yAxis || columns[yIdx] || 'Value',
        data: chartType === 'scatter'
          ? rows.map(r => ({ x: +r[xIdx] || 0, y: +r[yIdx] || 0 }))
          : values,
        backgroundColor: chartType === 'pie' ? PALETTE.slice(0, values.length) : PALETTE[0] + 'cc',
        borderColor: chartType === 'pie' ? PALETTE.slice(0, values.length) : PALETTE[0],
        borderWidth: chartType === 'line' ? 2.5 : (chartType === 'pie' ? 1 : 0),
        fill: false,
        tension: 0.38,
        pointRadius: chartType === 'line' ? 4 : 0,
        pointHoverRadius: chartType === 'line' ? 6 : 0,
        borderRadius: chartType === 'bar' ? 6 : 0,
        hoverOffset: chartType === 'pie' ? 6 : 0,
      }],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: { duration: 400, easing: 'easeOutQuart' },
      plugins: {
        legend: { display: chartType === 'pie', position: 'right',
          labels: { font: { family: "'DM Sans', sans-serif", size: 12 }, color: tickColor, boxWidth: 12, padding: 16 }
        },
        tooltip: {
          mode: chartType === 'pie' ? 'point' : 'index',
          intersect: chartType === 'pie',
          backgroundColor: isDark ? '#1f2231' : '#fff',
          titleColor: isDark ? '#f0f2f8' : '#101828',
          bodyColor: isDark ? '#8b92a9' : '#667085',
          borderColor: isDark ? '#2a2e3f' : '#e4e7ec',
          borderWidth: 1,
          padding: 10,
          titleFont: { family: "'DM Sans',sans-serif", weight: '600', size: 13 },
          bodyFont: { family: "'DM Sans',sans-serif", size: 12 },
          cornerRadius: 8,
        },
      },
      scales: chartType === 'pie' ? {} : {
        x: {
          grid: { color: gridColor, drawBorder: false },
          ticks: { color: tickColor, font: { family:"'DM Sans',sans-serif", size:11 }, maxTicksLimit: 12, maxRotation: 30 },
          border: { display: false },
        },
        y: {
          grid: { color: gridColor, drawBorder: false },
          ticks: { color: tickColor, font: { family:"'DM Sans',sans-serif", size:11 } },
          border: { display: false },
        },
      },
    },
  };

  chartRegistry[id] = new Chart(canvas, cfg);
}

// ── Table ──────────────────────────────────────────────────────────────────────
function buildTable(columns, rows) {
  if (!rows.length) return '<div style="padding:16px;font-size:13px;color:var(--muted)">No rows returned.</div>';
  const head = columns.map(c => `<th>${esc(c)}</th>`).join('');
  const body = rows.map(r => `<tr>${r.map(v => `<td>${esc(String(v ?? ''))}</td>`).join('')}</tr>`).join('');
  return `<table class="data-table"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>`;
}

// ── Utilities ──────────────────────────────────────────────────────────────────
function hideWelcome() {
  const w = document.getElementById('welcome');
  if (w) w.style.display = 'none';
}

function scrollFeed() {
  const feed = document.getElementById('chat-feed');
  if (feed) feed.scrollTop = feed.scrollHeight;
}

function autoResize(el) {
  el.style.height = 'auto';
  el.style.height = Math.min(el.scrollHeight, 140) + 'px';
}

function showToast(msg, type = 'info') {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.className = 'toast ' + type;
  t.classList.add('show');
  setTimeout(() => t.classList.remove('show'), 3600);
}

function esc(str) {
  return String(str ?? '')
    .replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}
function escAttr(str) {
  return String(str ?? '').replace(/\\/g,'\\\\').replace(/'/g,"\\'");
}
