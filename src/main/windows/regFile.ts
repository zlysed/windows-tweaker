export interface RegValue {
  type: 'REG_SZ' | 'REG_EXPAND_SZ' | 'REG_DWORD' | 'REG_BINARY' | 'OTHER';
  /** String for text, number for DWORD, lowercase hex for binary. */
  data: string | number;
}

function unescape(text: string): string {
  return text.replace(/\\(["\\])/g, '$1');
}

function parseData(raw: string): RegValue {
  if (raw.startsWith('"')) return { type: 'REG_SZ', data: unescape(raw.slice(1, -1)) };
  if (raw.startsWith('dword:')) return { type: 'REG_DWORD', data: parseInt(raw.slice(6), 16) };
  const match = /^hex(?:\(([0-9a-f]+)\))?:(.*)$/i.exec(raw);
  if (!match) return { type: 'OTHER', data: raw };
  const hex = (match[2] ?? '').replace(/[^0-9a-f]/gi, '').toLowerCase();
  if (match[1] === undefined) return { type: 'REG_BINARY', data: hex };
  if (match[1] === '2') {
    return { type: 'REG_EXPAND_SZ', data: Buffer.from(hex, 'hex').toString('utf16le').replace(/\0+$/, '') };
  }
  return { type: 'OTHER', data: hex };
}

/** Parses the values of exactly one key from a .reg export (locale independent). */
export function parseRegExport(content: string, key: string): Map<string, RegValue> {
  const wanted = `[${key.replace(/^HKCU\\/, 'HKEY_CURRENT_USER\\').replace(/^HKLM\\/, 'HKEY_LOCAL_MACHINE\\')}]`.toLowerCase();
  const joined = content.replace(/^\uFEFF/, '').replace(/\\\r?\n[ \t]*/g, '');
  const values = new Map<string, RegValue>();
  let inside = false;
  for (const line of joined.split(/\r?\n/)) {
    if (line.startsWith('[')) {
      inside = line.trim().toLowerCase() === wanted;
      continue;
    }
    if (!inside) continue;
    const match = /^"((?:[^"\\]|\\.)*)"=(.*)$/.exec(line);
    if (match) values.set(unescape(match[1]!), parseData(match[2]!.trim()));
  }
  return values;
}
