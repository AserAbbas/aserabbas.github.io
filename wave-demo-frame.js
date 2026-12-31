(() => {
  const frame = document.querySelector('.wave-demo-frame');
  if (!frame) return;
  window.addEventListener('message', event => {
    if (event.source !== frame.contentWindow || event.origin !== location.origin) return;
    if (event.data?.type !== 'wave-demo-height') return;
    const height = Number(event.data.height);
    if (Number.isFinite(height) && height > 250 && height < 6000) frame.style.height = Math.ceil(height + 4) + 'px';
  });
})();
