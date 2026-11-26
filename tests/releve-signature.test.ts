import { describe, expect, it } from 'vitest';
import { TranscriptPayload, signTranscript, verifyTranscriptToken } from '@/lib/releve-signature';

const payload: TranscriptPayload = {
  v: 1,
  n: 'UC-S1-ABC123-20261126',
  e: 'Youssef Gharbi',
  g: '4ALINFO-GL1',
  s: 'S1',
  d: '2026-11-26',
  m: 7.81,
  me: 'Ajourné',
  c: [6, 20],
  x: [['GL-401', 'Développement Web', 11.05, 6, 1]],
};
const SECRET = 'test-secret-0123456789';

describe('transcript signature', () => {
  it('verifies a token it signed', () => {
    const token = signTranscript(payload, SECRET);
    expect(verifyTranscriptToken(token, SECRET)).toEqual({ ok: true, payload });
  });

  it('rejects a modified content', () => {
    const token = signTranscript(payload, SECRET);
    const [, sig] = token.split('.');
    const forged = Buffer.from(JSON.stringify({ ...payload, m: 15 })).toString('base64url');
    const res = verifyTranscriptToken(`${forged}.${sig}`, SECRET);
    expect(res.ok).toBe(false);
  });

  it('rejects another key, a truncated token and garbage', () => {
    const token = signTranscript(payload, SECRET);
    expect(verifyTranscriptToken(token, 'other-secret').ok).toBe(false);
    expect(verifyTranscriptToken(token.slice(0, -4), SECRET).ok).toBe(false);
    expect(verifyTranscriptToken('abc', SECRET).ok).toBe(false);
    expect(verifyTranscriptToken('a.b.c', SECRET).ok).toBe(false);
  });

  it('refuses to work without a key', () => {
    expect(() => signTranscript(payload, '')).toThrow();
    expect(verifyTranscriptToken(signTranscript(payload, SECRET), '').ok).toBe(false);
  });
});
