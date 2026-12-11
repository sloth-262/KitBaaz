// Every admin page.

// One tap, one request: the Sheet takes a few seconds to answer.
document.addEventListener('submit', (e) => {
  const form = e.target;
  if (form.method !== 'post') return;
  if (form.dataset.sent) return e.preventDefault();
  form.dataset.sent = '1';
  const button = e.submitter;
  if (button?.classList.contains('btn')) button.textContent = 'অপেক্ষা করুন…';
});

// Coming back with the browser's Back button: allow sending again.
window.addEventListener('pageshow', (e) => {
  if (e.persisted) location.reload();
});
