/* Keep navigation boxes at their normal-text width while labels become italic. */
(function () {
  'use strict';
  const links = Array.from(document.querySelectorAll('.site-nav__links a[data-label]'));
  if (!links.length) return;
  let frame = null;
  function measure() {
    frame = null;
    links.forEach(link => {
      link.style.width = '';
      link.style.fontStyle = 'normal';
      const width = link.getBoundingClientRect().width;
      link.style.width = width + 'px';
      link.style.fontStyle = '';
    });
  }
  function schedule() {
    if (frame === null) frame = requestAnimationFrame(measure);
  }
  measure();
  window.addEventListener('resize', schedule, { passive: true });
  if (document.fonts?.ready?.then) document.fonts.ready.then(schedule);
})();
