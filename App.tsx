import React, { useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import ToolScreen from './src/screens/ToolScreen';
import { TOOLS, type Tool } from './src/tools';
import { colors } from './src/theme';

export default function App() {
  const [tool, setTool] = useState<Tool | null>(null);
  return (
    <SafeAreaProvider>
      <SafeAreaView style={s.root}>
        <StatusBar style="dark" />
        {tool ? (
          <ToolScreen key={tool.id} tool={tool} onBack={() => setTool(null)} />
        ) : (
          <FlatList
            data={TOOLS}
            keyExtractor={(t) => t.id}
            numColumns={2}
            ListHeaderComponent={
              <View style={s.header}>
                <Text style={s.brand}>Notdobe PDF</Text>
                <Text style={s.tag}>무료 PDF 도구 · 파일은 기기 밖으로 나가지 않아요</Text>
              </View>
            }
            columnWrapperStyle={{ gap: 12, paddingHorizontal: 16 }}
            contentContainerStyle={{ gap: 12, paddingBottom: 24 }}
            renderItem={({ item }) => (
              <Pressable style={s.card} onPress={() => setTool(item)}>
                <Text style={s.icon}>{item.icon}</Text>
                <Text style={s.cardTitle}>{item.title}</Text>
                <Text style={s.cardDesc}>{item.desc}</Text>
              </Pressable>
            )}
          />
        )}
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  header: { padding: 20, paddingBottom: 12 },
  brand: { fontSize: 30, fontWeight: '800', color: colors.red },
  tag: { color: colors.sub, marginTop: 4 },
  card: { flex: 1, backgroundColor: colors.card, borderRadius: 16, padding: 16, minHeight: 140 },
  icon: { fontSize: 30 },
  cardTitle: { fontSize: 17, fontWeight: '700', color: colors.text, marginTop: 8 },
  cardDesc: { fontSize: 12, color: colors.sub, marginTop: 4 },
});
