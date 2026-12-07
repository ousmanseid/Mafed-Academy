// Local test aid only.
// TCP proxy that adds a fixed one-way delay in each direction, simulating a remote
// (Neon-like) PostgreSQL round trip against the local benchmark container.
// usage: node latency-proxy.mjs <listenPort> <targetPort> <oneWayDelayMs>
import net from 'node:net';

const [listenPort, targetPort, delayArg] = process.argv.slice(2).map(Number);
const delay = delayArg || 0;

function pipeDelayed(from, to) {
  from.on('data', (chunk) => {
    // Timers with identical delay fire in insertion order, so stream ordering is preserved.
    setTimeout(() => { if (!to.destroyed) to.write(chunk); }, delay);
  });
  from.on('end', () => setTimeout(() => to.end(), delay));
  from.on('error', () => to.destroy());
}

net.createServer((client) => {
  client.setNoDelay(true);
  const upstream = net.connect(targetPort, '127.0.0.1');
  upstream.setNoDelay(true);
  pipeDelayed(client, upstream);
  pipeDelayed(upstream, client);
  upstream.on('close', () => client.destroy());
  client.on('close', () => upstream.destroy());
}).listen(listenPort, '127.0.0.1', () => console.log(`proxy :${listenPort} -> :${targetPort} (+${delay}ms each way)`));
