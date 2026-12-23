// C.10.8, rehearsal only: the names of the rehearsal lead to this machine. Loaded with `node --import`, so that a program on the
// machine (the gateway agent, the acceptance script) uses the real host names and checks the certificate, without a change to
// /etc/hosts. The names end in .example.invalid and can never belong to anybody.
import dns from 'node:dns';
import { syncBuiltinESMExports } from 'node:module';

const real = dns.lookup;
dns.lookup = function lookup(host, options, callback) {
  const cb = typeof options === 'function' ? options : callback, o = typeof options === 'object' ? options : {};
  if (!/\.(staging|rehearsal)\.example\.invalid$/.test(host)) return real.call(dns, host, options, callback);
  process.nextTick(() => (o.all ? cb(null, [{ address: '127.0.0.1', family: 4 }]) : cb(null, '127.0.0.1', 4)));
};
syncBuiltinESMExports();
