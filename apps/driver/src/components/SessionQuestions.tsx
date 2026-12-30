// What explains one session, and what is still open (docs/120 §4.3). Tropos Core writes every sentence from the record of the driver's own session, and an
// assistant may only choose among them. The amount is not repeated in a sentence: it stands on the receipt. Nothing here pays, repeats or gives back.
import React, { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SESSION_QUESTIONS } from '@tropos/shared';
import { colors, fonts, radii } from '../theme';

export interface SessionAnswer { question: string; by: 'model' | 'tropos'; statements: { id: string; kind: string; text: string; uncertainty: string }[]; unknown: string[]; notice: string }
type State = { asked: string; busy: boolean; answer: SessionAnswer | null; error: string } | null;

/** Give it `key={sessionId}`: an answer about one session must not stand under another. */
export default function SessionQuestions({ ask, failed }: { ask: (question: string) => Promise<SessionAnswer>; failed: (e: unknown) => string }) {
  const [st, setSt] = useState<State>(null), turn = useRef(0);
  useEffect(() => () => { turn.current += 1; }, []);
  const choose = async (asked: string) => {
    const mine = ++turn.current; setSt({ asked, busy: true, answer: null, error: '' });
    try { const answer = await ask(asked); if (mine === turn.current) setSt({ asked, busy: false, answer, error: '' }); } catch (e) { if (mine === turn.current) setSt({ asked, busy: false, answer: null, error: failed(e) }); }
  };
  const a = st?.answer, doubts = a ? [...new Set(a.statements.map((s) => s.uncertainty).filter(Boolean))] : [];
  return (
    <View style={styles.box}>
      <Text style={styles.title} accessibilityRole="header">Questions about this session</Text>
      <View style={styles.questions}>
        {SESSION_QUESTIONS.map((q) => (
          <Pressable key={q} accessibilityRole="button" accessibilityState={{ selected: st?.asked === q, disabled: !!st?.busy }} disabled={!!st?.busy} style={[styles.question, st?.asked === q && styles.chosen]} onPress={() => void choose(q)}>
            <Text style={styles.questionText}>{q}</Text>
          </Pressable>
        ))}
      </View>
      <View accessibilityLiveRegion="polite">
        {st?.busy ? <Text style={styles.small}>Looking for the answer…</Text> : null}
        {st?.error ? <Text style={styles.error} accessibilityRole="alert">{st.error}</Text> : null}
        {a ? (
          <View style={styles.answer}>
            {a.statements.map((s) => <Text key={s.id} style={styles.text}>{s.text}</Text>)}
            {a.unknown.length ? <Text style={styles.small}>{`Not known: ${a.unknown.join(' ')}`}</Text> : null}
            {doubts.length ? <Text style={styles.small}>{doubts.join(' ')}</Text> : null}
            <Text style={styles.small}>{a.by === 'model' ? 'An assistant chose which of these statements answer the question. Tropos wrote them.' : 'All that Tropos can say about this. No assistant was involved.'}</Text>
          </View>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { marginTop: 16 },
  title: { fontFamily: fonts.archivo.semibold, fontSize: 14, color: colors.textPrimary },
  questions: { marginTop: 8, flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  question: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 14, paddingVertical: 8, borderWidth: 1, borderColor: colors.border, borderRadius: radii.md, backgroundColor: colors.cardBg },
  chosen: { borderColor: colors.teal },
  questionText: { fontFamily: fonts.archivo.semibold, fontSize: 13.5, color: colors.textPrimary },
  answer: { marginTop: 10, padding: 12, gap: 8, borderRadius: radii.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.cardBg },
  text: { fontFamily: fonts.archivo.regular, fontSize: 14, lineHeight: 20, color: colors.textPrimary },
  small: { marginTop: 4, fontFamily: fonts.archivo.regular, fontSize: 12, lineHeight: 17, color: colors.textMuted },
  error: { marginTop: 8, fontFamily: fonts.archivo.medium, fontSize: 13, color: colors.textPrimary },
});
