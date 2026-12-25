// Turns a voice recording into a performance: its words slam in as they are said, and the music
// keeps rolling until the person presses Start.
import { EDITS } from './edits.js';

const ends = (w) => /[.!?,]$/.test(w);
const SMALL = /^(a|an|the|to|of|in|on|at|or|and|but|for|is|are|be|it|so|you|your|i|my|with|from|as|not|do)$/i;

// Words become cuts of one to three words, never across a comma, a sentence or a breath.
export function plan(e) {
  const cuts = [];
  let c = null;
  e.words.forEach(([at, w, line], i) => {
    const next = e.words[i + 1],
      gap = c ? at - c.end : 0;
    if (!c || c.line !== line || c.shut || gap > 0.5 || (c.text + ' ' + w).length > 15 || c.n > 2) {
      c = { at: Math.max(0.05, at - 0.05), text: w, line, n: 1 };
      cuts.push(c);
    } else {
      c.text += ' ' + w;
      c.n++;
    }
    c.end = at;
    // don't leave a small word hanging alone at the end of a cut
    c.shut = ends(w) || (c.n > 1 && !SMALL.test(w) && next && !ends(next[1]) && c.text.length > 9);
  });
  // "of it." never gets the screen to itself: weak words join the cut before them, or the next one
  for (let i = cuts.length - 1; i >= 0; i--) {
    const a = cuts[i - 1],
      b = cuts[i],
      d = cuts[i + 1];
    if (!b.text.split(' ').every((w) => SMALL.test(w.replace(/[^a-z]/gi, '')))) continue;
    if (a && a.line === b.line && !ends(a.text) && (a.text + ' ' + b.text).length < 24) {
      a.text += ' ' + b.text;
      cuts.splice(i, 1);
    } else if (d && d.line === b.line && !ends(b.text) && (b.text + ' ' + d.text).length < 24) {
      d.text = b.text + ' ' + d.text;
      d.at = b.at;
      cuts.splice(i, 1);
    }
  }
  // what stays up while it waits: the whole last line if it is short, or its last words
  const line = e.lines[e.lines.length - 1];
  return { ...e, cuts, last: line.length < 34 ? line : punch(line), end: e.stop };
}

// The part of a line that gets the red: its last short clause, or its last word or two.
export function punch(q) {
  const m = q.match(/[,.!?] ([^,.!?]{3,22}[.!?])$/);
  if (m) return m[1];
  const w = q.split(' ');
  return w.slice(w.length > 2 && w[w.length - 1].length < 6 ? -2 : -1).join(' ');
}

// The biggest size at which these words fill the box, trying every way of breaking the lines.
const pen = document.createElement('canvas').getContext('2d');
export function fit(text, w, h, max = 900) {
  const words = text.split(' '),
    wide = (s) => ((pen.font = '800 100px Cond'), pen.measureText(s).width / 100);
  let best = { size: 0, lines: [text] };
  for (let m = 0; m < 1 << (words.length - 1); m++) {
    const lines = [words[0]];
    for (let i = 1; i < words.length; i++)
      (m >> (i - 1)) & 1 ? lines.push(words[i]) : (lines[lines.length - 1] += ' ' + words[i]);
    const size = Math.min(max, w / Math.max(...lines.map(wide)), h / (lines.length * 0.86));
    if (size > best.size) best = { size, lines };
  }
  return best;
}
export { EDITS };
