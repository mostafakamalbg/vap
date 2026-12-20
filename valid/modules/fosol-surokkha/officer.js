const API_BASE = './api/officer';
const $ = (selector) => document.querySelector(selector);
const authCard = $('#officer-auth');
const workspace = $('#officer-workspace');
const messageBox = $('#officer-message');
const loginForm = $('#officer-login-form');
const registerForm = $('#officer-register-form');
const catalogForm = $('#catalog-form');
let currentOfficer = null;
let catalog = [];
let selectedProductId = '';
let cropCatalog = [];

function showMessage(message, isError = false) {
  messageBox.textContent = message;
  messageBox.hidden = !message;
  messageBox.classList.toggle('is-error', isError);
}

async function api(path, options = {}) {
  const response = await fetch(`${API_BASE}${path}`, {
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
  if (!response.ok) throw new Error(payload.message || 'অনুরোধ সম্পন্ন হয়নি।');
  return payload;
}

function setAuthMode(mode) {
  const registering = mode === 'register';
  loginForm.hidden = registering;
  registerForm.hidden = !registering;
  $('#officer-login-tab').classList.toggle('is-active', !registering);
  $('#officer-register-tab').classList.toggle('is-active', registering);
  $('#officer-login-tab').setAttribute('aria-selected', String(!registering));
  $('#officer-register-tab').setAttribute('aria-selected', String(registering));
  showMessage('');
}

function showSignedOut() {
  currentOfficer = null;
  workspace.hidden = true;
  authCard.hidden = false;
  $('#officer-identity').hidden = true;
}

function showSignedIn(officer) {
  currentOfficer = officer;
  authCard.hidden = true;
  workspace.hidden = false;
  $('#officer-identity').hidden = false;
  $('#officer-name').textContent = `${officer.name} · ${officer.organizationName}`;
}

function normalizeText(value) {
  return String(value || '').trim().toLocaleLowerCase('bn-BD').replace(/\s+/g, ' ');
}

function safeText(tag, className, value) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  element.textContent = value;
  return element;
}

function productDetails(product) {
  const details = [
    `কোম্পানি: ${product.supplierCompany}`,
    `ধরন: ${product.productTypeLabel}`,
    `সক্রিয় উপাদান / জাত: ${product.activeIngredient}`,
    `ফসল: ${product.crops.join(', ')}`,
    `লক্ষ্য: ${product.targetIssues.join(', ')}`,
    `মাত্রা: ${product.dosage}`,
    `নির্দেশনা: ${product.usageInstructions}`,
    `সুরক্ষা: ${product.safetyNotes}`,
    `লেবেল রেফারেন্স: ${product.labelSource}`
  ];
  return details.join('\n');
}

function matchingProducts() {
  const crop = normalizeText($('#prescription-crop').value);
  const issue = normalizeText($('#prescription-issue').value);
  if (!crop || !issue) return [];
  return catalog.filter((product) => (
    product.targetIssues.some((target) => normalizeText(target) === issue)
    && (product.crops.some((target) => normalizeText(target) === crop)
      || product.crops.some((target) => target === '*'))
    && ['insecticide', 'fungicide', 'herbicide', 'other-agrochemical'].includes(product.productType)
  ));
}

function fillPrescriptionFields(product) {
  $('#prescription-dosage').value = product?.dosage || '';
  $('#prescription-instructions').value = product?.usageInstructions || '';
}

function renderMatches() {
  const matches = matchingProducts();
  const container = $('#matched-products');
  container.replaceChildren();
  $('#no-matches').hidden = matches.length > 0;
  if (!matches.some((product) => product._id === selectedProductId)) {
    selectedProductId = matches[0]?._id || '';
  }
  if (!matches.length) {
    fillPrescriptionFields(null);
    return;
  }

  container.append(safeText('h3', '', 'মিল থাকা উপকরণ — একটি বেছে নিন'));
  for (const product of matches) {
    const label = document.createElement('label');
    label.className = 'catalog-item';
    const radio = document.createElement('input');
    radio.type = 'radio';
    radio.name = 'selectedProduct';
    radio.value = product._id;
    radio.checked = product._id === selectedProductId;
    radio.addEventListener('change', () => {
      selectedProductId = product._id;
      fillPrescriptionFields(product);
    });
    const details = document.createElement('div');
    details.append(
      safeText('strong', '', `${product.productName} · ${product.supplierCompany}`),
      safeText('p', '', `${product.activeIngredient} · ${product.productTypeLabel}`),
      safeText('p', '', `লেবেল মাত্রা: ${product.dosage}`)
    );
    label.append(radio, details);
    container.append(label);
  }
  fillPrescriptionFields(matches.find((product) => product._id === selectedProductId));
}

function renderCatalog() {
  const search = normalizeText($('#catalog-search').value);
  const list = $('#catalog-list');
  list.replaceChildren();
  const filtered = catalog.filter((product) => (
    !search || normalizeText(productDetails(product)).includes(search)
  ));
  $('#catalog-empty').hidden = filtered.length > 0;
  for (const product of filtered) {
    const label = document.createElement('label');
    label.className = 'catalog-item';
    const radio = document.createElement('input');
    radio.type = 'radio';
    radio.name = 'catalogPrescriptionProduct';
    radio.checked = product._id === selectedProductId;
    radio.addEventListener('change', () => {
      selectedProductId = product._id;
      renderMatches();
    });
    const details = document.createElement('div');
    details.append(
      safeText('h3', '', `${product.productName} · ${product.supplierCompany}`),
      safeText('p', '', `${product.productTypeLabel} · ${product.activeIngredient} · ${product.formulation || ''}`),
      safeText('p', '', `ফসল: ${product.crops.join(', ')} · লক্ষ্য: ${product.targetIssues.join(', ')}`),
      safeText('p', '', `লেবেল মাত্রা: ${product.dosage}`),
      safeText('p', '', `নির্দেশনা: ${product.usageInstructions}`),
      safeText('p', '', `সুরক্ষা: ${product.safetyNotes}`),
      safeText('p', '', `উৎস: ${product.labelSource}`)
    );
    label.append(radio, details);
    list.append(label);
  }
}

function populatePrescriptionOptions() {
  const cropSelect = $('#prescription-crop');
  const issueSelect = $('#prescription-issue');
  const previousCrop = cropSelect.value;
  const previousIssue = issueSelect.value;
  const crops = cropCatalog.flatMap((category) => category.crops.map((crop) => crop.name));
  const issues = [...new Set(catalog.flatMap((product) => product.targetIssues))].sort();
  cropSelect.replaceChildren(new Option('ফসল বাছুন', ''));
  issueSelect.replaceChildren(new Option('রোগ / পোকা বাছুন', ''));
  for (const crop of crops) cropSelect.add(new Option(crop, crop));
  for (const issue of issues) issueSelect.add(new Option(issue, issue));
  if (crops.includes(previousCrop)) cropSelect.value = previousCrop;
  if (issues.includes(previousIssue)) issueSelect.value = previousIssue;
  populateVarietyOptions();
  renderMatches();
}

function populateVarietyOptions() {
  const crop = $('#prescription-crop').value;
  const varietySelect = $('#prescription-variety');
  const previousVariety = varietySelect.value;
  const selectedCrop = cropCatalog.flatMap((category) => category.crops).find((item) => item.name === crop);
  const varieties = selectedCrop?.varieties || [];
  varietySelect.replaceChildren(new Option('জাত বাছুন (ঐচ্ছিক)', ''));
  for (const variety of varieties) varietySelect.add(new Option(variety, variety));
  if (varieties.includes(previousVariety)) varietySelect.value = previousVariety;
}

async function loadCatalog() {
  const [response, cropResponse] = await Promise.all([
    api('/catalog'),
    fetch('./data/crops.json', { cache: 'no-store' }).then((result) => {
      if (!result.ok) throw new Error('ফসল ও জাতের তালিকা লোড করা যায়নি।');
      return result.json();
    })
  ]);
  catalog = response.products;
  cropCatalog = cropResponse;
  renderCatalog();
  populatePrescriptionOptions();
}

$('#officer-login-tab').addEventListener('click', () => setAuthMode('login'));
$('#officer-register-tab').addEventListener('click', () => setAuthMode('register'));

loginForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const button = loginForm.querySelector('[type="submit"]');
  button.disabled = true;
  try {
    const result = await api('/login', {
      method: 'POST',
      body: JSON.stringify(Object.fromEntries(new FormData(loginForm).entries()))
    });
    showSignedIn(result.officer);
    await loadCatalog();
    showMessage('অফিসার লগইন সফল হয়েছে।');
  } catch (error) {
    showMessage(error.message, true);
  } finally {
    button.disabled = false;
  }
});

registerForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const button = registerForm.querySelector('[type="submit"]');
  button.disabled = true;
  try {
    const result = await api('/register', {
      method: 'POST',
      body: JSON.stringify(Object.fromEntries(new FormData(registerForm).entries()))
    });
    registerForm.reset();
    showSignedIn(result.officer);
    await loadCatalog();
    showMessage('অফিসার অ্যাকাউন্ট তৈরি হয়েছে।');
  } catch (error) {
    showMessage(error.message, true);
  } finally {
    button.disabled = false;
  }
});

catalogForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const formData = new FormData(catalogForm);
  const payload = Object.fromEntries(formData.entries());
  payload.crops = payload.crops.split(',').map((item) => item.trim()).filter(Boolean);
  payload.targetIssues = payload.targetIssues.split(',').map((item) => item.trim()).filter(Boolean);
  const button = catalogForm.querySelector('[type="submit"]');
  button.disabled = true;
  try {
    await api('/catalog', { method: 'POST', body: JSON.stringify(payload) });
    catalogForm.reset();
    await loadCatalog();
    showMessage('পণ্যটি ফসল সুরক্ষা ক্যাটালগে যোগ হয়েছে।');
  } catch (error) {
    showMessage(error.message, true);
  } finally {
    button.disabled = false;
  }
});

$('#catalog-search').addEventListener('input', renderCatalog);
$('#prescription-crop').addEventListener('change', () => {
  populateVarietyOptions();
  renderMatches();
});
$('#prescription-issue').addEventListener('change', renderMatches);
$('#print-prescription').addEventListener('click', () => window.print());

$('#finalize-prescription').addEventListener('click', () => {
  const form = $('#prescription-form');
  if (!form.reportValidity()) return;
  const product = catalog.find((item) => item._id === selectedProductId);
  if (!product) {
    showMessage('প্রেসক্রিপশনের জন্য লেবেল-তথ্যসহ একটি মিল থাকা পণ্য বাছুন।', true);
    return;
  }
  const data = Object.fromEntries(new FormData(form).entries());
  const output = $('#prescription-output');
  output.replaceChildren(
    safeText('h2', '', 'ফসল সুরক্ষা · মাঠ পরামর্শ শিট'),
    safeText('p', '', `তারিখ: ${new Date().toLocaleDateString('bn-BD')}`),
    safeText('p', '', `কৃষক: ${data.farmerName || '—'} · এলাকা: ${data.fieldLocation || '—'}`),
    safeText('p', '', `ফসল / জাত / পর্যায়: ${data.crop} · ${data.variety || '—'} · ${data.growthStage || '—'}`),
    safeText('p', '', `শনাক্ত সমস্যা: ${data.issue}`),
    safeText('p', '', `পণ্য: ${product.productName} · ${product.supplierCompany} · ${product.activeIngredient}`),
    safeText('p', '', `মাত্রা: ${$('#prescription-dosage').value}`),
    safeText('p', '', `ব্যবহার নির্দেশনা: ${$('#prescription-instructions').value}`),
    safeText('p', '', `মাঠ নোট: ${data.fieldNotes || '—'}`),
    safeText('p', '', `লেবেল রেফারেন্স: ${product.labelSource}`),
    safeText('p', '', `সতর্কতা: ${product.safetyNotes}`)
  );
  output.hidden = false;
  output.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
});

$('#officer-logout').addEventListener('click', async () => {
  try {
    await api('/logout', { method: 'POST', body: '{}' });
    showSignedOut();
    setAuthMode('login');
    showMessage('নিরাপদে লগআউট হয়েছে।');
  } catch (error) {
    showMessage(error.message, true);
  }
});

api('/session')
  .then(({ officer }) => {
    if (!officer) {
      showSignedOut();
      return;
    }
    showSignedIn(officer);
    return loadCatalog();
  })
  .catch((error) => {
    showSignedOut();
    showMessage(error.message, true);
  });

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js', { scope: './' })
    .catch((error) => console.error('Service worker registration failed:', error instanceof Error ? error.message : 'UnknownError'));
}
