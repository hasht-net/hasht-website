(function () {
  'use strict';

  var form = document.getElementById('theme-demo-controls');
  var demo = document.getElementById('theme-demo');
  var caption = document.getElementById('theme-demo-caption');
  if (!form || !demo || !caption) return;

  var palettes = { dusk: 'Dusk', forest: 'Forest', sunset: 'Sunset', classic: 'Classic' };
  var styles = { bubbles: 'Bubbles', 'two-sided': 'Two-sided bubbles', flat: 'Flat' };

  function updatePreview() {
    var palette = form.elements.palette.value;
    var style = form.elements.messageStyle.value;
    var expanded = form.elements.expand.checked;
    demo.dataset.palette = palette;
    demo.dataset.style = style;
    demo.dataset.expanded = String(expanded);
    caption.textContent = palettes[palette] + ' · ' + styles[style] + ' · ' + (expanded ? 'Whole interface' : 'Conversation only');
    demo.setAttribute('aria-label', 'Illustrative Hasht chat: ' + caption.textContent);
  }

  form.addEventListener('submit', function (event) { event.preventDefault(); });
  form.addEventListener('change', updatePreview);
  updatePreview();
})();
