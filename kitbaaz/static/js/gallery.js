// All photos of a kit, on its page: swipe, or choose one of the small ones below.
// Without JavaScript the strip can still be swiped or scrolled.
for (const gallery of document.querySelectorAll('[data-gallery]')) {
  const strip = gallery.querySelector('.gallery__strip');
  const thumbs = [...gallery.querySelectorAll('.gallery__thumbs button')];
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  thumbs.forEach((thumb, i) =>
    thumb.addEventListener('click', () =>
      strip.scrollTo({ left: i * strip.clientWidth, behavior: calm.matches ? 'auto' : 'smooth' }),
    ),
  );
  strip.addEventListener(
    'scroll',
    () => {
      const now = Math.round(strip.scrollLeft / strip.clientWidth);
      thumbs.forEach((thumb, i) => (i === now ? thumb.setAttribute('aria-current', 'true') : thumb.removeAttribute('aria-current')));
    },
    { passive: true },
  );
}
