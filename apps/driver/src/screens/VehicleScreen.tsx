import React, { useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, fonts, radii } from '../theme';
import { useApp } from '../state/AppState';

const CONNECTORS = ['CCS2', 'Type 2', 'CHAdeMO'];

const DETAILS: [string, string][] = [
  ['Make', 'Hyundai'],
  ['Model', 'Kona Electric'],
  ['Year', '2023'],
];

export default function VehicleScreen() {
  const { live } = useApp();
  return live ? <LiveVehicleForm /> : <DemoVehicle />;
}

// Inlets a driver can choose, in plain words. The value is what Tropos checks against each connector.
const INLETS: { value: 'CCS2' | 'Type 2' | 'CHAdeMO' | 'CHAdeMO+Type2' | 'CCS1' | 'NACS' | 'GBT'; label: string; hint: string }[] = [
  { value: 'CCS2', label: 'CCS2', hint: 'DC fast + Type 2 AC (most European and Asian models)' },
  { value: 'Type 2', label: 'Type 2 only', hint: 'AC charging only' },
  { value: 'CHAdeMO+Type2', label: 'CHAdeMO + Type 2', hint: 'e.g. older Nissan Leaf' },
  { value: 'CHAdeMO', label: 'CHAdeMO only', hint: '' },
  { value: 'CCS1', label: 'CCS1 / J1772', hint: 'North American models' },
  { value: 'NACS', label: 'NACS', hint: 'North American Tesla port' },
  { value: 'GBT', label: 'GB/T', hint: 'Chinese-market models' },
];

/** Live: register one of the driver's own vehicles with Tropos Core. Nothing is pre-filled or guessed. */
function LiveVehicleForm() {
  const { goBack, goHome, liveDriver, selectVehicleId } = useApp();
  const insets = useSafeAreaInsets();
  const [make, setMake] = useState('');
  const [model, setModel] = useState('');
  const [plate, setPlate] = useState('');
  const [battery, setBattery] = useState('');
  const [eff, setEff] = useState('');
  const [inlet, setInlet] = useState<(typeof INLETS)[number]['value'] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const onboarding = liveDriver.vehicles.length === 0;

  const batteryKwh = Number(battery.replace(',', '.'));
  const kmPerKwh = eff.trim() ? Number(eff.replace(',', '.')) : undefined;
  const problems = [
    !make.trim() && 'make', !model.trim() && 'model', !plate.trim() && 'registration',
    !(batteryKwh >= 5 && batteryKwh <= 250) && 'battery size (5–250 kWh)', !inlet && 'charging port',
    kmPerKwh !== undefined && !(kmPerKwh >= 2 && kmPerKwh <= 12) && 'efficiency (2–12 km/kWh)',
  ].filter(Boolean) as string[];

  const save = async () => {
    if (busy) return;
    if (problems.length) { setError(`Please check: ${problems.join(', ')}.`); return; }
    setBusy(true); setError(null);
    const r = await liveDriver.addVehicle({ make: make.trim(), model: model.trim(), plate: plate.trim(), batteryKwh, inlet: inlet!, ...(kmPerKwh !== undefined ? { kmPerKwh } : {}) });
    setBusy(false);
    if ('error' in r) { setError(r.error); return; }
    selectVehicleId(r.id);
    if (!goBack()) goHome();
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView style={styles.container} contentContainerStyle={{ paddingTop: insets.top + 24, paddingBottom: insets.bottom + 32 }} keyboardShouldPersistTaps="handled">
        <View style={styles.headerRow}>
          <Pressable onPress={() => { if (!goBack()) goHome(); }} hitSlop={8} accessibilityRole="button" accessibilityLabel="Back" style={styles.backHit}>
            <Text style={styles.skip}>‹ {onboarding ? 'Not now' : 'Back'}</Text>
          </Pressable>
        </View>
        <Text style={styles.title} accessibilityRole="header">Add your vehicle</Text>
        <Text style={styles.subtitle}>Tropos uses the charging port to show compatible connectors. Battery level is never shown for a vehicle added here, because Tropos has no data link to it.</Text>
        <Field label="Make" value={make} onChange={setMake} placeholder="e.g. Hyundai" />
        <Field label="Model" value={model} onChange={setModel} placeholder="e.g. Kona Electric" />
        <Field label="Registration" value={plate} onChange={setPlate} placeholder="As on the plate" caps />
        <Field label="Battery size (kWh)" value={battery} onChange={setBattery} placeholder="From the vehicle documents" numeric />
        <Text style={styles.connectorLabel}>CHARGING PORT</Text>
        <View style={styles.inletList} accessibilityRole="radiogroup">
          {INLETS.map((c) => {
            const selected = c.value === inlet;
            return (
              <Pressable key={c.value} style={[styles.inletRow, selected && styles.connectorChipSelected]} onPress={() => setInlet(c.value)}
                accessibilityRole="radio" accessibilityState={{ checked: selected }} aria-checked={selected} accessibilityLabel={`${c.label}${c.hint ? ', ' + c.hint : ''}`}>
                <Text style={[styles.connectorText, selected && styles.connectorTextSelected]}>{c.label}</Text>
                {c.hint ? <Text style={[styles.inletHint, selected && { color: '#DDE9E8' }]}>{c.hint}</Text> : null}
              </Pressable>
            );
          })}
        </View>
        <Field label="Efficiency (km per kWh, optional)" value={eff} onChange={setEff} placeholder="Leave blank if you don't know" numeric />
        {error ? <Text style={styles.error} accessibilityRole="alert">{error}</Text> : null}
        <Pressable style={[styles.saveBtn, { marginTop: 18 }, busy && { opacity: 0.6 }]} onPress={() => void save()} disabled={busy}
          accessibilityRole="button" accessibilityState={{ disabled: busy, busy }}>
          {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.saveBtnText}>Save vehicle</Text>}
        </Pressable>
        <Text style={styles.footNote}>Fleet vehicles are assigned to you by your fleet manager and appear in Garage automatically.</Text>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function Field({ label, value, onChange, placeholder, numeric, caps }: { label: string; value: string; onChange: (v: string) => void; placeholder: string; numeric?: boolean; caps?: boolean }) {
  return (
    <View style={{ marginTop: 14 }}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput value={value} onChangeText={onChange} placeholder={placeholder} placeholderTextColor={colors.textFaint} accessibilityLabel={label}
        keyboardType={numeric ? 'decimal-pad' : 'default'} autoCapitalize={caps ? 'characters' : 'words'} style={styles.input} />
    </View>
  );
}

function DemoVehicle() {
  const { goHome } = useApp();
  const insets = useSafeAreaInsets();
  const [connector, setConnector] = useState('CCS2');

  return (
    <View style={[styles.container, { paddingTop: insets.top + 30, paddingBottom: insets.bottom + 40 }]}>
      <View style={styles.headerRow}>
        <Text style={styles.step}>STEP 2 OF 3 — VEHICLE</Text>
        <Pressable accessibilityRole="button" onPress={goHome} hitSlop={8}>
          <Text style={styles.skip}>Skip</Text>
        </Pressable>
      </View>
      <View style={styles.progressTrack}>
        <View style={styles.progressFill} />
      </View>

      <Text style={styles.title}>Add your vehicle</Text>
      <Text style={styles.subtitle}>Used to match connectors and estimate charging time. You can add it later.</Text>

      <View style={styles.card}>
        {DETAILS.map(([label, value]) => (
          <View key={label} style={[styles.row, styles.rowBorder]}>
            <Text style={styles.rowLabel}>{label}</Text>
            <Text style={styles.rowValue}>{value}</Text>
          </View>
        ))}
        <View style={styles.row}>
          <Text style={styles.rowLabel}>Battery</Text>
          <Text style={styles.rowValueMono}>64 kWh</Text>
        </View>
        <View style={[styles.row, { borderBottomWidth: 0 }]}>
          <Text style={styles.rowLabel}>Registration</Text>
          <Text style={styles.rowValueMono}>G 4182</Text>
        </View>
      </View>

      <Text style={styles.connectorLabel}>CONNECTOR</Text>
      <View style={styles.connectorRow}>
        {CONNECTORS.map((c) => {
          const selected = c === connector;
          return (
            <Pressable accessibilityRole="button" accessibilityState={{ selected }}
              key={c}
              style={[styles.connectorChip, selected && styles.connectorChipSelected]}
              onPress={() => setConnector(c)}
            >
              <Text style={[styles.connectorText, selected && styles.connectorTextSelected]}>{c}</Text>
            </Pressable>
          );
        })}
      </View>

      <View style={styles.spacer} />
      <Pressable accessibilityRole="button" style={styles.saveBtn} onPress={goHome}>
        <Text style={styles.saveBtnText}>Save vehicle</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  backHit: { minHeight: 44, justifyContent: 'center' },
  fieldLabel: { fontFamily: fonts.archivo.medium, fontSize: 13.5, color: colors.textMuted, marginBottom: 6 },
  input: { minHeight: 48, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.cardBg, paddingHorizontal: 14, fontFamily: fonts.archivo.regular, fontSize: 15.5, color: colors.textPrimary },
  inletList: { gap: 8 },
  inletRow: { minHeight: 48, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.cardBg, justifyContent: 'center' },
  inletHint: { marginTop: 2, fontFamily: fonts.archivo.regular, fontSize: 12, color: colors.textMuted },
  error: { marginTop: 14, fontFamily: fonts.archivo.medium, fontSize: 13.5, lineHeight: 19, color: colors.dangerInk },
  footNote: { marginTop: 12, fontFamily: fonts.archivo.regular, fontSize: 12.5, lineHeight: 18, color: colors.textMuted },
  container: {
    flex: 1,
    backgroundColor: colors.screenBg,
    paddingHorizontal: 24,
  },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  step: { fontFamily: fonts.mono.medium, fontSize: 11, letterSpacing: 1.5, color: colors.textFaint },
  skip: { fontFamily: fonts.archivo.semibold, fontSize: 14, color: colors.textMuted },
  progressTrack: { marginTop: 8, height: 3, borderRadius: 2, backgroundColor: colors.border },
  progressFill: { width: '66%', height: 3, borderRadius: 2, backgroundColor: colors.teal },
  title: {
    marginTop: 24,
    fontFamily: fonts.archivo.semibold,
    fontSize: 29,
    letterSpacing: -0.6,
    color: colors.textPrimary,
  },
  subtitle: {
    marginTop: 8,
    fontFamily: fonts.archivo.regular,
    fontSize: 15,
    lineHeight: 22,
    color: colors.textMuted,
  },
  card: {
    marginTop: 24,
    backgroundColor: colors.cardBg,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.lg,
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 15,
  },
  rowBorder: { borderBottomWidth: 1, borderBottomColor: colors.divider },
  rowLabel: { fontFamily: fonts.archivo.medium, fontSize: 15, color: colors.textMuted },
  rowValue: { fontFamily: fonts.archivo.semibold, fontSize: 15, color: colors.textPrimary },
  rowValueMono: { fontFamily: fonts.mono.semibold, fontSize: 15, color: colors.textPrimary },
  connectorLabel: {
    marginTop: 20,
    fontFamily: fonts.mono.medium,
    fontSize: 11,
    letterSpacing: 1.2,
    color: colors.textMuted,
  },
  connectorRow: { marginTop: 10, flexDirection: 'row', gap: 8 },
  connectorChip: {
    flex: 1,
    paddingVertical: 14,
    paddingHorizontal: 10,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.cardBg,
    borderRadius: radii.md,
    alignItems: 'center',
  },
  connectorChipSelected: {
    borderWidth: 1.5,
    borderColor: colors.teal,
    backgroundColor: colors.tealTint,
  },
  connectorText: { fontFamily: fonts.archivo.semibold, fontSize: 14, color: colors.textMuted },
  connectorTextSelected: { color: colors.teal },
  spacer: { flex: 1 },
  saveBtn: {
    height: 54,
    borderRadius: radii.md,
    backgroundColor: colors.teal,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveBtnText: { fontFamily: fonts.archivo.semibold, fontSize: 16, color: '#fff' },
});
