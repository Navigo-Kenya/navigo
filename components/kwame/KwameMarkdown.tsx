// components/kwame/KwameMarkdown.tsx
//
// The markdown Kwame writes, drawn natively: paragraphs, short headings,
// bullet and numbered lists, **bold**, *italic* and `code`. Safe while the
// text is still streaming (an unclosed ** just shows as text until it closes).
import React from "react";
import { Platform, StyleSheet, Text, View } from "react-native";
import type { KwamePalette } from "./theme";

type Block =
  | { kind: "p"; text: string }
  | { kind: "h"; text: string }
  | { kind: "li"; text: string; marker: string; depth: number };

export function parseBlocks(src: string): Block[] {
  const out: Block[] = [];
  let para: string[] = [];
  const flush = () => {
    if (para.length) out.push({ kind: "p", text: para.join(" ") });
    para = [];
  };
  for (const raw of src.replace(/\r\n/g, "\n").split("\n")) {
    const line = raw.replace(/\s+$/, "");
    if (!line.trim()) { flush(); continue; }
    const h = /^\s{0,3}#{1,6}\s+(.*)$/.exec(line);
    if (h) { flush(); out.push({ kind: "h", text: h[1] }); continue; }
    const ul = /^(\s*)[-*•]\s+(.*)$/.exec(line);
    if (ul) { flush(); out.push({ kind: "li", text: ul[2], marker: "•", depth: ul[1].length >= 2 ? 1 : 0 }); continue; }
    const ol = /^(\s*)(\d{1,2})[.)]\s+(.*)$/.exec(line);
    if (ol) { flush(); out.push({ kind: "li", text: ol[3], marker: `${ol[2]}.`, depth: ol[1].length >= 2 ? 1 : 0 }); continue; }
    para.push(line.trim());
  }
  flush();
  return out;
}

/** Inline: **bold**, *italic*, `code`. */
function Inline({ text, C }: { text: string; C: KwamePalette }) {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`|\*[^*\s][^*]*\*)/g).filter(Boolean);
  return (
    <>
      {parts.map((p, i) => {
        if (p.startsWith("**") && p.endsWith("**") && p.length > 4) return <Text key={i} style={{ fontWeight: "800" }}>{p.slice(2, -2)}</Text>;
        if (p.startsWith("`") && p.endsWith("`") && p.length > 2) return <Text key={i} style={[s.code, { backgroundColor: C.raised }]}>{p.slice(1, -1)}</Text>;
        if (p.startsWith("*") && p.endsWith("*") && p.length > 2) return <Text key={i} style={{ fontStyle: "italic" }}>{p.slice(1, -1)}</Text>;
        return <React.Fragment key={i}>{p}</React.Fragment>;
      })}
    </>
  );
}

export const KwameMarkdown = React.memo(function KwameMarkdown({ text, C, size = 16 }: { text: string; C: KwamePalette; size?: number }) {
  const blocks = parseBlocks(text);
  const base = { color: C.text, fontSize: size, lineHeight: Math.round(size * 1.45) };
  return (
    <View style={s.wrap}>
      {blocks.map((b, i) =>
        b.kind === "h" ? (
          <Text key={i} style={[base, s.h]} accessibilityRole="header"><Inline text={b.text} C={C} /></Text>
        ) : b.kind === "li" ? (
          <View key={i} style={[s.li, { paddingLeft: b.depth ? 18 : 0 }]}>
            <Text style={[base, s.marker, { color: C.sub }]}>{b.marker}</Text>
            <Text style={[base, s.liText]} selectable><Inline text={b.text} C={C} /></Text>
          </View>
        ) : (
          <Text key={i} style={base} selectable><Inline text={b.text} C={C} /></Text>
        ),
      )}
    </View>
  );
});

const s = StyleSheet.create({
  wrap: { gap: 8 },
  h: { fontWeight: "800", marginTop: 2 },
  li: { flexDirection: "row", gap: 6 },
  marker: { minWidth: 16, fontWeight: "700" },
  liText: { flex: 1 },
  code: { fontFamily: Platform.select({ ios: "Menlo", default: "monospace" }), fontSize: 14, borderRadius: 4 },
});
