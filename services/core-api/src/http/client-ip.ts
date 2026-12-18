/** Client address for rate limiting. X-Forwarded-For is honoured only for the configured number of
 *  trusted proxy hops, reading from the right (entries further left are client-controlled). */
export function clientIp(c: { req: { header(n: string): string | undefined }; env?: unknown }, trustedHops: number): string {
  if (trustedHops > 0) {
    const chain = (c.req.header('x-forwarded-for') ?? '').split(',').map((x) => x.trim()).filter(Boolean);
    const hit = chain[chain.length - trustedHops];
    if (hit) return hit;
  }
  const sock = (c.env as { incoming?: { socket?: { remoteAddress?: string } } } | undefined)?.incoming?.socket?.remoteAddress;
  return sock || 'local';
}
