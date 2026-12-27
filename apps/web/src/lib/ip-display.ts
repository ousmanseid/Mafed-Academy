export interface IpDisplay {
  /** The address, or null when there is none to show. */
  address: string | null;
  /** What an address that is not on the internet means. */
  note: string | null;
}

const IPV4 = /^(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}$/;

/**
 * Prepares a recorded address for display. Anything that is not an IP address (an old record with a number in it, an
 * empty value) counts as not available. "::1" is a real address: the browser ran on the server's own computer.
 */
export function describeIp(value: string | null | undefined): IpDisplay {
  let ip = (value ?? '').trim().toLowerCase();
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(ip);
  if (mapped) ip = mapped[1]!;
  if (IPV4.test(ip)) {
    if (ip.startsWith('127.')) return { address: ip, note: 'the server computer itself' };
    const local = /^(10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip);
    return { address: ip, note: local ? 'local network' : null };
  }
  if (/^[0-9a-f:]+$/.test(ip) && (ip.match(/:/g) ?? []).length >= 2 && ip.length <= 39) {
    if (ip === '::1') return { address: ip, note: 'the server computer itself' };
    return { address: ip, note: /^(f[cd]|fe[89ab])/.test(ip) ? 'local network' : null };
  }
  return { address: null, note: null };
}

/** One line for lists and exports. */
export function ipText(value: string | null | undefined): string {
  const { address, note } = describeIp(value);
  if (!address) return 'Not available';
  return note ? `${address} (${note})` : address;
}
