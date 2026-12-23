const app = document.getElementById('app');
const topbar = document.getElementById('topbar');
let me = null;

// --- Helpers ---
const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

async function api(path, { method = 'GET', body } = {}) {
  const res = await fetch(`/api${path}`, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && path !== '/login') {
    me = null;
    render();
  }
  if (!res.ok) throw new Error(data.error || 'Something went wrong');
  return data;
}

function toast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toast.t);
  toast.t = setTimeout(() => (el.hidden = true), 2500);
}

function timeAgo(sqlDate) {
  const secs = (Date.now() - new Date(sqlDate.replace(' ', 'T') + 'Z')) / 1000;
  if (secs < 60) return 'just now';
  const units = [['y', 31536000], ['mo', 2592000], ['w', 604800], ['d', 86400], ['h', 3600], ['m', 60]];
  for (const [label, size] of units) if (secs >= size) return `${Math.floor(secs / size)}${label}`;
}

const avatar = (u, size = '') =>
  `<span class="avatar ${size}" style="background:${esc(u.color || '#0a66c2')}">${esc(u.avatar)}</span>`;
const catAvatar = (c, size = '') => `<span class="avatar cat-avatar ${size}">${esc(c.avatar)}</span>`;
const userLink = (id, name) => `<a href="#/profile/${id}" class="name">${esc(name)}</a>`;

function formData(form) {
  return Object.fromEntries(new FormData(form).entries());
}

// --- Views ---
function authView() {
  topbar.hidden = true;
  app.innerHTML = `
    <section class="auth">
      <div>
        <a class="logo">Linked<span>Cat</span></a>
        <h1>Welcome to your professional cat community</h1>
        <p class="muted">Show off your cat's résumé, endorse their skills, find a trusted sitter, and connect with other owners.</p>
        <div class="hero-cats">🐈🐈‍⬛😺</div>
      </div>
      <div class="card">
        <div class="tabs">
          <button class="btn primary" data-tab="login">Sign in</button>
          <button class="btn" data-tab="signup">Join now</button>
        </div>
        <form id="auth-form">
          <label data-signup hidden>Full name<input name="name" autocomplete="name"></label>
          <label>Email<input name="email" type="email" required autocomplete="email" value="maya@example.com"></label>
          <label>Password<input name="password" type="password" required minlength="6" autocomplete="current-password" value="meow1234"></label>
          <p class="error" id="auth-error"></p>
          <button class="btn primary" style="width:100%;justify-content:center">Continue</button>
          <p class="muted" style="margin-top:12px">Demo login is prefilled: maya@example.com / meow1234</p>
        </form>
      </div>
    </section>`;

  let mode = 'login';
  const form = document.getElementById('auth-form');
  app.querySelectorAll('[data-tab]').forEach((b) =>
    b.addEventListener('click', () => {
      mode = b.dataset.tab;
      app.querySelectorAll('[data-tab]').forEach((x) => x.classList.toggle('primary', x === b));
      form.querySelector('[data-signup]').hidden = mode !== 'signup';
      if (mode === 'signup') {
        form.email.value = '';
        form.password.value = '';
      }
    })
  );
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      me = await api(mode === 'login' ? '/login' : '/signup', { method: 'POST', body: formData(form) });
      location.hash = mode === 'signup' ? '#/me' : '#/feed';
      render();
    } catch (err) {
      document.getElementById('auth-error').textContent = err.message;
    }
  });
}

function miniProfile() {
  return `
    <div class="card flush mini-profile">
      <div class="banner" style="background:${esc(me.color)}"></div>
      ${avatar(me)}
      <div class="body">
        <h3>${userLink(me.id, me.name)}</h3>
        <p class="muted">${esc(me.headline)}</p>
      </div>
    </div>`;
}

function postCard(p) {
  return `
    <article class="card" data-post="${p.id}">
      <div class="post-head">
        ${avatar(p)}
        <div class="grow">
          ${userLink(p.user_id, p.name)}
          <div class="muted">${esc(p.headline)}</div>
          <div class="muted">${timeAgo(p.created_at)}</div>
        </div>
        ${p.user_id === me.id ? `<button class="btn ghost small" data-action="delete-post" title="Delete post">✕</button>` : ''}
      </div>
      ${p.cat_name ? `<div class="cat-tag">${esc(p.cat_avatar)} featuring ${esc(p.cat_name)}</div>` : ''}
      <div class="post-body">${esc(p.body)}</div>
      <div class="post-stats">${p.purrs ? `😻 ${p.purrs} purr${p.purrs === 1 ? '' : 's'}` : ''}${p.comments.length ? ` · ${p.comments.length} comment${p.comments.length === 1 ? '' : 's'}` : ''}&nbsp;</div>
      <div class="post-actions">
        <button class="btn ghost ${p.purred_by_me ? 'on' : ''}" data-action="purr">😻 Purr</button>
        <button class="btn ghost" data-action="focus-comment">💬 Comment</button>
      </div>
      <div class="comments">
        ${p.comments.map((c) => `
          <div class="comment">
            ${avatar(c, 'sm')}
            <div class="bubble">${userLink(c.user_id, c.name)} <span class="muted">· ${timeAgo(c.created_at)}</span><div>${esc(c.body)}</div></div>
          </div>`).join('')}
        <form class="comment-form" data-action="comment">
          <input name="body" placeholder="Add a comment…" required>
          <button class="btn small">Post</button>
        </form>
      </div>
    </article>`;
}

async function bindPosts(container, reload) {
  container.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-action]');
    const post = e.target.closest('[data-post]');
    if (!btn || !post) return;
    const id = post.dataset.post;
    if (btn.dataset.action === 'purr') {
      const { purred } = await api(`/posts/${id}/purr`, { method: 'POST' });
      if (purred) toast('Purr sent 😻');
      reload();
    } else if (btn.dataset.action === 'focus-comment') {
      post.querySelector('.comment-form input').focus();
    } else if (btn.dataset.action === 'delete-post') {
      await api(`/posts/${id}`, { method: 'DELETE' });
      reload();
    }
  });
  container.addEventListener('submit', async (e) => {
    if (e.target.dataset.action !== 'comment') return;
    e.preventDefault();
    const id = e.target.closest('[data-post]').dataset.post;
    await api(`/posts/${id}/comments`, { method: 'POST', body: formData(e.target) });
    reload();
  });
}

async function feedView() {
  const [posts, profile, gigs, network] = await Promise.all([
    api('/feed'), api(`/users/${me.id}`), api('/gigs'), api('/network'),
  ]);
  app.innerHTML = `
    <div class="layout">
      <aside class="left stack">
        ${miniProfile()}
        <div class="card">
          <p class="muted">Connections</p><h3>${network.connections.length}</h3>
          <p class="muted" style="margin-top:8px">Cats on your profile</p><h3>${profile.cats.length}</h3>
        </div>
      </aside>
      <section class="stack">
        <form class="card" id="composer">
          <div class="row top">
            ${avatar(me)}
            <textarea class="grow" name="body" placeholder="Share a win, a question, or a cat update…" required></textarea>
          </div>
          <div class="row between" style="margin-top:10px">
            <select name="cat_id" style="width:auto">
              <option value="">No cat tagged</option>
              ${profile.cats.map((c) => `<option value="${c.id}">${esc(c.avatar)} ${esc(c.name)}</option>`).join('')}
            </select>
            <button class="btn primary">Post</button>
          </div>
        </form>
        <div id="posts" class="stack">${posts.map(postCard).join('') || '<div class="card empty">No posts yet.</div>'}</div>
      </section>
      <aside class="right stack">
        <div class="card">
          <h2>People you may know</h2>
          ${network.suggestions.slice(0, 4).map((u) => `
            <div class="list-item">${avatar(u, 'sm')}<div class="grow">${userLink(u.id, u.name)}<div class="muted">${esc(u.headline)}</div></div></div>`).join('') || '<p class="muted">You know everyone!</p>'}
          <a href="#/network">See all →</a>
        </div>
        <div class="card">
          <h2>Latest gigs</h2>
          ${gigs.gigs.slice(0, 3).map((g) => `<div class="list-item"><div><div class="gig-kind">${esc(g.kind)}</div><a href="#/gigs">${esc(g.title)}</a><div class="muted">${esc(g.location)}</div></div></div>`).join('')}
        </div>
      </aside>
    </div>`;

  document.getElementById('composer').addEventListener('submit', async (e) => {
    e.preventDefault();
    await api('/posts', { method: 'POST', body: formData(e.target) });
    toast('Posted!');
    feedView();
  });
  bindPosts(document.getElementById('posts'), feedView);
}

function connectionButton(u) {
  switch (u.connection) {
    case 'connected': return `<button class="btn" data-conn="remove" data-user="${u.id}">✓ Connected</button>`;
    case 'pending_sent': return `<button class="btn" data-conn="remove" data-user="${u.id}">Pending · Withdraw</button>`;
    case 'pending_received': return `<button class="btn primary" data-conn="add" data-user="${u.id}">Accept</button>`;
    default: return `<button class="btn primary" data-conn="add" data-user="${u.id}">＋ Connect</button>`;
  }
}

async function handleConnClick(e, reload) {
  const btn = e.target.closest('[data-conn]');
  if (!btn) return false;
  const { connection } = await api(`/connections/${btn.dataset.user}`, {
    method: btn.dataset.conn === 'add' ? 'POST' : 'DELETE',
  });
  toast({ connected: 'You are now connected 🤝', pending_sent: 'Invitation sent', none: 'Connection removed' }[connection]);
  reload();
  return true;
}

function catCard(c, isMine) {
  return `
    <div class="cat-card" data-cat="${c.id}">
      <div class="row top">
        ${catAvatar(c)}
        <div class="grow">
          <h3>${esc(c.name)}</h3>
          <div>${esc(c.title)}</div>
          <div class="muted">${[c.breed, c.age].filter(Boolean).map(esc).join(' · ')}</div>
          ${c.bio ? `<p style="margin-top:6px">${esc(c.bio)}</p>` : ''}
        </div>
        ${isMine ? `<button class="btn ghost small" data-action="delete-cat" title="Remove cat">✕</button>` : ''}
      </div>
      <ul class="skills">
        ${c.skills.map((s) => `
          <li>
            <span><strong>${esc(s.name)}</strong> <span class="muted">· ${s.endorsements} endorsement${s.endorsements === 1 ? '' : 's'}</span></span>
            ${isMine ? '' : `<button class="btn small ${s.endorsed_by_me ? 'primary' : ''}" data-action="endorse" data-skill="${s.id}">${s.endorsed_by_me ? '✓ Endorsed' : 'Endorse'}</button>`}
          </li>`).join('') || '<li class="muted">No skills listed yet.</li>'}
      </ul>
      ${isMine ? `
        <form class="row" data-action="add-skill" style="margin-top:8px">
          <input name="name" placeholder="Add a skill (e.g. Expert Napper)" required>
          <button class="btn small">Add</button>
        </form>` : ''}
    </div>`;
}

async function profileView(id) {
  const u = await api(`/users/${id}`);
  const isMine = u.id === me.id;
  const reload = () => profileView(id);
  const signal = newView();

  app.innerHTML = `
    <div class="layout two">
      <section class="stack">
        <div class="card flush">
          <div class="profile-banner" style="background:linear-gradient(120deg, ${esc(u.color)}, #f4a261)"></div>
          <div class="profile-main">
            ${avatar(u, 'lg')}
            <h1>${esc(u.name)}</h1>
            <div>${esc(u.headline)}</div>
            <div class="muted">${esc(u.location)}${u.location ? ' · ' : ''}<a href="#/network">${u.connection_count} connection${u.connection_count === 1 ? '' : 's'}</a></div>
            <div class="actions">
              ${isMine
                ? `<button class="btn primary" data-action="edit-profile">Edit profile</button><button class="btn" data-logout>Sign out</button>`
                : `${connectionButton(u)}<a class="btn" href="#/messages/${u.id}">Message</a>`}
            </div>
          </div>
        </div>

        <form class="card" id="edit-profile" hidden>
          <h2>Edit profile</h2>
          <div class="form-grid">
            <label class="full">Headline<input name="headline" value="${esc(u.headline)}" maxlength="200"></label>
            <label>Location<input name="location" value="${esc(u.location)}"></label>
            <label>Avatar emoji<input name="avatar" value="${esc(u.avatar)}" maxlength="8"></label>
            <label class="full">About<textarea name="about">${esc(u.about)}</textarea></label>
          </div>
          <div class="row"><button class="btn primary">Save</button><button type="button" class="btn" data-action="cancel-edit">Cancel</button></div>
        </form>

        ${u.about ? `<div class="card"><h2>About</h2><p style="white-space:pre-wrap">${esc(u.about)}</p></div>` : ''}

        <div class="card" id="cats">
          <div class="row between"><h2>Cats</h2>${isMine ? `<button class="btn small" data-action="show-add-cat">＋ Add cat</button>` : ''}</div>
          ${u.cats.map((c) => catCard(c, isMine)).join('') || `<p class="muted">${isMine ? 'Add your first cat to start building their résumé.' : 'No cats listed yet.'}</p>`}
          ${isMine ? `
            <form id="add-cat" class="cat-card" hidden>
              <h3>Add a cat</h3>
              <div class="form-grid">
                <label>Name<input name="name" required></label>
                <label>Emoji<input name="avatar" value="🐱" maxlength="8"></label>
                <label>Breed<input name="breed"></label>
                <label>Age<input name="age" placeholder="e.g. 3 years"></label>
                <label class="full">Job title<input name="title" placeholder="e.g. Director of Lap Warming"></label>
                <label class="full">Bio<textarea name="bio"></textarea></label>
              </div>
              <button class="btn primary">Add cat</button>
            </form>` : ''}
        </div>

        <div class="stack" id="profile-posts">
          <div class="card"><h2>Activity</h2>${u.posts.length ? '' : '<p class="muted">No posts yet.</p>'}</div>
          ${u.posts.map(postCard).join('')}
        </div>
      </section>
      <aside class="right">${miniProfile()}</aside>
    </div>`;

  bindPosts(document.getElementById('profile-posts'), reload);

  app.addEventListener('click', async (e) => {
    if (await handleConnClick(e, reload)) return;
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    const action = btn.dataset.action;
    if (action === 'edit-profile') document.getElementById('edit-profile').hidden = false;
    if (action === 'cancel-edit') document.getElementById('edit-profile').hidden = true;
    if (action === 'show-add-cat') {
      const f = document.getElementById('add-cat');
      f.hidden = !f.hidden;
      if (!f.hidden) f.name.focus();
    }
    if (action === 'endorse') {
      const { endorsed } = await api(`/skills/${btn.dataset.skill}/endorse`, { method: 'POST' });
      toast(endorsed ? 'Endorsed! 🐾' : 'Endorsement removed');
      reload();
    }
    if (action === 'delete-cat') {
      await api(`/cats/${btn.closest('[data-cat]').dataset.cat}`, { method: 'DELETE' });
      reload();
    }
  }, { signal });

  app.addEventListener('submit', async (e) => {
    const form = e.target;
    if (form.id === 'edit-profile') {
      e.preventDefault();
      me = await api('/me', { method: 'PUT', body: formData(form) });
      updateNav();
      toast('Profile updated');
      reload();
    } else if (form.id === 'add-cat') {
      e.preventDefault();
      await api('/cats', { method: 'POST', body: formData(form) });
      toast('Cat added 🐱');
      reload();
    } else if (form.dataset.action === 'add-skill') {
      e.preventDefault();
      await api(`/cats/${form.closest('[data-cat]').dataset.cat}/skills`, { method: 'POST', body: formData(form) });
      reload();
    }
  }, { signal });
}

function personCard(u, button = '') {
  return `
    <div class="person">
      ${avatar(u)}
      ${userLink(u.id, u.name)}
      <div class="headline">${esc(u.headline)}</div>
      ${button}
    </div>`;
}

async function networkView() {
  const n = await api('/network');
  app.innerHTML = `
    <div class="stack">
      ${n.incoming.length ? `
        <div class="card">
          <h2>Invitations (${n.incoming.length})</h2>
          ${n.incoming.map((u) => `
            <div class="list-item">
              ${avatar(u)}
              <div class="grow">${userLink(u.id, u.name)}<div class="muted">${esc(u.headline)}</div></div>
              <button class="btn ghost" data-conn="remove" data-user="${u.id}">Ignore</button>
              <button class="btn primary" data-conn="add" data-user="${u.id}">Accept</button>
            </div>`).join('')}
        </div>` : ''}
      <div class="card">
        <h2>Your connections (${n.connections.length})</h2>
        <div class="people">${n.connections.map((u) => personCard(u, `<a class="btn small" href="#/messages/${u.id}">Message</a>`)).join('') || '<p class="muted">No connections yet. Start with the suggestions below.</p>'}</div>
      </div>
      <div class="card">
        <h2>People you may know</h2>
        <div class="people">${n.suggestions.map((u) => personCard(u, `<button class="btn small" data-conn="add" data-user="${u.id}">＋ Connect</button>`)).join('') || '<p class="muted">No suggestions right now.</p>'}</div>
      </div>
    </div>`;
  app.addEventListener('click', (e) => handleConnClick(e, networkView), { signal: newView() });
}

async function gigsView(kind = '') {
  const { gigs, kinds } = await api(`/gigs?kind=${encodeURIComponent(kind)}`);
  const reload = () => gigsView(kind);
  const signal = newView();
  app.innerHTML = `
    <div class="layout two">
      <section class="card">
        <h2>Gigs for cat people</h2>
        <div class="chips" style="margin:12px 0">
          <button class="chip ${kind ? '' : 'active'}" data-kind="">All</button>
          ${kinds.map((k) => `<button class="chip ${k === kind ? 'active' : ''}" data-kind="${esc(k)}">${esc(k)}</button>`).join('')}
        </div>
        ${gigs.map((g) => `
          <div class="gig" data-gig="${g.id}">
            <div class="row top">
              ${avatar({ avatar: g.poster_avatar, color: g.poster_color })}
              <div class="grow">
                <div class="gig-kind">${esc(g.kind)}</div>
                <h3>${esc(g.title)}</h3>
                <div class="muted">${userLink(g.poster_id, g.poster_name)} · ${esc(g.location)} · ${esc(g.pay)}</div>
                <p style="margin-top:6px">${esc(g.description)}</p>
                <div class="muted">${timeAgo(g.created_at)} · ${g.applicant_count} applicant${g.applicant_count === 1 ? '' : 's'}</div>
                ${g.applicants ? `
                  <div style="margin-top:8px">
                    ${g.applicants.map((a) => `<div class="list-item">${avatar(a, 'sm')}<div class="grow">${userLink(a.id, a.name)}${a.note ? `<div class="muted">"${esc(a.note)}"</div>` : ''}</div><a class="btn small" href="#/messages/${a.id}">Message</a></div>`).join('')}
                  </div>` : ''}
              </div>
              <div>
                ${g.poster_id === me.id
                  ? `<button class="btn ghost small" data-action="delete-gig">Remove</button>`
                  : g.applied_by_me
                    ? `<button class="btn" disabled>✓ Applied</button>`
                    : `<button class="btn primary" data-action="apply">Apply</button>`}
              </div>
            </div>
            <form class="row" data-action="apply-form" hidden style="margin-top:10px">
              <input name="note" placeholder="Add a short note for the poster (optional)" maxlength="500">
              <button class="btn primary small">Send application</button>
            </form>
          </div>`).join('') || '<p class="muted">No gigs in this category yet.</p>'}
      </section>
      <aside class="right-col">
        <form class="card" id="new-gig">
          <h2>Post a gig</h2>
          <label>Title<input name="title" required placeholder="e.g. Need a sitter for New Year's"></label>
          <label>Type<select name="kind">${kinds.map((k) => `<option>${esc(k)}</option>`).join('')}</select></label>
          <label>Location<input name="location" value="${esc(me.location)}"></label>
          <label>Pay<input name="pay" placeholder="e.g. $35/visit"></label>
          <label>Description<textarea name="description"></textarea></label>
          <button class="btn primary">Post gig</button>
        </form>
      </aside>
    </div>`;

  app.addEventListener('click', async (e) => {
    const chip = e.target.closest('[data-kind]');
    if (chip) return gigsView(chip.dataset.kind);
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    const id = btn.closest('[data-gig]').dataset.gig;
    if (btn.dataset.action === 'apply') {
      const form = btn.closest('[data-gig]').querySelector('[data-action="apply-form"]');
      form.hidden = !form.hidden;
      if (!form.hidden) form.note.focus();
    } else if (btn.dataset.action === 'delete-gig') {
      await api(`/gigs/${id}`, { method: 'DELETE' });
      reload();
    }
  }, { signal });

  app.addEventListener('submit', async (e) => {
    if (e.target.dataset.action !== 'apply-form') return;
    e.preventDefault();
    await api(`/gigs/${e.target.closest('[data-gig]').dataset.gig}/apply`, { method: 'POST', body: formData(e.target) });
    toast('Application sent 🐾');
    reload();
  }, { signal });

  document.getElementById('new-gig').addEventListener('submit', async (e) => {
    e.preventDefault();
    await api('/gigs', { method: 'POST', body: formData(e.target) });
    toast('Gig posted');
    reload();
  });
}

async function messagesView(otherId) {
  const convos = await api('/messages');
  const thread = otherId ? await api(`/messages/${otherId}`) : null;
  const convoList = [...convos];
  if (thread && !convoList.some((c) => c.id === thread.user.id)) {
    convoList.unshift({ ...thread.user, last_body: 'New conversation' });
  }

  app.innerHTML = `
    <div class="card flush messaging">
      <div class="convos">
        <div class="thread-head"><h2 style="margin:0">Messaging</h2></div>
        ${convoList.map((c) => `
          <a class="convo ${thread && c.id === thread.user.id ? 'active' : ''}" href="#/messages/${c.id}">
            ${avatar(c)}
            <div class="grow"><strong>${esc(c.name)}</strong><div class="preview">${esc(c.last_body)}</div></div>
          </a>`).join('') || '<div class="empty">No conversations yet. Message someone from their profile.</div>'}
      </div>
      <div class="thread">
        ${thread ? `
          <div class="thread-head row">${avatar(thread.user, 'sm')}<div>${userLink(thread.user.id, thread.user.name)}<div class="muted">${esc(thread.user.headline)}</div></div></div>
          <div class="thread-body" id="thread-body">
            ${thread.messages.map((m) => `<div class="msg ${m.sender_id === me.id ? 'mine' : ''}" title="${esc(m.created_at)}">${esc(m.body)}</div>`).join('') || '<div class="empty">Say hello 👋</div>'}
          </div>
          <form class="thread-form" id="send-form">
            <input name="body" placeholder="Write a message…" required autocomplete="off">
            <button class="btn primary">Send</button>
          </form>` : '<div class="empty">Select a conversation</div>'}
      </div>
    </div>`;

  if (thread) {
    const body = document.getElementById('thread-body');
    body.scrollTop = body.scrollHeight;
    const form = document.getElementById('send-form');
    form.body.focus();
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      await api(`/messages/${otherId}`, { method: 'POST', body: formData(form) });
      messagesView(otherId);
    });
  }
}

async function searchView(term) {
  const { users, cats } = await api(`/search?q=${encodeURIComponent(term)}`);
  app.innerHTML = `
    <div class="stack">
      <div class="card">
        <h2>People matching "${esc(term)}"</h2>
        ${users.map((u) => `<div class="list-item">${avatar(u)}<div class="grow">${userLink(u.id, u.name)}<div class="muted">${esc(u.headline)} · ${esc(u.location)}</div></div></div>`).join('') || '<p class="muted">No people found.</p>'}
      </div>
      <div class="card">
        <h2>Cats matching "${esc(term)}"</h2>
        ${cats.map((c) => `<div class="list-item">${catAvatar(c)}<div class="grow"><strong>${esc(c.name)}</strong> · ${esc(c.title)}<div class="muted">${esc(c.breed)} · owned by ${userLink(c.owner_id, c.owner_name)}</div></div></div>`).join('') || '<p class="muted">No cats found.</p>'}
      </div>
    </div>`;
}

// --- Router ---
// Views that listen on #app call newView() so listeners from the previous render are removed.
let viewController = new AbortController();
function newView() {
  viewController.abort();
  viewController = new AbortController();
  return viewController.signal;
}

function updateNav() {
  document.getElementById('nav-avatar').textContent = me.avatar;
  const section = location.hash.split('/')[1] || 'feed';
  document.querySelectorAll('[data-nav]').forEach((a) =>
    a.classList.toggle('active', a.dataset.nav === section || (section === 'profile' && a.dataset.nav === 'me' && location.hash === `#/profile/${me.id}`))
  );
}

async function render() {
  newView();
  if (!me) return authView();
  topbar.hidden = false;
  updateNav();
  const [, section, arg] = location.hash.split('/');
  try {
    switch (section) {
      case 'profile': return await profileView(arg);
      case 'me': return await profileView(me.id);
      case 'network': return await networkView();
      case 'gigs': return await gigsView();
      case 'messages': return await messagesView(arg);
      case 'search': return await searchView(decodeURIComponent(arg || ''));
      default: return await feedView();
    }
  } catch (err) {
    if (me) app.innerHTML = `<div class="card empty">${esc(err.message)}</div>`;
  }
}

document.getElementById('search-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const term = document.getElementById('search-input').value.trim();
  if (term) location.hash = `#/search/${encodeURIComponent(term)}`;
});

document.addEventListener('click', async (e) => {
  if (e.target.closest('[data-logout]')) {
    await api('/logout', { method: 'POST' });
    me = null;
    render();
  }
});

window.addEventListener('hashchange', render);

me = await api('/me');
render();
