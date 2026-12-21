(() => {
  const dataElement = document.getElementById('publication-citations');
  if (!dataElement) return;
  const records = JSON.parse(dataElement.textContent);
  async function copy(button, kind, id) {
    const value = records[id]?.[kind];
    if (!value) return;
    const article = button.closest('.publication-item');
    const status = article.querySelector('.citation-copy-status');
    try {
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard unavailable');
      await navigator.clipboard.writeText(value);
      article.querySelector('.citation-manual-copy')?.remove();
      status.textContent = kind === 'bibtex' ? 'BibTeX copied.' : 'Citation copied.';
    } catch {
      let field = article.querySelector('.citation-manual-copy');
      if (!field) {
        field = document.createElement('textarea');
        field.className = 'citation-manual-copy';
        field.readOnly = true;
        field.rows = 5;
        field.setAttribute('aria-label', 'Citation for manual copying');
        article.querySelector('.publication-content').append(field);
      }
      field.value = value;
      field.focus();
      field.select();
      status.textContent = 'Select and copy the text below.';
    }
  }
  for (const [selector, kind, attribute] of [
    ['[data-copy-citation]', 'citation', 'copyCitation'],
    ['[data-copy-bibtex]', 'bibtex', 'copyBibtex']
  ]) {
    document.querySelectorAll(selector).forEach(button => {
      button.hidden = false;
      button.addEventListener('click', () => copy(button, kind, button.dataset[attribute]));
    });
  }
})();
