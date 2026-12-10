// components/kwame/KwamePhotoViewer.tsx
//
// A photo from the chat, whole: swipe between the photos of a message, tap
// the cross (or Android's back) to return to the chat.
import React, { useState } from "react";
import { FlatList, Modal, Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Image } from "expo-image";
import { Icon } from "@/components/icons/Icon";
import type { KwameImage } from "@/services/kwame";

export function KwamePhotoViewer({ photos, onClose }: { photos: { images: KwameImage[]; index: number } | null; onClose: () => void }) {
  return (
    <Modal visible={!!photos} animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      {photos ? <Inner images={photos.images} start={photos.index} onClose={onClose} /> : null}
    </Modal>
  );
}

function Inner({ images, start, onClose }: { images: KwameImage[]; start: number; onClose: () => void }) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [index, setIndex] = useState(start);

  return (
    <View style={s.wrap}>
      <FlatList
        data={images}
        horizontal
        pagingEnabled
        initialScrollIndex={start}
        getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
        showsHorizontalScrollIndicator={false}
        keyExtractor={(img, i) => (img.url ?? img.uri ?? "") + i}
        onMomentumScrollEnd={(e) => setIndex(Math.round(e.nativeEvent.contentOffset.x / width))}
        renderItem={({ item }) => (
          <View style={{ width, height }}>
            <Image source={{ uri: item.uri ?? item.url }} style={StyleSheet.absoluteFill} contentFit="contain" transition={150} accessibilityIgnoresInvertColors />
          </View>
        )}
      />
      <View style={[s.top, { top: insets.top + 8 }]} pointerEvents="box-none">
        {images.length > 1 ? <Text style={s.count}>{index + 1} / {images.length}</Text> : <View />}
        <Pressable onPress={onClose} hitSlop={10} style={s.close} accessibilityRole="button" accessibilityLabel="Close the photo">
          <Icon name="close" size={22} color="#FFFFFF" />
        </Pressable>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: "#000000" },
  top: { position: "absolute", left: 16, right: 16, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  count: { color: "#FFFFFF", fontSize: 14, fontWeight: "700" },
  close: { width: 40, height: 40, borderRadius: 20, backgroundColor: "rgba(255,255,255,0.16)", alignItems: "center", justifyContent: "center" },
});
