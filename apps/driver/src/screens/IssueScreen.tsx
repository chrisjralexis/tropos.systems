import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, fonts, radii } from '../theme';
import { useApp } from '../state/AppState';
import { ScreenHeader, SectionLabel } from '../components/ui';

export default function IssueScreen() {
  const {
    goHistory,
    issueReasons,
    pickIssueReason,
    issueReasonLabel,
    issueSent,
    issueRef,
    issueAbout,
    live,
    sendIssue,
    finalKwh,
    finalCost,
    currencyLabel,
  } = useApp();
  const insets = useSafeAreaInsets();
  const [note, setNote] = useState('');

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={[styles.content, { paddingTop: insets.top + 22, paddingBottom: insets.bottom + 40 }]}
      showsVerticalScrollIndicator={false}
    >
      <ScreenHeader title="Report a problem" onBack={goHistory} />

      {issueSent ? (
        <View style={styles.sentWrap}>
          <View style={styles.casePanel}>
            <View style={styles.caseLabelRow}>
              <View style={styles.caseDot} />
              <Text style={styles.caseLabel}>{issueRef ? `CASE ${issueRef.replace(/^sup_/, 'CS-').toUpperCase()} OPENED` : 'CASE CS-4416 OPENED'}</Text>
            </View>
            <Text style={styles.caseBody}>
              {live
                ? `${issueAbout ? issueAbout + '. ' : ''}The operator sees the meter readings for this session beside your report. Their decision, and any refund to your Tropos wallet, appears here and in your history (sandbox).`
                : 'We have the meter readings for this session already, so you do not need to prove anything. A decision comes within 24 hours and any refund reaches your card within three working days.'}
            </Text>
          </View>

          <View style={styles.summaryCard}>
            <View style={[styles.summaryRow, styles.summaryRowBorder]}>
              <Text style={styles.summaryLabel}>Session</Text>
              <Text style={styles.summaryValueMono}>TX-90412</Text>
            </View>
            <View style={[styles.summaryRow, styles.summaryRowBorder]}>
              <Text style={styles.summaryLabel}>Reason</Text>
              <Text style={styles.summaryReason}>{issueReasonLabel}</Text>
            </View>
            <View style={styles.summaryRow}>
              <Text style={styles.summaryLabel}>In dispute</Text>
              <Text style={styles.summaryValueMono}>
                {finalCost} {currencyLabel}
              </Text>
            </View>
          </View>

          <Pressable style={styles.primaryBtn} onPress={goHistory}>
            <Text style={styles.primaryBtnText}>Back to history</Text>
          </Pressable>
        </View>
      ) : (
        <View style={styles.formWrap}>
          <View style={styles.contextCard}>
            <Text style={styles.contextSite}>REAP Charge · Grand Anse</Text>
            <Text style={styles.contextMeta}>
              12 Sep 2026, 14:06 · TX-90412 · {finalKwh} kWh · {finalCost} {currencyLabel}
            </Text>
          </View>

          <View>
            <SectionLabel style={styles.sectionSpacing}>WHAT WENT WRONG</SectionLabel>
            <View style={styles.reasonList}>
              {issueReasons.map((r, i) => (
                <Pressable
                  key={r.label}
                  style={[styles.reasonRow, r.selected && styles.reasonRowSelected]}
                  onPress={() => pickIssueReason(i)}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: r.selected }}
                  aria-checked={r.selected}
                >
                  <View style={[styles.radio, r.selected && styles.radioSelected]}>
                    {r.selected && <View style={styles.radioFill} />}
                  </View>
                  <Text style={styles.reasonLabel}>{r.label}</Text>
                </Pressable>
              ))}
            </View>
          </View>

          <View>
            <SectionLabel style={styles.sectionSpacing}>ANYTHING TO ADD</SectionLabel>
            <TextInput
              style={styles.noteBox}
              value={note}
              onChangeText={setNote}
              multiline
              placeholder="Optional. What the charger showed, what the car showed."
              placeholderTextColor={colors.textFaint}
              textAlignVertical="top"
            />
            <View style={styles.photoRow}>
              <View style={styles.photoBox} />
              <Text style={styles.photoLabel}>Add a photo of the charger screen</Text>
            </View>
          </View>

          <View style={styles.notice}>
            <Text style={styles.noticeText}>
              The session&rsquo;s meter readings, tariff and charger log are attached automatically. You are not asked
              to prove what happened — the record either supports the claim or it does not.
            </Text>
          </View>

          <Pressable style={styles.sendBtn} onPress={() => sendIssue(note)}>
            <Text style={styles.sendBtnText}>Send to REAP operations</Text>
          </Pressable>
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.screenBg },
  content: { paddingHorizontal: 20, gap: 16 },
  sentWrap: { gap: 14 },
  formWrap: { gap: 16 },
  casePanel: { padding: 16, backgroundColor: colors.successBg, borderRadius: radii.lg },
  caseLabelRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  caseDot: { width: 8, height: 8, borderRadius: 5, backgroundColor: colors.success },
  caseLabel: { fontFamily: fonts.mono.semibold, fontSize: 10.5, letterSpacing: 1.3, color: colors.successText },
  caseBody: { marginTop: 10, fontFamily: fonts.archivo.regular, fontSize: 14, lineHeight: 21.5, color: colors.successText },
  summaryCard: {
    backgroundColor: colors.cardBg,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.lg,
    overflow: 'hidden',
  },
  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 12,
    paddingVertical: 14,
    paddingHorizontal: 16,
  },
  summaryRowBorder: { borderBottomWidth: 1, borderBottomColor: colors.divider },
  summaryLabel: { fontFamily: fonts.archivo.medium, fontSize: 14, color: colors.textMuted },
  summaryValueMono: { fontFamily: fonts.mono.semibold, fontSize: 14, color: colors.textPrimary },
  summaryReason: {
    fontFamily: fonts.archivo.semibold,
    fontSize: 14,
    color: colors.textPrimary,
    textAlign: 'right',
    maxWidth: 190,
  },
  primaryBtn: {
    height: 54,
    borderRadius: radii.md,
    backgroundColor: colors.teal,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnText: { fontFamily: fonts.archivo.semibold, fontSize: 16, color: '#fff' },
  contextCard: {
    backgroundColor: colors.cardBg,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.lg,
    paddingVertical: 15,
    paddingHorizontal: 16,
  },
  contextSite: { fontFamily: fonts.archivo.semibold, fontSize: 15, color: colors.textPrimary },
  contextMeta: { marginTop: 4, fontFamily: fonts.archivo.regular, fontSize: 12.5, color: colors.textFaint },
  sectionSpacing: { marginBottom: 10 },
  reasonList: { gap: 8 },
  reasonRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 15,
    paddingHorizontal: 16,
    backgroundColor: colors.cardBg,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 13,
  },
  reasonRowSelected: { borderWidth: 1.5, borderColor: colors.teal, backgroundColor: colors.tealTint },
  radio: {
    width: 20,
    height: 20,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: colors.borderDashed,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioSelected: { borderColor: colors.teal },
  radioFill: { width: 9, height: 9, borderRadius: 5, backgroundColor: colors.teal },
  reasonLabel: { flex: 1, fontFamily: fonts.archivo.medium, fontSize: 14.5, lineHeight: 19.5, color: colors.textPrimary },
  noteBox: {
    minHeight: 88,
    paddingVertical: 15,
    paddingHorizontal: 16,
    backgroundColor: colors.cardBg,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 13,
    fontFamily: fonts.archivo.regular,
    fontSize: 14,
    lineHeight: 21,
    color: colors.textPrimary,
  },
  photoRow: {
    marginTop: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 13,
    paddingHorizontal: 15,
    backgroundColor: colors.cardBg,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.borderDashed,
    borderRadius: 13,
  },
  photoBox: { width: 20, height: 20, borderWidth: 1.5, borderColor: colors.chipMuted, borderRadius: 5 },
  photoLabel: { fontFamily: fonts.archivo.medium, fontSize: 13.5, color: colors.textSecondary },
  notice: { paddingVertical: 14, paddingHorizontal: 16, backgroundColor: '#F1F0EB', borderRadius: 13 },
  noticeText: { fontFamily: fonts.archivo.regular, fontSize: 12.5, lineHeight: 19.5, color: colors.textMuted },
  sendBtn: {
    height: 56,
    borderRadius: 13,
    backgroundColor: colors.teal,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendBtnText: { fontFamily: fonts.archivo.semibold, fontSize: 16.5, color: '#fff' },
});
