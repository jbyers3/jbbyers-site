// The lab: Miru's live snapshot and the Shiru incident walkthrough.
// All text from data files goes in with textContent, never as HTML.
(function () {
  'use strict';
  var inline = window.LAB_DATA || null; // used only by offline previews

  function el(tag, attrs, kids) {
    var n = document.createElement(tag);
    if (attrs) for (var k in attrs) {
      if (k === 'text') n.textContent = attrs[k];
      else if (k === 'class') n.className = attrs[k];
      else n.setAttribute(k, attrs[k]);
    }
    (kids || []).forEach(function (c) { if (c) n.appendChild(c); });
    return n;
  }
  function clear(n) { while (n.firstChild) n.removeChild(n.firstChild); }
  function getJSON(url) {
    return fetch(url, { cache: 'no-store' }).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    });
  }
  function ago(iso) {
    var mins = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
    if (!isFinite(mins)) return null;
    if (mins < 1) return 'just now';
    if (mins === 1) return '1 minute ago';
    if (mins < 60) return mins + ' minutes ago';
    var h = Math.round(mins / 60);
    return h === 1 ? '1 hour ago' : h + ' hours ago';
  }

  /* ---------------- Miru ---------------- */
  var STATUSES = ['critical', 'warning', 'healthy'];
  var filter = 'all', snap = null;
  var feed = document.getElementById('feed'), tally = document.getElementById('tally'),
      board = document.getElementById('board'), stamp = document.getElementById('stamp');

  function loadMiru() {
    if (inline) return Promise.resolve({ data: inline.miru, live: !inline.miru.sample });
    return getJSON('/lab/data/miru.json')
      .then(function (d) { return { data: d, live: true }; })
      .catch(function () { return getJSON('/lab/data/sample.json').then(function (d) { return { data: d, live: false }; }); });
  }

  function renderMiru(res) {
    snap = res.data;
    var age = (Date.now() - new Date(snap.generated_at).getTime()) / 60000;
    feed.className = 'feed';
    if (!res.live) { feed.classList.add('sample'); feed.textContent = 'Saved sample (live feed offline)'; }
    else if (age > 20) { feed.classList.add('stale'); feed.textContent = 'Live feed is behind'; }
    else { feed.classList.add('live'); feed.textContent = 'Live'; }

    var counts = { all: snap.signals.length };
    STATUSES.forEach(function (s) { counts[s] = snap.signals.filter(function (r) { return r.status === s; }).length; });
    clear(tally);
    [['all', 'All readings']].concat(STATUSES.map(function (s) { return [s, s[0].toUpperCase() + s.slice(1)]; }))
      .forEach(function (pair) {
        var b = el('button', { type: 'button', 'aria-pressed': String(filter === pair[0]) },
          [el('span', { text: pair[1] }), el('b', { text: String(counts[pair[0]] || 0) })]);
        b.addEventListener('click', function () { filter = pair[0]; renderMiru(res); });
        tally.appendChild(el('li', null, [b]));
      });

    clear(board);
    var rows = snap.signals.filter(function (r) { return filter === 'all' || r.status === filter; });
    rows.sort(function (a, b) { return STATUSES.indexOf(a.status) - STATUSES.indexOf(b.status); });
    rows.forEach(function (r) {
      var value = String(r.value) + (r.unit ? ' ' + r.unit : '');
      board.appendChild(el('tr', null, [
        el('td', null, [document.createTextNode(String(r.source)), el('span', { class: 'res', text: String(r.resource) })]),
        el('td', { class: 'metric', text: String(r.metric).replace(/_/g, ' ') }),
        el('td', { class: 'val', text: value }),
        el('td', null, [el('span', { class: 'st st-' + (STATUSES.indexOf(r.status) > -1 ? r.status : 'unknown'), text: String(r.status) })])
      ]));
    });
    if (!rows.length) board.appendChild(el('tr', null, [el('td', { colspan: '4', text: 'No readings with this status right now.' })]));

    var when = ago(snap.generated_at);
    stamp.textContent = res.live
      ? 'Collected ' + (when || 'recently') + '. This page checks for a new run every minute.'
      : 'Showing a saved sample of Miru’s demo readings.';
  }

  function refresh() {
    loadMiru().then(renderMiru).catch(function () {
      feed.className = 'feed stale'; feed.textContent = 'Couldn’t reach Miru';
      clear(board); board.appendChild(el('tr', null, [el('td', { colspan: '4', text: 'Readings are unavailable right now.' })]));
    });
  }
  refresh();
  if (!inline) setInterval(function () { if (!document.hidden) refresh(); }, 60000);

  /* ---------------- Shiru ---------------- */
  var picker = document.getElementById('picker'), box = document.getElementById('case');
  var incidents = [], current = null;

  function loadShiru() {
    return inline ? Promise.resolve(inline.shiru) : getJSON('/lab/data/shiru-incidents.json');
  }

  function renderPicker() {
    clear(picker);
    incidents.forEach(function (inc) {
      var b = el('button', { type: 'button', class: 'pick', 'aria-pressed': String(current === inc) },
        [el('small', { text: inc.id + ', ' + inc.severity }), el('span', { text: inc.title })]);
      b.addEventListener('click', function () { current = inc; renderPicker(); renderCase(); box.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' }); });
      picker.appendChild(b);
    });
  }

  function lineList(lines) {
    return el('ul', { class: 'lines' }, lines.map(function (t) { return el('li', { text: t }); }));
  }

  function renderCase() {
    var inc = current; clear(box);
    var left = el('div'), right = el('div');

    left.appendChild(el('h3', { text: inc.title }));
    left.appendChild(el('p', { class: 'meta', text: inc.id + ' in ' + inc.app + '. ' + inc.description }));
    left.appendChild(el('p', { class: 'label', text: 'What Shiru looked at' }));
    left.appendChild(el('ul', { class: 'lines' }, inc.signals.map(function (s) {
      var why = s.cited ? 'Cited as evidence' : s.status === 'healthy' ? 'Healthy, so not used as evidence' : '';
      return el('li', { class: s.status === 'healthy' ? 'calm' : '' }, [
        document.createTextNode(s.text),
        why ? el('span', { class: 'why' + (s.cited ? ' cited' : ''), text: why }) : null
      ]);
    })));
    var ctx = (inc.recent_changes || []).map(function (c) { return 'Recent change: ' + c; })
      .concat((inc.maintenance_windows || []).map(function (m) { return 'Maintenance: ' + m; }));
    if (ctx.length) {
      left.appendChild(el('p', { class: 'label', text: 'Context it was given' }));
      left.appendChild(el('ul', { class: 'ctx' }, ctx.map(function (t) { return el('li', { text: t }); })));
    }

    right.appendChild(el('p', { class: 'label', text: 'Competing explanations, ranked' }));
    right.appendChild(el('ol', { class: 'hyp' }, inc.hypotheses.map(function (h) {
      return el('li', null, [
        el('div', { class: 'h-top' }, [
          el('span', { class: 'h-cause' }, [el('span', { class: 'h-rank', text: String(h.rank) }), document.createTextNode(h.cause)]),
          el('span', { class: 'like', text: h.likelihood + ' likelihood' })
        ]),
        lineList(h.evidence),
        el('ul', { class: 'steps' }, h.next_steps.map(function (s) { return el('li', { text: s }); }))
      ]);
    })));
    if (inc.at_risk && inc.at_risk.length) {
      right.appendChild(el('div', { class: 'risk' }, [
        el('p', { class: 'label', text: 'At risk, but not the cause' }), lineList(inc.at_risk)
      ]));
    }
    right.appendChild(callForm(inc));
    box.appendChild(el('div', { class: 'case' }, [left, right]));
  }

  function callForm(inc) {
    var form = el('form', { class: 'call', novalidate: '' });
    var fs = el('fieldset');
    fs.appendChild(el('legend', { text: 'Your call' }));
    var opts = inc.hypotheses.map(function (h) { return [String(h.rank), h.rank + '. ' + h.cause]; })
      .concat([['0', 'None of these. The cause is something else.']]);
    opts.forEach(function (o) {
      var id = 'pick-' + inc.id + '-' + o[0];
      var input = el('input', { type: 'radio', name: 'choice', value: o[0], id: id });
      fs.appendChild(el('label', { class: 'opt', for: id }, [input, el('span', { text: o[1] })]));
    });
    form.appendChild(fs);
    form.appendChild(el('label', { for: 'tried', text: 'What would you check first, and why?' }));
    var ta = el('textarea', { id: 'tried', name: 'tried', maxlength: '500', placeholder: 'For example: pull the blocking chain and see whose session sits at the head.' });
    form.appendChild(ta);
    var btn = el('button', { type: 'submit', class: 'btn', disabled: '' }, [el('span', { text: 'Close the incident' })]);
    var hint = el('span', { class: 'hint', text: 'Pick an explanation and write at least a sentence to close.' });
    form.appendChild(el('div', { class: 'call-row' }, [btn, hint]));
    var out = el('div', { 'aria-live': 'polite' });
    form.appendChild(out);

    function ready() {
      var choice = form.querySelector('input[name="choice"]:checked');
      return choice && ta.value.trim().length >= 15 ? choice : null;
    }
    form.addEventListener('input', function () { if (ready()) btn.removeAttribute('disabled'); else btn.setAttribute('disabled', ''); });
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var choice = ready(); if (!choice) return;
      var rank = Number(choice.value);
      var picked = rank === 0 ? 'None of the above (a cause Shiru didn’t list)' : inc.hypotheses.filter(function (h) { return h.rank === rank; })[0].cause;
      Array.prototype.forEach.call(form.elements, function (f) { f.disabled = true; });
      clear(out);
      var again = el('button', { type: 'button', class: 'linkbtn', text: 'Work it again' });
      again.addEventListener('click', renderCase);
      out.appendChild(el('div', { class: 'record' }, [
        el('h4', { text: 'Incident closed' }),
        el('dl', null, [
          el('dt', { text: 'Incident' }), el('dd', { text: inc.id + ', ' + inc.title }),
          el('dt', { text: 'Your call' }), el('dd', { text: picked }),
          el('dt', { text: 'First check' }), el('dd', { text: ta.value.trim() }),
          el('dt', { text: 'Closed' }), el('dd', { text: new Date().toLocaleString() })
        ]),
        el('p', { class: 'hint', text: 'In Shiru, this record goes into an audit trail and becomes memory: the next similar incident starts with what you found. Here it stays in your browser.' }),
        again
      ]));
    });
    return form;
  }

  loadShiru().then(function (d) {
    incidents = d.incidents || [];
    renderPicker();
  }).catch(function () {
    box.textContent = 'The walkthrough couldn’t load. Try refreshing the page.';
  });
})();
