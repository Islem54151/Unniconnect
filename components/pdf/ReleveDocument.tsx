/**
 * Relevé de notes officiel au format PDF (@react-pdf/renderer, rendu côté serveur uniquement).
 */
import { Document, Image, Page, StyleSheet, Text, View } from '@react-pdf/renderer';
import type { TranscriptPayload } from '@/lib/releve-signature';

const TEAL = '#0a9aa6';
const INK = '#16232a';
const MUTED = '#5b6b73';
const LINE = '#dfe7ea';

const s = StyleSheet.create({
  page: { padding: 40, fontSize: 10, fontFamily: 'Helvetica', color: INK },
  header: { flexDirection: 'row', justifyContent: 'space-between', borderBottomWidth: 2, borderBottomColor: TEAL, paddingBottom: 12 },
  brand: { fontSize: 18, fontFamily: 'Helvetica-Bold', color: TEAL },
  sub: { fontSize: 9, color: MUTED, marginTop: 2 },
  title: { fontSize: 14, fontFamily: 'Helvetica-Bold', marginTop: 18 },
  infoRow: { flexDirection: 'row', marginTop: 10, gap: 24 },
  label: { fontSize: 8, color: MUTED, textTransform: 'uppercase' },
  value: { fontSize: 11, fontFamily: 'Helvetica-Bold', marginTop: 2 },
  table: { marginTop: 18, borderWidth: 1, borderColor: LINE },
  th: { flexDirection: 'row', backgroundColor: '#f1f6f7', borderBottomWidth: 1, borderBottomColor: LINE },
  tr: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: LINE },
  cell: { padding: 6 },
  thText: { fontSize: 8, fontFamily: 'Helvetica-Bold', color: MUTED, textTransform: 'uppercase' },
  summary: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 16, padding: 12, backgroundColor: '#e2f5f6' },
  footer: { position: 'absolute', bottom: 36, left: 40, right: 40, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' },
  small: { fontSize: 8, color: MUTED, maxWidth: 360 },
});

const cols = [
  { key: 'code', label: 'Code', width: '14%' },
  { key: 'nom', label: 'Matière', width: '46%' },
  { key: 'moy', label: 'Moyenne', width: '14%' },
  { key: 'ects', label: 'ECTS', width: '10%' },
  { key: 'val', label: 'Résultat', width: '16%' },
] as const;

const fmt = (n: number | null) => (n === null ? '—' : n.toFixed(2).replace('.', ','));
const RESULTAT = { 0: 'Non validée', 1: 'Validée', 2: 'Compensée' } as const;

export default function ReleveDocument({ p, qrDataUrl, verifyUrl }: { p: TranscriptPayload; qrDataUrl: string; verifyUrl: string }) {
  return (
    <Document title={`Relevé de notes ${p.s} — ${p.e}`} author="UniConnect">
      <Page size="A4" style={s.page}>
        <View style={s.header}>
          <View>
            <Text style={s.brand}>UNICONNECT</Text>
            <Text style={s.sub}>Portail universitaire</Text>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <Text style={s.label}>Relevé n°</Text>
            <Text style={s.value}>{p.n}</Text>
            <Text style={s.sub}>Émis le {p.d.split('-').reverse().join('/')}</Text>
          </View>
        </View>

        <Text style={s.title}>Relevé de notes officiel — Semestre {p.s}</Text>
        <View style={s.infoRow}>
          <View>
            <Text style={s.label}>Étudiant</Text>
            <Text style={s.value}>{p.e}</Text>
          </View>
          <View>
            <Text style={s.label}>Groupe</Text>
            <Text style={s.value}>{p.g || '—'}</Text>
          </View>
          <View>
            <Text style={s.label}>Statut</Text>
            <Text style={s.value}>Notes délibérées et verrouillées</Text>
          </View>
        </View>

        <View style={s.table}>
          <View style={s.th}>
            {cols.map((c) => (
              <View key={c.key} style={[s.cell, { width: c.width }]}>
                <Text style={s.thText}>{c.label}</Text>
              </View>
            ))}
          </View>
          {p.x.map(([code, nom, moy, ects, ok]) => (
            <View key={code} style={s.tr}>
              <View style={[s.cell, { width: cols[0].width }]}>
                <Text>{code}</Text>
              </View>
              <View style={[s.cell, { width: cols[1].width }]}>
                <Text>{nom}</Text>
              </View>
              <View style={[s.cell, { width: cols[2].width }]}>
                <Text style={{ fontFamily: 'Helvetica-Bold' }}>{fmt(moy)}</Text>
              </View>
              <View style={[s.cell, { width: cols[3].width }]}>
                <Text>{ects}</Text>
              </View>
              <View style={[s.cell, { width: cols[4].width }]}>
                <Text style={{ color: ok ? '#138a55' : '#c4314b' }}>{moy === null ? 'Non évaluée' : RESULTAT[ok]}</Text>
              </View>
            </View>
          ))}
        </View>

        <View style={s.summary}>
          <View>
            <Text style={s.label}>Moyenne générale (UE pondérées par les crédits)</Text>
            <Text style={[s.value, { fontSize: 14 }]}>{fmt(p.m)} / 20</Text>
            {p.pj ? <Text style={s.sub}>dont {String(p.pj).replace('.', ',')} point(s) de jury</Text> : null}
          </View>
          {p.dj ? (
            <View>
              <Text style={s.label}>Décision du jury</Text>
              <Text style={s.value}>{p.dj}</Text>
            </View>
          ) : null}
          <View>
            <Text style={s.label}>Mention</Text>
            <Text style={s.value}>{p.me}</Text>
          </View>
          <View>
            <Text style={s.label}>Crédits ECTS</Text>
            <Text style={s.value}>
              {p.c[0]} / {p.c[1]}
            </Text>
          </View>
        </View>

        <View style={s.footer} fixed>
          <View>
            <Text style={s.small}>
              Document authentifié électroniquement. Scannez le QR code ou ouvrez l’adresse ci-dessous pour vérifier son
              authenticité ; toute modification du document est détectée.
            </Text>
            <Text style={[s.small, { marginTop: 4, color: TEAL }]}>{verifyUrl.length > 90 ? `${verifyUrl.slice(0, 90)}…` : verifyUrl}</Text>
          </View>
          {/* eslint-disable-next-line jsx-a11y/alt-text -- react-pdf Image has no alt attribute */}
          <Image src={qrDataUrl} style={{ width: 92, height: 92 }} />
        </View>
      </Page>
    </Document>
  );
}
