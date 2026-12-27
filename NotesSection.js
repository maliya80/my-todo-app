import React, { useState, useEffect, useRef } from 'react';
import {
  StyleSheet,
  Text,
  View,
  TextInput,
  TouchableOpacity,
  FlatList,
  Alert,
  StatusBar,
  Modal,
  ScrollView,
  Platform,
  Image,
  Keyboard,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import * as ImagePicker from 'expo-image-picker';
import * as FileSystem from 'expo-file-system';

export default function NotesSection({ notes, setNotes, theme }) {
  const [searchQuery, setSearchQuery] = useState('');
  const [noteModalVisible, setNoteModalVisible] = useState(false);
  const [editingNoteId, setEditingNoteId] = useState(null);
  const [noteTitle, setNoteTitle] = useState('');
  const [noteBody, setNoteBody] = useState('');
  const [noteImages, setNoteImages] = useState([]);
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const scrollViewRef = useRef(null);

  useEffect(() => {
    const showSub = Keyboard.addListener('keyboardDidShow', (e) => {
      setKeyboardHeight(e.endCoordinates.height);
    });
    const hideSub = Keyboard.addListener('keyboardDidHide', () => {
      setKeyboardHeight(0);
    });
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  const openNoteEditor = (noteItem = null) => {
    if (noteItem) {
      setEditingNoteId(noteItem.id);
      setNoteTitle(noteItem.title);
      setNoteBody(noteItem.content);
      setNoteImages(noteItem.images || []);
    } else {
      setEditingNoteId(null);
      setNoteTitle('');
      setNoteBody('');
      setNoteImages([]);
    }
    setNoteModalVisible(true);
  };

  const pickImageFromGallery = async () => {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert('Нет доступа', 'Разрешите приложению доступ к галерее в настройках.');
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsMultipleSelection: true,
      quality: 0.7,
    });

    if (!result.canceled && result.assets) {
      const newUris = result.assets.map((asset) => asset.uri);
      setNoteImages((prev) => [...prev, ...newUris]);
    }
  };

  const takePhotoWithCamera = async () => {
    const { status } = await ImagePicker.requestCameraPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert('Нет доступа', 'Разрешите приложению доступ к камере в настройках.');
      return;
    }

    const result = await ImagePicker.launchCameraAsync({
      quality: 0.7,
    });

    if (!result.canceled && result.assets && result.assets.length > 0) {
      setNoteImages((prev) => [...prev, result.assets[0].uri]);
    }
  };

  const removeImageFromNote = (indexToRemove) => {
    setNoteImages((prev) => prev.filter((_, index) => index !== indexToRemove));
  };

  const togglePinNote = (noteId) => {
    setNotes((prev) =>
      prev.map((n) => (n.id === noteId ? { ...n, pinned: !n.pinned } : n))
    );
  };
    const saveStandaloneNote = () => {
    const title = noteTitle.trim() || 'Без названия';
    const content = noteBody.trim();

    if (!content && !noteTitle.trim() && noteImages.length === 0) {
      setNoteModalVisible(false);
      return;
    }

    const nowDate = new Date().toLocaleDateString('ru-RU', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });

    if (editingNoteId) {
      setNotes((prev) =>
        prev.map((n) =>
          n.id === editingNoteId ? { ...n, title, content, images: noteImages, updatedAt: nowDate } : n
        )
      );
    } else {
      setNotes((prev) => [
        { id: Date.now().toString(), title, content, images: noteImages, pinned: false, updatedAt: nowDate },
        ...prev,
      ]);
    }
    setNoteModalVisible(false);
  };

    const confirmDeleteNote = (noteItem) => {
    Alert.alert(
      'Удалить заметку?',
      `Вы уверены, что хотите удалить заметку «${noteItem.title}»?`,
      [
        { text: 'Отмена', style: 'cancel' },
        {
          text: 'Удалить',
          style: 'destructive',
          onPress: () => {
            Alert.alert(
              'Подтвердите ещё раз',
              `Точно удалить заметку «${noteItem.title}» навсегда?`,
              [
                { text: 'Нет, оставить', style: 'cancel' },
                {
                  text: 'Да, удалить навсегда',
                  style: 'destructive',
                  onPress: () => {
                    setNotes((prev) => prev.filter((n) => n.id !== noteItem.id));
                  },
                },
              ]
            );
          },
        },
      ]
    );
  };


  const escapeHtml = (unsafe) =>
    unsafe
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');

  const exportNoteToPDF = async (noteItem) => {
    try {
      const safeTitle = escapeHtml(noteItem.title || 'Заметка');
      const safeContent = escapeHtml(noteItem.content || '').replace(/\n/g, '<br/>');

      let imagesHtml = '';
      if (noteItem.images && noteItem.images.length > 0) {
        for (const imgUri of noteItem.images) {
          try {
            const base64 = await FileSystem.readAsStringAsync(imgUri, {
              encoding: 'base64',
            });
            imagesHtml += `<div class="img-wrap"><img src="data:image/jpeg;base64,${base64}" /></div>`;
          } catch (e) {
            console.warn('Ошибка чтения фото:', e);
          }
        }
      }

      const html = `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<style>
  body { font-family: sans-serif; padding: 40px; color: #1A1A1A; line-height: 1.6; }
  h1 { font-size: 24px; margin-bottom: 6px; color: #111; }
  .date { font-size: 12px; color: #777; margin-bottom: 24px; border-bottom: 1px solid #E1E8F0; padding-bottom: 12px; }
  .content { font-size: 16px; margin-bottom: 20px; }
  .img-wrap { margin-bottom: 16px; text-align: center; }
  img { max-width: 100%; max-height: 500px; border-radius: 8px; }
</style>
</head>
<body>
  <h1>${safeTitle}</h1>
  <div class="date">Дата: ${noteItem.updatedAt || ''}</div>
  <div class="content">${safeContent}</div>
  ${imagesHtml}
</body>
</html>`;

      const { uri } = await Print.printToFileAsync({ html });
      const canShare = await Sharing.isAvailableAsync();

      if (canShare) {
        await Sharing.shareAsync(uri, {
          mimeType: 'application/pdf',
          dialogTitle: `Экспорт: ${noteItem.title}`,
          UTI: 'com.adobe.pdf',
        });
      } else {
        Alert.alert('PDF создан', `Файл сохранён по пути: ${uri}`);
      }
    } catch (error) {
      console.error(error);
      Alert.alert('Ошибка', 'Не удалось создать PDF-файл.');
    }
  };
    const filteredNotes = notes
    .filter((n) => {
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase();
      return (
        (n.title && n.title.toLowerCase().includes(q)) ||
        (n.content && n.content.toLowerCase().includes(q))
      );
    })
    .sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)));

  const renderNoteItem = ({ item }) => (
    <TouchableOpacity
      style={[styles.noteCard, theme.card, item.pinned && styles.pinnedNoteCard]}
      activeOpacity={0.8}
      onPress={() => openNoteEditor(item)}
    >
      <View style={styles.noteCardHeader}>
        <Text style={[styles.noteTitle, theme.text]} numberOfLines={1}>
          {item.pinned ? '📌 ' : ''}{item.title}
        </Text>
        <View style={styles.noteActions}>
          <TouchableOpacity style={styles.iconActionBtn} onPress={() => togglePinNote(item.id)}>
            <Text style={[styles.pinIcon, !item.pinned && styles.pinIconInactive]}>📌</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.pdfBtn} onPress={() => exportNoteToPDF(item)}>
            <Text style={styles.pdfBtnText}>PDF</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.iconActionBtn} onPress={() => confirmDeleteNote(item)}>
            <Text style={styles.deleteText}>✕</Text>
          </TouchableOpacity>
        </View>
      </View>

      {Boolean(item.content) && (
        <Text style={[styles.notePreviewText, theme.subText]} numberOfLines={3}>
          {item.content}
        </Text>
      )}

      {item.images && item.images.length > 0 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.cardThumbScroll}>
          {item.images.map((uri, idx) => (
            <Image key={idx} source={{ uri }} style={styles.cardThumbImage} />
          ))}
        </ScrollView>
      )}

      <Text style={[styles.noteDateText, theme.subText]}>{item.updatedAt}</Text>
    </TouchableOpacity>
  );

  return (
    <View style={styles.notesContainer}>
      <View style={[styles.searchBox, theme.card]}>
        <Text style={styles.searchIcon}>🔍</Text>
        <TextInput
          style={[styles.searchInput, theme.text]}
          placeholder="Поиск по заметкам..."
          placeholderTextColor="#888"
          value={searchQuery}
          onChangeText={setSearchQuery}
        />
        {searchQuery.length > 0 && (
          <TouchableOpacity onPress={() => setSearchQuery('')}>
            <Text style={styles.clearSearchText}>✕</Text>
          </TouchableOpacity>
        )}
      </View>

      <FlatList
        data={filteredNotes}
        keyExtractor={(item) => item.id}
        renderItem={renderNoteItem}
        contentContainerStyle={styles.list}
        ListEmptyComponent={
          <Text style={[styles.emptyText, theme.subText]}>
            {searchQuery.trim() ? 'Ничего не найдено' : 'Заметок пока нет. Нажмите «+ Новая заметка»!'}
          </Text>
        }
      />

      <TouchableOpacity style={styles.newNoteFab} onPress={() => openNoteEditor(null)}>
        <Text style={styles.newNoteFabText}>+ Новая заметка</Text>
      </TouchableOpacity>

      <Modal visible={noteModalVisible} animationType="slide" onRequestClose={() => setNoteModalVisible(false)}>
        <SafeAreaView style={[styles.modalContainer, theme.bg]} edges={['top', 'bottom']}>
          <View style={styles.modalHeader}>
            <TouchableOpacity onPress={() => setNoteModalVisible(false)}>
              <Text style={styles.cancelLinkText}>Закрыть</Text>
            </TouchableOpacity>
            <Text style={[styles.modalHeaderTitle, theme.text]}>
              {editingNoteId ? 'Редактирование' : 'Новая заметка'}
            </Text>
            <TouchableOpacity onPress={saveStandaloneNote}>
              <Text style={styles.saveLinkText}>Готово</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.photoToolbar}>
            <TouchableOpacity style={[styles.photoToolBtn, theme.chip]} onPress={pickImageFromGallery}>
              <Text style={[styles.photoToolText, theme.text]}>🖼️ Галерея</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[styles.photoToolBtn, theme.chip]} onPress={takePhotoWithCamera}>
              <Text style={[styles.photoToolText, theme.text]}>📷 Камера</Text>
            </TouchableOpacity>
          </View>

          <ScrollView
            ref={scrollViewRef}
            style={styles.modalScroll}
            contentContainerStyle={{ paddingBottom: keyboardHeight + 50 }}
            keyboardShouldPersistTaps="handled"
            onContentSizeChange={() => scrollViewRef.current?.scrollToEnd({ animated: true })}
          >
            <TextInput
              style={[styles.modalTitleInput, theme.text]}
              placeholder="Заголовок заметки"
              placeholderTextColor="#888"
              value={noteTitle}
              onChangeText={setNoteTitle}
            />

            {noteImages.length > 0 && (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.editorImagesScroll}>
                {noteImages.map((uri, idx) => (
                  <View key={idx} style={styles.editorImageWrap}>
                    <Image source={{ uri }} style={styles.editorImage} />
                    <TouchableOpacity style={styles.removeImgBtn} onPress={() => removeImageFromNote(idx)}>
                      <Text style={styles.removeImgText}>✕</Text>
                    </TouchableOpacity>
                  </View>
                ))}
              </ScrollView>
            )}

            <TextInput
              style={[styles.modalBodyInput, theme.text]}
              placeholder="Начните писать текст..."
              placeholderTextColor="#888"
              value={noteBody}
              onChangeText={setNoteBody}
              multiline
              textAlignVertical="top"
            />
          </ScrollView>
        </SafeAreaView>
      </Modal>
    </View>
  );
}
const styles = StyleSheet.create({
  notesContainer: { flex: 1, marginTop: 12 },
  searchBox: { flexDirection: 'row', alignItems: 'center', marginHorizontal: 20, marginBottom: 10, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 14, elevation: 2 },
  searchIcon: { fontSize: 15, marginRight: 8 },
  searchInput: { flex: 1, fontSize: 15, paddingVertical: 2 },
  clearSearchText: { fontSize: 16, color: '#888', paddingLeft: 8, fontWeight: 'bold' },
  list: { paddingHorizontal: 20, paddingBottom: 80, paddingTop: 4 },
  noteCard: { padding: 16, borderRadius: 14, marginBottom: 12, elevation: 2, shadowColor: '#000', shadowOpacity: 0.05, shadowRadius: 5 },
  pinnedNoteCard: { borderLeftWidth: 4, borderLeftColor: '#4A90E2' },
  noteCardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 },
  noteTitle: { fontSize: 17, fontWeight: '700', flex: 1, marginRight: 8 },
  noteActions: { flexDirection: 'row', alignItems: 'center' },
  pinIcon: { fontSize: 15 },
  pinIconInactive: { opacity: 0.35 },
  pdfBtn: { backgroundColor: '#4A90E2', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8, marginHorizontal: 6 },
  pdfBtnText: { color: '#FFF', fontSize: 12, fontWeight: '700' },
  iconActionBtn: { padding: 4 },
  deleteText: { color: '#FF5252', fontSize: 17, fontWeight: 'bold' },
  notePreviewText: { fontSize: 14, lineHeight: 20, marginBottom: 8 },
  cardThumbScroll: { marginBottom: 8 },
  cardThumbImage: { width: 64, height: 64, borderRadius: 8, marginRight: 8 },
  noteDateText: { fontSize: 12 },
  emptyText: { textAlign: 'center', marginTop: 40, fontSize: 16 },
  newNoteFab: { position: 'absolute', bottom: 18, alignSelf: 'center', backgroundColor: '#4A90E2', paddingHorizontal: 22, paddingVertical: 14, borderRadius: 28, elevation: 4 },
  newNoteFabText: { color: '#FFF', fontSize: 16, fontWeight: '700' },
  modalContainer: { flex: 1, paddingTop: Platform.OS === 'android' ? StatusBar.currentHeight || 12 : 0 },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 20, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: 'rgba(150,150,150,0.2)' },
  modalHeaderTitle: { fontSize: 17, fontWeight: '700' },
  cancelLinkText: { fontSize: 14, color: '#FF5252', fontWeight: '600' },
  saveLinkText: { fontSize: 15, color: '#4A90E2', fontWeight: '700' },
  photoToolbar: { flexDirection: 'row', paddingHorizontal: 20, paddingVertical: 10, gap: 10, borderBottomWidth: 1, borderBottomColor: 'rgba(150,150,150,0.15)' },
  photoToolBtn: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 12 },
  photoToolText: { fontSize: 14, fontWeight: '600' },
  modalScroll: { flex: 1, paddingHorizontal: 20, paddingTop: 16 },
  modalTitleInput: { fontSize: 22, fontWeight: 'bold', marginBottom: 12 },
  editorImagesScroll: { marginBottom: 16 },
  editorImageWrap: { position: 'relative', marginRight: 12 },
  editorImage: { width: 110, height: 110, borderRadius: 12 },
  removeImgBtn: { position: 'absolute', top: 4, right: 4, backgroundColor: 'rgba(0,0,0,0.65)', width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  removeImgText: { color: '#FFF', fontSize: 12, fontWeight: 'bold' },
  modalBodyInput: { fontSize: 16, lineHeight: 24, minHeight: 250 },
});
