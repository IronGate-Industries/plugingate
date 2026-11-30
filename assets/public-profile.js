const api = new URL('https://plugingate-api.byronvareladiaz.workers.dev/v1/profiles');
const params = new URLSearchParams(location.search);
const status = document.getElementById('status');
const result = document.getElementById('result');

function element(tag, text) {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
}

function showProfile(profile) {
  const card = document.createElement('article');
  card.append(element('h2', '@' + profile.username));
  if (profile.publicEmail) {
    const email = element('p', 'Public email: ' + profile.publicEmail);
    card.append(email);
  }
  if (profile.badges.length) {
    card.append(element('h3', 'Badges'));
    for (const badge of profile.badges) {
      const label = element('span', badge);
      label.className = 'badge';
      card.append(label);
    }
  }
  result.append(card);
  document.title = '@' + profile.username + ' | PlugGate';
}

const accountNumber = location.pathname.match(/^\/people\/([1-9][0-9]*)\/?$/)?.[1];
const username = params.get('username');
if (accountNumber || username !== null) {
  status.textContent = 'Loading…';
  api.searchParams.set(accountNumber ? 'accountNumber' : 'username', accountNumber ?? username);
  try {
    const response = await fetch(api, { credentials: 'omit', cache: 'no-store' });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Unable to load profiles.');
    status.textContent = '';
    showProfile(data.profile);
    if (!accountNumber && data.profile.accountNumber) {
      history.replaceState(null, '', '/people/' + encodeURIComponent(data.profile.accountNumber));
    }
  } catch (error) {
    status.textContent = error.message || 'Unable to load profiles.';
  }
}
else {
  location.replace('/repo/');
}
