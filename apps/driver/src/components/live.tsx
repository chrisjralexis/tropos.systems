// Live-mode building blocks for Tropos Driver (Core API data). Same palette, type and card system
// as the Tropos design-system screens. Demo mode never renders these.
import React, { useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useNetworkState } from 'expo-network';
import { colors, fonts } from '../theme';
import { Card, Toggle } from './ui';
import { useApp } from '../state/AppState';
import { cacheAge } from '../data/siteCache';

export function DeferredBanner({ what, body }: { what: string; body?: string }) {
  return (
    <View style={s.deferred} accessibilityRole="text">
      <Text style={s.deferredTitle}>NOT AVAILABLE IN THE BETA</Text>
      <Text style={s.deferredBody}>{body ?? `${what} is shown as a design preview. Figures on this screen are samples, not your data.`}</Text>
    </View>
  );
}

/** Deferred-feature banner shown only when connected to Tropos Core (demo mode keeps the pure design). */
export function LiveDeferred({ what, body }: { what: string; body?: string }) {
  const { live } = useApp();
  return live ? <DeferredBanner what={what} body={body} /> : null;
}

export function OfflineBanner() {
  const net = useNetworkState();
  if (net.isConnected !== false && net.isInternetReachable !== false) return null;
  return (
    <View style={s.offline} accessibilityRole="alert">
      <Text style={s.offlineText}>You're offline. Showing the last data received; starting or stopping a charge needs a connection.</Text>
    </View>
  );
}

/** Shown whenever the charger list on screen is not current. */
export function StaleSitesBanner() {
  const { live, liveDriver } = useApp();
  if (!live || (!liveDriver.sitesCachedAt && !liveDriver.sitesUnavailable)) return null;
  const text = liveDriver.sitesCachedAt
    ? `Showing chargers saved ${cacheAge(liveDriver.sitesCachedAt)} ago. Availability is not current.`
    : 'Charger list could not be loaded. Showing the bundled reference list; availability unknown.';
  return (
    <Pressable style={s.offline} onPress={() => { void liveDriver.refreshSites(); }} accessibilityRole="button" accessibilityLabel={`${text} Tap to retry.`}>
      <Text style={s.offlineText}>{text} Tap to retry.</Text>
    </Pressable>
  );
}

export function RecoveredBanner({ onDismiss }: { onDismiss: () => void }) {
  return (
    <Pressable style={s.recovered} onPress={onDismiss} accessibilityRole="button">
      <Text style={s.recoveredText}>Reconnected to your charging session in progress. Tap to dismiss.</Text>
    </Pressable>
  );
}

export interface LiveNotification { id: string; kind: string; title: string; body: string; createdAt: string; readAt: string | null }

export function LiveNotifications({ items, loaded, onMarkAll, prefs, onPref, onOpen }: { /** null = still loading, false = the last load failed. */ loaded: boolean | null; items: (LiveNotification & { refType?: string | null; refId?: string | null })[]; onMarkAll: () => void; prefs: Record<string, boolean> | null; onPref: (k: 'session' | 'receipts' | 'support' | 'fleet', on: boolean) => void; onOpen?: (n: { refType: string | null; refId: string | null }) => void }) {
  return (
    <View style={{ gap: 12 }}>
      <View style={s.rowBetween}>
        <Text style={s.label}>{items.filter((n) => !n.readAt).length} UNREAD</Text>
        {items.some((n) => !n.readAt) ? <Pressable onPress={onMarkAll} accessibilityRole="button" style={{ minHeight: 44, justifyContent: 'center' }}><Text style={s.link}>Mark all read</Text></Pressable> : null}
      </View>
      {loaded == null ? <Text style={s.muted} accessibilityLiveRegion="polite">Loading your notifications…</Text> : null}
      {loaded === false ? <Card style={{ padding: 16 }}><Text style={s.muted}>{items.length ? 'Your notifications could not be updated. The last ones loaded are shown.' : 'Your notifications could not be loaded. Try again when you have a connection.'}</Text></Card> : null}
      {loaded && items.length === 0 ? <Card style={{ padding: 16 }}><Text style={s.muted}>No notifications yet. You'll see charging, receipt, support and fleet updates here.</Text></Card> : null}
      {items.map((n) => {
        const isReport = n.refType === 'support_case';
        const opens = !!onOpen && (isReport || n.refType === 'session') && !!n.refId;
        const card = (
        <Card key={n.id} style={n.readAt ? { padding: 16 } : { padding: 16, borderColor: colors.teal }}>
          <View style={s.rowBetween}>
            <Text style={s.title}>{n.title}</Text>
            <Text style={s.tag}>{n.kind.toUpperCase()}</Text>
          </View>
          <Text style={s.body}>{n.body}</Text>
          <Text style={s.mutedSmall}>{new Date(n.createdAt).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}{opens ? (isReport ? ' · Open your reports ›' : ' · Open receipt ›') : ''}</Text>
        </Card>
        );
        // C.3 (WCAG 2.5.3, label in name): the visible card text names the button; a separate label that left out the
        // kind and time failed axe `label-content-name-mismatch`.
        return opens ? (
          <Pressable key={n.id} onPress={() => onOpen!({ refType: n.refType ?? null, refId: n.refId ?? null })} accessibilityRole="button" accessibilityHint={isReport ? 'Opens your reports' : 'Opens the receipt'}>{card}</Pressable>
        ) : card;
      })}
      {prefs ? (
        <Card style={{ padding: 16 }}>
          <Text style={s.title}>Notification preferences</Text>
          {([['session', 'Charging sessions'], ['receipts', 'Receipts'], ['support', 'Support and refunds'], ['fleet', 'Fleet assignments']] as const).map(([k, label]) => (
            <View key={k} style={[s.rowBetween, { marginTop: 10 }]}>
              <Text style={s.body}>{label}</Text>
              <Toggle value={prefs[k] !== false} onToggle={() => onPref(k, !(prefs[k] !== false))} label={`${label} notifications`} />
            </View>
          ))}
          <Text style={[s.mutedSmall, { marginTop: 8 }]}>Push alerts on your phone need the beta push service, which is not enabled yet. Updates always appear in this list.</Text>
        </Card>
      ) : null}
    </View>
  );
}

export function YourDataPanel({ privacy, onExport, onErase, onAcknowledge }: { privacy: any; onExport: () => Promise<boolean>; onErase: () => Promise<boolean>; onAcknowledge: () => void }) {
  const [msg, setMsg] = useState('');
  const [confirm, setConfirm] = useState(false);
  const acked = privacy?.preferences?.noticeVersion === privacy?.currentNoticeVersion;
  const pending = (privacy?.requests ?? []).find((r: any) => r.kind === 'erasure' && r.state === 'pending');
  return (
    <Card style={{ gap: 10, padding: 16, marginBottom: 8 }}>
      <Text style={s.title}>Your data</Text>
      <Text style={s.body}>Privacy notice {privacy?.currentNoticeVersion ?? '—'} ({privacy?.noticeStatus ?? 'draft'}). {acked ? 'You acknowledged it.' : 'Not yet acknowledged.'}</Text>
      {!acked ? <Pressable style={s.btn} onPress={onAcknowledge} accessibilityRole="button"><Text style={s.btnText}>I have read the privacy notice</Text></Pressable> : null}
      <Pressable style={s.btnOutline} onPress={async () => setMsg((await onExport()) ? 'Your data export is ready.' : '')} accessibilityRole="button"><Text style={s.btnOutlineText}>Download my data</Text></Pressable>
      {pending ? <Text style={s.muted}>Account erasure requested — an administrator is reviewing it. Receipts and payments are kept for legal reasons with your identity removed.</Text>
        : confirm ? (
          <View style={{ gap: 8 }}>
            <Text style={s.body}>Erasing removes your name, email, vehicles' telemetry and messages. Financial records are kept without your identity. Any wallet balance must be refunded first.</Text>
            <Pressable style={[s.btn, { backgroundColor: colors.danger }]} onPress={async () => { if (await onErase()) setMsg('Erasure requested.'); setConfirm(false); }} accessibilityRole="button"><Text style={s.btnText}>Confirm: erase my account</Text></Pressable>
          </View>
        ) : <Pressable onPress={() => setConfirm(true)} accessibilityRole="button" style={{ minHeight: 44, justifyContent: 'center' }}><Text style={[s.link, { color: colors.danger }]}>Request account erasure…</Text></Pressable>}
      {msg ? <Text style={s.muted}>{msg}</Text> : null}
    </Card>
  );
}

/** Manual code entry (web, or when camera permission is refused). */
export function CodeEntry({ onSubmit }: { onSubmit: (code: string) => void }) {
  const [code, setCode] = useState('');
  return (
    <View style={{ gap: 8, width: '100%' }}>
      <Text style={[s.label, { color: '#A9C6C5' }]}>{Platform.OS === 'web' ? 'ENTER THE CODE PRINTED ON THE CHARGER' : 'OR TYPE THE CODE'}</Text>
      <TextInput value={code} onChangeText={setCode} autoCapitalize="characters" placeholder="e.g. GND-REAP-GRANDA-01, connector 1" placeholderTextColor="#5E8A88"
        style={s.input} accessibilityLabel="Charger code" onSubmitEditing={() => onSubmit(code)} />
      <Pressable style={[s.btn, { backgroundColor: colors.lime }]} onPress={() => onSubmit(code)} accessibilityRole="button"><Text style={[s.btnText, { color: colors.teal }]}>Find charger</Text></Pressable>
    </View>
  );
}

const s = StyleSheet.create({
  deferred: { marginBottom: 14, padding: 12, borderRadius: 12, backgroundColor: colors.amberTint, borderWidth: 1, borderColor: colors.amberBorder },
  deferredTitle: { fontFamily: fonts.mono.regular, fontSize: 11, letterSpacing: 1, color: colors.amberInk },
  deferredBody: { marginTop: 4, fontFamily: fonts.archivo.regular, fontSize: 13, lineHeight: 18, color: colors.amberInk },
  offline: { backgroundColor: colors.amberDarkBg, borderBottomWidth: 1, borderColor: colors.amberDarkBorder, paddingVertical: 8, paddingHorizontal: 16 },
  offlineText: { fontFamily: fonts.archivo.medium, fontSize: 12.5, color: colors.amberDarkText },
  recovered: { margin: 16, marginBottom: 0, padding: 12, borderRadius: 12, backgroundColor: colors.tealSurfaceDark, borderWidth: 1, borderColor: colors.tealBorderDark },
  recoveredText: { fontFamily: fonts.archivo.medium, fontSize: 13, color: '#F1F5F3' },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
  label: { fontFamily: fonts.mono.regular, fontSize: 11, letterSpacing: 1, color: colors.textMuted },
  link: { fontFamily: fonts.archivo.semibold, fontSize: 13.5, color: colors.teal },
  title: { fontFamily: fonts.archivo.semibold, fontSize: 15, color: '#14151A', flexShrink: 1 },
  body: { marginTop: 4, fontFamily: fonts.archivo.regular, fontSize: 13.5, lineHeight: 19, color: '#14151A' },
  muted: { fontFamily: fonts.archivo.regular, fontSize: 13, lineHeight: 18, color: colors.textMuted },
  mutedSmall: { marginTop: 6, fontFamily: fonts.archivo.regular, fontSize: 12, color: colors.textMuted },
  tag: { fontFamily: fonts.mono.regular, fontSize: 11, color: colors.teal, backgroundColor: colors.tealTint, paddingHorizontal: 7, paddingVertical: 2, borderRadius: 999, overflow: 'hidden' },
  btn: { height: 46, borderRadius: 12, backgroundColor: colors.teal, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 14 },
  btnText: { fontFamily: fonts.archivo.semibold, fontSize: 15, color: '#fff' },
  btnOutline: { height: 44, borderRadius: 12, borderWidth: 1, borderColor: '#D8D5CF', alignItems: 'center', justifyContent: 'center' },
  btnOutlineText: { fontFamily: fonts.archivo.semibold, fontSize: 14.5, color: '#14151A' },
  input: { height: 48, borderRadius: 12, borderWidth: 1, borderColor: colors.tealBorderDark, backgroundColor: colors.tealSurfaceDark, color: '#F1F5F3', paddingHorizontal: 14, fontFamily: fonts.mono.regular, fontSize: 14 },
});
