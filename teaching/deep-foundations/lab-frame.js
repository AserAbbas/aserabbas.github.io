// Keep the original standalone HTML usable both in class and as an offline download.
(() => {
  const frame = document.getElementById('foundation-lab');
  if (!frame) return;
  let observer, current;
  function attach() {
    const doc = frame.contentDocument;
    if (!doc || !doc.body || doc.URL === 'about:blank') return;
    if (doc === current) return;
    current = doc;
    function fit() {
      const height = Math.ceil(doc.body.getBoundingClientRect().bottom) + 4;
      if (height > 200) frame.style.height = height + 'px';
    }
    if (observer) observer.disconnect();
    observer = new ResizeObserver(fit);
    observer.observe(doc.body);
    fit();
    const step = doc.getElementById('step-water');
    if (step) {
      const open = document.getElementById('open-sand');
      const reveal = () => frame.scrollIntoView({block:'start',behavior:'instant'});
      doc.addEventListener('sand-part', ({detail: second}) => {
        if (open) open.href = second ? 'demo.html#drainage' : 'demo.html';
        history.replaceState(null, '', location.pathname + location.search + (second ? '#drainage' : ''));
        fit();
        reveal();
      });
      doc.addEventListener('click', event => {
        const jump = event.target.closest('a[href="#samples"],a[href="#plot"]');
        if (!jump) return;
        event.preventDefault();
        const el = doc.getElementById(jump.hash.slice(1));
        if (doc.fullscreenElement) el.scrollIntoView();
        else window.scrollBy({top: frame.getBoundingClientRect().top + el.getBoundingClientRect().top - 95, behavior:'instant'});
      });
      if (location.hash === '#drainage') step.click();
    }
    // When the shear lab returns to the controls, bring the frame back into view.
    const back = doc.querySelector('#next');
    if (back && doc.querySelector('#samples')) {
      back.addEventListener('click', () => frame.scrollIntoView({block: 'start'}));
    }
  }
  frame.addEventListener('load', attach);
  if (frame.contentDocument?.readyState === 'complete') attach();
})();
