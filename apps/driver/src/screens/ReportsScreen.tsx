// C.10.3C: the driver's own reports and refund requests, with the operator's answer. The app always loaded them and told
// drivers the decision "appears here", but no screen showed it.
import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, fonts, radii } from '../theme';
import { useApp } from '../state/AppState';
import { ScreenHeader } from '../components/ui';
import { Button, InlineNotice } from '../components/ds';
import { caseView } from '../state/reports';

const TONE = { ok: [colors.successBg, colors.successText], warn: [colors.amberTint, colors.amberInk], muted: [colors.tagNeutralBg, colors.textSecondary] } as const;
type Message = { kind: string; body: string | null; byOperator: boolean; createdAt: string };
const when = (iso: string) => new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'America/Grenada' });

export default function ReportsScreen() {
  const { liveDriver, goAccount, goIssue, live } = useApp();
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState<string | null>(null);
  const [messages, setMessages] = useState<Record<string, Message[] | 'loading' | 'failed'>>({});
  const rows = liveDriver.cases.map((c) => caseView(c, liveDriver.history));

  const show = async (id: string) => {
    if (open === id) { setOpen(null); return; }
    setOpen(id);
    setMessages((m) => ({ ...m, [id]: 'loading' }));
    const r = await liveDriver.caseMessages(id);
    setMessages((m) => ({ ...m, [id]: r ?? 'failed' }));
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={[styles.content, { paddingTop: insets.top + 22, paddingBottom: insets.bottom + 100 }]} showsVerticalScrollIndicator={false}>
      <ScreenHeader title="Your reports" onBack={goAccount} />
      {!live ? <Text style={styles.body}>Reports are kept in your Tropos account (live build).</Text> : null}
      {live && liveDriver.casesOk == null ? <Text style={styles.body} accessibilityLiveRegion="polite">Loading your reports…</Text> : null}
      {live && liveDriver.casesOk === false ? <InlineNotice tone="warn">{rows.length ? 'Your reports could not be updated. The last ones loaded are shown.' : 'Your reports could not be loaded. Try again when you have a connection.'}</InlineNotice> : null}
      {live && liveDriver.casesOk && !rows.length ? (
        <View style={styles.card}>
          <Text style={styles.title}>No reports yet</Text>
          <Text style={styles.body}>When you report a charger or question a payment, the operator's answer appears here.</Text>
        </View>
      ) : null}
      {rows.map((r) => {
        const m = messages[r.id];
        const replies = Array.isArray(m) ? m.filter((x) => x.byOperator && x.body) : [];
        return (
          <View key={r.id} style={styles.card}>
            <View style={styles.head}>
              <Text style={styles.title}>{r.title}</Text>
              <View style={[styles.pill, { backgroundColor: TONE[r.tone][0] }]}><Text style={[styles.pillText, { color: TONE[r.tone][1] }]}>{r.status}</Text></View>
            </View>
            <Text style={styles.meta}>{r.about}</Text>
            <Text style={styles.ref}>{r.ref}</Text>
            {r.outcome ? <Text style={styles.answer}>Operator: {r.outcome}</Text> : null}
            <Pressable style={styles.more} onPress={() => void show(r.id)} accessibilityRole="button" accessibilityState={{ expanded: open === r.id }} accessibilityLabel={`${open === r.id ? 'Hide' : 'Show'} messages for ${r.ref}`}>
              <Text style={styles.moreText}>{open === r.id ? 'Hide messages' : 'Show messages'}</Text>
            </Pressable>
            {open === r.id ? (
              <View style={styles.thread} accessibilityLiveRegion="polite">
                {m === 'loading' ? <Text style={styles.meta}>Loading…</Text> : m === 'failed' ? <Text style={styles.meta}>The messages could not be loaded.</Text> : replies.length === 0 ? <Text style={styles.meta}>No message from the operator yet.</Text>
                  : replies.map((x, i) => <View key={i}><Text style={styles.body}>{x.body}</Text><Text style={styles.meta}>Operator · {when(x.createdAt)}</Text></View>)}
              </View>
            ) : null}
          </View>
        );
      })}
      {live ? <Button label="Report a problem" variant="secondary" onPress={goIssue} /> : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.screenBg },
  content: { paddingHorizontal: 20, gap: 12 },
  card: { backgroundColor: colors.cardBg, borderWidth: 1, borderColor: colors.border, borderRadius: radii.lg, padding: 16 },
  head: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 },
  title: { flexShrink: 1, fontFamily: fonts.archivo.semibold, fontSize: 15.5, color: colors.textPrimary },
  pill: { paddingVertical: 4, paddingHorizontal: 8, borderRadius: 6 },
  pillText: { fontFamily: fonts.mono.semibold, fontSize: 11, letterSpacing: 0.6 },
  body: { marginTop: 4, fontFamily: fonts.archivo.regular, fontSize: 14, lineHeight: 20, color: colors.textPrimary },
  meta: { marginTop: 5, fontFamily: fonts.archivo.regular, fontSize: 12.5, lineHeight: 18, color: colors.textMuted },
  ref: { marginTop: 4, fontFamily: fonts.mono.medium, fontSize: 11, color: colors.textFaint },
  answer: { marginTop: 10, fontFamily: fonts.archivo.medium, fontSize: 14, lineHeight: 20, color: colors.textPrimary },
  more: { marginTop: 4, minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  moreText: { fontFamily: fonts.archivo.semibold, fontSize: 13.5, color: colors.teal },
  thread: { paddingTop: 8, borderTopWidth: 1, borderTopColor: colors.divider, gap: 10 },
});
