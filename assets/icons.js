(function () {
  const SYMBOLS = `
    <symbol id="ic-rain" viewBox="0 0 24 24">
      <path d="M7 15h10a4 4 0 0 0 .5-7.97A5.5 5.5 0 0 0 6.8 6.4 3.5 3.5 0 0 0 7 15Z"/>
      <path d="M9 18l-1 3M13 18l-1 3M17 18l-1 3"/>
    </symbol>
    <symbol id="ic-temp" viewBox="0 0 24 24">
      <path d="M14 14.76V5a2 2 0 1 0-4 0v9.76a4 4 0 1 0 4 0Z"/>
      <path d="M12 11v6"/>
      <circle cx="12" cy="17.5" r="1.2" fill="currentColor" stroke="none"/>
    </symbol>
    <symbol id="ic-wind" viewBox="0 0 24 24">
      <path d="M3 9h11.5a2.5 2.5 0 1 0-2.4-3.2"/>
      <path d="M3 13h15a2.5 2.5 0 1 1-2.4 3.2"/>
      <path d="M3 17h7.5a2 2 0 1 1-1.9 2.6"/>
    </symbol>
    <symbol id="ic-waterlog" viewBox="0 0 24 24">
      <path d="M12 3.5C12 3.5 6 10.2 6 14.5a6 6 0 0 0 12 0C18 10.2 12 3.5 12 3.5Z"/>
      <path d="M9.5 15.2a2.8 2.8 0 0 0 2.8 2.3"/>
    </symbol>
    <symbol id="ic-radar" viewBox="0 0 24 24">
      <circle cx="12" cy="12" r="8.5" opacity="0.45"/>
      <circle cx="12" cy="12" r="4.5" opacity="0.7"/>
      <path d="M12 12l5.6-5.6"/>
      <circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none"/>
    </symbol>
    <symbol id="ic-cloud" viewBox="0 0 24 24">
      <path d="M6.5 18h11a4 4 0 0 0 .4-7.98A5.5 5.5 0 0 0 7.2 8.9 3.7 3.7 0 0 0 6.5 18Z"/>
    </symbol>
    <symbol id="ic-pres" viewBox="0 0 24 24">
      <circle cx="12" cy="12" r="8.5"/>
      <path d="M12 12l3.8-3.8"/>
      <path d="M12 4.5v1.6M4.5 12h1.6M19.5 12h-1.6"/>
      <circle cx="12" cy="12" r="1.3" fill="currentColor" stroke="none"/>
    </symbol>
    <symbol id="ic-aqi" viewBox="0 0 24 24">
      <path d="M19 5c-7 0-12 4-12 11a4 4 0 0 0 4 4c7 0 11-5 11-12 0-1.6-.6-3-3-3Z"/>
      <path d="M7 16c3-3 6.5-5 10.5-6.5"/>
    </symbol>
    <symbol id="ic-search" viewBox="0 0 24 24">
      <circle cx="11" cy="11" r="6.8"/>
      <path d="M16.2 16.2L20.5 20.5"/>
    </symbol>
    <symbol id="ic-pin" viewBox="0 0 24 24">
      <circle cx="12" cy="12" r="6.5"/>
      <circle cx="12" cy="12" r="1.8" fill="currentColor" stroke="none"/>
      <path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3"/>
    </symbol>
    <symbol id="ic-globe" viewBox="0 0 24 24">
      <circle cx="12" cy="12" r="8.5"/>
      <path d="M3.8 12h16.4M12 3.5c2.6 2.7 3.8 5.5 3.8 8.5s-1.2 5.8-3.8 8.5c-2.6-2.7-3.8-5.5-3.8-8.5s1.2-5.8 3.8-8.5Z"/>
    </symbol>
    <symbol id="ic-home" viewBox="0 0 24 24">
      <rect x="4" y="4" width="7" height="7" rx="1.8"/>
      <rect x="13" y="4" width="7" height="7" rx="1.8"/>
      <rect x="4" y="13" width="7" height="7" rx="1.8"/>
      <rect x="13" y="13" width="7" height="7" rx="1.8"/>
    </symbol>
    <symbol id="ic-summary" viewBox="0 0 24 24">
      <path d="M4 19h16"/>
      <path d="M6.5 16V11M12 16V6M17.5 16v-3.5"/>
    </symbol>
    <symbol id="ic-station" viewBox="0 0 24 24">
      <path d="M12 20.5s6.5-5.6 6.5-10.8a6.5 6.5 0 1 0-13 0c0 5.2 6.5 10.8 6.5 10.8Z"/>
      <circle cx="12" cy="9.5" r="2.2"/>
    </symbol>
    <symbol id="ic-play" viewBox="0 0 24 24">
      <path d="M7.5 5.5l11 6.5-11 6.5Z" fill="currentColor" stroke="none"/>
    </symbol>
    <symbol id="ic-pause" viewBox="0 0 24 24">
      <rect x="6.5" y="5" width="4" height="14" rx="1.2" fill="currentColor" stroke="none"/>
      <rect x="13.5" y="5" width="4" height="14" rx="1.2" fill="currentColor" stroke="none"/>
    </symbol>
    <symbol id="ic-clock" viewBox="0 0 24 24">
      <circle cx="12" cy="12" r="8.5"/>
      <path d="M12 7.5v4.8l3.2 1.8"/>
    </symbol>
    <symbol id="ic-download" viewBox="0 0 24 24">
      <path d="M12 4.5v10.5M8 11l4 4 4-4"/>
      <path d="M5 18.5h14"/>
    </symbol>
    <symbol id="ic-back" viewBox="0 0 24 24">
      <path d="M15 5.5L8.5 12 15 18.5"/>
    </symbol>
    <symbol id="ic-arrow-up-right" viewBox="0 0 24 24">
      <path d="M7.5 16.5l9-9M9.5 7.5h7v7"/>
    </symbol>
    <symbol id="ic-plus" viewBox="0 0 24 24">
      <path d="M12 6v12M6 12h12"/>
    </symbol>
    <symbol id="ic-minus" viewBox="0 0 24 24">
      <path d="M6 12h12"/>
    </symbol>
    <symbol id="ic-reset" viewBox="0 0 24 24">
      <path d="M4.5 11A7.5 7.5 0 1 1 6.7 16.3"/>
      <path d="M4.5 6.5V11H9"/>
    </symbol>
    <symbol id="ic-expand" viewBox="0 0 24 24">
      <path d="M9 4.5H4.5V9M15 4.5h4.5V9M9 19.5H4.5V15M15 19.5h4.5V15"/>
    </symbol>
    <symbol id="ic-close" viewBox="0 0 24 24">
      <path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>
    </symbol>
    <symbol id="ic-shield-check" viewBox="0 0 24 24">
      <path d="M12 3.5l7 2.8v5.6c0 4.5-3 7.7-7 8.8-4-1.1-7-4.3-7-8.8V6.3l7-2.8Z"/>
      <path d="M9.2 12.2l2 2 3.8-4.2"/>
    </symbol>
    <symbol id="ic-alert" viewBox="0 0 24 24">
      <path d="M12 4L3.5 19h17L12 4Z"/>
      <path d="M12 10v4.2"/>
      <circle cx="12" cy="16.6" r="0.9" fill="currentColor" stroke="none"/>
    </symbol>
    <symbol id="ic-chevron-down" viewBox="0 0 24 24">
      <path d="M6.5 9.5l5.5 5.5 5.5-5.5"/>
    </symbol>
    <symbol id="ic-phone" viewBox="0 0 24 24">
      <rect x="7" y="3.5" width="10" height="17" rx="2.2"/>
      <path d="M11 17.5h2"/>
    </symbol>
    <symbol id="ic-desktop" viewBox="0 0 24 24">
      <rect x="3.5" y="4.5" width="17" height="11.5" rx="2"/>
      <path d="M9 20h6M12 16v4"/>
    </symbol>
    <symbol id="ic-doc" viewBox="0 0 24 24">
      <path d="M7 3.5h7.5L19 8v12.5H7a1.5 1.5 0 0 1-1.5-1.5V5A1.5 1.5 0 0 1 7 3.5Z"/>
      <path d="M14.5 3.5V8H19"/>
      <path d="M9.5 12h6M9.5 15.5h6M9.5 8.5h2.5"/>
    </symbol>
  `;

  function injectSprite() {
    if (document.getElementById('ljgx-sprite')) return;
    const holder = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    holder.setAttribute('id', 'ljgx-sprite');
    holder.setAttribute('aria-hidden', 'true');
    holder.style.position = 'absolute';
    holder.style.width = '0';
    holder.style.height = '0';
    holder.style.overflow = 'hidden';
    holder.innerHTML = SYMBOLS;
    document.body.insertBefore(holder, document.body.firstChild);
  }

  window.svgIcon = function (id, cls) {
    return `<svg class="svg-ic${cls ? ' ' + cls : ''}" aria-hidden="true"><use href="#${id}"></use></svg>`;
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', injectSprite);
  } else {
    injectSprite();
  }
})();
