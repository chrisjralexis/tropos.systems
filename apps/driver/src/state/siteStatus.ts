// One wording and colour for a station's availability on Home, the map, the list and the station screen (C.10.3C).
// Home used to show "0 FREE" in green for a station that was offline or not reporting.
import { colors } from '../theme';
import { NETWORKS, type DerivedSite } from '../data/sites';

export interface SiteStatusView { text: string; color: string; dot: string; bg: string }

export function siteStatus(s: Pick<DerivedSite, 'status' | 'state' | 'avail' | 'network' | 'connectors'>): SiteStatusView {
  const n = s.connectors.length;
  if (s.status === 'planned') return { text: 'Planned', color: colors.textFaint, dot: colors.chipMuted, bg: colors.tagNeutralBg };
  if (s.state === 'offline') return { text: 'Offline', color: colors.dangerInk, dot: colors.danger, bg: colors.dangerTint };
  if (s.state === 'unknown') return { text: 'Status unknown', color: colors.textMuted, dot: colors.chipMuted, bg: colors.tagNeutralBg };
  if (s.state === 'busy') return { text: n === 1 ? 'In use' : `All ${n} in use`, color: NETWORKS[s.network].deep, dot: NETWORKS[s.network].color, bg: NETWORKS[s.network].tint };
  return { text: `${s.avail} of ${n} free`, color: colors.successText, dot: colors.success, bg: colors.successBg };
}
