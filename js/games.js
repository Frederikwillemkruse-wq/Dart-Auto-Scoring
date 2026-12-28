'use strict';

/**
 * Spiellogik für X01 (301/501/701, optional Double Out),
 * Around the Clock und Shanghai.
 */
const Game = {
  mode: null,        // 'x01' | 'clock' | 'shanghai'
  players: [],
  current: 0,
  turnDarts: [],
  round: 1,
  startScore: 501,
  doubleOut: false,
  over: false,
  ranking: [],
  history: [],       // Snapshots für Undo

  start(opts) {
    this.mode = opts.mode;
    this.doubleOut = !!opts.doubleOut;
    this.startScore = opts.startScore || 501;
    this.over = false;
    this.current = 0;
    this.turnDarts = [];
    this.round = 1;
    this.ranking = [];
    this.history = [];
    this.players = opts.playerNames.map((name) => {
      if (opts.mode === 'x01')    return { name, score: this.startScore };
      if (opts.mode === 'clock')  return { name, target: 1, finished: false };
      /* shanghai */              return { name, score: 0, got: {} };
    });
  },

  _snapshot() {
    return JSON.parse(JSON.stringify({
      players: this.players, current: this.current, turnDarts: this.turnDarts,
      round: this.round, over: this.over, ranking: this.ranking
    }));
  },

  undo() {
    if (!this.history.length) return false;
    const s = this.history.pop();
    this.players = s.players;
    this.current = s.current;
    this.turnDarts = s.turnDarts;
    this.round = s.round;
    this.over = s.over;
    this.ranking = s.ranking;
    return true;
  },

  /** Dart addieren. Gibt ein Ereignis zurück: score | bust | hit | win | over */
  addDart(hit) {
    if (this.over) return { type: 'over', hit };

    const before = this._snapshot();
    const p = this.players[this.current];
    let ev = { type: 'score', hit, player: this.current, playerName: p.name };

    if (this.mode === 'x01') {
      const remaining = p.score - hit.value;
      if (remaining < 0 || remaining === 1 ||
          (remaining === 0 && this.doubleOut && hit.ring !== 'D')) {
        // Bust: Wurf zählt nicht, Punkte des Zuges verfallen
        this.history.push(before);
        p.score += this.turnDarts.reduce((s, d) => s + d.value, 0);
        ev.type = 'bust';
        ev.remaining = p.score;
        this._nextPlayer();
        return ev;
      }
      p.score = remaining;
      this.turnDarts.push(hit);
      if (remaining === 0) {
        ev.type = 'win';
        ev.remaining = 0;
        this.over = true;
        this.ranking.push(this.current);
        this.history.push(before);
        return ev;
      }
      if (this.turnDarts.length >= 3) this._nextPlayer();
      this.history.push(before);
      return ev;
    }

    if (this.mode === 'clock') {
      this.turnDarts.push(hit);
      if (hit.sector === p.target) {
        ev.target = p.target;
        if (p.target === 25) {
          p.finished = true;
          this.ranking.push(this.current);
          ev.type = 'win';
          ev.place = this.ranking.length;
        } else {
          p.target++;
          ev.type = 'hit';
        }
      }
      if (ev.type !== 'win' && this.turnDarts.length >= 3) this._nextPlayer();
      const left = this.players.filter(pl => !pl.finished).length;
      if (left === 0) {
        this.over = true;
      } else if (ev.type === 'win') {
        // Treffer auf die 25 beendet den Zug dieses Spielers
        this._nextPlayer();
      }
      this.history.push(before);
      return ev;
    }

    // Shanghai
    this.turnDarts.push(hit);
    if (hit.sector === this.round && hit.ring !== 'B') {
      p.score += hit.value;
      p.got[hit.ring] = true;
      if (p.got.S && p.got.D && p.got.T) {
        ev.type = 'win';
        ev.shanghai = true;
        this.over = true;
        this.ranking.push(this.current);
        this.history.push(before);
        return ev;
      }
    }
    if (this.turnDarts.length >= 3) {
      const wrapped = this._nextPlayer();
      if (!this.over && this.round > 7) {
        this.over = true;
        this.ranking = this.players
          .map((pl, i) => i)
          .sort((a, b) => this.players[b].score - this.players[a].score);
      }
    }
    this.history.push(before);
    return ev;
  },

  _nextPlayer() {
    this.turnDarts = [];
    this.current = (this.current + 1) % this.players.length;

    if (this.mode === 'clock') {
      let guard = 0;
      while (this.players[this.current].finished &&
             guard++ < this.players.length) {
        this.current = (this.current + 1) % this.players.length;
      }
    }

    if (this.mode === 'shanghai' && this.current === 0) {
      this.round++;
      for (const p of this.players) p.got = {};
    }
  },

  /** Punkte der laufenden Runde (für die Anzeige nach einem Bust) */
  turnSum() {
    return this.turnDarts.reduce((s, d) => s + d.value, 0);
  }
};
