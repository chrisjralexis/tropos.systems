import React from 'react';
import { Pressable, StyleProp, StyleSheet, Text, TextStyle, View, ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, fonts, radii } from '../theme';
import { useApp } from '../state/AppState';

/** Back returns to the screen the driver came from (receipt, notification, garage…); `onBack` is the
 *  fallback when there is no history, e.g. after a reload. */
export function ScreenHeader({ title, onBack }: { title: string; onBack: () => void }) {
  const { goBack } = useApp();
  return (
    <View style={styles.headerRow}>
      <Pressable style={styles.backBtn} onPress={() => { if (!goBack()) onBack(); }} hitSlop={6} accessibilityRole="button" accessibilityLabel="Back">
        <Text style={styles.backChevron}>‹</Text>
      </Pressable>
      <Text style={styles.headerTitle} accessibilityRole="header">{title}</Text>
    </View>
  );
}

export function SectionLabel({ children, style }: { children: React.ReactNode; style?: StyleProp<TextStyle> }) {
  return <Text style={[styles.sectionLabel, style]}>{children}</Text>;
}

export function LabelChip({ children }: { children: React.ReactNode }) {
  return (
    <View style={styles.labelChip}>
      <Text style={styles.labelChipText}>{children}</Text>
    </View>
  );
}

export function Toggle({
  value,
  onToggle,
  disabled = false,
  label,
}: {
  value: boolean;
  onToggle: () => void;
  disabled?: boolean;
  /** Spoken name, e.g. the setting it controls. */
  label?: string;
}) {
  return (
    <Pressable
      style={styles.toggleTarget}
      onPress={disabled ? undefined : onToggle}
      disabled={disabled}
      accessibilityRole="switch"
      accessibilityState={{ checked: value, disabled }}
      aria-checked={value}
      accessibilityLabel={label}
    >
      <View style={[styles.toggleTrack, { backgroundColor: value ? colors.teal : colors.borderStrong }, disabled && styles.toggleDisabled]}>
        <View style={[styles.toggleKnob, value ? styles.toggleKnobOn : styles.toggleKnobOff]} />
      </View>
    </Pressable>
  );
}

export function Card({ children, style }: { children: React.ReactNode; style?: ViewStyle }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

/** Font size for a row of three figures. A figure never breaks over two lines on a narrow phone ("482.4 / 4"): the whole
 *  row gets smaller together, by its longest value. */
export function figureSize(values: string[], base: number, width: number): number {
  if (width >= 360) return base;
  const n = Math.max(...values.map((v) => v.length));
  return n <= 5 ? base : Math.min(base, n <= 6 ? 15 : n <= 7 ? 13 : 11);
}

/** Bottom padding that clears the tab bar on screens that show it. */
export function useTabBarPadding() {
  const insets = useSafeAreaInsets();
  return insets.bottom + 100;
}

export const styles = StyleSheet.create({
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  backBtn: {
    width: 44,
    height: 44,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.cardBg,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  backChevron: { fontSize: 20, lineHeight: 22, color: colors.textPrimary },
  headerTitle: {
    fontFamily: fonts.archivo.semibold,
    fontSize: 24,
    letterSpacing: -0.48,
    color: colors.textPrimary,
    flexShrink: 1,
  },
  sectionLabel: {
    fontFamily: fonts.mono.medium,
    fontSize: 11,
    letterSpacing: 1.35,
    color: colors.textFaint,
  },
  labelChip: {
    paddingVertical: 3,
    paddingHorizontal: 7,
    backgroundColor: colors.labelChipBg,
    borderRadius: 5,
  },
  labelChipText: {
    fontFamily: fonts.mono.semibold,
    fontSize: 11,
    letterSpacing: 0.9,
    color: colors.amberInk,
  },
  /** 44 px target around the 30 px switch. */
  toggleTarget: { minHeight: 44, minWidth: 50, justifyContent: 'center' },
  toggleTrack: {
    width: 50,
    height: 30,
    borderRadius: 15,
    padding: 3,
    flexDirection: 'row',
  },
  toggleKnob: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: '#fff',
    shadowColor: '#14151A',
    shadowOpacity: 0.25,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
    elevation: 2,
  },
  toggleKnobOn: { marginLeft: 'auto' },
  toggleKnobOff: { marginRight: 'auto' },
  toggleDisabled: { opacity: 0.55 },
  card: {
    backgroundColor: colors.cardBg,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.lg,
    overflow: 'hidden',
  },
});
