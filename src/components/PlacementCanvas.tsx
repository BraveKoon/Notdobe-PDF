import React, { useMemo, useRef } from 'react';
import { Dimensions, PanResponder, Pressable, StyleSheet, Text, View } from 'react-native';
import { colors } from '../theme';

export interface Placement { x: number; y: number; w: number; h: number } // percent of page, origin top-left

interface Props {
  /** page width / height */
  pageAspect: number;
  value: Placement;
  onChange: (p: Placement) => void;
  /** if set, box width/height (in real units) stays at this ratio when resized */
  lockAspect?: number;
  label?: string;
  tint?: string;
  onGesture?: (active: boolean) => void;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/**
 * A page-shaped canvas with a draggable box. It shows the page's proportions, not its content
 * (no PDF renderer is bundled), so use the grid as a guide: top-left is (0,0).
 */
export default function PlacementCanvas({ pageAspect, value, onChange, lockAspect, label, tint = colors.red, onGesture }: Props) {
  const cw = Dimensions.get('window').width - 40;
  const ch = Math.min(cw / pageAspect, 460);
  const cwFit = ch * pageAspect;

  const latest = useRef({ value, onChange, onGesture });
  latest.current = { value, onChange, onGesture };
  const start = useRef(value);

  const pan = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: () => { start.current = latest.current.value; latest.current.onGesture?.(true); },
    onPanResponderRelease: () => latest.current.onGesture?.(false),
    onPanResponderTerminate: () => latest.current.onGesture?.(false),
    onPanResponderMove: (_e, g) => {
      const v = start.current;
      latest.current.onChange({
        ...v,
        x: clamp(v.x + (g.dx / cwFit) * 100, 0, 100 - v.w),
        y: clamp(v.y + (g.dy / ch) * 100, 0, 100 - v.h),
      });
    },
  }), [cwFit, ch]);

  const resize = (f: number) => {
    const v = latest.current.value;
    let w = clamp(v.w * f, 3, 100);
    let h = lockAspect ? ((w / 100) * pageAspect) / lockAspect * 100 : clamp(v.h * f, 1, 100);
    // keep inside the page
    if (h > 100) { h = 100; w = lockAspect ? (h / 100 / pageAspect) * lockAspect * 100 : w; }
    onChange({ x: clamp(v.x, 0, 100 - w), y: clamp(v.y, 0, 100 - h), w, h });
  };

  return (
    <View style={{ alignItems: 'center', gap: 8 }}>
      <View style={[s.page, { width: cwFit, height: ch }]}>
        {[25, 50, 75].map((p) => (
          <React.Fragment key={p}>
            <View style={[s.gridV, { left: `${p}%` }]} />
            <View style={[s.gridH, { top: `${p}%` }]} />
          </React.Fragment>
        ))}
        <View
          {...pan.panHandlers}
          style={[s.box, { left: `${value.x}%`, top: `${value.y}%`, width: `${value.w}%`, height: `${value.h}%`, borderColor: tint, backgroundColor: tint + '33' }]}
        >
          {!!label && <Text numberOfLines={1} style={[s.boxLabel, { color: tint }]}>{label}</Text>}
        </View>
      </View>
      <View style={s.row}>
        <Pressable style={s.btn} onPress={() => resize(1 / 1.15)}><Text style={s.btnText}>－ 작게</Text></Pressable>
        <Text style={s.pos}>x {value.x.toFixed(0)}% · y {value.y.toFixed(0)}% · 너비 {value.w.toFixed(0)}%</Text>
        <Pressable style={s.btn} onPress={() => resize(1.15)}><Text style={s.btnText}>＋ 크게</Text></Pressable>
      </View>
      <Text style={s.note}>박스를 끌어 위치를 정하세요. 페이지 비율만 보여 주며 내용은 표시되지 않습니다.</Text>
    </View>
  );
}

const s = StyleSheet.create({
  page: { backgroundColor: '#fff', borderWidth: 1, borderColor: colors.border, shadowColor: '#000', shadowOpacity: 0.12, shadowRadius: 6, elevation: 2 },
  gridV: { position: 'absolute', top: 0, bottom: 0, width: StyleSheet.hairlineWidth, backgroundColor: colors.border },
  gridH: { position: 'absolute', left: 0, right: 0, height: StyleSheet.hairlineWidth, backgroundColor: colors.border },
  box: { position: 'absolute', borderWidth: 2, borderRadius: 4, overflow: 'hidden', justifyContent: 'center' },
  boxLabel: { fontSize: 11, fontWeight: '600', textAlign: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  btn: { borderWidth: 1, borderColor: colors.red, borderRadius: 8, paddingVertical: 6, paddingHorizontal: 12 },
  btnText: { color: colors.red, fontWeight: '600' },
  pos: { color: colors.sub, fontSize: 12 },
  note: { color: colors.sub, fontSize: 12, textAlign: 'center' },
});
