// The window logic. It can only talk to the main process through window.sewaguide (see preload.js).
// Text is always inserted with textContent, never innerHTML, so typed text cannot run as code.

const api = window.sewaguide;
const byId = (id) => document.getElementById(id);

function showScreen(id) {
  for (const screen of document.querySelectorAll('.screen')) {
    screen.hidden = screen.id !== id;
  }
}

function setMessage(text) {
  byId('message').textContent = text || '';
}

async function start() {
  const result = await api.hasAccount();
  showScreen(result.value ? 'screen-login' : 'screen-create');
}

async function createAccount() {
  const password = byId('create-password').value;
  const confirm = byId('create-confirm').value;
  if (password !== confirm) {
    setMessage('The two passwords are not the same.');
    return;
  }
  const result = await api.createAccount(password);
  if (!result.ok) {
    setMessage(result.error);
    return;
  }
  byId('create-password').value = '';
  byId('create-confirm').value = '';
  setMessage('');
  await openMain();
}

async function unlock() {
  const result = await api.unlock(byId('login-password').value);
  byId('login-password').value = '';
  if (!result.ok) {
    setMessage(result.error);
    return;
  }
  setMessage('');
  await openMain();
}

async function lock() {
  await api.lock();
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
  const serviceResult = await api.getService();
  if (!serviceResult.ok) {
    setMessage(serviceResult.error);
    return;
  }
  byId('service-name').textContent = serviceResult.value.name_en;
  renderQuestions(serviceResult.value);

  const profileResult = await api.getProfile();
  byId('profile-name').value = profileResult.ok && profileResult.value.fullName ? profileResult.value.fullName : '';

  showScreen('screen-main');
}

async function showChecklist() {
  const facts = {};
  for (const input of document.querySelectorAll('#questions input[type="radio"]:checked')) {
    facts[input.name] = input.value;
  }
  const result = await api.buildChecklist(facts);
  if (!result.ok) {
    setMessage(result.error);
    return;
  }
  setMessage('');
  fillList('list-required', result.value.required);
  fillList('list-unknown', result.value.needsAnswer);
  fillList('list-not-required', result.value.notRequired);
  byId('checklist').hidden = false;
}

async function saveProfile() {
  const result = await api.saveProfile({ fullName: byId('profile-name').value });
  setMessage(result.ok ? 'Saved on this computer.' : result.error);
}

byId('create-button').addEventListener('click', createAccount);
byId('login-button').addEventListener('click', unlock);
byId('lock-button').addEventListener('click', lock);
byId('checklist-button').addEventListener('click', showChecklist);
byId('profile-save').addEventListener('click', saveProfile);

// Tell the main process the user is active (so auto-lock does not fire while they work).
document.addEventListener('click', () => api.touch());
document.addEventListener('keydown', () => api.touch());

api.onAutoLocked(() => {
  byId('checklist').hidden = true;
  setMessage('Locked after a period of inactivity.');
  showScreen('screen-login');
});

start();
