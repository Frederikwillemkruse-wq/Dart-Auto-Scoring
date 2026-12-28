'use strict';

// ---------- Tabs ----------
const tabs = {
  play: document.getElementById('screen-play'),
  camera: document.getElementById('screen-camera')
};
function showTab(name) {
  for (const [k, el] of Object.entries(tabs)) el.classList.toggle('hidden', k !== name);
  document.getElementById('tab-play').classList.toggle('active', name === 'play');
  document.getElementById('tab-camera').classList.toggle('active', name === 'camera');
}
document.getElementById('tab-play').onclick = () => showTab('play');
document.getElementById('tab-camera').onclick = () => showTab('camera');

// ---------- Setup ----------
const modeSel = document.getElementById('mode');
const startScoreLabel = document.getElementById('startScoreLabel');
const doubleOutBox = document.getElementById('doubleOut');
const nameRow = document.getElementById('nameRow');

modeSel.onchange = () => {
  const x01 = modeSel.value === 'x01';
  startScoreLabel.classList.toggle('hidden', !x01);
  doubleOutBox.parentElement.classList.toggle('hidden', !x01);
};
modeSel.onchange();

document.getElementById('playerCount').onchange = renderNameInputs;
function renderNameInputs() {
  const n = +document.getElementById('playerCount').value;
  nameRow.innerHTML = '';
  for (let i = 0; i < n; i++) {
    const input = document.createElement('input');
    input.type = 'text';
    input.placeholder = 'Spieler ' + (i + 1);
    input.id = 'pname' + i;
    input.style.cssText =
      'background:var(--card2);border:1px solid #333a4d;border-radius:10px;padding:8px 12px;color:var(--text);font:inherit;min-width:120px';
    nameRow.appendChild(input);
  }
}
renderNameInputs();

document.getElementById('startGame').onclick = () => {
  const n = +document.getElementById('playerCount').value;
  const names = [];
  for (let i = 0; i < n; i++) {
    names.push(document.getElementById('pname' + i).value.trim() || ('Spieler ' + (i + 1)));
  }
  Game.start({
    mode: modeSel.value,
    startScore: +document.getElementById('startScore').value,
    doubleOut: doubleOutBox.checked,
    playerNames: names
  });
  document.getElementById('setup').classList.add('hidden');
  document.getElementById('play').classList.remove('hidden');
  hideBanner();
  render();
  speak('Spiel gestartet. ' + Game.players[0].name + ' ist am Zug.');
};

document.getElementById('endGame').onclick = () => {
  document.getElementById('setup').classList.remove('hidden');
  document.getElementById('play').classList.add('hidden');
};

// ---------- Anzeige ----------
function render() {
  const sb = document.getElementById('scoreboard');
  sb.innerHTML = '';
  Game.players.forEach((p, i) => {
    const div = document.createElement('div');
    div.className = 'player' + (i === Game.current && !Game.over ? ' current' : '');
    let sub = '';
    if (Game.mode === 'x01') {
      sub = 'Rest: ' + p.score;
    } else if (Game.mode === 'clock') {
      sub = p.finished ? '<span class="done">Fertig ✓</span>' : 'Ziel: ' + p.target;
    } else {
      sub = 'Punkte gesamt';
    }
    div.innerHTML =
      '<div class="name">' + escapeHtml(p.name) + (i === Game.current && !Game.over ? ' · am Zug' : '') + '</div>' +
      '<div class="score">' + (Game.mode === 'clock' && p.finished ? '✓' : p.score) + '</div>' +
      '<div class="sub">' + sub + '</div>';
    sb.appendChild(div);
  });

  const ti = document.getElementById('turnInfo');
  if (Game.over) {
    const winner = Game.ranking.length ? Game.players[Game.ranking[0]].name : '';
    ti.innerHTML = '<h3>Spiel beendet</h3>' +
      (Game.mode === 'shanghai' ? 'Endstand nach Runde 7' : '') +
      '<div class="darts">' + (Game.mode === 'clock'
        ? Game.ranking.map((idx, place) => (place + 1) + '. ' + escapeHtml(Game.players[idx].name)).join(' · ')
        : 'Gewinner: ' + escapeHtml(winner)) + '</div>';
  } else {
    const p = Game.players[Game.current];
    const slots = [0, 1, 2].map((i) =>
      Game.turnDarts[i]
        ? '<span class="dart">' + escapeHtml(Game.turnDarts[i].label) + '</span>'
        : '<span class="dart empty">Dart ' + (i + 1) + '</span>').join('');
    ti.innerHTML =
      '<h3>' + escapeHtml(p.name) + ' ist am Zug</h3>' +
      (Game.mode === 'shanghai' ? '<div class="sub">Runde ' + Game.round + ' – nur die ' + Game.round + ' zählt</div>' : '') +
      '<div class="darts">' + slots + '</div>';
  }

  document.getElementById('undo').disabled = !Game.history.length;
}

function hideBanner() {
  const b = document.getElementById('banner');
  b.classList.add('hidden');
  b.className = 'hidden';
}
function showBanner(text, cls) {
  const b = document.getElementById('banner');
  b.className = cls;
  b.textContent = text;
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// ---------- Dart verarbeiten (Kamera + manuell) ----------
function applyDart(hit) {
  if (!Game.players.length || Game.over) return;
  const ev = Game.addDart(hit);

  if (ev.type === 'bust') {
    showBanner('BUST! ' + ev.playerName + ' überwirft – Punkte verfallen (' + ev.remaining + ' Rest)', 'bust');
    speak('Bust! ' + hit.label);
    setTimeout(hideBanner, 2600);
  } else if (ev.type === 'win') {
    const winner = Game.players[ev.player];
    if (ev.shanghai) showBanner('SHANGHAI! ' + winner.name + ' gewinnt sofort!', 'win');
    else if (Game.mode === 'clock') showBanner(winner.name + ' ist im Ziel!', 'win');
    else showBanner('🏆 ' + winner.name + ' gewinnt mit ' + hit.label + '!', 'win');
    speak('Gewinner: ' + winner.name + '. ' + hit.label);
  } else {
    hideBanner();
    speak(hit.label + (Game.mode === 'x01' ? ', ' + hit.value + ' Punkte' : ''));
  }
  render();
}

Vision.onDart = (hit) => {
  addLastHit(hit);
  if (document.getElementById('autoCount').checked) applyDart(hit);
};

function addLastHit(hit) {
  const box = document.getElementById('lastHits');
  const div = document.createElement('div');
  div.className = 'hit';
  const time = new Date().toLocaleTimeString('de-DE');
  div.innerHTML = '<span>' + escapeHtml(hit.label) + ' (' + hit.value + ')</span>' +
                  '<span class="when">' + time + '</span>';
  box.prepend(div);
  while (box.children.length > 6) box.lastChild.remove();
}

// ---------- Sprachausgabe ----------
function speak(text) {
  if (!document.getElementById('autoSpeak').checked) return;
  if (!('speechSynthesis' in window)) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'de-DE';
  u.rate = 1.05;
  speechSynthesis.speak(u);
}

// ---------- Undo ----------
document.getElementById('undo').onclick = () => {
  if (Game.undo()) { hideBanner(); render(); }
};

// ---------- Manuelle Eingabe ----------
let manualMult = 1;
document.querySelectorAll('#manualPrefix .mult').forEach((b) => {
  b.onclick = () => {
    manualMult = +b.dataset.mult;
    document.querySelectorAll('#manualPrefix .mult').forEach((x) =>
      x.classList.toggle('active', x === b));
  };
});

const pad = document.getElementById('manualPad');
const padButtons = [
  { label: 'Miss', hit: { ring: 'S', sector: 0, value: 0, label: 'Daneben' } },
  { label: '25',   hit: { ring: 'B', sector: 25, value: 25, label: 'Outer Bull' } },
  { label: '50',   hit: { ring: 'B', sector: 25, value: 50, label: 'Bullseye' } }
];
for (let n = 1; n <= 20; n++) {
  padButtons.push({ label: String(n), n });
}
padButtons.forEach((b) => {
  const btn = document.createElement('button');
  btn.textContent = b.label;
  btn.onclick = () => {
    let hit;
    if (b.hit) hit = { ...b.hit };
    else hit = {
      ring: manualMult === 2 ? 'D' : manualMult === 3 ? 'T' : 'S',
      sector: b.n,
      value: b.n * manualMult,
      label: (manualMult === 2 ? 'Double ' : manualMult === 3 ? 'Triple ' : '') + b.n
    };
    applyDart(hit);
    if (manualMult !== 1) {
      // nach Double/Triple wieder auf Single zurückfallen
      manualMult = 1;
      document.querySelectorAll('#manualPrefix .mult').forEach((x) =>
        x.classList.toggle('active', x.dataset.mult === '1'));
    }
  };
  pad.appendChild(btn);
});

// ---------- Kamera ----------
const video = document.getElementById('video');
const overlay = document.getElementById('overlay');

document.getElementById('camStart').onclick = async () => {
  const status = document.getElementById('camStatus');
  try {
    status.textContent = 'Kamera wird gestartet …';
    await Vision.start(video, overlay);
    status.textContent = 'Kamera läuft';
    document.getElementById('camStart').classList.add('hidden');
    document.getElementById('camStop').classList.remove('hidden');
    document.getElementById('videoWrap').classList.remove('hidden');
  } catch (err) {
    status.textContent = 'Fehler: ' + err.message;
  }
};

document.getElementById('camStop').onclick = () => {
  Vision.stop();
  document.getElementById('camStart').classList.remove('hidden');
  document.getElementById('camStop').classList.add('hidden');
  document.getElementById('videoWrap').classList.add('hidden');
  document.getElementById('camStatus').textContent = 'Kamera gestoppt';
};

document.getElementById('calibrate').onclick = () => Vision.beginCalibration();

overlay.addEventListener('click', (e) => {
  if (!Vision.calibrating) return;
  const rect = overlay.getBoundingClientRect();
  Vision.tap((e.clientX - rect.left) / rect.width,
             (e.clientY - rect.top) / rect.height);
});

document.getElementById('autoCount').addEventListener('change', (e) => {
  if (e.target.checked) Vision.resetBaseline();
});
