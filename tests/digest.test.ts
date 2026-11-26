import { describe, expect, it } from 'vitest';
import { buildDigestEmail, groupDigest, isDigestDue, isMailConfigured } from '@/lib/digest';

describe('isMailConfigured', () => {
  it('is off without SMTP_HOST', () => {
    expect(isMailConfigured({} as unknown as NodeJS.ProcessEnv)).toBe(false);
    expect(isMailConfigured({ SMTP_HOST: '  ' } as unknown as NodeJS.ProcessEnv)).toBe(false);
    expect(isMailConfigured({ SMTP_HOST: 'smtp.example.org' } as unknown as NodeJS.ProcessEnv)).toBe(true);
  });
});

describe('groupDigest', () => {
  const users = new Map([
    ['u1', { email: 'youssef@uniconnect.tn', nom: 'Youssef' }],
    ['u2', { email: '', nom: 'Sans email' }],
  ]);

  it('groups by recipient, newest first, and skips users without email', () => {
    const res = groupDigest(
      [
        { id: 'a', destinataire: 'u1', titre: 'A', message: 'm', createdAt: new Date('2026-11-01') },
        { id: 'b', destinataire: 'u1', titre: 'B', message: 'm', createdAt: new Date('2026-11-03') },
        { id: 'c', destinataire: 'u2', titre: 'C', message: 'm', createdAt: new Date('2026-11-02') },
        { id: 'd', destinataire: 'u3', titre: 'D', message: 'm', createdAt: new Date('2026-11-02') },
      ],
      users
    );
    expect(res).toHaveLength(1);
    expect(res[0].email).toBe('youssef@uniconnect.tn');
    expect(res[0].items.map((i) => i.id)).toEqual(['b', 'a']);
  });
});

describe('buildDigestEmail', () => {
  it('builds a French subject and escapes HTML', () => {
    const mail = buildDigestEmail(
      {
        userId: 'u1',
        email: 'x@y.z',
        nom: 'Youssef',
        items: [
          { id: '1', titre: 'Note <b>', message: '3/20', createdAt: new Date() },
          { id: '2', titre: 'Rattrapage', message: 'm', createdAt: new Date() },
        ],
      },
      'http://localhost:3000'
    );
    expect(mail.subject).toBe('UniConnect : 2 alertes critiques sur les notes');
    expect(mail.html).toContain('Note &lt;b&gt;');
    expect(mail.text).toContain('- Rattrapage');
  });
});

describe('isDigestDue', () => {
  const at = (iso: string) => new Date(iso);
  it('waits for the configured hour', () => {
    expect(isDigestDue(at('2026-11-26T06:30:00'), 7, null)).toBe(false);
    expect(isDigestDue(at('2026-11-26T07:05:00'), 7, null)).toBe(true);
  });
  it('sends only once per day', () => {
    expect(isDigestDue(at('2026-11-26T09:00:00'), 7, at('2026-11-26T07:05:00'))).toBe(false);
    expect(isDigestDue(at('2026-11-27T07:05:00'), 7, at('2026-11-26T07:05:00'))).toBe(true);
  });
});
