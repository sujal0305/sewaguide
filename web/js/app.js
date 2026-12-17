// The website logic. Personal details are handled only here, in the browser, through SewaWebVault.
// The web server is asked only for public content, and (optionally) receives a problem report.
// Text is always inserted with textContent, never innerHTML, so typed text cannot run as code.

const vault = new SewaWebVault.WebVault({ storage: window.localStorage });
const byId = (id) => document.getElementById(id);

let currentService = null;

function showScreen(id) {
  for (const screen of document.querySelectorAll('.screen')) {
    screen.hidden = screen.id !== id;
  }
}

function setMessage(text) {
  byId('message').textContent = text || '';
}

async function getJson(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error('Could not load content (' + response.status + ')');
  return response.json();
}

function start() {
  showScreen(vault.hasVault() ? 'screen-login' : 'screen-create');
}

async function createAccount() {
  const password = byId('create-password').value;
  if (password !== byId('create-confirm').value) {
    setMessage('The two passwords are not the same.');
    return;
  }
  try {
    setMessage('Creating your private account...');
    await vault.create(password);
    byId('create-password').value = '';
    byId('create-confirm').value = '';
    setMessage('');
    await openMain();
  } catch (error) {
    setMessage(error.message);
  }
}

async function unlock() {
  try {
    setMessage('Unlocking...');
    await vault.unlock(byId('login-password').value);
    byId('login-password').value = '';
    setMessage('');
    await openMain();
  } catch (error) {
    byId('login-password').value = '';
    setMessage(error.message);
  }
}

function lock() {
  vault.lock();
  byId('checklist').hidden = true;
  showScreen('screen-login');
}

function renderQuestions(service) {
  const container = byId('questions');
  container.textContent = '';
  for (const question of service.questions) {
    const fieldset = document.createElement('fieldset');
    const legend = document.createElement('legend');
    legend.textContent = question.text_en;
    fieldset.appendChild(legend);

    for (const option of question.options) {
      const label = document.createElement('label');
      const input = document.createElement('input');
      input.type = 'radio';
      input.name = question.id;
      input.value = option;
      label.appendChild(input);
      label.appendChild(document.createTextNode(' ' + option));
      fieldset.appendChild(label);
    }
    container.appendChild(fieldset);
  }
}

function fillList(listId, documents) {
  const list = byId(listId);
  list.textContent = '';
  for (const doc of documents) {
    const item = document.createElement('li');
    item.textContent = doc.name_en;
    const source = document.createElement('span');
    source.className = 'source';
    source.textContent = 'Source: ' + doc.source + ' | Verified: ' + doc.verified;
    item.appendChild(source);
    list.appendChild(item);
  }
}

async function openMain() {
  try {
    const list = await getJson('/api/services');
    currentService = await getJson('/api/services/' + encodeURIComponent(list[0].id));
  } catch (error) {
    setMessage(error.message);
    return;
  }
  byId('service-name').textContent = currentService.name_en;
  renderQuestions(currentService);
  byId('profile-name').value = vault.getData().profile.fullName || '';
  showScreen('screen-main');
}

function showChecklist() {
  const facts = {};
  for (const input of document.querySelectorAll('#questions input[type="radio"]:checked')) {
    facts[input.name] = input.value;
  }
  // The checklist is worked out here in the browser, using the shared engine.
  const result = SewaEngine.buildChecklist(currentService, facts);
  fillList('list-required', result.required);
  fillList('list-unknown', result.needsAnswer);
  fillList('list-not-required', result.notRequired);
  byId('checklist').hidden = false;
}

async function saveProfile() {
  try {
    const data = vault.getData();
    data.profile = { fullName: byId('profile-name').value.slice(0, 100) };
    await vault.saveData(data);
    setMessage('Saved in this browser (encrypted).');
  } catch (error) {
    setMessage(error.message);
  }
}

function downloadBackup() {
  const blob = new Blob([vault.exportBackup()], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'sewaguide-backup.json';
  link.click();
  URL.revokeObjectURL(url);
}

async function restoreBackup(event) {
  const file = event.target.files[0];
  if (!file) return;
  try {
    vault.importBackup(await file.text());
    setMessage('Backup restored. Enter your password to unlock.');
    showScreen('screen-login');
  } catch (error) {
    setMessage(error.message);
  }
}

async function sendReport() {
  const comment = byId('report-comment').value.trim();
  if (!comment) {
    setMessage('Please write a short comment first.');
    return;
  }
  try {
    const response = await fetch('/api/report', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ serviceId: currentService.id, comment }),
    });
    if (!response.ok) throw new Error('The report could not be sent.');
    byId('report-comment').value = '';
    setMessage('Thank you. Your report was sent (service and comment only).');
  } catch (error) {
    setMessage(error.message);
  }
}

byId('create-button').addEventListener('click', createAccount);
byId('login-button').addEventListener('click', unlock);
byId('lock-button').addEventListener('click', lock);
byId('checklist-button').addEventListener('click', showChecklist);
byId('profile-save').addEventListener('click', saveProfile);
byId('backup-button').addEventListener('click', downloadBackup);
byId('report-button').addEventListener('click', sendReport);
byId('restore-file-create').addEventListener('change', restoreBackup);

document.addEventListener('click', () => vault.touch());
document.addEventListener('keydown', () => vault.touch());

// Lock automatically after a period of inactivity.
setInterval(() => {
  if (vault.checkAutoLock()) {
    byId('checklist').hidden = true;
    setMessage('Locked after a period of inactivity.');
    showScreen('screen-login');
  }
}, 10 * 1000);

start();
