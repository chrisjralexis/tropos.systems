// C.9.5 Driver Design System 2.0 primitives (React Native). Same tokens as the web (apps/driver/src/theme.ts is
// checked against @tropos/design-tokens); targets at least 44 px (buttons 48), safe areas from
// react-native-safe-area-context (React Native's own SafeAreaView is deprecated in RN 0.86 / Expo SDK 57), reduced
// motion honoured, and confirmations rendered in-app because Alert.alert does nothing on React Native web.
import React, { useEffect, useState } from 'react';
import { AccessibilityInfo, ActivityIndicator, Modal, Pressable, StyleSheet, Text, View, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, fonts, radii } from '../theme';

/** True when the person has asked the system to reduce motion; animations are then skipped. */
export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    let live = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((v) => { if (live) setReduced(v); }).catch(() => undefined);
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduced);
    return () => { live = false; sub?.remove?.(); };
  }, []);
  return reduced;
}

type BtnProps = { label: string; onPress: () => void; variant?: 'primary' | 'secondary' | 'danger'; busy?: boolean; disabled?: boolean; style?: ViewStyle; accessibilityHint?: string };
/** Full-width by default, 48 px high, never compressed by its parent (no flex: 1 in a column). */
export function Button({ label, onPress, variant = 'primary', busy, disabled, style, accessibilityHint }: BtnProps) {
  const v = variant === 'primary' ? s.primary : variant === 'danger' ? s.danger : s.secondary;
  const t = variant === 'primary' || variant === 'danger' ? s.primaryText : s.secondaryText;
  return (
    <Pressable onPress={onPress} disabled={disabled || busy} accessibilityRole="button" accessibilityLabel={label} accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: !!(disabled || busy), busy: !!busy }} style={({ pressed }) => [s.btn, v, (disabled || busy) && s.disabled, pressed && s.pressed, style]}>
      {busy ? <ActivityIndicator color={variant === 'secondary' ? colors.teal : '#fff'} /> : <Text style={t} numberOfLines={2}>{label}</Text>}
    </Pressable>
  );
}

/** Single-choice chips (reporting periods, filters); each chip is a 44 px target. */
export function ChipGroup<T extends string>({ options, value, onChange, label }: { options: { id: T; label: string }[]; value: T; onChange: (v: T) => void; label: string }) {
  return (
    <View style={s.chips} accessibilityRole="radiogroup" accessibilityLabel={label}>
      {options.map((o) => {
        const on = o.id === value;
        return (
          <Pressable key={o.id} onPress={() => onChange(o.id)} accessibilityRole="radio" accessibilityState={{ checked: on }} aria-checked={on} accessibilityLabel={o.label} hitSlop={4}
            style={[s.chip, on && s.chipOn]}>
            <Text style={[s.chipText, on && s.chipTextOn]}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Bottom-sheet confirmation for destructive actions: states the consequence; the confirm label names the action. */
export function ConfirmSheet({ visible, title, consequence, confirmLabel, onConfirm, onCancel, busy }: { visible: boolean; title: string; consequence: string; confirmLabel: string; onConfirm: () => void; onCancel: () => void; busy?: boolean }) {
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  return (
    <Modal visible={visible} transparent animationType={reduced ? 'none' : 'slide'} onRequestClose={onCancel} statusBarTranslucent>
      <Pressable style={s.scrim} onPress={onCancel} accessibilityLabel="Close without deleting" accessibilityRole="button" />
      <View style={[s.sheet, { paddingBottom: 20 + insets.bottom }]} accessibilityViewIsModal>
        <View style={s.grabber} />
        <Text style={s.sheetTitle} accessibilityRole="header">{title}</Text>
        <Text style={s.sheetBody}>{consequence}</Text>
        <Button label={confirmLabel} variant="danger" onPress={onConfirm} busy={busy} style={{ marginTop: 18 }} />
        <Button label="Cancel" variant="secondary" onPress={onCancel} disabled={busy} style={{ marginTop: 10 }} />
      </View>
    </Modal>
  );
}

/** Inline status for loading, offline and error states; announced politely. */
export function InlineNotice({ tone = 'info', children }: { tone?: 'info' | 'warn' | 'danger'; children: React.ReactNode }) {
  const c = tone === 'danger' ? [colors.dangerTint, colors.dangerInk] : tone === 'warn' ? [colors.amberTint, colors.amberInk] : [colors.govTint, colors.govInk];
  return <View style={[s.notice, { backgroundColor: c[0] }]} accessibilityLiveRegion="polite"><Text style={[s.noticeText, { color: c[1] }]}>{children}</Text></View>;
}

const s = StyleSheet.create({
  btn: { minHeight: 48, borderRadius: radii.md, paddingHorizontal: 16, paddingVertical: 10, alignItems: 'center', justifyContent: 'center', alignSelf: 'stretch' },
  primary: { backgroundColor: colors.teal },
  danger: { backgroundColor: colors.dangerInk },
  secondary: { backgroundColor: colors.cardBg, borderWidth: 1, borderColor: colors.borderStrong },
  disabled: { opacity: 0.45 },
  pressed: { opacity: 0.85 },
  primaryText: { fontFamily: fonts.archivo.semibold, fontSize: 15, color: '#fff', textAlign: 'center' },
  secondaryText: { fontFamily: fonts.archivo.semibold, fontSize: 15, color: colors.textPrimary, textAlign: 'center' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { minHeight: 44, paddingHorizontal: 14, borderRadius: radii.pill, borderWidth: 1, borderColor: colors.borderStrong, backgroundColor: colors.cardBg, justifyContent: 'center' },
  chipOn: { backgroundColor: colors.textPrimary, borderColor: colors.textPrimary },
  chipText: { fontFamily: fonts.archivo.medium, fontSize: 14, color: colors.textSecondary },
  chipTextOn: { color: '#fff' },
  scrim: { flex: 1, backgroundColor: 'rgba(14, 46, 48, 0.45)' },
  sheet: { backgroundColor: colors.cardBg, borderTopLeftRadius: 22, borderTopRightRadius: 22, paddingHorizontal: 20, paddingTop: 10, width: '100%', maxWidth: 560, alignSelf: 'center' },
  grabber: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: colors.borderStrong, marginBottom: 14 },
  sheetTitle: { fontFamily: fonts.archivo.semibold, fontSize: 19, color: colors.textPrimary },
  sheetBody: { marginTop: 8, fontFamily: fonts.archivo.regular, fontSize: 15, lineHeight: 22, color: colors.textSecondary },
  notice: { borderRadius: radii.md, paddingHorizontal: 14, paddingVertical: 10, marginTop: 12 },
  noticeText: { fontFamily: fonts.archivo.medium, fontSize: 13.5, lineHeight: 19 },
});
