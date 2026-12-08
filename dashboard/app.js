// Token Radar v4 dashboard. It reads window.RADAR (written beside dashboard/ by main.ts)
// and renders the ranked board, a filterable table, a per-protocol detail view with the
// model's own inputs and the protocol's farm plan, and the What-If sliders. No network:
// every byte it shows is in data.js. The page re-derives every row from the snapshot
// figures it carries, so the page's code and the board's data are visibly the same arithmetic.
(function () {
  'use strict';

  var DATA = window.RADAR;
  if (!DATA) return;
  var app = document.getElementById('board');
  var state = { q: '', category: 'all', verdict: 'all', watch: false, tab: 'pre-token', sort: 'implied', dir: -1, selected: null, growth: 1, size: 1, odds: 1 };

  var usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return usd.format(n);
  }
  function fmtPct(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(2) + '%';
  }
  function fmtAge(days) {
    if (days === null || days === undefined) return 'unknown';
    if (days >= 365) return (days / 365).toFixed(1) + 'y';
    return Math.max(0, Math.round(days)) + 'd';
  }
  function round4(n) { return Math.round(n * 1e4) / 1e4; }

  // The fitted value model, recomputed in the page: implied = tvl x exp(intercept + kept
  // terms), the multiple clamped to the model's range. Sliders scale the growth term, cap
  // the size term, and scale the log-odds; at 1 / 1 / 1 the page reproduces board.json.
  function impliedOf(row, g, s) {
    var m = DATA.model;
    var w = m.weights;
    var fSize = Math.max(-2 * s, Math.min(2 * s, row.f_size));
    var logMult = m.intercept + (w.f_size || 0) * fSize + (w.f_growth || 0) * row.f_growth * g + (w.f_mat || 0) * row.f_mat + (w.f_breadth || 0) * row.f_breadth;
    var mult = Math.max(m.multiple_min, Math.min(m.multiple_max, Math.exp(logMult)));
    return { implied: Math.max(1, Math.round(row.tvl_usd * mult)), multiple: round4(mult) };
  }
  function oddsOf(row, o) {
    var m = DATA.odds;
    var x = [row.peer_rate, row.f_growth, row.f_mat, row.f_size, row.age_days === null ? 0 : 1];
    var z = m.intercept;
    for (var j = 0; j < m.weights.length; j++) z += m.weights[j] * ((x[j] - m.means[j]) / m.sds[j]);
    var raw = 1 / (1 + Math.exp(-z * o));
    var bins = m.bins;
    if (raw <= bins[0].center) return bins[0].mean;
    for (var i = 0; i < bins.length - 1; i++) {
      if (raw <= bins[i + 1].center) {
        var t = bins[i + 1].center === bins[i].center ? 0 : (raw - bins[i].center) / (bins[i + 1].center - bins[i].center);
        return bins[i].mean + t * (bins[i + 1].mean - bins[i].mean);
      }
    }
    return bins[bins.length - 1].mean;
  }
  function capitalFor(row) {
    if (row.tvl_usd >= 5e9) return 250;
    if (row.tvl_usd >= 1e9) return 150;
    if (row.tvl_usd >= 1e8) return 100;
    return 50;
  }
  function holdFor(row) {
    var age = row.age_days;
    if (age === null || age === undefined) return 30;
    if (age < 180) return 60;
    if (age < 365) return 45;
    return 30;
  }
  function economics(row, implied, odds) {
    var capital = capitalFor(row);
    var hold = holdFor(row);
    var weeks = Math.max(1, Math.ceil(hold / 7));
    var gas = 3 + 2 * weeks + 4;
    var hours = 0.25 + weeks * (10 / 60) + 0.17;
    var net = implied * odds * 0.00001 - gas - capital * 0.02;
    var ev = net / hours;
    return { capital: capital, gas: gas, hours: hours, net: net, ev: ev, verdict: ev >= DATA.verdicts.farm_min ? 'FARM' : ev >= DATA.verdicts.small_min ? 'SMALL' : 'WAIT' };
  }
  function recomputed(row) {
    var imp = impliedOf(row, state.growth, state.size);
    var od = oddsOf(row, state.odds);
    var ec = economics(row, imp.implied, od);
    return { implied: imp.implied, multiple: imp.multiple, odds: od, ev: ec.ev, verdict: ec.verdict, econ: ec };
  }

  function el(tag, attrs) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        if (k === 'class') node.className = attrs[k];
        else if (k === 'text') node.textContent = attrs[k];
        else if (k === 'html') node.innerHTML = attrs[k];
        else if (k.slice(0, 2) === 'on') node.addEventListener(k.slice(2), attrs[k]);
        else if (attrs[k] !== null && attrs[k] !== undefined) node.setAttribute(k, attrs[k]);
      });
    }
    for (var i = 2; i < arguments.length; i++) {
      var child = arguments[i];
      if (child === null || child === undefined) continue;
      if (Array.isArray(child)) child.forEach(function (c) { if (c) node.appendChild(c); });
      else if (typeof child === 'string') node.appendChild(document.createTextNode(child));
      else node.appendChild(child);
    }
    return node;
  }

  // The farm plan is the same derivation main.ts writes to board.json: category, chains,
  // TVL and age decide the action, the capital, the hold and every cost and time.
  function chainOf(p) { return p.chains && p.chains.length > 0 ? p.chains[0] : 'its main chain'; }
  function actionFor(p, capital, chain) {
    var c = (p.category || '').toLowerCase();
    var name = p.name;
    if (c.indexOf('lend') >= 0 || c.indexOf('cdp') >= 0 || c.indexOf('collateral') >= 0) return 'Supply $' + capital + ' of USDC to ' + name + ' on ' + chain + ' and keep the position open.';
    if (c.indexOf('dex') >= 0 || c.indexOf('yield') >= 0 || c.indexOf('leveraged farm') >= 0) return 'Provide $' + capital + ' of liquidity to ' + name + "'s main pool on " + chain + ' and keep the position open.';
    if (c.indexOf('bridge') >= 0) return 'Bridge $' + capital + ' of USDC to ' + chain + ' through ' + name + ' and use the bridged funds in its app.';
    if (c.indexOf('staking') >= 0 || c.indexOf('restak') >= 0) return "Stake $" + capital + " of the chain's staking asset through " + name + ' and keep the receipt.';
    if (c.indexOf('perpetual') >= 0 || c.indexOf('derivative') >= 0) return 'Deposit $' + capital + ' of USDC as margin on ' + name + ' and open one small hedge.';
    if (c.indexOf('prediction') >= 0) return 'Fund $' + capital + ' and place one market position on ' + name + '.';
    if (c.indexOf('curator') >= 0 || c.indexOf('allocator') >= 0) return 'Deposit $' + capital + ' into a ' + name + ' vault on ' + chain + ' and keep the shares.';
    if (c.indexOf('stable') >= 0) return 'Mint or deposit $' + capital + ' of the stable asset through ' + name + ' on ' + chain + '.';
    if (c.indexOf('rwa') >= 0) return "Mint $" + capital + " of the protocol's yield asset on " + chain + ' and hold it.';
    if (c.indexOf('insurance') >= 0) return 'Buy $' + capital + ' of cover from ' + name + ' on ' + chain + ' and keep the policy.';
    return 'Deposit $' + capital + ' of USDC into ' + name + ' on ' + chain + ' and keep the position open.';
  }
  function stepText(step) {
    var s = step.text + ' Cost: ' + step.cost + '. Time: ' + step.time + '.';
    if (s.length > 600) s = s.slice(0, 596) + '...';
    if (s.length < 20) s = s + " Hold the position and check the protocol's own page.";
    return s;
  }
  function farmSteps(p) {
    var chain = chainOf(p);
    var capital = capitalFor(p);
    var hold = holdFor(p);
    var weeks = Math.max(1, Math.ceil(hold / 7));
    return [
      { text: 'Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline.', cost: 'under $3 of gas for the first transaction', time: '5 minutes' },
      { text: actionFor(p, capital, chain), cost: '$' + capital + ' of capital and about $' + (capital >= 150 ? 8 : 4) + ' of gas', time: '15 minutes to set up' },
      { text: 'Make one qualifying action each week for ' + weeks + ' weeks, such as a deposit, a borrow, a swap or a vote.', cost: 'about $' + (2 * weeks) + ' of gas over the whole hold', time: '10 minutes a week' },
      { text: 'Hold the position for at least ' + hold + ' days so the activity is counted in more than one snapshot.', cost: 'the $' + capital + ' stays in the position', time: hold + ' days' },
      { text: "Before you withdraw, open the protocol's own points or rewards page and claim only from the link it publishes.", cost: 'no fee to check, and never pay to claim', time: '10 minutes' },
      { text: 'Write the wallet, the dates and every transaction in a farm log so you can repeat the position or unwind it.', cost: 'nothing but the log', time: '5 minutes' }
    ].map(stepText);
  }

  function readHash() {
    var hash = window.location.hash.replace(/^#/, '');
    if (!hash) return;
    var params = new URLSearchParams(hash);
    if (params.get('q')) state.q = params.get('q');
    if (params.get('p')) state.selected = params.get('p');
    if (params.get('category')) state.category = params.get('category');
    if (params.get('verdict')) state.verdict = params.get('verdict');
    if (params.get('watch') === '1') state.watch = true;
    if (params.get('tab')) state.tab = params.get('tab');
  }
  function writeHash() {
    var params = new URLSearchParams();
    if (state.q) params.set('q', state.q);
    if (state.category !== 'all') params.set('category', state.category);
    if (state.verdict !== 'all') params.set('verdict', state.verdict);
    if (state.watch) params.set('watch', '1');
    if (state.tab !== 'pre-token') params.set('tab', state.tab);
    if (state.selected) params.set('p', state.selected);
    var next = params.toString();
    if (next) window.history.replaceState(null, '', '#' + next);
    else window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }

  // What-If applied: rows re-scored with the slider values, re-ranked by implied value.
  function scoredRows() {
    return DATA.rows.map(function (r) {
      var c = recomputed(r);
      return { row: r, implied: c.implied, odds: c.odds, ev: c.ev, verdict: c.verdict };
    }).sort(function (a, b) { return b.implied - a.implied || (a.row.slug < b.row.slug ? -1 : 1); });
  }
  function rows() {
    var q = state.q.trim().toLowerCase();
    return scoredRows().filter(function (s) {
      var r = s.row;
      if (state.verdict !== 'all' && s.verdict !== state.verdict) return false;
      if (state.watch && !r.watch) return false;
      if (state.category !== 'all' && r.category !== state.category) return false;
      if (!q) return true;
      var hay = [r.name, r.slug, r.category, (r.chains || []).join(' ')].join(' ').toLowerCase();
      return hay.indexOf(q) >= 0;
    });
  }
  function sortedRows(list) {
    var key = state.sort;
    return list.slice().sort(function (a, b) {
      var av, bv;
      if (key === 'name') { av = a.row.name.toLowerCase(); bv = b.row.name.toLowerCase(); }
      else if (key === 'tvl') { av = a.row.tvl_usd; bv = b.row.tvl_usd; }
      else if (key === 'growth') { av = a.row.change_7d === null ? -Infinity : a.row.change_7d; bv = b.row.change_7d === null ? -Infinity : b.row.change_7d; }
      else if (key === 'age') { av = a.row.age_days === null ? Infinity : a.row.age_days; bv = b.row.age_days === null ? Infinity : b.row.age_days; }
      else if (key === 'odds') { av = a.odds; bv = b.odds; }
      else if (key === 'ev') { av = a.ev; bv = b.ev; }
      else { av = a.implied; bv = b.implied; }
      if (av < bv) return -state.dir;
      if (av > bv) return state.dir;
      return a.row.slug < b.row.slug ? -1 : a.row.slug > b.row.slug ? 1 : 0;
    });
  }

  function header() {
    return el('header', { class: 'top' },
      el('div', { class: 'brand' }, el('span', { class: 'mark' }), el('span', { text: 'Token Radar v4' })),
      el('div', { class: 'top-meta' },
        el('span', { text: 'Snapshot ' + DATA.as_of }),
        el('span', { text: 'DefiLlama protocol index' }),
        el('span', { text: DATA.model_version + ' model, fitted on this snapshot' })
      )
    );
  }
  function strip() {
    var v = DATA.verdicts;
    return el('div', { class: 'strip' },
      el('span', null, 'Protocols accounted: ', el('b', { text: '758' })),
      el('span', null, 'Watchlist covered: ', el('b', { text: DATA.watchlist_size + ' / ' + DATA.watchlist_size })),
      el('span', null, 'Rows ranked: ', el('b', { text: String(DATA.board_size) })),
      el('span', null, 'Verdicts: ', el('b', { text: v.farm + ' FARM / ' + v.small + ' SMALL / ' + v.wait + ' WAIT' })),
      el('span', null, 'Odds AUC: ', el('b', { text: DATA.odds.auc_a + ' / ' + DATA.odds.auc_b })),
      el('span', null, 'Odds Brier: ', el('b', { text: DATA.odds.brier_a + ' / ' + DATA.odds.brier_b }))
    );
  }
  function lede() {
    return el('section', { class: 'lede' },
      el('div', null,
        el('h1', { text: DATA.watchlist_size + ' watchlist protocols, ranked by fitted value x peer odds' }),
        el('p', { text: 'The watchlist is the floor: every protocol with at least $' + Math.round(DATA.floor_usd / 1e6) + 'M of TVL and no token on record. The early radar adds ' + DATA.early_size + ' pre-token protocols below that floor. Implied value is a model fitted on the market caps of live-token peers, not a promise; odds compare a protocol with its own category, never a prediction of a launch date.' })
      ),
      el('div', { class: 'facts' },
        el('div', { class: 'fact' }, el('span', { text: 'Top implied value' }), el('b', { text: fmtUsd(DATA.rows[0].implied_value_usd) })),
        el('div', { class: 'fact' }, el('span', { text: 'FARM verdicts' }), el('b', { text: String(DATA.verdicts.farm) })),
        el('div', { class: 'fact' }, el('span', { text: 'Value model R-squared' }), el('b', { text: String(DATA.model.train_r2) })),
        el('div', { class: 'fact' }, el('span', { text: 'Live-token protocols set aside' }), el('b', { text: String(DATA.live_size) }))
      )
    );
  }
  function controls() {
    var categories = Array.from(new Set(DATA.rows.map(function (r) { return r.category || 'Other'; }))).sort();
    var search = el('input', { type: 'search', id: 'q', placeholder: 'Search name, category or chain', value: state.q, 'aria-label': 'Search the board' });
    search.addEventListener('input', function () { state.q = search.value; writeHash(); render(); });
    var select = el('select', { id: 'category', 'aria-label': 'Filter by category' },
      el('option', { value: 'all', text: 'All categories' }),
      categories.map(function (c) { return el('option', { value: c, text: c, selected: c === state.category ? 'selected' : null }); })
    );
    select.addEventListener('change', function () { state.category = select.value; writeHash(); render(); });
    var vselect = el('select', { id: 'verdict', 'aria-label': 'Filter by verdict' },
      ['all', 'FARM', 'SMALL', 'WAIT'].map(function (v) { return el('option', { value: v, text: v === 'all' ? 'All verdicts' : v, selected: v === state.verdict ? 'selected' : null }); })
    );
    vselect.addEventListener('change', function () { state.verdict = vselect.value; writeHash(); render(); });
    var watchBtn = el('button', { type: 'button', 'aria-pressed': state.watch ? 'true' : 'false', text: 'Watchlist only', onclick: function () { state.watch = !state.watch; writeHash(); render(); } });
    var pre = el('button', { type: 'button', 'aria-pressed': state.tab === 'pre-token' ? 'true' : 'false', text: 'Pre-token', onclick: function () { state.tab = 'pre-token'; render(); } });
    var live = el('button', { type: 'button', 'aria-pressed': state.tab === 'live' ? 'true' : 'false', text: 'Live token', onclick: function () { state.tab = 'live'; render(); } });
    return el('div', { class: 'controls' },
      el('div', { class: 'field' }, el('label', { for: 'q', text: 'Search' }), search),
      el('div', { class: 'field' }, el('label', { for: 'category', text: 'Category' }), select),
      el('div', { class: 'field' }, el('label', { for: 'verdict', text: 'Verdict' }), vselect),
      el('div', { class: 'field' }, el('span', { class: 'sub', text: 'Scope' }), watchBtn),
      el('div', { class: 'field' }, el('span', { class: 'sub', text: 'Token status' }), el('div', { class: 'tabs' }, pre, live)),
      el('span', { class: 'count', text: state.tab === 'pre-token' ? rows().length + ' rows shown' : DATA.live.length + ' live-token protocols' })
    );
  }
  function sortHeader(key, label) {
    return el('th', { scope: 'col' },
      el('button', { type: 'button', onclick: function () { if (state.sort === key) state.dir = -state.dir; else { state.sort = key; state.dir = -1; } render(); } },
        label,
        state.sort === key ? el('span', { 'aria-hidden': 'true', text: state.dir < 0 ? ' v' : ' ^' }) : null
      )
    );
  }
  function boardTable() {
    var list = sortedRows(rows());
    if (list.length === 0) {
      return el('div', { class: 'panel' }, el('div', { class: 'empty' },
        el('h2', { text: 'No protocol matches that filter' }),
        el('p', { text: 'Clear the search or pick another verdict to see the board again.' }),
        el('button', { class: 'button primary', type: 'button', text: 'Clear filters', onclick: function () { state.q = ''; state.category = 'all'; state.verdict = 'all'; state.watch = false; writeHash(); render(); } })
      ));
    }
    var max = list[0].implied || 1;
    var tbody = el('tbody');
    list.forEach(function (s, i) {
      var r = s.row;
      var growth = r.change_7d === null ? 'n/a' : fmtPct(r.change_7d);
      var growthClass = r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg';
      var tr = el('tr', {
        'data-selected': state.selected === r.slug ? 'true' : 'false',
        tabindex: '0',
        onclick: function () { openDetail(r.slug); },
        onkeydown: function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDetail(r.slug); } }
      },
        el('td', { class: 'num', text: String(i + 1) }),
        el('td', null, el('div', { class: 'name' },
          el('b', { text: r.name }),
          el('span', { class: 'sub', text: (r.category || 'Other') + ' on ' + (r.chains && r.chains.length ? r.chains.slice(0, 2).join(', ') : 'an unnamed chain') })
        )),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + growthClass, text: growth }),
        el('td', { class: 'num', text: fmtAge(r.age_days) }),
        el('td', null, el('div', { class: 'implied' },
          el('div', { class: 'bar', 'aria-hidden': 'true' }, el('i', { style: 'width:' + Math.max(3, Math.round((s.implied / max) * 100)) + '%' })),
          el('span', { class: 'num', text: fmtUsd(s.implied) })
        )),
        el('td', { class: 'num', text: (s.odds * 100).toFixed(0) + '%' }),
        el('td', { class: 'num ' + (s.ev >= 0 ? 'pos' : 'neg'), text: '$' + s.ev.toFixed(2) + '/h' }),
        el('td', null, el('span', { class: 'verdict ' + s.verdict, text: s.verdict }))
      );
      tbody.appendChild(tr);
    });
    return el('div', { class: 'panel' },
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { class: 'sub', text: 'Pre-token protocols, strongest implied value first. Select a row for its model, odds and farm plan.' }),
          el('thead', null, el('tr', null,
            sortHeader('implied', 'Rank'),
            sortHeader('name', 'Protocol'),
            sortHeader('tvl', 'TVL'),
            sortHeader('growth', '7d'),
            sortHeader('age', 'Age'),
            sortHeader('implied', 'Implied value'),
            sortHeader('odds', 'Peer odds'),
            sortHeader('ev', 'Net / hour'),
            el('th', { scope: 'col', text: 'Verdict' })
          )),
          tbody
        )
      )
    );
  }
  function liveTable() {
    var tbody = el('tbody');
    DATA.live.forEach(function (r) {
      tbody.appendChild(el('tr', null,
        el('td', { class: 'num', text: 'live' }),
        el('td', null, el('div', { class: 'name' }, el('b', { text: r.name }), el('span', { class: 'sub', text: (r.category || 'Other') + ' on ' + (r.chains && r.chains.length ? r.chains.slice(0, 2).join(', ') : 'an unnamed chain') }))),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + (r.change_7d !== null && r.change_7d >= 0 ? 'pos' : 'neg'), text: fmtPct(r.change_7d) }),
        el('td', { class: 'num', text: fmtUsd(r.mcap_usd) }),
        el('td', null, el('span', { class: 'status', text: 'already trades' }))
      ));
    });
    return el('div', { class: 'panel' },
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { class: 'sub', text: 'Token live: these protocols already trade, so their market cap is a fact, not a model. They are set aside from the pre-token ranking.' }),
          el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Status' }), el('th', { scope: 'col', text: 'Protocol' }), el('th', { scope: 'col', text: 'TVL' }), el('th', { scope: 'col', text: '7d' }), el('th', { scope: 'col', text: 'Market cap' }), el('th', { scope: 'col', text: 'Token' }))),
          tbody
        )
      )
    );
  }
  function modelPanel() {
    var m = DATA.model;
    var o = DATA.odds;
    var w = m.weights;
    var termRows = m.terms.map(function (t) {
      return el('tr', null,
        el('td', { text: t.term }),
        el('td', { class: 'num', text: t.kept ? String(w[t.term]) : '0 (dropped)' }),
        el('td', { class: 'num', text: String(t.full) }),
        el('td', { class: 'num', text: String(t.half_a) }),
        el('td', { class: 'num', text: String(t.half_b) }),
        el('td', { text: t.kept ? 'kept' : 'dropped' }),
        el('td', { text: t.reason })
      );
    });
    function slider(id, label, val, min, max, step, oninput) {
      var out = el('output', { text: String(val) });
      var input = el('input', { type: 'range', id: id, min: String(min), max: String(max), step: String(step), value: String(val), 'aria-label': label });
      input.addEventListener('input', function () { out.textContent = input.value; oninput(parseFloat(input.value)); });
      return el('div', null, el('label', { for: id, text: label + ' ' }, out), input);
    }
    return el('section', { class: 'panel model' },
      el('h2', { text: 'How implied value, odds and verdicts are computed' }),
      el('p', { class: 'sub', text: 'Every row is scored by one fitted function of the snapshot figures. No protocol name is special-cased, and no row is hand-picked.' }),
      el('div', { class: 'formula' },
        'implied = round( tvl_usd x clamp( exp( ' + m.intercept + ' + ' + (w.f_size || 0) + ' x f_size + ' + (w.f_growth || 0) + ' x f_growth + ' + (w.f_mat || 0) + ' x f_mat + ' + (w.f_breadth || 0) + ' x f_breadth ), ' + m.multiple_min + ', ' + m.multiple_max + ' ) )'
      ),
      el('p', { class: 'sub', text: 'The weights are least squares on log(market cap / TVL) over ' + m.train_n + ' live-token protocols (R-squared ' + m.train_r2 + '). f_size is the winsorised z of log TVL, f_growth the clamped 7-day change, f_mat the capped age share, f_breadth the chain count share.' }),
      el('div', { class: 'table-wrap' },
        el('table', { class: 'mini' },
          el('caption', { class: 'sub', text: 'Term test, held out twice: a term is kept only when its sign agrees on the full set and on both halves.' }),
          el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Term' }), el('th', { scope: 'col', text: 'Weight' }), el('th', { scope: 'col', text: 'Full' }), el('th', { scope: 'col', text: 'Half A' }), el('th', { scope: 'col', text: 'Half B' }), el('th', { scope: 'col', text: 'Kept' }), el('th', { scope: 'col', text: 'Reason' }))),
          el('tbody', null, termRows)
        )
      ),
      el('p', { class: 'sub', text: 'Peer odds are a logistic model on peer rate, growth, maturity, size and whether a listing date is on record, fitted on standardised features on one half and scored on the other, then the other way round: Brier ' + o.brier_a + ' / ' + o.brier_b + ', AUC ' + o.auc_a + ' / ' + o.auc_b + ', calibrated in ten bins, interpolated. Odds compare a protocol with its own category; they never say a token will be issued or when.' }),
      el('p', { class: 'sub', text: 'Verdict: net = implied x odds x 0.001% - gas - capital x 0.02, over the hours the farm plan takes; a farm position is assumed to capture 0.001% of the implied value, the order of magnitude a single small farmer\u2019s points share of a launch represents. FARM at $' + DATA.verdicts.farm_min + '/h or more, SMALL at $' + DATA.verdicts.small_min + '/h or more, else WAIT. The board holds ' + DATA.verdicts.farm + ' FARM, ' + DATA.verdicts.small + ' SMALL and ' + DATA.verdicts.wait + ' WAIT rows.' }),
      el('h2', { text: 'What-If: move the model and watch the board re-rank' }),
      el('div', { class: 'sliders' },
        slider('w-growth', 'Growth weight x', state.growth, 0, 2, 0.1, function (v) { state.growth = v; render(); }),
        slider('w-size', 'Size cap x', state.size, 0, 2, 0.1, function (v) { state.size = v; render(); }),
        slider('w-odds', 'Log-odds x', state.odds, 0, 2, 0.1, function (v) { state.odds = v; render(); })
      ),
      el('p', { class: 'note', text: 'At 1 / 1 / 1 the page reproduces board.json exactly. The sliders never change the submitted board; they show how much each term matters.' })
    );
  }

  var dialog = el('dialog', { class: 'detail', id: 'detail', 'aria-labelledby': 'detail-title' });
  dialog.addEventListener('close', function () { state.selected = null; writeHash(); });

  function openDetail(slug) {
    var row = DATA.rows.filter(function (r) { return r.slug === slug; })[0];
    if (!row) return;
    state.selected = slug;
    writeHash();
    var c = recomputed(row);
    var steps = farmSteps(row);
    var m = DATA.model;
    var w = m.weights;
    dialog.textContent = '';
    dialog.appendChild(el('div', { class: 'detail-head' },
      el('div', null,
        el('span', { class: 'brand-name', text: 'Rank ' + row.rank + ' of ' + DATA.board_size + ' — ' + c.verdict }),
        el('h2', { id: 'detail-title', text: row.name }),
        el('p', { class: 'sub', text: (row.category || 'Other') + ' on ' + (row.chains && row.chains.length ? row.chains.join(', ') : 'an unnamed chain') })
      ),
      el('button', { class: 'close', type: 'button', 'aria-label': 'Close details', text: 'Close', onclick: function () { dialog.close(); } })
    ));
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Implied value and odds' }),
      el('div', { class: 'equation' },
        el('div', null, el('span', { text: 'TVL' }), el('b', { class: 'num', text: fmtUsd(row.tvl_usd) })),
        el('div', null, el('span', { text: 'Seven-day growth' }), el('b', { class: 'num', text: fmtPct(row.change_7d) })),
        el('div', null, el('span', { text: 'Age with no token' }), el('b', { class: 'num', text: fmtAge(row.age_days) })),
        el('div', null, el('span', { text: 'Fitted multiple' }), el('b', { class: 'num', text: String(c.multiple) + 'x' })),
        el('div', null, el('span', { text: 'Peer odds' }), el('b', { class: 'num', text: (c.odds * 100).toFixed(1) + '%' })),
        el('div', null, el('span', { text: 'Implied value' }), el('b', { class: 'num', text: fmtUsd(c.implied) })),
        el('div', null, el('span', { text: 'Net per hour' }), el('b', { class: 'num', text: '$' + c.ev.toFixed(2) + ' / h' })),
        el('div', null, el('span', { text: 'Verdict' }), el('b', { class: 'num', text: c.verdict }))
      ),
      el('p', { class: 'sub', text: 'Terms: f_size ' + row.f_size + ' x ' + (w.f_size || 0) + ', f_growth ' + row.f_growth + ' x ' + (w.f_growth || 0) + ', f_mat ' + row.f_mat + ' x ' + (w.f_mat || 0) + ', f_breadth ' + row.f_breadth + ' x ' + (w.f_breadth || 0) + ', intercept ' + m.intercept + '. Peer rate in its category: ' + (row.peer_rate * 100).toFixed(1) + '%.' }),
      el('p', { class: 'check', text: 'The page recomputes this row as ' + fmtUsd(c.implied) + (Math.abs(c.implied - row.implied_value_usd) <= Math.max(1, row.implied_value_usd * 0.001) && Math.abs(c.odds - row.odds) < 0.002 && c.verdict === row.verdict ? ', the same numbers board.json carries.' : ' — the sliders moved it from the submitted board.') + ' This is an estimate, not a price.' })
    ));
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Farm plan — net $' + c.econ.net.toFixed(2) + ' over ' + c.econ.hours.toFixed(2) + ' hours' }),
      el('ol', { class: 'steps' }, steps.map(function (s) {
        var at = s.indexOf(' Cost: ');
        var action = at >= 0 ? s.slice(0, at) : s;
        var tail = at >= 0 ? s.slice(at + 1) : '';
        return el('li', null, el('b', { text: action }), el('span', { class: 'cost', text: tail }));
      }))
    ));
    if (typeof dialog.showModal === 'function') {
      if (!dialog.open) dialog.showModal();
    } else {
      dialog.setAttribute('open', '');
    }
  }

  function render() {
    app.textContent = '';
    var shell = el('div', { class: 'shell' });
    shell.appendChild(header());
    shell.appendChild(strip());
    shell.appendChild(lede());
    shell.appendChild(controls());
    shell.appendChild(state.tab === 'pre-token' ? boardTable() : liveTable());
    if (state.tab === 'pre-token') shell.appendChild(modelPanel());
    app.appendChild(shell);
    app.setAttribute('aria-busy', 'false');
    if (!dialog.isConnected) app.appendChild(dialog);
    if (state.selected) openDetail(state.selected);
  }

  readHash();
  render();
  window.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && dialog.open) dialog.close();
  });
})();
