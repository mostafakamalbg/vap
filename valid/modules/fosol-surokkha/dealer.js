const $ = (selector) => document.querySelector(selector);
const authCard = $('#auth-card');
const dashboard = $('#dealer-dashboard');
const messageBox = $('#dealer-message');
const loginForm = $('#login-form');
const registerForm = $('#register-form');
const entryForm = $('#entry-form');
const entryKind = $('#entry-kind');
const editDialog = $('#edit-dialog');
let currentDealer = null;
let currentDues = [];
let entryCache = new Map();

const moneyFormatter = new Intl.NumberFormat('bn-BD', {
  style: 'currency',
  currency: 'BDT',
  maximumFractionDigits: 2
});
const quantityFormatter = new Intl.NumberFormat('bn-BD', { maximumFractionDigits: 3 });
const kindNames = {
  sale: 'বিক্রি',
  purchase: 'পণ্য কেনা',
  expense: 'খরচ',
  collection: 'বাকি আদায়'
};

function showMessage(text, isError = false) {
  messageBox.textContent = text;
  messageBox.hidden = !text;
  messageBox.classList.toggle('is-error', isError);
  if (text) messageBox.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}

const API_BASE = './api/dealer';

async function api(url, options = {}) {
  const response = await fetch(`${API_BASE}${url}`, {
    credentials: 'same-origin',
    cache: 'no-store',
    ...options,
    headers: {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...(options.headers || {})
    }
  });
  let payload = {};
  try {
    payload = await response.json();
  } catch {
    if (response.ok) throw new Error('সার্ভার থেকে সঠিক উত্তর পাওয়া যায়নি।');
  }
  if (!response.ok) {
    if (response.status === 401) showAuth();
    throw new Error(payload.message || 'অনুরোধ সম্পন্ন হয়নি। আবার চেষ্টা করুন।');
  }
  return payload;
}

function showAuth(mode = 'login') {
  currentDealer = null;
  dashboard.hidden = true;
  authCard.hidden = false;
  $('#dealer-identity').hidden = true;
  setAuthMode(mode);
}

function showDashboard(dealer) {
  currentDealer = dealer;
  authCard.hidden = true;
  dashboard.hidden = false;
  $('#dealer-identity').hidden = false;
  $('#dealer-code-badge').textContent = dealer.dealerCode;
  showMessage('');
}

function setAuthMode(mode) {
  const isRegister = mode === 'register';
  $('#login-tab').classList.toggle('is-active', !isRegister);
  $('#register-tab').classList.toggle('is-active', isRegister);
  $('#login-tab').setAttribute('aria-selected', String(!isRegister));
  $('#register-tab').setAttribute('aria-selected', String(isRegister));
  $('#auth-heading').textContent = isRegister ? 'নতুন ডিলার হিসাব তৈরি করুন' : 'আপনার ডিলার হিসাব';
  loginForm.hidden = isRegister;
  registerForm.hidden = !isRegister;
  showMessage('');
}

function getLocalDateParts(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return { year, month, day };
}

function dateInputValue(date = new Date()) {
  const { year, month, day } = getLocalDateParts(date);
  return `${year}-${month}-${day}`;
}

function setDefaultPeriod() {
  const now = new Date();
  const { year, month, day } = getLocalDateParts(now);
  $('#month-filter').value = `${year}-${month}`;
  $('#from-date').value = `${year}-${month}-01`;
  $('#to-date').value = `${year}-${month}-${day}`;
  $('#entry-date').value = dateInputValue();
}

function setPeriodFromMonth(monthValue) {
  if (!/^\d{4}-\d{2}$/.test(monthValue)) return;
  const [year, month] = monthValue.split('-').map(Number);
  const lastDay = new Date(year, month, 0).getDate();
  $('#from-date').value = `${monthValue}-01`;
  $('#to-date').value = `${monthValue}-${String(lastDay).padStart(2, '0')}`;
}

function formatMoney(paisa) {
  return moneyFormatter.format((Number(paisa) || 0) / 100);
}

function formatQuantity(milli) {
  return quantityFormatter.format((Number(milli) || 0) / 1000);
}

function setText(selector, value) {
  $(selector).textContent = value;
}

function renderCompactList(target, empty, rows, renderRow) {
  const container = $(target);
  container.replaceChildren();
  $(empty).hidden = rows.length > 0;
  for (const row of rows) container.append(renderRow(row));
}

function makeCompactRow(title, detail, isLow = false) {
  const row = document.createElement('div');
  row.className = `compact-row${isLow ? ' is-low' : ''}`;
  const name = document.createElement('strong');
  name.textContent = title;
  const value = document.createElement('span');
  value.textContent = detail;
  row.append(name, value);
  return row;
}

function renderDashboard(summary) {
  setText('#metric-sales', formatMoney(summary.totals.salesPaisa));
  setText('#metric-collections', formatMoney(summary.totals.collectionsPaisa));
  setText('#metric-new-due', formatMoney(summary.totals.newDuesPaisa));
  setText('#metric-outstanding', formatMoney(summary.totals.outstandingPaisa));
  setText('#metric-expenses', formatMoney(summary.totals.expensesPaisa));
  const profit = $('#metric-profit');
  profit.textContent = formatMoney(summary.totals.profitPaisa);
  profit.classList.toggle('is-negative', summary.totals.profitPaisa < 0);

  renderCompactList('#sold-list', '#sold-empty', summary.soldProducts, (item) => (
    makeCompactRow(item.itemName, `${formatQuantity(item.quantityMilli)} · ${formatMoney(item.amountPaisa)}`)
  ));
  renderCompactList('#current-stock-list', '#current-stock-empty', summary.products, (item) => (
    makeCompactRow(item.name, `${formatQuantity(item.stockMilli)} ${item.unit}`)
  ));
  renderCompactList('#low-stock-list', '#low-stock-empty', summary.lowStock, (item) => (
    makeCompactRow(item.name, `${formatQuantity(item.stockMilli)} / ${formatQuantity(item.lowThresholdMilli)} ${item.unit}`, true)
  ));

  currentDues = summary.outstandingItems;
  renderCollectionOptions();
}

function renderCollectionOptions(selectedId = '') {
  const select = $('#collection-sale');
  select.replaceChildren();
  for (const due of currentDues) {
    const option = document.createElement('option');
    option.value = String(due.id);
    option.textContent = `${due.itemName} · বাকি ${formatMoney(due.duePaisa)} · ${due.occurredOn}`;
    select.append(option);
  }
  if (selectedId) select.value = String(selectedId);
  if (!select.value && select.options.length) select.selectedIndex = 0;
}

function entryTitle(entry) {
  const name = entry.itemName || entry.note || 'বিবরণ নেই';
  return `${kindNames[entry.kind] || 'লেনদেন'} · ${name}`;
}

function renderLedger(entries) {
  const list = $('#ledger-list');
  list.replaceChildren();
  entryCache = new Map(entries.map((entry) => [entry.id, entry]));
  $('#ledger-empty').hidden = entries.length > 0;

  for (const entry of entries) {
    const row = document.createElement('article');
    row.className = 'ledger-row';
    const info = document.createElement('div');
    info.className = 'ledger-info';
    const title = document.createElement('div');
    title.className = 'ledger-title';
    title.textContent = entryTitle(entry);
    const meta = document.createElement('div');
    meta.className = 'ledger-meta';
    const paidDue = entry.kind === 'sale'
      ? ` · জমা ${formatMoney(entry.paidPaisa)} · বাকি ${formatMoney(entry.duePaisa)}`
      : '';
    const stockText = entry.stockDeltaMilli
      ? ` · স্টক ${entry.stockDeltaMilli > 0 ? '+' : ''}${formatQuantity(entry.stockDeltaMilli)}`
      : '';
    meta.textContent = `${entry.occurredOn}${paidDue}${stockText}${entry.note ? ` · ${entry.note}` : ''}`;
    const amount = document.createElement('div');
    amount.className = 'ledger-amount';
    amount.textContent = formatMoney(entry.amountPaisa);
    info.append(title, meta, amount);

    const actions = document.createElement('div');
    actions.className = 'ledger-actions';
    const edit = document.createElement('button');
    edit.className = 'icon-button';
    edit.type = 'button';
    edit.textContent = '✎';
    edit.setAttribute('aria-label', `${entryTitle(entry)} সম্পাদনা`);
    edit.addEventListener('click', () => openEditDialog(entry));
    const remove = document.createElement('button');
    remove.className = 'icon-button is-danger';
    remove.type = 'button';
    remove.textContent = '×';
    remove.setAttribute('aria-label', `${entryTitle(entry)} মুছুন`);
    remove.addEventListener('click', () => deleteEntry(entry));
    actions.append(edit, remove);
    row.append(info, actions);
    list.append(row);
  }
}

function fillEntryFormOptions() {
  const kind = entryKind.value;
  const isSale = kind === 'sale';
  const isPurchase = kind === 'purchase';
  const isCollection = kind === 'collection';
  const isStockKind = isSale || isPurchase;
  $('#item-label').hidden = isCollection;
  $('#sale-fields').hidden = !isSale;
  $('#quantity-label').hidden = !isStockKind;
  $('#unit-label').hidden = !isPurchase;
  $('#low-threshold-label').hidden = !isPurchase;
  $('#collection-sale-label').hidden = !isCollection;
  $('#stock-toggle-label').hidden = !isStockKind;
  $('#entry-item').required = false;
  $('#stock-toggle-title').textContent = isPurchase ? 'কেনা পণ্য স্টকে যোগ করুন' : 'বিক্রির পরিমাণ স্টক থেকে বাদ দিন';
  $('#stock-toggle-help').textContent = isPurchase
    ? 'চালু করলে পণ্যের তালিকা তৈরি/হালনাগাদ হবে।'
    : 'চালু করলে আগে থেকে থাকা স্টক থেকে পরিমাণ বাদ যাবে; বন্ধ থাকলে কেবল বিক্রির হিসাব হবে।';
  $('#track-stock').checked = false;
}

function setBusy(form, busy) {
  const submit = form.querySelector('[type="submit"]');
  if (!submit) return;
  submit.disabled = busy;
  submit.setAttribute('aria-busy', String(busy));
}

async function loadDashboard() {
  if (!currentDealer) return;
  const from = $('#from-date').value;
  const to = $('#to-date').value;
  if (!from || !to || from > to) {
    showMessage('তারিখের সীমা ঠিকভাবে নির্বাচন করুন।', true);
    return;
  }
  try {
    const query = new URLSearchParams({ from, to });
    const [summary, ledger] = await Promise.all([
      api(`/dashboard?${query}`),
      api(`/entries?${query}`)
    ]);
    renderDashboard(summary);
    renderLedger(ledger.entries);
    showMessage('');
  } catch (error) {
    showMessage(error.message, true);
  }
}

function buildEntryPayload(form) {
  const formData = new FormData(form);
  const payload = Object.fromEntries(formData.entries());
  payload.trackStock = $('#track-stock').checked;
  if (payload.kind === 'collection') {
    payload.itemName = '';
  }
  return payload;
}

function openEditDialog(entry) {
  const form = $('#edit-form');
  form.elements.entryId.value = String(entry.id);
  form.elements.itemName.value = entry.itemName || '';
  form.elements.amount.value = (entry.amountPaisa / 100).toFixed(2);
  form.elements.occurredOn.value = entry.occurredOn;
  form.elements.quantity.value = entry.quantityMilli ? (entry.quantityMilli / 1000).toString() : '';
  form.elements.paidAmount.value = (entry.paidPaisa / 100).toFixed(2);
  form.elements.costAmount.value = (entry.costPaisa / 100).toFixed(2);
  form.elements.note.value = entry.note || '';
  $('#edit-kind-label').textContent = `${kindNames[entry.kind]} · ${entryTitle(entry)}`;
  $('#edit-item-label').hidden = entry.kind === 'collection';
  $('#edit-quantity-label').hidden = !entry.stockDeltaMilli;
  $('#edit-paid-label').hidden = entry.kind !== 'sale';
  $('#edit-cost-label').hidden = entry.kind !== 'sale' || Boolean(entry.stockDeltaMilli);
  editDialog.showModal();
}

async function deleteEntry(entry) {
  if (!window.confirm(`${entryTitle(entry)} · ${formatMoney(entry.amountPaisa)} — এই এন্ট্রি মুছবেন?`)) return;
  try {
    await api(`/entries/${entry.id}`, { method: 'DELETE' });
    showMessage('এন্ট্রি মুছে দেওয়া হয়েছে।');
    await loadDashboard();
  } catch (error) {
    showMessage(error.message, true);
  }
}

$('#login-tab').addEventListener('click', () => setAuthMode('login'));
$('#register-tab').addEventListener('click', () => setAuthMode('register'));

loginForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  setBusy(loginForm, true);
  try {
    const response = await api('/login', {
      method: 'POST',
      body: JSON.stringify(Object.fromEntries(new FormData(loginForm).entries()))
    });
    loginForm.reset();
    showDashboard(response.dealer);
    await loadDashboard();
  } catch (error) {
    showMessage(error.message, true);
  } finally {
    setBusy(loginForm, false);
  }
});

registerForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  setBusy(registerForm, true);
  try {
    const response = await api('/register', {
      method: 'POST',
      body: JSON.stringify(Object.fromEntries(new FormData(registerForm).entries()))
    });
    registerForm.reset();
    showDashboard(response.dealer);
    showMessage(`নিবন্ধন সম্পন্ন। আপনার ডিলার কোড ${response.dealer.dealerCode}।`);
    await loadDashboard();
  } catch (error) {
    showMessage(error.message, true);
  } finally {
    setBusy(registerForm, false);
  }
});

$('#logout-button').addEventListener('click', async () => {
  try {
    await api('/logout', { method: 'POST', body: '{}' });
    showAuth();
    showMessage('নিরাপদে লগআউট হয়েছে।');
  } catch (error) {
    showMessage(error.message, true);
  }
});

$('#entry-kind').addEventListener('change', fillEntryFormOptions);
entryForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const payload = buildEntryPayload(entryForm);
  setBusy(entryForm, true);
  try {
    const result = await api('/entries', { method: 'POST', body: JSON.stringify(payload) });
    entryForm.reset();
    entryForm.elements.paidAmount.removeAttribute('data-touched');
    $('#entry-date').value = dateInputValue();
    fillEntryFormOptions();
    showMessage(result.message || 'এন্ট্রি সংরক্ষিত হয়েছে।');
    await loadDashboard();
  } catch (error) {
    showMessage(error.message, true);
  } finally {
    setBusy(entryForm, false);
  }
});

$('#period-form').addEventListener('submit', (event) => {
  event.preventDefault();
  loadDashboard();
});
$('#month-filter').addEventListener('change', (event) => setPeriodFromMonth(event.target.value));
for (const dateField of [$('#from-date'), $('#to-date')]) {
  dateField.addEventListener('change', () => {
    $('#month-filter').value = '';
  });
}
$('#refresh-button').addEventListener('click', loadDashboard);

$('#save-edit').addEventListener('click', async () => {
  const form = $('#edit-form');
  if (!form.reportValidity()) return;
  const entryId = form.elements.entryId.value;
  const original = entryCache.get(Number(entryId));
  if (!original) {
    editDialog.close();
    showMessage('এই এন্ট্রি আর পাওয়া যাচ্ছে না। তালিকা রিফ্রেশ করুন।', true);
    return;
  }
  const payload = Object.fromEntries(new FormData(form).entries());
  payload.kind = original.kind;
  payload.trackStock = Boolean(original.stockDeltaMilli);
  if (original.kind === 'collection') {
    payload.relatedEntryId = String(original.relatedEntryId);
  }
  try {
    await api(`/entries/${entryId}`, { method: 'PUT', body: JSON.stringify(payload) });
    editDialog.close();
    showMessage('সংশোধন সংরক্ষিত হয়েছে।');
    await loadDashboard();
  } catch (error) {
    showMessage(error.message, true);
  }
});

editDialog.addEventListener('click', (event) => {
  if (event.target === editDialog) editDialog.close();
});

$('#footer-year').textContent = String(new Date().getFullYear());
setDefaultPeriod();
fillEntryFormOptions();

api('/session')
  .then(({ dealer }) => {
    if (!dealer) {
      showAuth();
      return;
    }
    showDashboard(dealer);
    return loadDashboard();
  })
  .catch((error) => {
    showAuth();
    showMessage(error.message, true);
  });

// Keep the full sale amount as the default collection; dealers can change it when there is a due.
$('#entry-kind').addEventListener('change', () => {
  if (entryKind.value === 'sale') {
    const amount = entryForm.elements.amount.value;
    if (!entryForm.elements.paidAmount.dataset.touched) entryForm.elements.paidAmount.value = amount;
  }
});
entryForm.elements.amount.addEventListener('input', () => {
  if (entryKind.value === 'sale' && !entryForm.elements.paidAmount.dataset.touched) {
    entryForm.elements.paidAmount.value = entryForm.elements.amount.value;
  }
});
entryForm.elements.paidAmount.addEventListener('input', (event) => {
  event.currentTarget.dataset.touched = 'true';
});

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js', { scope: './' })
    .catch((error) => console.error('Service worker registration failed:', error instanceof Error ? error.message : 'UnknownError'));
}
