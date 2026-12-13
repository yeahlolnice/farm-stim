// Google Tag Manager, loaded from this file so the CSP needs no inline script.
// Sprout Rush's own container first, then the shared yeahlolnice.com container, so the roll-up GA4 property sees this site too.
(function () {
  var ids = [
    'GTM-PTSPCPNG', // Sprout Rush's own container (game events -> its GA4 property)
    'GTM-W5SZSFFV' // shared yeahlolnice.com container
  ];
  var dataLayer = (window.dataLayer = window.dataLayer || []);
  dataLayer.push({ 'gtm.start': Date.now(), event: 'gtm.js' });
  ids.forEach(function (id) {
    var s = document.createElement('script');
    s.async = true;
    s.src = 'https://www.googletagmanager.com/gtm.js?id=' + encodeURIComponent(id);
    document.head.appendChild(s);
  });
})();
