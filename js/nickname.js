// ---- nickname ---------------------------------------------------------------
// Woods' filter plus the blank-nameplate defence. Two classes of character go:
//
//   1. markup/JSON breakers  <>&"'`: the name ends up in a canvas today and
//      could end up in a DOM chat line tomorrow.
//   2. characters that render as NOTHING. String.trim() only knows Unicode Zs
//      and line terminators, so U+200B (zero-width space), U+3164 (hangul
//      filler) and U+2800 (blank braille) all sail straight through it, the
//      classic "invisible nickname" trick. Without this the menu's "no name,
//      no server" gate is one paste away from being bypassed, and U+202E
//      (right-to-left override) would let a name reverse the text after it.
//
// live-typing filter too: everything sanitizeName does EXCEPT trim/slice, so
// the caret is never fought over a space the player is still typing through
// (the 14-char cap is the input's own maxlength; the trim happens on read).
const STRIP = /[<>&"'`\u0000-\u001F\u007F-\u009F\u00AD\u034F\u061C\u115F\u1160\u17B4\u17B5\u180E\u200B\u200C\u200E\u200F\u2028\u2029\u202A-\u202E\u2060-\u206F\u2800\u3164\uFEFF\uFFA0\uFFF9-\uFFFC\u{1D173}-\u{1D17A}\u{E0000}-\u{E007F}]/gu;
// …and the backstop for every blank NOBODY has enumerated yet. Naming the
// characters one at a time is whack-a-mole: the first version of this list
// caught U+200B and U+3164 and still waved through U+034F (combining grapheme
// joiner), U+17B5 (Khmer inherent vowel), U+FE0F (variation selector) and the
// whole U+E00xx tag block, every one of them a perfectly empty nameplate,
// verified against the shipped function. So the rule is also stated
// positively: a nickname must contain at least one character that puts INK on
// the canvas, not whitespace, not a combining mark, not a format control, not
// a surrogate, not private-use, not unassigned. U+200D (ZWJ) and the variation
// selectors deliberately survive the strip above, so a family emoji stays one
// glyph and a thumbs-up keeps its colour; both are format/mark characters, so
// a name made of nothing but them is still refused right here.
const INK = /[^\s\p{Mn}\p{Me}\p{Cf}\p{Cc}\p{Cs}\p{Cn}\p{Co}]/u;

// Exported because the network layer has to run the SAME filter AGAIN on the
// way IN, a peer's name arrives over the wire and nothing that arrives over a
// wire is trusted. Keep this body byte-identical to netcity.sanitizeName and
// nametags.clean, or sender and receiver disagree about what the name is.
export function sanitizeName(s) {
  const n = String(s ?? '').replace(STRIP, '').trim().slice(0, 14).trim();
  return INK.test(n) ? n : '';
}
