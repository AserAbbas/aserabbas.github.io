// Keep the original standalone HTML usable both in class and as an offline download.
(() => {
  const frame = document.getElementById('foundation-lab');
  if (!frame) return;
  let observer;
  function attach() {
    const doc = frame.contentDocument;
    if (!doc || !doc.body || doc.URL === 'about:blank') return;
    function fit() {
      const height = Math.ceil(doc.body.getBoundingClientRect().bottom) + 4;
      if (height > 200) frame.style.height = height + 'px';
    }
    if (observer) observer.disconnect();
    observer = new ResizeObserver(fit);
    observer.observe(doc.body);
    fit();
    // When the shear lab returns to the controls, bring the frame back into view.
    const back = doc.querySelector('#next');
    if (back && doc.querySelector('#samples')) {
      back.addEventListener('click', () => frame.scrollIntoView({block: 'start'}));
    }
  }
  frame.addEventListener('load', attach);
  if (frame.contentDocument?.readyState === 'complete') attach();
})();
