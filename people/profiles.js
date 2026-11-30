const api = new URL('https://plugingate-api.byronvareladiaz.workers.dev/v1/profiles');
const params = new URLSearchParams(location.search);
const status = document.getElementById('status');
const result = document.getElementById('result');
const query = document.getElementById('username-query');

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

function showSearch(profiles) {
  const list = document.createElement('ul');
  for (const { username } of profiles) {
    const item = document.createElement('li');
    const link = element('a', '@' + username);
    link.href = '/people/?username=' + encodeURIComponent(username);
    item.append(link);
    list.append(item);
  }
  result.append(list);
  status.textContent = profiles.length ? 'Search results' : 'No matching public profiles.';
}

const username = params.get('username');
const search = params.get('q');
query.value = search ?? '';
if (username !== null || search) {
  status.textContent = 'Loading…';
  api.searchParams.set(username !== null ? 'username' : 'q', username ?? search);
  try {
    const response = await fetch(api, { credentials: 'omit', cache: 'no-store' });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Unable to load profiles.');
    status.textContent = '';
    if (username !== null) showProfile(data.profile);
    else showSearch(data.profiles);
  } catch (error) {
    status.textContent = error.message || 'Unable to load profiles.';
  }
}
