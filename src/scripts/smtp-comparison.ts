function initializeComparison(root: HTMLElement): void {
  const options = Array.from(root.querySelectorAll<HTMLInputElement>('input[name="peer"]'));
  const selectedIds = () => options.filter(option => option.checked).map(option => option.value).join(',');

  function followLocation(): void {
    const url = new URL(location.href);
    const fragment = url.hash.slice(1);
    // Earlier links named both the library and the spoke, e.g. #go-mail-protocol.
    const oldPeer = options.find(option => fragment === option.value || fragment.startsWith(option.value + '-'));
    if (oldPeer) {
      const section = fragment.slice(oldPeer.value.length + 1) || 'comparison-chart';
      const oldAxis = document.getElementById(section)?.matches('.world-checks');
      if (section === 'comparison-chart' || section === 'checks' || oldAxis) {
        if (!url.searchParams.has('peers')) url.searchParams.set('peers', oldPeer.value);
        url.hash = oldAxis ? section + '-' + oldPeer.value : section;
      }
    }

    const peers = url.searchParams.get('peers')?.split(',');
    const target = document.getElementById(url.hash.slice(1));
    for (const option of options) {
      option.checked = peers?.includes(option.value) ?? option.defaultChecked;
    }
    // A direct link to a library's row or example must also reveal its trace.
    const owner = target?.closest<HTMLElement>('[data-library]')?.dataset.library;
    const linkedOption = options.find(option => option.value === owner);
    if (linkedOption && !linkedOption.checked) {
      linkedOption.checked = true;
      url.searchParams.set('peers', selectedIds());
    }
    if (url.href !== location.href) history.replaceState(history.state, '', url);
    if (target && root.contains(target)) {
      const details = target.closest('details');
      if (details) details.open = true;
      target.scrollIntoView({ block: 'start' });
    }
  }

  root.querySelector('.world-picker')?.addEventListener('change', () => {
    const url = new URL(location.href);
    url.searchParams.set('peers', selectedIds());
    url.hash = '';
    history.pushState(null, '', url);
  });

  // Open the table even when its fragment is already in the address bar.
  root.addEventListener('click', event => {
    if (!(event.target instanceof Element) || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const link = event.target.closest('a[href^="#"]');
    const fragment = link?.getAttribute('href');
    const target = fragment ? document.getElementById(fragment.slice(1)) : null;
    const details = target?.closest('details');
    if (details && root.contains(details)) {
      if (link?.matches('.world-axis, .world-score, .world-open-point')) {
        for (const other of root.querySelectorAll<HTMLDetailsElement>('details.world-spoke[open]')) {
          if (other !== details) other.open = false;
        }
      }
      details.open = true;
      const focus = target instanceof HTMLTableRowElement ? target : details.querySelector('summary');
      focus?.focus({ preventScroll: true });
    }
  });

  window.addEventListener('popstate', followLocation);
  window.addEventListener('hashchange', followLocation);
  followLocation();
}

const comparison = document.querySelector<HTMLElement>('[data-smtp-comparison]');
if (comparison) initializeComparison(comparison);
