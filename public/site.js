// Small extras. Every page works without this script.

const greeting = document.getElementById('greeting');
if (greeting) {
  const hour = new Date().getHours();
  const part = hour < 5 || hour >= 18 ? 'evening' : hour < 12 ? 'morning' : 'afternoon';
  greeting.textContent = `Good ${part}, ${greeting.dataset.name}.`;
}

for (const counter of document.querySelectorAll('[data-count-for]')) {
  const field = document.getElementById(counter.dataset.countFor);
  const max = Number(counter.dataset.max);
  const show = () => {
    // Counted as the server does: after trimming, and an emoji is one character.
    const length = [...field.value.trim()].length;
    counter.textContent = `${length.toLocaleString('en-US')} / ${max.toLocaleString('en-US')}`;
    counter.classList.toggle('over', length > max);
  };
  field.addEventListener('input', show);
  show();
}

const account = document.querySelector('.account');
if (account) {
  document.addEventListener('click', (event) => {
    if (!account.contains(event.target)) account.open = false;
  });
  account.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || !account.open) return;
    account.open = false;
    account.querySelector('summary').focus();
  });
}
