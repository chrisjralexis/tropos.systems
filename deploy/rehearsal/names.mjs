// C.10.8, rehearsal only: the names of the rehearsal lead to this machine. Loaded with `node --import`, so that a program on the
// machine (the gateway agent, the acceptance script) uses the real host names and checks the certificate, without a change to
// /etc/hosts. The names end in .example.invalid and can never belong to anybody.
// Stage 6A: REHEARSAL_PORTS={"energy.staging.example.invalid:443":41234} leads one name and port to another port of this machine, so that the rehearsal
// without Docker needs neither port 443 nor special rights, and addresses, cookies and certificates are those of a server all the same.
import dns from 'node:dns';
import { syncBuiltinESMExports } from 'node:module';
import net from 'node:net';

const OURS = /\.(staging|rehearsal)\.example\.invalid$/;
const real = dns.lookup;
dns.lookup = function lookup(host, options, callback) {
  const cb = typeof options === 'function' ? options : callback, o = typeof options === 'object' ? options : {};
  if (!OURS.test(host)) return real.call(dns, host, options, callback);
  process.nextTick(() => (o.all ? cb(null, [{ address: '127.0.0.1', family: 4 }]) : cb(null, '127.0.0.1', 4)));
};
const ports = JSON.parse(process.env.REHEARSAL_PORTS || '{}');
if (Object.keys(ports).length) {
  const connect = net.Socket.prototype.connect;
  net.Socket.prototype.connect = function (...args) {
    const o = Array.isArray(args[0]) ? args[0][0] : args[0]; // node hands over its own arranged arguments, or (options, …)
    if (o && typeof o === 'object' && OURS.test(o.host ?? '')) { const to = ports[`${o.host}:${o.port}`]; if (to) o.port = to; }
    return connect.apply(this, args);
  };
}
syncBuiltinESMExports();
