// Line icons for the tab bar and actions. Drawn with react-native-svg (already a dependency) in the
// Tropos stroke style: 2 px strokes, rounded joins, no fills except the charge button glyph.
import React from 'react';
import { Platform } from 'react-native';
import Svg, { Circle, Path, Rect } from 'react-native-svg';

/** An icon stands beside its word, so a screen reader passes over it. The two native properties mean nothing in a browser: there they became invalid
 *  attributes of the drawing, and the icon was not hidden (C.11H). */
const decoration = Platform.OS === 'web' ? { 'aria-hidden': true as const } : { accessibilityElementsHidden: true, importantForAccessibility: 'no' as const };

type P = { color: string; size?: number };
const base = (size: number) => ({ width: size, height: size, viewBox: '0 0 24 24', fill: 'none' as const });
const stroke = (color: string) => ({ stroke: color, strokeWidth: 2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const });

export function HomeIcon({ color, size = 22 }: P) {
  return (
    <Svg {...base(size)} {...decoration}>
      <Path d="M3 10.5 12 3l9 7.5" {...stroke(color)} />
      <Path d="M5.5 9v11h13V9" {...stroke(color)} />
      <Path d="M10 20v-6h4v6" {...stroke(color)} />
    </Svg>
  );
}

export function MapPinIcon({ color, size = 22 }: P) {
  return (
    <Svg {...base(size)} {...decoration}>
      <Path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21Z" {...stroke(color)} />
      <Circle cx={12} cy={9.5} r={2.5} {...stroke(color)} />
    </Svg>
  );
}

export function BoltIcon({ color, size = 22 }: P) {
  return (
    <Svg {...base(size)} {...decoration}>
      <Path d="M13 2 4.5 13.5H11L10 22l8.5-11.5H12L13 2Z" fill={color} stroke={color} strokeWidth={1.2} strokeLinejoin="round" />
    </Svg>
  );
}

export function ReceiptIcon({ color, size = 22 }: P) {
  return (
    <Svg {...base(size)} {...decoration}>
      <Path d="M6 2.5h12v19l-3-2-3 2-3-2-3 2v-19Z" {...stroke(color)} />
      <Path d="M9 8h6M9 12h6M9 16h3" {...stroke(color)} />
    </Svg>
  );
}

export function PersonIcon({ color, size = 22 }: P) {
  return (
    <Svg {...base(size)} {...decoration}>
      <Circle cx={12} cy={8} r={4} {...stroke(color)} />
      <Path d="M4 21c1.2-4 4.2-6 8-6s6.8 2 8 6" {...stroke(color)} />
    </Svg>
  );
}

export function QrIcon({ color, size = 22 }: P) {
  return (
    <Svg {...base(size)} {...decoration}>
      <Rect x={3} y={3} width={7} height={7} rx={1.5} {...stroke(color)} />
      <Rect x={14} y={3} width={7} height={7} rx={1.5} {...stroke(color)} />
      <Rect x={3} y={14} width={7} height={7} rx={1.5} {...stroke(color)} />
      <Path d="M14 14h3v3M21 14v.01M14 21h.01M17.5 17.5H21V21h-3.5" {...stroke(color)} />
    </Svg>
  );
}
