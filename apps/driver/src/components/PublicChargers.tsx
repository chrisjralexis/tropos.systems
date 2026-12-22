// Driver list view: third-party public charging listings, below Tropos chargers and visibly separate from them
// (Phase 6.7.3). Uses only React Native primitives already used by MapScreen; no Expo module.
// Read-only by construction: no item has a start, pay or reserve action, only the provider and its licence.
import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, fonts, radii } from '../theme';
import { IS_LIVE } from '../data/config';
import { api } from '../data/live';
import { CONNECTOR_FILTERS, publicChargerLabels, publicChargersPath, type PublicChargersResponse } from '../state/publicChargers';

export function PublicChargers({ territory = 'GD' }: { territory?: string }) {
  const [connector, setConnector] = useState<string>('All');
  const [state, setState] = useState<{ kind: 'loading' } | { kind: 'error' } | { kind: 'ok'; data: PublicChargersResponse }>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!IS_LIVE) return;
    let on = true;
    setState({ kind: 'loading' });
    api.request<PublicChargersResponse>('GET', publicChargersPath(territory, connector))
      .then((data) => on && setState({ kind: 'ok', data }))
      .catch(() => on && setState({ kind: 'error' }));
    return () => { on = false; };
  }, [territory, connector, attempt]);

  return (
    <View style={s.wrap} accessibilityRole="summary" accessibilityLabel="Other public chargers, third-party listings">
      <Text style={s.head} accessibilityRole="header">OTHER PUBLIC CHARGERS · THIRD-PARTY LISTINGS</Text>
      <Text style={s.note}>From a public directory, not run by Tropos. You cannot start, pay for or reserve these in Tropos. Status is as last reported, not live.</Text>
      {!IS_LIVE ? <Text style={s.note}>Shown when the app is connected to Tropos Core (not in the offline demo).</Text> : (
        <>
          {/* Toggle buttons with aria-pressed: React Native Web does not emit aria-checked for role=radio (axe: aria-required-attr). */}
          <View style={s.chips} role="group" aria-label="Connector type">
            {CONNECTOR_FILTERS.map((c) => (
              <Pressable key={c} onPress={() => setConnector(c)} role="button" aria-pressed={connector === c} style={[s.chip, connector === c && s.chipOn]}>
                <Text style={[s.chipText, connector === c && s.chipTextOn]}>{c}</Text>
              </Pressable>
            ))}
          </View>
          {state.kind === 'loading' ? <Text style={s.note} accessibilityLiveRegion="polite">Loading third-party listings…</Text> : null}
          {state.kind === 'error' ? (
            <View style={s.box} accessibilityLiveRegion="polite">
              <Text style={s.boxTitle}>Third-party listings could not be loaded.</Text>
              <Text style={s.note}>Tropos chargers above are not affected.</Text>
              <Pressable onPress={() => setAttempt((n) => n + 1)} accessibilityRole="button" style={s.retry}><Text style={s.retryText}>Try again</Text></Pressable>
            </View>
          ) : null}
          {state.kind === 'ok' && state.data.items.length === 0 ? (
            <View style={s.box}>
              <Text style={s.boxTitle}>No third-party listings to show{connector !== 'All' ? ` for ${connector}` : ''}.</Text>
              <Text style={s.note}>{state.data.withheld ? `${state.data.withheld} listing${state.data.withheld === 1 ? ' is' : 's are'} held back until their data provider's licence is confirmed.` : 'None is cleared for display yet; listings appear once their source licence has been reviewed.'}</Text>
            </View>
          ) : null}
          {state.kind === 'ok' ? state.data.items.map((x) => {
            const l = publicChargerLabels(x);
            return (
              <View key={x.id} style={s.card} accessible accessibilityLabel={`${l.title}, ${l.place}. ${l.connectors}. ${l.status}. ${l.freshness}. Third-party listing.`}>
                <View style={s.row}>
                  <Text style={s.name}>{l.title}</Text>
                  <Text style={s.tag}>THIRD-PARTY</Text>
                </View>
                <Text style={s.meta}>{l.place} · {l.access}</Text>
                <Text style={s.meta}>{l.connectors}</Text>
                <Text style={s.meta}>{l.status} · <Text style={x.freshness === 'fresh' ? s.meta : s.warn}>{l.freshness}</Text></Text>
                <Text style={s.faint}>{l.provider}</Text>
              </View>
            );
          }) : null}
          {state.kind === 'ok' ? <Text style={s.faint}>{state.data.attribution}{state.data.withheld && state.data.items.length ? ` ${state.data.withheld} more held back pending licence review.` : ''}</Text> : null}
        </>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { marginTop: 18, paddingTop: 14, borderTopWidth: 1, borderTopColor: colors.border, gap: 8 },
  head: { fontFamily: fonts.mono.regular, fontSize: 11, letterSpacing: 1, color: colors.textSecondary },
  note: { fontFamily: fonts.archivo.regular, fontSize: 12.5, lineHeight: 18, color: colors.textSecondary },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: radii.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.cardBg, minHeight: 44, minWidth: 44, justifyContent: 'center' },
  chipOn: { backgroundColor: colors.tealDeep, borderColor: colors.tealDeep },
  chipText: { fontFamily: fonts.archivo.regular, fontSize: 12.5, color: colors.textPrimary },
  chipTextOn: { color: colors.textOnDark },
  box: { padding: 12, borderRadius: radii.md, backgroundColor: colors.noticeBg, gap: 4 },
  boxTitle: { fontFamily: fonts.archivo.semibold, fontSize: 13.5, color: colors.textPrimary },
  retry: { alignSelf: 'flex-start', marginTop: 4, paddingHorizontal: 12, paddingVertical: 8, borderRadius: radii.md, borderWidth: 1, borderColor: colors.border, minHeight: 44, justifyContent: 'center' },
  retryText: { fontFamily: fonts.archivo.regular, fontSize: 13, color: colors.textPrimary },
  card: { padding: 12, borderRadius: radii.md, borderWidth: 1, borderColor: colors.border, borderStyle: 'dashed', backgroundColor: colors.cardBg, gap: 3 },
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  name: { flex: 1, fontFamily: fonts.archivo.semibold, fontSize: 14, color: colors.textPrimary },
  tag: { fontFamily: fonts.mono.regular, fontSize: 11, color: colors.textSecondary },
  meta: { fontFamily: fonts.archivo.regular, fontSize: 12.5, color: colors.textSecondary },
  warn: { fontFamily: fonts.archivo.regular, fontSize: 12.5, color: colors.danger },
  faint: { fontFamily: fonts.archivo.regular, fontSize: 11.5, color: colors.textFaint },
});
