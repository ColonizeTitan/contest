// Fills in who runs the site, from the administration screen. The policy text itself needs no script.
fetch('/api/state').then((r) => r.json()).then((d) => { const o = d.settings && d.settings.operator; if (!o) return;
  for (const el of document.querySelectorAll('[data-op]')) { const v = o[el.dataset.op]; if (!v) continue; if (el.dataset.op === 'email') { const a = document.createElement('a'); a.href = 'mailto:' + v; a.textContent = v; el.replaceChildren(a); } else el.textContent = v; } }).catch(() => {});
