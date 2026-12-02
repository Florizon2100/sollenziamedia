/* ──────────────────────────────────────────────────────────────
   shooting-core.js — logique du board "Shooting" (tournage)
   Colonnes : film → edit → posted
   Rôles :
     owner  : tout (ajouter, éditer, déplacer, supprimer)
     client : seulement marquer "filmed" (film → edit)
     editor : lecture seule (aucune action)
   ────────────────────────────────────────────────────────────── */
(function (factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
})(function () {
  const COLS = ['film', 'edit', 'changes', 'approved', 'posted'];
  const MAX_CARDS = 200;
  const now = () => Date.now();
  const id = () => Math.random().toString(36).slice(2, 10);
  const link = s => { s = String(s || '').trim(); return /^https?:\/\//i.test(s) ? s.slice(0, 1000) : ''; };
  const clean = (s, n) => String(s == null ? '' : s).replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, '').trim().slice(0, n);

  function canMove(from, to, role) {
    if (!COLS.includes(to) || !COLS.includes(from)) return false;
    if (role === 'owner') return from !== to;
    if (role === 'client') {
      // filmée (+ retour en arrière si erreur), valider / demander des changements, renvoyer depuis changes
      return (from === 'film'     && to === 'edit')
          || (from === 'edit'     && to === 'film')       // annuler un "filmed" par erreur
          || (from === 'edit'     && to === 'approved')
          || (from === 'edit'     && to === 'changes')
          || (from === 'changes'  && to === 'edit')       // renvoyer après correction
          || (from === 'approved' && to === 'changes');
    }
    return false; // editor = lecture seule
  }

  function fail(code, msg) { const e = new Error(msg); e.code = code; throw e; }

  function apply(board, action, role) {
    board.cards = Array.isArray(board.cards) ? board.cards : [];
    const cards = board.cards;
    const a = action || {};
    const get = cid => cards.find(c => c.id === cid) || fail(404, 'This card no longer exists.');
    const events = [];

    switch (a.type) {
      case 'add': {
        if (role !== 'owner') fail(403, 'Only Sollenzia can add videos.');
        if (cards.length >= MAX_CARDS) fail(400, 'This board is full. Delete a few old cards first.');
        const d = a.card || {};
        const c = { id: id(), col: 'film', title: clean(d.title, 120) || 'Untitled', example: link(d.example), script: clean(d.script, 4000), notes: clean(d.notes, 2000), filmed: '', createdAt: now(), updatedAt: now() };
        cards.unshift(c);
        return { board, events, card: c };
      }
      case 'edit': {
        if (role !== 'owner') fail(403, 'Only Sollenzia can edit videos.');
        const c = get(a.id); const p = a.patch || {};
        if (p.title != null) c.title = clean(p.title, 120) || c.title;
        if (p.example != null) c.example = link(p.example);
        if (p.script != null) c.script = clean(p.script, 4000);
        if (p.notes != null) c.notes = clean(p.notes, 2000);
        if (p.filmed != null) c.filmed = link(p.filmed);
        c.updatedAt = now();
        return { board, events, card: c };
      }
      case 'move': {
        const c = get(a.id); const to = String(a.to || '');
        if (!canMove(c.col, to, role))
          fail(403, role === 'client' ? 'You can only mark a video as filmed.'
            : role === 'editor' ? 'Editors have read-only access.' : 'Invalid move.');
        const from = c.col; c.col = to; c.updatedAt = now();
        if (to === 'changes') {
          const note = clean(a.note, 2000);
          if (note) {
            c.comments = Array.isArray(c.comments) ? c.comments : [];
            c.comments.push({ id: id(), by: role, text: note, at: now(), kind: 'changes' });
          }
          events.push({ kind: 'changes', card: c, text: note });
        } else if (role === 'client') {
          if (from === 'film' && to === 'edit') events.push({ kind: 'filmed', card: c });
          else if (to === 'approved') events.push({ kind: 'approved', card: c });
        }
        return { board, events, card: c };
      }
      case 'comment': {
        if (role === 'editor') fail(403, 'Editors have read-only access.');
        const c = get(a.id);
        const text = clean(a.text, 2000);
        if (!text) fail(400, 'Write a message.');
        c.comments = Array.isArray(c.comments) ? c.comments : [];
        if (c.comments.length >= 300) c.comments.shift();
        c.comments.push({ id: id(), by: role, text, at: now() });
        c.updatedAt = now();
        if (role === 'client') events.push({ kind: 'comment', card: c, text });
        return { board, events, card: c };
      }
      case 'delete': {
        if (role !== 'owner') fail(403, 'Only Sollenzia can delete videos.');
        const c = get(a.id); const i = cards.indexOf(c); if (i > -1) cards.splice(i, 1);
        return { board, events, card: c };
      }
      default:
        fail(400, 'Unknown action.');
    }
  }

  return { COLS, apply };
});
