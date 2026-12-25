/**
 * The admin page (GET /api/admin): who has signed up and who plays. Served by
 * the Worker itself, never part of the game's build, so it isn't in the site's
 * files, a portal's zip or the sitemap.
 *
 * The page holds no data: it asks for the admin password (ADMIN_TOKEN), then
 * reads GET /api/admin/stats with it. Player emails are only ever put into the
 * page as text, never as HTML.
 *
 * (Written without backticks or "${" inside: the whole page is one String.raw.)
 */
export const ADMIN_PAGE = String.raw`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>Auto Rush players</title>
<style>
  :root {
    color-scheme: dark;
    --bg: #120b24;
    --surface: #1b1430;
    --surface-2: #261d40;
    --line: rgba(255, 244, 232, 0.12);
    --grid: rgba(255, 244, 232, 0.08);
    --text: #fff4e8;
    --text-2: #cfc5dc;
    --muted: #978cab;
    --accent: #ff4f8b;
    --bar: #3987e5;
    --bar-hover: #5c9ef0;
    --bad: #ff9cbf;
  }
  * { box-sizing: border-box; }
  html, body { margin: 0; background: var(--bg); color: var(--text); }
  body { font: 15px/1.45 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; -webkit-font-smoothing: antialiased; }
  main { max-width: 1100px; margin: 0 auto; padding: 20px 16px 48px; }
  h1 { margin: 0; font-size: 22px; letter-spacing: 0.01em; }
  h1 span { color: var(--accent); }
  h2 { margin: 0; font-size: 16px; }
  button, input { font: inherit; color: inherit; }
  button { background: var(--surface-2); border: 1px solid var(--line); border-radius: 10px; padding: 8px 14px; cursor: pointer; }
  button:hover { border-color: rgba(255, 244, 232, 0.32); }
  button:focus-visible, input:focus-visible, summary:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
  .primary { background: var(--accent); border-color: transparent; color: #24091a; font-weight: 650; }
  [hidden] { display: none !important; }
  .mini { padding: 3px 9px; font-size: 13px; border-radius: 8px; margin-left: 6px; }
  .mini:first-child { margin-left: 0; }
  .danger { color: var(--bad); }
  td.act { white-space: nowrap; }
  td.flag { color: var(--bad); white-space: nowrap; }

  /* the password */
  .lock { max-width: 380px; margin: 14vh auto 0; display: grid; gap: 14px; }
  .lock p { margin: 0; color: var(--text-2); }
  .lock input[type=password] { width: 100%; padding: 10px 12px; border-radius: 10px; border: 1px solid var(--line); background: var(--surface); }
  .lock label.check { display: flex; align-items: center; gap: 8px; color: var(--text-2); font-size: 14px; }
  .err { color: var(--bad); min-height: 1.4em; margin: 0; }

  /* the page */
  header { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 16px; margin-bottom: 18px; }
  .when { color: var(--muted); font-size: 13px; }
  .actions { margin-left: auto; display: flex; gap: 8px; }
  .tiles { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 12px; margin-bottom: 16px; }
  .tile { background: var(--surface); border: 1px solid var(--line); border-radius: 14px; padding: 14px 16px; }
  .tile b { display: block; font-size: 30px; line-height: 1.15; font-variant-numeric: tabular-nums; }
  .tile span { color: var(--text-2); font-size: 13px; }
  .card { background: var(--surface); border: 1px solid var(--line); border-radius: 14px; padding: 16px; margin-bottom: 16px; }
  .card-head { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 6px 12px; margin-bottom: 12px; }
  .card-head small { color: var(--muted); font-size: 13px; }

  /* the chart: one series, one colour; rounded data-ends on a recessive grid */
  .chart { position: relative; touch-action: manipulation; }
  .chart svg { display: block; width: 100%; height: 200px; overflow: visible; }
  .chart .grid line { stroke: var(--grid); stroke-width: 1; }
  .chart .base { stroke: rgba(255, 244, 232, 0.28); stroke-width: 1; }
  .chart text { fill: var(--muted); font-size: 11px; font-variant-numeric: tabular-nums; }
  .chart text.value { fill: var(--text); font-size: 12px; font-weight: 650; }
  .chart .bar { fill: var(--bar); }
  .chart .hit { fill: transparent; cursor: default; }
  .chart .col.on .bar { fill: var(--bar-hover); }
  .chart .col.on .hit { fill: rgba(255, 244, 232, 0.05); }
  .tip { position: absolute; top: 0; transform: translate(-50%, -100%); pointer-events: none; background: #0e0820; border: 1px solid var(--line); border-radius: 8px; padding: 6px 9px; font-size: 13px; white-space: nowrap; box-shadow: 0 6px 18px rgba(0, 0, 0, 0.4); }
  .tip b { font-variant-numeric: tabular-nums; }
  details { margin-top: 10px; color: var(--text-2); font-size: 14px; }
  summary { cursor: pointer; width: max-content; }

  /* the lists */
  .scroll { overflow-x: auto; -webkit-overflow-scrolling: touch; }
  table { width: 100%; border-collapse: collapse; font-size: 14px; }
  th, td { text-align: left; padding: 8px 10px; border-bottom: 1px solid var(--line); white-space: nowrap; }
  th { color: var(--text-2); font-weight: 600; font-size: 12px; text-transform: uppercase; letter-spacing: 0.05em; }
  tr:last-child td { border-bottom: 0; }
  .num { text-align: right; font-variant-numeric: tabular-nums; }
  td.dim { color: var(--muted); }
  .empty { color: var(--muted); padding: 12px 0 4px; }
  .note { color: var(--muted); font-size: 12px; margin: 8px 2px 0; }

  /* players' reports */
  .rep { border-top: 1px solid var(--line); padding: 12px 0; }
  .rep:first-child { border-top: 0; padding-top: 0; }
  .rep-head { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 10px; }
  .why { padding: 1px 8px; border-radius: 999px; background: rgba(255, 79, 139, 0.16); color: var(--bad); font-size: 12px; font-weight: 650; letter-spacing: 0.04em; }
  .rep-meta { color: var(--muted); font-size: 13px; }
  .rep-act { color: #ffd38a; font-size: 13px; margin-top: 4px; }
  .lines { margin: 8px 0 0; padding: 0; list-style: none; display: grid; gap: 4px; }
  .lines li { display: grid; grid-template-columns: 52px 1fr; gap: 8px; font-size: 14px; overflow-wrap: anywhere; }
  .lines .t { color: var(--muted); font-size: 12px; font-variant-numeric: tabular-nums; }
  .lines .saw { margin-left: 6px; padding: 0 6px; border-radius: 6px; background: var(--surface-2); color: var(--muted); font-size: 12px; }
  .lines .quick { color: var(--text-2); font-style: italic; }
  @media (max-width: 520px) {
    .tile b { font-size: 26px; }
    .actions { margin-left: 0; }
  }
</style>
</head>
<body>
<main>
  <form class="lock" id="lock" hidden>
    <h1>Auto Rush <span>players</span></h1>
    <p>Enter the admin password (the ADMIN_TOKEN secret in Cloudflare).</p>
    <input id="token" type="password" autocomplete="current-password" aria-label="Admin password" required>
    <label class="check"><input type="checkbox" id="remember" checked> Remember on this device</label>
    <button class="primary" type="submit">Open</button>
    <p class="err" id="lockErr" role="alert"></p>
  </form>

  <div id="dash" hidden>
    <header>
      <h1>Auto Rush <span>players</span></h1>
      <span class="when" id="when"></span>
      <div class="actions">
        <button type="button" id="refresh">Refresh</button>
        <button type="button" id="forget">Lock</button>
      </div>
    </header>
    <p class="err" id="dashErr" role="alert" hidden></p>
    <p class="when" id="dashNote" role="status" hidden></p>

    <div class="tiles">
      <div class="tile"><b id="tPlayers">–</b><span>players signed in</span></div>
      <div class="tile"><b id="tNewToday">–</b><span>new today</span></div>
      <div class="tile"><b id="tNewWeek">–</b><span>new in 7 days</span></div>
      <div class="tile"><b id="tActiveToday">–</b><span>played today</span></div>
      <div class="tile"><b id="tActiveWeek">–</b><span>played in 7 days</span></div>
    </div>

    <section class="card" aria-labelledby="chartTitle">
      <div class="card-head"><h2 id="chartTitle">Sign-ups per day</h2><small>last 30 days, India time</small></div>
      <div class="chart" id="chart"></div>
      <details><summary>Show as a table</summary><div class="scroll"><table id="dailyTable"></table></div></details>
    </section>

    <section class="card" aria-labelledby="latestTitle">
      <div class="card-head"><h2 id="latestTitle">Newest players</h2><small>newest first</small></div>
      <div class="scroll"><table id="latest"></table></div>
    </section>

    <section class="card" aria-labelledby="topTitle">
      <div class="card-head"><h2 id="topTitle">Top players</h2><small>by points earned all-time; “looks edited”: more coins than ever earned, or more earned than their races could pay</small></div>
      <div class="scroll"><table id="top"></table></div>
    </section>

    <section class="card" aria-labelledby="prizesTitle">
      <div class="card-head"><h2 id="prizesTitle">Event autos won</h2><small>each win, by device; how many winners were signed in</small></div>
      <div class="scroll"><table id="prizes"></table></div>
    </section>

    <section class="card" aria-labelledby="crewsTitle">
      <div class="card-head"><h2 id="crewsTitle">Crews</h2><small id="crewsSub">players’ groups</small></div>
      <div class="scroll"><table id="crewsBad"></table></div>
      <div class="scroll"><table id="crews"></table></div>
    </section>

    <section class="card" aria-labelledby="reportsTitle">
      <div class="card-head"><h2 id="reportsTitle">Reports</h2><small id="reportsSub">from players in online rooms, kept 90 days</small></div>
      <div id="reports"></div>
    </section>

    <p class="note">Players’ emails are private: look, but never share or export them.</p>
  </div>
</main>

<script>
(function () {
  var KEY = 'autorush.adminToken';
  var $ = function (id) { return document.getElementById(id); };
  var token = '';
  try { token = localStorage.getItem(KEY) || sessionStorage.getItem(KEY) || ''; } catch (e) {}
  var data = null;

  var whenFmt = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
  var dayFmt = new Intl.DateTimeFormat('en-IN', { timeZone: 'UTC', day: 'numeric', month: 'short' });
  var nf = new Intl.NumberFormat('en-IN');
  var num = function (n) { return n == null ? '–' : nf.format(n); };
  var dayName = function (iso) { return dayFmt.format(new Date(iso + 'T00:00:00Z')); };
  function ago(ms) {
    if (!ms) return '–';
    var s = (Date.now() - ms) / 1000;
    if (s < 90) return 'just now';
    if (s < 3600) return Math.round(s / 60) + ' min ago';
    if (s < 86400) return Math.round(s / 3600) + ' h ago';
    return Math.round(s / 86400) + ' d ago';
  }

  function show(locked, message) {
    $('lock').hidden = !locked;
    $('dash').hidden = locked;
    $('lockErr').textContent = message || '';
    if (locked) $('token').focus();
  }

  function remember(value, keep) {
    token = value;
    try {
      localStorage.removeItem(KEY);
      sessionStorage.removeItem(KEY);
      if (value) (keep ? localStorage : sessionStorage).setItem(KEY, value);
    } catch (e) {}
  }

  function load() {
    if (!token) return show(true);
    $('refresh').disabled = true;
    return fetch('/api/admin/stats', { headers: { authorization: 'Bearer ' + token }, cache: 'no-store' })
      .then(function (res) {
        if (res.status === 401) { remember(''); show(true, 'That password isn’t right.'); return null; }
        if (!res.ok) throw new Error('The server answered ' + res.status + '.');
        return res.json();
      })
      .then(function (json) {
        if (!json) return;
        data = json;
        show(false);
        $('dashErr').hidden = true;
        render();
      })
      .catch(function (err) {
        if ($('dash').hidden) show(true, 'Couldn’t reach the server: ' + err.message);
        else { $('dashErr').hidden = false; $('dashErr').textContent = 'Couldn’t refresh: ' + err.message; }
      })
      .then(function () { $('refresh').disabled = false; });
  }

  // (the quick-chat phrases and emoji, by number, as src/net/chatlog.js has them: keep in step)
  var PHRASES = ['GG', 'Nice drift!', 'Wait for me!', 'Let’s go!', 'Rematch?', 'Ready!', 'Sorry!', 'Catch me!'];
  var EMOJI = ['😂', '🔥', '👍', '😮', '😎', '🙏', '👏', '🏁'];
  var WHY = { abuse: 'Abuse or hate', sexual: 'Sexual', spam: 'Spam', name: 'Name', other: 'Other' };
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  /** Players' reports, newest first: who, why, and what the reported player said lately (as typed). */
  function renderReports() {
    var box = $('reports');
    var r = data.reports || { week: 0, list: [] };
    box.replaceChildren();
    $('reportsSub').textContent = num(r.week) + ' in the last 7 days · kept 90 days';
    if (!r.list.length) return box.append(el('p', 'empty', 'No reports yet.'));
    r.list.forEach(function (rep) {
      var item = el('article', 'rep');
      var head = el('div', 'rep-head');
      head.append(el('span', 'why', WHY[rep.reason] || rep.reason), el('b', null, rep.reportedName + (rep.bot ? ' · bot' : '') + (rep.gone ? ' (had left)' : '')));
      head.append(el('span', 'rep-meta', 'reported by ' + (rep.reporterName || '–') + ' · ' + whenFmt.format(new Date(rep.at)) + ' · ' + (rep.public ? 'Play Online' : 'friends’ room') + (rep.track ? ' · ' + rep.track : '') + (rep.reports > 1 ? ' · ' + rep.reports + ' reports in that room' : '') + (rep.reportedDev ? ' · device ' + rep.reportedDev : '')));
      item.append(head);
      if (rep.action) item.append(el('div', 'rep-act', 'Done automatically: ' + rep.action));
      if (rep.lines.length) {
        var list = el('ul', 'lines');
        rep.lines.forEach(function (line) {
          var li = el('li');
          li.append(el('span', 't', line.ago < 60 ? line.ago + ' s before' : Math.round(line.ago / 60) + ' min before'));
          if (line.k === 't') {
            var said = el('span', null, line.said || line.x);
            if (line.said) said.append(el('span', 'saw', 'players saw: ' + line.x));
            li.append(said);
          } else li.append(el('span', 'quick', line.k === 'e' ? EMOJI[line.i] || 'emoji #' + line.i : PHRASES[line.i] || 'quick chat #' + line.i));
          list.append(li);
        });
        item.append(list);
      } else item.append(el('p', 'rep-meta', 'Nothing they said was in the room’s recent chat (a report about a name, or older messages).'));
      box.append(item);
    });
  }

  function render() {
    var t = data.totals;
    $('tPlayers').textContent = num(t.players);
    $('tNewToday').textContent = num(t.newToday);
    $('tNewWeek').textContent = num(t.newWeek);
    $('tActiveToday').textContent = num(t.activeToday);
    $('tActiveWeek').textContent = num(t.activeWeek);
    $('when').textContent = 'Updated ' + whenFmt.format(new Date());
    drawChart();
    table($('dailyTable'), ['Day', { label: 'Sign-ups', num: true }], data.daily.slice().reverse().map(function (d) { return [dayName(d.day), { text: num(d.signups), num: true }]; }), 'No days yet.');
    table($('latest'), ['Email', 'Online name', 'Joined', 'Last played', { label: 'Points', num: true }, { label: 'Races', num: true }, 'Check', 'Reset'],
      data.latest.map(function (p) {
        return [p.email || '–', { text: p.name || '–', dim: !p.name }, whenFmt.format(new Date(p.joined)), ago(p.lastSeen), { text: num(p.points), num: true }, { text: num(p.races), num: true }, check(p), resets(p)];
      }), 'Nobody has signed in yet.');
    table($('top'), [{ label: '#', num: true }, 'Email', 'Online name', { label: 'Earned', num: true }, { label: 'Points now', num: true }, { label: 'Races', num: true }, { label: 'Wins', num: true }, 'Check', 'Reset'],
      data.top.map(function (p, i) {
        return [{ text: String(i + 1), num: true }, p.email || '–', { text: p.name || '–', dim: !p.name }, { text: num(p.earned), num: true }, { text: num(p.points), num: true }, { text: num(p.races), num: true }, { text: num(p.wins), num: true }, check(p), resets(p)];
      }), 'No saved progress yet.');
    table($('prizes'), ['Auto', { label: 'Winners', num: true }, { label: 'Signed in', num: true }, 'Latest win'],
      (data.prizes || []).map(function (p) {
        return [p.reward, { text: num(p.wins), num: true }, { text: num(p.accounts), num: true }, p.latest ? whenFmt.format(new Date(p.latest)) : '–'];
      }), 'Nobody has won an event auto yet.');
    renderCrews();
    renderReports();
  }

  /** The crews: reported ones first, then the biggest; each can be renamed or closed. */
  function renderCrews() {
    var c = data.crews || { crews: 0, members: 0, reported: [], biggest: [] };
    var heads = ['Crew', 'Badge', 'Kind', 'About', { label: 'Players', num: true }, { label: 'This week', num: true }, 'Made', 'Reports', 'Fix'];
    var row = function (k) {
      return [k.name, k.tag, k.kind + ' · ' + k.joinBy, { text: k.about || '–', dim: !k.about }, { text: num(k.size), num: true }, { text: num(k.points), num: true }, whenFmt.format(new Date(k.createdAt)), k.reports ? { text: num(k.reports) + ' (' + k.reasons + ')', flag: true } : { text: '–', dim: true }, crewFix(k)];
    };
    $('crewsSub').textContent = num(c.crews) + ' crews, ' + num(c.members) + ' players in them';
    $('crewsBad').hidden = !c.reported.length;
    if (c.reported.length) table($('crewsBad'), heads, c.reported.map(row), '');
    table($('crews'), heads, c.biggest.map(row), 'No crews yet.');
  }

  function crewFix(k) {
    var box = document.createElement('span');
    [['rename', 'Rename'], ['close', 'Close']].forEach(function (b) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'mini danger';
      btn.textContent = b[1];
      btn.addEventListener('click', function () { doCrew(k, b[0]); });
      box.append(btn);
    });
    return { node: box, act: true };
  }

  function doCrew(k, what) {
    var body = { id: k.id, do: what };
    if (what === 'rename') {
      body.name = window.prompt('A new name for “' + k.name + '” (its about line goes, and its reports are settled):', 'Crew ' + k.tag);
      if (!body.name) return;
    } else if ((window.prompt('Close “' + k.name + '”? Its ' + num(k.size) + ' players are put out of it. This can’t be undone.\n\nType CLOSE to go on.', '') || '').trim().toUpperCase() !== 'CLOSE') return;
    note('Working on ' + k.name + '…');
    fetch('/api/admin/crew', { method: 'POST', headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' }, body: JSON.stringify(body), cache: 'no-store' })
      .then(function (res) {
        return res.json().catch(function () { return {}; }).then(function (j) {
          if (!res.ok) throw new Error((j.error && j.error.message) || 'The server answered ' + res.status + '.');
        });
      })
      .then(function () {
        note(k.name + (what === 'close' ? ' is closed.' : ' is now ' + body.name + '.'));
        return load();
      })
      .catch(function (err) { note('Couldn’t change ' + k.name + ': ' + err.message); });
  }

  /**
   * Numbers no honest game makes (the same limits as the move to wallets, api/src/routes/wallet.js
   * importState): more coins than ever earned (every coin is added to both; spending takes from the
   * coins only), or more earned than their races could pay.
   */
  function looksEdited(p) {
    var points = Number(p.points) || 0, earned = Number(p.earned) || 0, races = Number(p.races) || 0;
    return points > earned + 50000 || earned > 5000 + races * 6000;
  }

  function check(p) {
    if (p.reset) return { text: p.reset === 'all' ? 'reset: all' : 'reset: coins', dim: true };
    return looksEdited(p) ? { text: 'looks edited', flag: true } : { text: '–', dim: true };
  }

  /** The reset buttons for a player (POST /api/admin/reset): coins to 0, or everything. */
  function resets(p) {
    var box = document.createElement('span');
    [['coins', 'Zero coins'], ['all', 'Reset all']].forEach(function (b) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'mini danger';
      btn.textContent = b[1];
      btn.addEventListener('click', function () { doReset(p, b[0]); });
      box.append(btn);
    });
    return { node: box, act: true };
  }

  function note(text) {
    $('dashNote').hidden = !text;
    $('dashNote').textContent = text || '';
  }

  function doReset(p, what) {
    var who = p.name || p.email || 'this player';
    var ask = what === 'all'
      ? 'Reset ' + who + ' (' + (p.email || 'no email') + ') to a new player: coins and earned to 0, and every auto, city, track and upgrade they unlocked gone. Their game will tell them their account was found cheating. This can’t be undone.\n\nType RESET to go on.'
      : 'Set the coins and earned of ' + who + ' (' + (p.email || 'no email') + ') to 0. What they unlocked stays. Their game will tell them their account was found cheating. This can’t be undone.\n\nType RESET to go on.';
    var typed = window.prompt(ask, '');
    if (!typed || typed.trim().toUpperCase() !== 'RESET') return;
    note('Resetting ' + who + '…');
    fetch('/api/admin/reset', { method: 'POST', headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' }, body: JSON.stringify({ player: p.id, what: what }), cache: 'no-store' })
      .then(function (res) {
        return res.json().catch(function () { return {}; }).then(function (j) {
          if (!res.ok) throw new Error((j.error && j.error.message) || 'The server answered ' + res.status + '.');
          return j;
        });
      })
      .then(function (j) {
        note(who + ': ' + num(j.before.points) + ' coins and ' + num(j.before.earned) + ' earned set to 0' + (what === 'all' ? ', the rest back to a new player’s.' : '.'));
        return load();
      })
      .catch(function (err) { note('Couldn’t reset ' + who + ': ' + err.message); });
  }

  /** A table from header cells and rows; a cell is text or { text, num, dim, flag }, or { node } (an element). */
  function table(el, heads, rows, empty) {
    el.replaceChildren();
    if (!rows.length) {
      var caption = document.createElement('caption');
      caption.className = 'empty';
      caption.textContent = empty;
      el.append(caption);
      return;
    }
    var thead = el.createTHead().insertRow();
    heads.forEach(function (h) {
      var th = document.createElement('th');
      th.scope = 'col';
      th.textContent = h.label || h;
      if (h.num) th.className = 'num';
      thead.append(th);
    });
    var body = el.createTBody();
    rows.forEach(function (row) {
      var tr = body.insertRow();
      row.forEach(function (cell) {
        var td = tr.insertCell();
        if (cell && cell.node) td.append(cell.node);
        else td.textContent = cell && typeof cell === 'object' ? cell.text : cell;
        if (cell && cell.num) td.className = 'num';
        if (cell && cell.dim) td.className = 'dim';
        if (cell && cell.flag) td.className = 'flag';
        if (cell && cell.act) td.className = 'act';
      });
    });
  }

  var SVG = 'http://www.w3.org/2000/svg';
  function node(name, attrs, parent) {
    var el = document.createElementNS(SVG, name);
    for (var k in attrs) el.setAttribute(k, attrs[k]);
    if (parent) parent.append(el);
    return el;
  }

  /** Bars from the baseline, 2px apart, their tops rounded; a tooltip per day (hover or tap). */
  function drawChart() {
    var box = $('chart');
    box.replaceChildren();
    var days = data.daily;
    var W = Math.max(280, box.clientWidth);
    var H = 200;
    var left = 30, right = 4, top = 18, bottom = 24;
    var plotW = W - left - right;
    var plotH = H - top - bottom;
    var max = Math.max.apply(null, days.map(function (d) { return d.signups; }));
    var step = max <= 4 ? 1 : max <= 10 ? 2 : max <= 25 ? 5 : max <= 50 ? 10 : Math.pow(10, Math.floor(Math.log10(max))) / (max / Math.pow(10, Math.floor(Math.log10(max))) < 3 ? 2 : 1);
    var yMax = Math.max(step, Math.ceil(max / step) * step);
    var y = function (v) { return top + plotH - (v / yMax) * plotH; };
    var svg = node('svg', { viewBox: '0 0 ' + W + ' ' + H, role: 'img', 'aria-label': 'Sign-ups per day for the last 30 days. Total ' + days.reduce(function (s, d) { return s + d.signups; }, 0) + '.' }, box);

    var grid = node('g', { class: 'grid' }, svg);
    for (var v = step; v <= yMax; v += step) {
      node('line', { x1: left, x2: W - right, y1: y(v), y2: y(v) }, grid);
      node('text', { x: left - 6, y: y(v) + 4, 'text-anchor': 'end' }, svg).textContent = num(v);
    }
    node('text', { x: left - 6, y: y(0) + 4, 'text-anchor': 'end' }, svg).textContent = '0';

    var slot = plotW / days.length;
    var gap = 2;
    var bw = Math.max(2, slot - gap);
    var tip = document.createElement('div');
    tip.className = 'tip';
    tip.hidden = true;
    box.append(tip);
    var cols = [];
    days.forEach(function (d, i) {
      var x = left + i * slot + gap / 2;
      var g = node('g', { class: 'col' }, svg);
      if (d.signups > 0) {
        var yt = y(d.signups);
        var r = Math.min(4, bw / 2, y(0) - yt);
        var base = y(0);
        node('path', { class: 'bar', d: 'M' + x + ',' + base + 'V' + (yt + r) + 'Q' + x + ',' + yt + ' ' + (x + r) + ',' + yt + 'H' + (x + bw - r) + 'Q' + (x + bw) + ',' + yt + ' ' + (x + bw) + ',' + (yt + r) + 'V' + base + 'Z' }, g);
      }
      var hit = node('rect', { class: 'hit', x: left + i * slot, y: top, width: slot, height: plotH }, g);
      var label = dayName(d.day) + ' · ' + d.signups + (d.signups === 1 ? ' sign-up' : ' sign-ups');
      node('title', {}, hit).textContent = label;
      var on = function () {
        cols.forEach(function (c) { c.classList.remove('on'); });
        g.classList.add('on');
        tip.hidden = false;
        tip.replaceChildren();
        var b = document.createElement('b');
        b.textContent = num(d.signups);
        tip.append(dayName(d.day) + ' · ', b, d.signups === 1 ? ' sign-up' : ' sign-ups');
        var px = (left + (i + 0.5) * slot) / W * box.clientWidth;
        tip.style.left = Math.min(box.clientWidth - tip.offsetWidth / 2, Math.max(tip.offsetWidth / 2, px)) + 'px';
        tip.style.top = Math.max(0, y(d.signups) / H * 200 - 6) + 'px';
      };
      g.addEventListener('pointerenter', on);
      g.addEventListener('pointerdown', on);
      cols.push(g);
    });
    svg.addEventListener('pointerleave', function () {
      tip.hidden = true;
      cols.forEach(function (c) { c.classList.remove('on'); });
    });
    node('line', { class: 'base', x1: left, x2: W - right, y1: y(0), y2: y(0) }, svg);

    // the days along the bottom: the first, every 7th, and today
    days.forEach(function (d, i) {
      if (i % 7 !== 0 && i !== days.length - 1) return;
      if (i !== days.length - 1 && days.length - 1 - i < 4) return;
      var anchor = i === 0 ? 'start' : i === days.length - 1 ? 'end' : 'middle';
      var x = i === 0 ? left : i === days.length - 1 ? W - right : left + (i + 0.5) * slot;
      node('text', { x: x, y: H - 6, 'text-anchor': anchor }, svg).textContent = i === days.length - 1 ? 'today' : dayName(d.day);
    });
    // one direct label: today's count, above its bar
    var last = days[days.length - 1];
    if (last.signups > 0) node('text', { class: 'value', x: left + (days.length - 0.5) * slot, y: y(last.signups) - 5, 'text-anchor': 'middle' }, svg).textContent = num(last.signups);
  }

  $('lock').addEventListener('submit', function (e) {
    e.preventDefault();
    remember($('token').value.trim(), $('remember').checked);
    $('token').value = '';
    load();
  });
  $('refresh').addEventListener('click', load);
  $('forget').addEventListener('click', function () { remember(''); data = null; show(true); });
  var resized = 0;
  window.addEventListener('resize', function () {
    clearTimeout(resized);
    resized = setTimeout(function () { if (data) drawChart(); }, 150);
  });
  // fresh numbers every half hour while the page is in view (each load reads every player and
  // save, and the database's reads are counted by the row): the Refresh button for sooner
  var STALE = 30 * 60000;
  function loadIfOld() { if (data && !document.hidden && Date.now() - data.at > STALE) load(); }
  setInterval(loadIfOld, 60000);
  document.addEventListener('visibilitychange', loadIfOld);
  if (token) load(); else show(true);
})();
</script>
</body>
</html>`;
