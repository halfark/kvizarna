// Přetahování prstem i myší. Krátké ťuknutí zůstává ťuknutím – tažení začne až po posunu o pár bodů.
/** o = { skip: selektor, kde se netahá, start(x, y), move(x, y), end(x, y, zrušeno) } */
export function dragItem(node, o) {
  node.classList.add('drag-item');
  node.addEventListener('pointerdown', (e) => {
    if (e.button > 0 || (o.skip && e.target.closest(o.skip))) return;
    const sx = e.clientX, sy = e.clientY, id = e.pointerId;
    let on = false;
    const move = (ev) => {
      if (ev.pointerId !== id) return;
      if (!on) {
        if (Math.hypot(ev.clientX - sx, ev.clientY - sy) < 7) return;
        on = true;
        node.classList.add('dragging');
        o.start?.(sx, sy);
      }
      ev.preventDefault();
      o.move?.(ev.clientX, ev.clientY);
    };
    const end = (ev) => {
      if (ev.pointerId !== id) return;
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
      if (!on) return;
      node.classList.remove('dragging');
      // Po tažení prohlížeč ještě pošle kliknutí – to už nic dělat nemá.
      const eat = (c) => { c.stopPropagation(); c.preventDefault(); };
      window.addEventListener('click', eat, { capture: true, once: true });
      setTimeout(() => window.removeEventListener('click', eat, true), 60);
      o.end?.(ev.clientX, ev.clientY, ev.type === 'pointercancel');
    };
    window.addEventListener('pointermove', move, { passive: false });
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
  });
}
