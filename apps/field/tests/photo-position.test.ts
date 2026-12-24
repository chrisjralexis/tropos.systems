// A photograph is kept without the place where it was taken (C.11B). The three files are invented: 24 × 16 pixels with a position in Exif, and again in XMP.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { withoutPosition } from '../src/photo-position.ts';
import { FieldStore, memoryKV, type EvidenceOp, type WorkPackage } from '../src/offline.ts';

const file = (s: string) => new Uint8Array(Buffer.from(s, 'base64')), latin = (b: Uint8Array) => Buffer.from(b).toString('latin1');
const PHOTOS = {
  jpeg: file('/9j/4AAQSkZJRgABAQAAAQABAAD/4QD6RXhpZgAATU0AKgAAAAgABAEPAAIAAAAQAAAAPgESAAMAAAABAAYAAIdpAAQAAAABAAAAToglAAQAAAABAAAAdAAAAABTWU5USEVUSUMgbWFrZXIAAAGQAwACAAAAFAAAAGAAAAAAMjAyNjoxMjoyNCAwOToxNTowMAAABQABAAIAAAACTgAAAAACAAUAAAADAAAAtgADAAIAAAACVwAAAAAEAAUAAAADAAAAzgAdAAIAAAALAAAA5gAAAAAAAAAMAAAAAQAAAAMAAAABAAAAFwAAAAIAAAA9AAAAAQAAAC0AAAABAAAAHQAAAAQyMDI2OjEyOjI0AAD/4QB8aHR0cDovL25zLmFkb2JlLmNvbS94YXAvMS4wLwA8eDp4bXBtZXRhIHhtbG5zOng9ImFkb2JlOm5zOm1ldGEvIj48ZXhpZjpHUFNMYXRpdHVkZT4xMiwzLjE5TjwvZXhpZjpHUFNMYXRpdHVkZT48L3g6eG1wbWV0YT7//gALR1BTIDEyLjA1/9sAQwANCQoLCggNCwoLDg4NDxMgFRMSEhMnHB4XIC4pMTAuKS0sMzpKPjM2RjcsLUBXQUZMTlJTUjI+WmFaUGBKUVJP/9sAQwEODg4TERMmFRUmTzUtNU9PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09P/8IAEQgAEAAYAwEiAAIRAQMRAf/EABYAAQEBAAAAAAAAAAAAAAAAAAQFAP/EABYBAQEBAAAAAAAAAAAAAAAAAAMABf/aAAwDAQACEAMQAAABiJcsTnazrS//xAAXEAADAQAAAAAAAAAAAAAAAAAAAQMC/9oACAEBAAEFAlMUxSMzMzFg/8QAGREAAgMBAAAAAAAAAAAAAAAAAAQBAgMR/9oACAEDAQE/AcmSjM8P/8QAGREBAAIDAAAAAAAAAAAAAAAAAQACAxIh/9oACAECAQE/Aau0bYjiz//EABQQAQAAAAAAAAAAAAAAAAAAACD/2gAIAQEABj8CX//EABgQAQEBAQEAAAAAAAAAAAAAAABhARFB/9oACAEBAAE/IZJpIIsM86//2gAMAwEAAgADAAAAEKM//8QAFhEAAwAAAAAAAAAAAAAAAAAAEBFB/9oACAEDAQE/EFUB/8QAGBEBAQADAAAAAAAAAAAAAAAAAQAxcbH/2gAIAQIBAT8QujlaXhf/xAAYEAADAQEAAAAAAAAAAAAAAAAAATERUf/aAAgBAQABPxCYkJCYmMVLTiP/2Q=='),
  webp: file('UklGRvgBAABXRUJQVlA4WAoAAAAMAAAAFwAADwAAVlA4IHoAAADQAwCdASoYABAAPrVQoUqnJSMhsAgA4BaJbACdMoRwN4ABLgXBsYAA/v6oZSGwhMcZI9BK5K9UzvA2K+z34W6CaSm4nYXLK+FVLHxzclLEeWnofn765SLNmMk5Clxl4S6SQxP/cyhxfg7FuX5NRf5Dpeqa0vHhJAAAAEVYSUbyAAAATU0AKgAAAAgABAEPAAIAAAAQAAAAPgESAAMAAAABAAYAAIdpAAQAAAABAAAAToglAAQAAAABAAAAdAAAAABTWU5USEVUSUMgbWFrZXIAAAGQAwACAAAAFAAAAGAAAAAAMjAyNjoxMjoyNCAwOToxNTowMAAABQABAAIAAAACTgAAAAACAAUAAAADAAAAtgADAAIAAAACVwAAAAAEAAUAAAADAAAAzgAdAAIAAAALAAAA5gAAAAAAAAAMAAAAAQAAAAMAAAABAAAAFwAAAAIAAAA9AAAAAQAAAC0AAAABAAAAHQAAAAQyMDI2OjEyOjI0AABYTVAgXQAAADx4OnhtcG1ldGEgeG1sbnM6eD0iYWRvYmU6bnM6bWV0YS8iPjxleGlmOkdQU0xhdGl0dWRlPjEyLDMuMTlOPC9leGlmOkdQU0xhdGl0dWRlPjwveDp4bXBtZXRhPgA='),
  png: file('iVBORw0KGgoAAAANSUhEUgAAABgAAAAQCAIAAACDRijCAAAAc2lUWHRYTUw6Y29tLmFkb2JlLnhtcAAAAAAAPHg6eG1wbWV0YSB4bWxuczp4PSJhZG9iZTpuczptZXRhLyI+PGV4aWY6R1BTTGF0aXR1ZGU+MTIsMy4xOU48L2V4aWY6R1BTTGF0aXR1ZGU+PC94OnhtcG1ldGE+77By2wAAAPJlWElmTU0AKgAAAAgABAEPAAIAAAAQAAAAPgESAAMAAAABAAYAAIdpAAQAAAABAAAAToglAAQAAAABAAAAdAAAAABTWU5USEVUSUMgbWFrZXIAAAGQAwACAAAAFAAAAGAAAAAAMjAyNjoxMjoyNCAwOToxNTowMAAABQABAAIAAAACTgAAAAACAAUAAAADAAAAtgADAAIAAAACVwAAAAAEAAUAAAADAAAAzgAdAAIAAAALAAAA5gAAAAAAAAAMAAAAAQAAAAMAAAABAAAAFwAAAAIAAAA9AAAAAQAAAC0AAAABAAAAHQAAAAQyMDI2OjEyOjI0AACNIoGUAAAAbUlEQVR4nK3SOQ6AMBAEwTb3YbNIIP7/VCIQp1nbSJVM0tEYoPtDgQAm3R7KEh1DeYpLqIh2D5VxHkNVhLdQHcoTaoL4Q63eZ0j7bU2o11CGrJcDqw+5JwM4WMAFhYYzgXmfoSEBgREEpm0KyArXPQq0yTWriwAAAABJRU5ErkJggg=='),
};
/** 61° 45′ 7.25″ as Exif writes it: whichever order the bytes have, the number 61 over 1. */
const degrees = (b: Uint8Array) => [[61, 0, 0, 0, 1, 0, 0, 0], [0, 0, 0, 61, 0, 0, 0, 1]].some((x) => latin(b).includes(Buffer.from(x).toString('latin1')));

for (const [kind, photo] of Object.entries(PHOTOS)) test(`${kind}: the position is gone; doing it again changes nothing`, () => {
  assert.ok(degrees(photo) && latin(photo).includes('GPS'), 'the file has a position to begin with');
  const kept = withoutPosition(photo);
  assert.ok(!degrees(kept)); assert.ok(!latin(kept).includes('GPS')); assert.deepEqual(withoutPosition(kept), kept);
});

test('the picture stays byte for byte, and so do its orientation and when it was taken', () => {
  const scan = (b: Uint8Array) => latin(b).slice(latin(b).indexOf('\xff\xdb')); // from the quantisation tables on
  for (const b of [PHOTOS.jpeg, withoutPosition(PHOTOS.jpeg)]) { assert.ok(latin(b).includes('2026:12:24 09:15:00')); assert.ok(latin(b).includes('SYNTHETIC maker')); }
  assert.equal(scan(withoutPosition(PHOTOS.jpeg)), scan(PHOTOS.jpeg));
});

test('what a telephone hangs on behind the picture goes; a photograph that cannot be read is refused; a PDF is left alone', () => {
  assert.deepEqual(withoutPosition(new Uint8Array([...PHOTOS.jpeg, ...Buffer.from('....ftypmp42 +12.0532-061.7520/')])), withoutPosition(PHOTOS.jpeg));
  for (const p of Object.values(PHOTOS)) assert.throws(() => withoutPosition(p.slice(0, 90)));
  const pdf = new Uint8Array(Buffer.from('%PDF-1.4 SYNTHETIC')); assert.equal(withoutPosition(pdf), pdf);
});

test('Exif that cannot be read goes as a whole', () => {
  const broken = PHOTOS.jpeg.slice(), at = latin(broken).indexOf('Exif') + 6; broken[at + 2] = 9; broken[at + 3] = 9;
  const kept = withoutPosition(broken); assert.ok(!degrees(kept)); assert.ok(!latin(kept).includes('Exif'));
});

test('it happens on the telephone, before the photograph is kept there', async () => {
  let n = 0; const now = new Date('2026-12-24T15:00:00Z'), store = new FieldStore(memoryKV(), 'usr_photo', () => now, () => `op_${++n}`);
  await store.savePackage({ expiresAt: '2026-12-26T15:00:00.000Z', visit: { id: 'svv_1', version: 1, state: 'in_progress', form: null } } as unknown as WorkPackage);
  const send = (b: Uint8Array) => store.enqueueEvidence('svv_1', new Blob([b as Uint8Array<ArrayBuffer>]), 'SYNTHETIC.jpg', 'image/jpeg', { text: '' } as unknown as EvidenceOp['observation']);
  await send(PHOTOS.jpeg);
  const kept = new Uint8Array(await ((await store.queue())[0] as EvidenceOp).file.arrayBuffer());
  assert.ok(!degrees(kept)); assert.ok(kept.length > 500);
  await assert.rejects(send(PHOTOS.jpeg.slice(0, 90)), /cannot be read. Take it again/); assert.equal((await store.queue()).length, 1);
});
