(() => {
  const form = document.getElementById('directory-search');
  const input = document.getElementById('directory-query');
  const panel = document.getElementById('directory-results');
  const api = new URL('https://plugingate-api.byronvareladiaz.workers.dev/v1/profiles');
  let pending;
  let repositories = [];

  function group(title, entries, emptyMessage) {
    const heading = document.createElement('h2');
    heading.textContent = title;
    panel.append(heading);
    if (!entries.length) {
      const message = document.createElement('p');
      message.textContent = emptyMessage;
      panel.append(message);
      return;
    }
    const list = document.createElement('ul');
    for (const { label, href } of entries) {
      const item = document.createElement('li');
      const link = document.createElement('a');
      link.textContent = label;
      link.href = href;
      item.append(link);
      list.append(item);
    }
    panel.append(list);
  }

  async function search() {
    pending?.abort();
    const query = input.value.trim().toLowerCase();
    panel.replaceChildren();
    panel.hidden = !query;
    if (!query) return;
    const request = new AbortController();
    pending = request;
    const matches = repositories.filter(repo =>
      (repo.name + ' ' + (repo.description || '')).toLowerCase().includes(query)
    ).slice(0, 20);
    group('Repositories', matches.map(repo => ({
      label: repo.name,
      href: '/repo/?id=' + encodeURIComponent(repo.id)
    })), 'No matching repositories.');

    const username = query.replace(/^@/, '');
    if (!/^[a-z0-9][a-z0-9_-]{0,31}$/.test(username)) {
      group('Users', [], 'Search by username.');
      return;
    }
    const status = document.createElement('p');
    status.textContent = 'Searching users…';
    panel.append(status);
    try {
      const url = new URL(api);
      url.searchParams.set('q', username);
      const response = await fetch(url, { signal: request.signal, credentials: 'omit' });
      if (!response.ok) throw new Error('User search unavailable.');
      const { profiles } = await response.json();
      if (request.signal.aborted) return;
      status.remove();
      group('Users', profiles.map(profile => ({
        label: '@' + profile.username,
        href: profile.accountNumber
          ? '/people/' + encodeURIComponent(profile.accountNumber)
          : '/people/?username=' + encodeURIComponent(profile.username)
      })), 'No matching public profiles.');
    } catch {
      if (!request.signal.aborted) status.textContent = 'User search is temporarily unavailable.';
    }
  }

  form.addEventListener('submit', event => {
    event.preventDefault();
    search();
  });
  form.addEventListener('keydown', event => {
    if (event.key !== 'Escape') return;
    pending?.abort();
    panel.hidden = true;
    input.focus();
  });
  document.addEventListener('pointerdown', event => {
    if (form.contains(event.target)) return;
    pending?.abort();
    panel.hidden = true;
  });
  document.addEventListener('plugGateRepositoriesLoaded', event => {
    repositories = event.detail;
    if (!panel.hidden) search();
  });
})();
