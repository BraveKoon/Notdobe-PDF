import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import type { File } from 'expo-file-system';
import { formatSize, pickImages, pickPdfs, previewFile, saveToCache, shareFile, type PickedPdf } from '../files';
import { ensureCjkFont } from '../font';
import { getPageSizes, isLatin, signatureAspect, type ImageInput, type Stroke } from '../pdf/ops';
import type { Tool } from '../tools';
import PlacementCanvas, { type Placement } from '../components/PlacementCanvas';
import SignaturePad from '../components/SignaturePad';
import { colors } from '../theme';

export default function ToolScreen({ tool, onBack }: { tool: Tool; onBack: () => void }) {
  const [files, setFiles] = useState<PickedPdf[]>([]);
  const [images, setImages] = useState<ImageInput[]>([]);
  const [vals, setVals] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [report, setReport] = useState('');
  const [results, setResults] = useState<{ file: File; size: number; note?: string }[]>([]);
  const [sizes, setSizes] = useState<{ w: number; h: number }[]>([]);
  const [place, setPlace] = useState<Placement>(tool.place?.defaults ?? { x: 0, y: 0, w: 10, h: 10 });
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const [dragging, setDragging] = useState(false);

  const inputs = tool.inputs ?? [];
  const val = (i: number) => vals[i] ?? '';
  const hasPdf = tool.source !== 'images';
  const hasImg = tool.source === 'images' || tool.source === 'pdf+image';
  const ready = (!hasPdf || files.length > 0) && (!hasImg || images.length > 0)
    && (!tool.pad || strokes.length > 0)
    && inputs.every((inp, i) => inp.optional || val(i).trim().length > 0);

  // Page shape for the placement canvas.
  const pageNo = tool.place ? Math.max(1, Number(val(tool.place.pageInput)) || 1) : 1;
  const pg = sizes[Math.min(pageNo, sizes.length) - 1];
  const pageAspect = pg ? pg.w / pg.h : 1 / 1.414;
  const lockAspect = tool.place?.kind === 'signature' && strokes.length ? signatureAspect(strokes) : undefined;

  // Keep a hand-drawn signature's box in proportion with its strokes.
  useEffect(() => {
    if (!lockAspect) return;
    setPlace((p) => {
      const w = Math.min(p.w, 100);
      const h = ((w / 100) * pageAspect) / lockAspect * 100;
      return { ...p, w, h, x: Math.min(p.x, 100 - w), y: Math.min(p.y, Math.max(0, 100 - h)) };
    });
  }, [lockAspect, pageAspect]);

  const pick = async (kind: 'pdf' | 'img') => {
    try {
      if (kind === 'img') setImages(await pickImages());
      else {
        const picked = await pickPdfs(tool.source === 'pdfs');
        setFiles(picked);
        setSizes(tool.place && picked[0] ? await getPageSizes(picked[0].bytes) : []);
      }
      setResults([]);
    } catch (e) { Alert.alert('파일을 불러오지 못했습니다', String(e instanceof Error ? e.message : e)); }
  };

  const run = async () => {
    setBusy(true);
    try {
      if (tool.cjk && vals.some((v) => v && !isLatin(v))) await ensureCjkFont();
      if (tool.report) { setReport(await tool.report(files)); setResults([]); return; }
      setReport('');
      const outs = await tool.run(files, inputs.map((_, i) => val(i)), { images, place, strokes });
      setResults(outs.map((o) => ({ file: saveToCache(o.name, o.bytes), size: o.bytes.length, note: o.note })));
    } catch (e) {
      Alert.alert('처리 실패', e instanceof Error ? e.message : '알 수 없는 오류 (암호화된 PDF는 지원하지 않습니다)');
    } finally { setBusy(false); }
  };

  const inSize = files.reduce((s, f) => s + f.bytes.length, 0);
  const placeLabel = tool.place?.kind === 'text' ? val(0) : tool.place?.kind === 'signature' ? '서명' : tool.place?.kind === 'image' ? '이미지' : '';

  return (
    <ScrollView contentContainerStyle={s.wrap} keyboardShouldPersistTaps="handled" scrollEnabled={!dragging}>
      <Pressable onPress={onBack}><Text style={s.back}>‹ 도구</Text></Pressable>
      <Text style={s.title}>{tool.icon} {tool.title}</Text>
      <Text style={s.desc}>{tool.desc}</Text>

      {hasPdf && (
        <Pressable style={s.pick} onPress={() => pick('pdf')}>
          <Text style={s.pickText}>{tool.source === 'pdfs' ? 'PDF 여러 개 선택' : 'PDF 선택'}</Text>
        </Pressable>
      )}
      {hasImg && (
        <Pressable style={s.pick} onPress={() => pick('img')}>
          <Text style={s.pickText}>{tool.source === 'pdf+image' ? '서명 이미지 선택' : '이미지 선택'}</Text>
        </Pressable>
      )}
      {files.map((f) => <Text key={f.name} style={s.item}>📄 {f.name} · {formatSize(f.bytes.length)}</Text>)}
      {images.length > 0 && <Text style={s.item}>🖼️ 이미지 {images.length}장 선택됨</Text>}

      {tool.pad && (<View><Text style={s.label}>서명</Text><SignaturePad onChange={setStrokes} onGesture={setDragging} /></View>)}

      {inputs.map((inp, i) => (
        <View key={inp.label}>
          <Text style={s.label}>{inp.label}{inp.optional ? ' (선택)' : ''}</Text>
          <TextInput style={s.input} value={val(i)} onChangeText={(t) => setVals((v) => { const n = [...v]; n[i] = t; return n; })}
            placeholder={inp.placeholder} placeholderTextColor={colors.sub} secureTextEntry={inp.secure}
            autoCapitalize="none" autoCorrect={false} />
        </View>
      ))}

      {tool.place && files.length > 0 && (!tool.pad || strokes.length > 0) && (
        <PlacementCanvas pageAspect={pageAspect} value={place} onChange={setPlace} lockAspect={lockAspect} label={placeLabel} onGesture={setDragging}
          tint={tool.place.kind === 'rect' ? '#d4a800' : colors.red} />
      )}

      <Pressable style={[s.run, (!ready || busy) && s.disabled]} disabled={!ready || busy} onPress={run}>
        {busy ? <ActivityIndicator color="#fff" /> : <Text style={s.runText}>{tool.report ? '검사' : '실행'}</Text>}
      </Pressable>

      {!!report && <View style={s.result}><Text style={s.resName}>{report}</Text></View>}

      {results.map((r) => (
        <View key={r.file.uri} style={s.result}>
          <Text style={s.resName}>✅ {r.file.name} · {formatSize(r.size)}</Text>
          {!!r.note && <Text style={s.sub}>{r.note}</Text>}
          {tool.id === 'compress' && inSize > 0 && (
            <Text style={s.sub}>{formatSize(inSize)} → {formatSize(r.size)} ({Math.round((1 - r.size / inSize) * 100)}% 감소)</Text>
          )}
          <View style={s.row}>
            <Pressable style={s.small} onPress={() => previewFile(r.file).catch(() => {})}><Text style={s.smallText}>미리보기</Text></Pressable>
            <Pressable style={s.small} onPress={() => shareFile(r.file)}><Text style={s.smallText}>저장 / 공유</Text></Pressable>
          </View>
        </View>
      ))}
    </ScrollView>
  );
}

const s = StyleSheet.create({
  wrap: { padding: 20, gap: 12 },
  back: { color: colors.red, fontSize: 17 },
  title: { fontSize: 26, fontWeight: '700', color: colors.text },
  desc: { color: colors.sub, marginBottom: 4 },
  pick: { borderWidth: 1.5, borderStyle: 'dashed', borderColor: colors.red, borderRadius: 14, padding: 22, alignItems: 'center' },
  pickText: { color: colors.red, fontWeight: '600', fontSize: 16 },
  item: { color: colors.text },
  label: { color: colors.sub, marginBottom: 6, marginTop: 4 },
  input: { borderWidth: 1, borderColor: colors.border, borderRadius: 10, padding: 12, fontSize: 16, color: colors.text },
  run: { backgroundColor: colors.red, borderRadius: 12, padding: 16, alignItems: 'center', marginTop: 8 },
  disabled: { opacity: 0.4 },
  runText: { color: '#fff', fontWeight: '700', fontSize: 17 },
  result: { backgroundColor: colors.card, borderRadius: 12, padding: 14, gap: 8 },
  resName: { color: colors.text, fontWeight: '600' },
  sub: { color: colors.sub },
  row: { flexDirection: 'row', gap: 10 },
  small: { borderWidth: 1, borderColor: colors.red, borderRadius: 8, paddingVertical: 8, paddingHorizontal: 14 },
  smallText: { color: colors.red, fontWeight: '600' },
});
