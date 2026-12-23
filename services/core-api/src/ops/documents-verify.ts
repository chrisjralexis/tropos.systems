// C.10.8: after a restore, and once in a while: does every stored document still have its file, with the bytes that were uploaded?
//   node services/core-api/dist/cli.mjs documents-verify
// It reads every file once and compares its SHA-256 with the one recorded at the upload. Read-only. It names ids, never file names.
import { createHash } from 'node:crypto';
import type { Db } from '../db/db';
import type { ObjectStore } from '../storage/objects';

export interface DocumentsVerified { ok: boolean; checked: number; bytes: number; missing: string[]; changed: string[]; unread: { id: string; reason: string }[] }

export async function verifyDocuments(db: Db, objects: ObjectStore, page = 200): Promise<DocumentsVerified> {
  const out: DocumentsVerified = { ok: true, checked: 0, bytes: 0, missing: [], changed: [], unread: [] };
  for (let after = ''; ;) {
    const rows = (await db.sys((q) => q.query<{ id: string; storage_ref: string; sha256: string }>(
      `SELECT id, storage_ref, sha256 FROM documents WHERE state='stored' AND deleted_at IS NULL AND storage_ref ~ '^(local|s3)://' AND id > $1 ORDER BY id LIMIT $2`, [after, page]))).rows;
    if (!rows.length) break;
    for (const d of rows) {
      out.checked++;
      try {
        const o = await objects.get(d.storage_ref.replace(/^(local|s3):\/\//, ''));
        if (!o) out.missing.push(d.id); else { out.bytes += o.bytes.length; if (createHash('sha256').update(o.bytes).digest('hex') !== d.sha256) out.changed.push(d.id); }
      } catch (e) { out.unread.push({ id: d.id, reason: (e as Error).message.slice(0, 120) }); } // not the same as missing: the storage may be away
    }
    after = rows.at(-1)!.id;
  }
  out.ok = !out.missing.length && !out.changed.length && !out.unread.length;
  return out;
}

export function formatDocuments(r: DocumentsVerified): string {
  const list = (name: string, ids: string[]) => (ids.length ? `\n  ${name}: ${ids.slice(0, 20).join(', ')}${ids.length > 20 ? ` and ${ids.length - 20} more` : ''}` : '');
  return `documents-verify: ${r.checked} files read (${(r.bytes / 1024 / 1024).toFixed(1)} MB), ${r.missing.length} missing, ${r.changed.length} changed, ${r.unread.length} not readable${list('missing', r.missing)}${list('changed', r.changed)}${list('not readable', r.unread.map((u) => `${u.id} (${u.reason})`))}`;
}
