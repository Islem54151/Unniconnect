/**
 * Procès-verbal de délibération d'un semestre (PDF, rendu côté serveur).
 */
import { Document, Page, StyleSheet, Text, View } from '@react-pdf/renderer';
import type { JuryBoard } from '@/lib/jury';
import { DECISION_LABELS } from '@/lib/lmd';
import type { Decision, LmdConfig } from '@/lib/lmd';

const TEAL = '#0a9aa6';
const MUTED = '#5b6b73';
const LINE = '#dfe7ea';

const s = StyleSheet.create({
  page: { padding: 32, fontSize: 9, fontFamily: 'Helvetica', color: '#16232a' },
  header: { flexDirection: 'row', justifyContent: 'space-between', borderBottomWidth: 2, borderBottomColor: TEAL, paddingBottom: 10 },
  brand: { fontSize: 16, fontFamily: 'Helvetica-Bold', color: TEAL },
  title: { fontSize: 13, fontFamily: 'Helvetica-Bold', marginTop: 14 },
  rules: { fontSize: 8, color: MUTED, marginTop: 4 },
  table: { marginTop: 12, borderWidth: 1, borderColor: LINE },
  th: { flexDirection: 'row', backgroundColor: '#f1f6f7', borderBottomWidth: 1, borderBottomColor: LINE },
  tr: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: LINE },
  cell: { padding: 4 },
  thText: { fontSize: 7, fontFamily: 'Helvetica-Bold', color: MUTED },
  bold: { fontFamily: 'Helvetica-Bold' },
  summary: { flexDirection: 'row', gap: 18, marginTop: 12 },
  signatures: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 36 },
  sign: { width: '30%', borderTopWidth: 1, borderTopColor: '#999', paddingTop: 4, fontSize: 8, color: MUTED, textAlign: 'center' },
});

const fmt = (n: number | null) => (n === null ? '—' : n.toFixed(2).replace('.', ','));

export default function PvDocument({ board, lmd, date }: { board: JuryBoard; lmd: LmdConfig; date: string }) {
  const rows = board.filieres.flatMap((f) => f.rows);
  const counts = (Object.keys(DECISION_LABELS) as Decision[]).map((d) => [d, rows.filter((r) => r.decision?.decision === d).length] as const);
  const rules = [
    `Seuil de validation ${lmd.seuilValidation}/20`,
    lmd.compensationIntraUE ? 'compensation entre les matières d’une UE' : 'sans compensation dans les UE',
    lmd.compensationInterUE ? `compensation entre UE (note minimale d’UE ${lmd.noteMinUE}/20)` : 'sans compensation entre UE',
    lmd.capitalisation ? 'capitalisation des UE validées' : 'sans capitalisation',
  ].join(' • ');

  return (
    <Document title={`Procès-verbal de délibération — ${board.semestre}`} author="UniConnect">
      {board.filieres.map((f) => {
        const width = `${Math.max(6, Math.floor(42 / Math.max(1, f.ues.length)))}%`;
        return (
          <Page key={f.id} size="A4" orientation="landscape" style={s.page}>
            <View style={s.header}>
              <Text style={s.brand}>UNICONNECT</Text>
              <Text style={{ color: MUTED }}>Établi le {date.split('-').reverse().join('/')}</Text>
            </View>
            <Text style={s.title}>
              Procès-verbal de délibération — Semestre {board.semestre} — {f.nom}
            </Text>
            <Text style={s.rules}>Règles appliquées : {rules}.</Text>

            <View style={s.table}>
              <View style={s.th}>
                <View style={[s.cell, { width: '16%' }]}>
                  <Text style={s.thText}>ÉTUDIANT</Text>
                </View>
                {f.ues.map((u) => (
                  <View key={u.id} style={[s.cell, { width }]}>
                    <Text style={s.thText}>
                      {u.code} ({u.credits} ECTS)
                    </Text>
                  </View>
                ))}
                {['MOYENNE', 'PTS JURY', 'FINALE', 'CRÉDITS', 'DÉCISION'].map((h, i) => (
                  <View key={h} style={[s.cell, { width: i === 4 ? '18%' : '6%' }]}>
                    <Text style={s.thText}>{h}</Text>
                  </View>
                ))}
              </View>
              {f.rows.map((r) => (
                <View key={r.etudiantId} style={s.tr} wrap={false}>
                  <View style={[s.cell, { width: '16%' }]}>
                    <Text style={s.bold}>{r.nom}</Text>
                    <Text style={{ color: MUTED, fontSize: 7 }}>{r.groupe}</Text>
                  </View>
                  {r.result.ues.map((u) => (
                    <View key={u.id} style={[s.cell, { width }]}>
                      <Text>
                        {fmt(u.moyenne)} {u.statut === 'validee' ? '(V)' : u.statut === 'compensee' ? '(C)' : u.statut === 'non_validee' ? '(NV)' : ''}
                      </Text>
                    </View>
                  ))}
                  <View style={[s.cell, { width: '6%' }]}>
                    <Text>{fmt(r.result.moyenne)}</Text>
                  </View>
                  <View style={[s.cell, { width: '6%' }]}>
                    <Text>{r.result.pointsJury > 0 ? `+${String(r.result.pointsJury).replace('.', ',')}` : '—'}</Text>
                  </View>
                  <View style={[s.cell, { width: '6%' }]}>
                    <Text style={s.bold}>{fmt(r.result.moyenneFinale)}</Text>
                  </View>
                  <View style={[s.cell, { width: '6%' }]}>
                    <Text>
                      {r.result.creditsAcquis}/{r.result.creditsTotal}
                    </Text>
                  </View>
                  <View style={[s.cell, { width: '18%' }]}>
                    <Text style={s.bold}>{r.decision ? DECISION_LABELS[r.decision.decision] : 'Non statué'}</Text>
                  </View>
                </View>
              ))}
            </View>
            <Text style={[s.rules, { marginTop: 6 }]}>V : UE validée • C : UE compensée • NV : UE non validée.</Text>

            <View style={s.summary}>
              <Text style={s.bold}>{f.rows.length} étudiant(s) :</Text>
              {counts.map(([d, n]) => (
                <Text key={d}>
                  {DECISION_LABELS[d]} : {n}
                </Text>
              ))}
            </View>

            <View style={s.signatures}>
              <Text style={s.sign}>Le président du jury</Text>
              <Text style={s.sign}>Les membres du jury</Text>
              <Text style={s.sign}>Le directeur des études</Text>
            </View>
          </Page>
        );
      })}
    </Document>
  );
}
