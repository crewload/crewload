// The words of a tip go into one attribute, `data-tip`: its parts joined by `|`. A part may hold `|` itself, so each part is percent-encoded
// first, as a component of a URI is (RFC 3986, 2.2 and 2.4): `%` becomes `%25` and `|` becomes `%7C`, nothing else changes, so a part
// without either sign is itself and the old markup keeps its bytes. The reader splits at `|` first and then decodes each part once, in one pass.
// The script of the picture (`fill` in interact.ts) holds its own copy of `splitTip`; the unit test E9 runs that copy against this one.

export const joinTip = (parts: readonly string[]): string =>
  parts.map((p) => p.replace(/[%|]/g, (c) => (c === '%' ? '%25' : '%7C'))).join('|');

export const splitTip = (value: string): string[] =>
  value.split('|').map((p) => p.replace(/%(25|7C)/g, (m) => (m === '%25' ? '%' : '|')));
