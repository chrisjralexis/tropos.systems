// C.9.4.6 / C.9.5: the driver's MANUAL home-charging log. Everything shown here was typed by the driver: it carries
// a MANUAL tag, is never merged into the measured public-charging figures, and costs are listed per currency.
// C.9.5: a reporting period drives a summary whose totals cover EVERY entry in the period (computed by Tropos Core,
// never from the page on screen); entries are paged with "Show more"; entries can be corrected or deleted after a
// confirmation. Tropos has no home charger connection; that remains a separate, future source.
import React, { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import type { HomeChargingEntry } from '@tropos/api-client';
import { colors, fonts, radii } from '../theme';
import { useApp } from '../state/AppState';
import { Card, SectionLabel } from './ui';
import { Button, ChipGroup, ConfirmSheet, InlineNotice } from './ds';
import { HOME_CHARGING_PERIODS, homeChargingFormOf, homeChargingRange, parseHomeChargingForm, type HomeChargingForm } from '../state/liveMapping';

// Most home charging is overnight: until 22:00 the default is last night's charge, so the default is never in the future.
const defaultDate = () => { const d = new Date(); if (d.getHours() < 22) d.setDate(d.getDate() - 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const SYMBOL: Record<string, string> = { XCD: 'EC$', USD: 'US$' };
const money = (minor: number, currency: string) => `${SYMBOL[currency] ?? `${currency} `}${SYMBOL[currency] ? ' ' : ''}${(minor / 100).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const kwh = (v: number | null) => (v == null ? '—' : `${v.toLocaleString('en-GB', { maximumFractionDigits: 1 })} kWh`);
const day = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
const time = (iso: string) => new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
const monthName = (ym: string) => new Date(`${ym}-15T12:00:00Z`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });

export default function HomeChargingLog({ defaultCurrency }: { defaultCurrency: string | null }) {
  const { homeCharging, homeChargingUnavailable, addHomeCharging, updateHomeCharging, deleteHomeCharging, homeChargingPeriod, setHomeChargingPeriod, loadMoreHomeCharging, homeChargingLoadingMore, retryHomeCharging } = useApp();
  const blank = (): HomeChargingForm => ({ date: defaultDate(), start: '22:00', end: '', kwh: '', cost: '', currency: defaultCurrency ?? '', note: '' });
  const [editing, setEditing] = useState<{ id: string | null } | null>(null); // null = closed; id null = new entry
  const [f, setF] = useState<HomeChargingForm>(blank());
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<HomeChargingEntry | null>(null);
  const set = (k: keyof HomeChargingForm) => (v: string) => setF((x) => ({ ...x, [k]: v }));

  const openNew = () => { setF(blank()); setErr(null); setEditing({ id: null }); };
  const openEdit = (e: HomeChargingEntry) => { setF(homeChargingFormOf(e)); setErr(null); setEditing({ id: e.id }); };
  const save = async () => {
    const r = parseHomeChargingForm(f);
    if ('error' in r) { setErr(r.error); return; }
    setBusy(true); setErr(null);
    const e = editing?.id ? await updateHomeCharging(editing.id, r.entry) : await addHomeCharging(r.entry);
    setBusy(false);
    if (e) { setErr(e); return; }
    setEditing(null);
  };
  const remove = async () => {
    if (!confirm) return;
    setBusy(true);
    const m = await deleteHomeCharging(confirm.id);
    setBusy(false); setConfirm(null);
    if (m) setErr(m);
  };

  const t = homeCharging?.totals;
  const range = homeChargingRange(homeChargingPeriod);
  const entries = homeCharging?.data ?? [];
  const loading = !homeCharging && !homeChargingUnavailable;

  return (
    <View accessibilityLabel="Your home charging log, entered by you">
      <View style={styles.head}>
        <SectionLabel>MY HOME CHARGING</SectionLabel>
        <View style={styles.tag}><Text style={styles.tagText}>MANUAL · ENTERED BY YOU</Text></View>
      </View>

      {/* Summary for the selected reporting period. */}
      <Card>
        <View style={styles.pad}>
          <ChipGroup label="Reporting period" options={HOME_CHARGING_PERIODS} value={homeChargingPeriod} onChange={setHomeChargingPeriod} />
          <Text style={styles.period} accessibilityLiveRegion="polite">{range.label}</Text>
          {homeChargingUnavailable ? <View style={{ gap: 8 }}><InlineNotice tone="danger">Your log could not be loaded. Check your connection and try again; no figures are shown until it loads.</InlineNotice><Button variant="secondary" label="Try again" onPress={retryHomeCharging} accessibilityHint="Loads your home charging log again" /></View> : null}
          {loading ? <View style={styles.loading}><ActivityIndicator color={colors.teal} /><Text style={styles.muted}>Loading your log…</Text></View> : null}
          {t ? (
            <View style={styles.kpis}>
              <View style={styles.kpi}><Text style={styles.kpiLabel}>ENERGY</Text><Text style={styles.kpiValue}>{kwh(t.energyKwh)}</Text></View>
              <View style={styles.kpi}><Text style={styles.kpiLabel}>ENTRIES</Text><Text style={styles.kpiValue}>{t.entries}</Text></View>
              <View style={[styles.kpi, { flexBasis: '100%' }]}>
                <Text style={styles.kpiLabel}>SPEND, BY CURRENCY</Text>
                {t.costByCurrency.length
                  ? t.costByCurrency.map((c) => <Text key={c.currency} style={styles.kpiValue}>{money(c.costMinor, c.currency)}<Text style={styles.muted}>  {c.entries} {c.entries === 1 ? 'entry' : 'entries'}</Text></Text>)
                  : <Text style={styles.kpiValue}>—</Text>}
                {t.uncostedEntries ? <Text style={styles.muted}>{t.uncostedEntries} {t.uncostedEntries === 1 ? 'entry has' : 'entries have'} no cost recorded; not counted as zero.</Text> : null}
              </View>
            </View>
          ) : null}
          <Button label="Log a home charge" onPress={openNew} style={{ marginTop: 16 }} accessibilityHint="Opens a form for a charge you did at home" />
          <Text style={styles.footnote}>Tropos does not measure home charging. These are your own records: never added to public-charging figures, and currencies are never combined.</Text>
        </View>
      </Card>

      {/* Add or edit form. */}
      {editing ? (
        <Card style={{ marginTop: 14 }}>
          <View style={styles.pad}>
            <Text style={styles.formTitle} accessibilityRole="header">{editing.id ? 'Correct this entry' : 'Log a home charge'}</Text>
            <Field label="Date" value={f.date} onChange={set('date')} placeholder="YYYY-MM-DD" />
            <View style={styles.twoCol}>
              <Field label="Start" value={f.start} onChange={set('start')} placeholder="HH:MM" />
              <Field label="End (optional)" value={f.end} onChange={set('end')} placeholder="HH:MM" />
            </View>
            <Field label="Energy (kWh)" value={f.kwh} onChange={set('kwh')} placeholder="e.g. 18.5" numeric />
            <View style={styles.twoCol}>
              <Field label="Cost (optional)" value={f.cost} onChange={set('cost')} placeholder="e.g. 17.60" numeric />
              <Field label="Currency" value={f.currency} onChange={set('currency')} placeholder="XCD" />
            </View>
            <Field label="Note (optional)" value={f.note} onChange={set('note')} placeholder="e.g. overnight, off-peak" />
            {err ? <InlineNotice tone="danger">{err}</InlineNotice> : null}
            <Button label={editing.id ? 'Save changes' : 'Save entry'} onPress={save} busy={busy} style={{ marginTop: 16 }} />
            <Button label="Cancel" variant="secondary" onPress={() => { setEditing(null); setErr(null); }} disabled={busy} style={{ marginTop: 10 }} />
          </View>
        </Card>
      ) : err ? <InlineNotice tone="danger">{err}</InlineNotice> : null}

      {/* Monthly summary (whole period). */}
      {homeCharging && homeCharging.months.length > 1 ? (
        <>
          <SectionLabel style={{ marginTop: 22, marginBottom: 8 }}>BY MONTH</SectionLabel>
          <Card>
            {homeCharging.months.map((m, i) => (
              <View key={m.month} style={[styles.row, i === 0 && { borderTopWidth: 0 }]} accessible accessibilityLabel={`${monthName(m.month)}: ${kwh(m.energyKwh)}, ${m.entries} entries`}>
                <Text style={[styles.rowTitle, { flex: 1 }]}>{monthName(m.month)}</Text>
                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={styles.rowFigure}>{kwh(m.energyKwh)}</Text>
                  <Text style={styles.rowSub}>{m.costByCurrency.map((c) => money(c.costMinor, c.currency)).join(' · ') || 'No cost recorded'}</Text>
                </View>
              </View>
            ))}
          </Card>
        </>
      ) : null}

      {/* Entries, newest first, paged. */}
      {homeCharging ? (
        <>
          <SectionLabel style={{ marginTop: 22, marginBottom: 8 }}>{t ? `ENTRIES · ${entries.length} OF ${t.entries}` : 'ENTRIES'}</SectionLabel>
          <Card>
            {entries.length ? entries.map((e, i) => (
              <View key={e.id} style={[styles.entry, i === 0 && { borderTopWidth: 0 }]}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.rowTitle}>{day(e.startedAt)}</Text>
                  <Text style={styles.rowSub}>{time(e.startedAt)}{e.endedAt ? `–${time(e.endedAt)}` : ''} · {kwh(e.energyKwh)} · {e.costMinor != null && e.currency ? money(e.costMinor, e.currency) : 'no cost recorded'}</Text>
                  {e.note ? <Text style={styles.rowSub} numberOfLines={2}>{e.note}</Text> : null}
                </View>
                <View style={styles.entryActions}>
                  <Pressable onPress={() => openEdit(e)} style={styles.linkBtn} accessibilityRole="button" accessibilityLabel={`Edit the entry of ${day(e.startedAt)}`}><Text style={styles.link}>Edit</Text></Pressable>
                  <Pressable onPress={() => setConfirm(e)} style={styles.linkBtn} accessibilityRole="button" accessibilityLabel={`Delete the entry of ${day(e.startedAt)}`}><Text style={[styles.link, { color: colors.dangerInk }]}>Delete</Text></Pressable>
                </View>
              </View>
            )) : (
              <View style={styles.pad}>
                <Text style={styles.emptyTitle}>No home charges in this period</Text>
                <Text style={styles.muted}>Choose another period, or log your first charge above.</Text>
              </View>
            )}
            {homeCharging.nextCursor ? (
              <View style={styles.pad}><Button label={homeChargingLoadingMore ? 'Loading…' : 'Show more entries'} variant="secondary" onPress={() => void loadMoreHomeCharging()} busy={homeChargingLoadingMore} /></View>
            ) : null}
          </Card>
        </>
      ) : null}

      <ConfirmSheet visible={!!confirm} busy={busy} title="Delete this home charge?"
        consequence={confirm ? `The entry for ${day(confirm.startedAt)} (${kwh(confirm.energyKwh)}${confirm.costMinor != null && confirm.currency ? `, ${money(confirm.costMinor, confirm.currency)}` : ''}) is removed from your log and from your totals. This cannot be undone.` : ''}
        confirmLabel="Delete entry" onConfirm={() => void remove()} onCancel={() => setConfirm(null)} />
    </View>
  );
}

function Field({ label, value, onChange, placeholder, numeric }: { label: string; value: string; onChange: (v: string) => void; placeholder: string; numeric?: boolean }) {
  return (
    <View style={{ marginTop: 12, flex: 1 }}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput value={value} onChangeText={onChange} placeholder={placeholder} placeholderTextColor={colors.textFaint} accessibilityLabel={label}
        keyboardType={numeric ? 'decimal-pad' : 'default'} autoCapitalize="none" style={styles.input} />
    </View>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8, gap: 8, flexWrap: 'wrap' },
  tag: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, backgroundColor: colors.border },
  tagText: { fontFamily: fonts.mono.medium, fontSize: 10, letterSpacing: 1, color: colors.textMuted },
  pad: { padding: 16 },
  period: { marginTop: 10, fontFamily: fonts.archivo.medium, fontSize: 13.5, color: colors.textSecondary },
  loading: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 14 },
  kpis: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 12, gap: 10 },
  kpi: { flexGrow: 1, flexBasis: '40%', backgroundColor: colors.offWhite, borderRadius: radii.md, borderWidth: 1, borderColor: colors.divider, padding: 12 },
  kpiLabel: { fontFamily: fonts.mono.medium, fontSize: 10.5, letterSpacing: 1, color: colors.textFaint, marginBottom: 4 },
  kpiValue: { fontFamily: fonts.mono.medium, fontSize: 19, color: colors.textPrimary },
  muted: { fontFamily: fonts.archivo.regular, fontSize: 13, lineHeight: 18, color: colors.textMuted },
  footnote: { marginTop: 12, fontFamily: fonts.archivo.regular, fontSize: 12.5, lineHeight: 18, color: colors.textMuted },
  formTitle: { fontFamily: fonts.archivo.semibold, fontSize: 17, color: colors.textPrimary },
  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12, borderTopWidth: 1, borderTopColor: colors.divider, gap: 12 },
  entry: { flexDirection: 'row', alignItems: 'flex-start', paddingLeft: 16, paddingRight: 8, paddingVertical: 10, borderTopWidth: 1, borderTopColor: colors.divider, gap: 8 },
  entryActions: { flexDirection: 'row' },
  linkBtn: { minHeight: 44, minWidth: 52, paddingHorizontal: 8, alignItems: 'center', justifyContent: 'center' },
  link: { fontFamily: fonts.archivo.semibold, fontSize: 14, color: colors.teal },
  rowTitle: { fontFamily: fonts.archivo.medium, fontSize: 15, color: colors.textPrimary },
  rowFigure: { fontFamily: fonts.mono.medium, fontSize: 14, color: colors.textPrimary },
  rowSub: { marginTop: 2, fontFamily: fonts.archivo.regular, fontSize: 13, lineHeight: 18, color: colors.textMuted },
  emptyTitle: { fontFamily: fonts.archivo.semibold, fontSize: 15, color: colors.textPrimary, marginBottom: 4 },
  twoCol: { flexDirection: 'row', gap: 10 },
  fieldLabel: { fontFamily: fonts.archivo.medium, fontSize: 13, color: colors.textMuted, marginBottom: 6 },
  input: { minHeight: 48, borderRadius: 12, borderWidth: 1, borderColor: colors.borderStrong, backgroundColor: colors.cardBg, paddingHorizontal: 12, fontFamily: fonts.archivo.regular, fontSize: 16, color: colors.textPrimary },
});
