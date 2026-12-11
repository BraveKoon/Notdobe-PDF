import React, { useMemo, useRef, useState } from 'react';
import { PanResponder, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import type { Stroke } from '../pdf/ops';
import { colors } from '../theme';

/** Points are stored as px / padWidth (both axes) so the shape keeps its proportions. */
export default function SignaturePad({ onChange, onGesture }: { onChange: (strokes: Stroke[]) => void; onGesture?: (active: boolean) => void }) {
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const width = useRef(1);
  const ref = useRef<Stroke[]>([]);
  const gesture = useRef(onGesture);
  gesture.current = onGesture;

  const commit = (next: Stroke[]) => { ref.current = next; setStrokes(next); onChange(next); };

  const responder = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: (e) => {
      gesture.current?.(true);
      const { locationX: x, locationY: y } = e.nativeEvent;
      commit([...ref.current, [{ x: x / width.current, y: y / width.current }]]);
    },
    onPanResponderRelease: () => gesture.current?.(false),
    onPanResponderTerminate: () => gesture.current?.(false),
    onPanResponderMove: (e) => {
      const { locationX: x, locationY: y } = e.nativeEvent;
      const cur = ref.current.slice();
      const last = cur[cur.length - 1];
      if (!last) return;
      cur[cur.length - 1] = [...last, { x: x / width.current, y: y / width.current }];
      commit(cur);
    },
  }), []);

  const d = (s: Stroke) => s.map((p, i) => `${i ? 'L' : 'M'}${p.x * width.current} ${p.y * width.current}`).join(' ');

  return (
    <View>
      <View style={s.pad} onLayout={(e) => { width.current = e.nativeEvent.layout.width; }} {...responder.panHandlers}>
        <Svg style={StyleSheet.absoluteFill} pointerEvents="none">
          {strokes.map((st, i) => st.length > 1
            ? <Path key={i} d={d(st)} stroke="#0d0d59" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" fill="none" />
            : <Path key={i} d={`M${st[0].x * width.current} ${st[0].y * width.current} l0.01 0`} stroke="#0d0d59" strokeWidth={3} strokeLinecap="round" />)}
        </Svg>
        {strokes.length === 0 && <Text style={s.hint}>여기에 손가락으로 서명하세요</Text>}
      </View>
      <View style={s.row}>
        <Pressable onPress={() => commit(ref.current.slice(0, -1))}><Text style={s.link}>↩︎ 한 획 취소</Text></Pressable>
        <Pressable onPress={() => commit([])}><Text style={s.link}>지우기</Text></Pressable>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  pad: { height: 160, borderWidth: 1, borderColor: colors.border, borderRadius: 12, backgroundColor: '#fff', justifyContent: 'center' },
  hint: { textAlign: 'center', color: colors.sub },
  row: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 8 },
  link: { color: colors.red, fontWeight: '600' },
});
