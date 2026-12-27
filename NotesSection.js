import React, { useState } from 'react';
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
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';

export default function NotesSection({ notes, setNotes, theme }) {
  const [noteModalVisible, setNoteModalVisible] = useState(false);
  const [editingNoteId, setEditingNoteId] = useState(null);
  const [noteTitle, setNoteTitle] = useState('');
  const [noteBody, setNoteBody] = useState('');

  const openNoteEditor = (noteItem = null) => {
    if (noteItem) {
      setEditingNoteId(noteItem.id);
      setNoteTitle(noteItem.title);
      setNoteBody(noteItem.content);
    } else {
      setEditingNoteId(null);
      setNoteTitle('');
      setNoteBody('');
    }
    setNoteModalVisible(true);
  };

  const saveStandaloneNote = () => {
    const title = noteTitle.trim() || 'Без названия';
    const content = noteBody.trim();

    if (!content && !noteTitle.trim()) {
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
        prev.map((n) => (n.id === editingNoteId ? { ...n, title, content, updatedAt: nowDate } : n))
      );
    } else {
      setNotes((prev) => [
        { id: Date.now().toString(), title, content, updatedAt: nowDate },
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
            setNotes((prev) => prev.filter((n) => n.id !== noteItem.id));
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

      const html = `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<style>
  body { font-family: sans-serif; padding: 40px; color: #1A1A1A; line-height: 1.6; }
  h1 { font-size: 24px; margin-bottom: 6px; color: #111; }
  .date { font-size: 12px; color: #777; margin-bottom: 24px; border-bottom: 1px solid #E1E8F0; padding-bottom: 12px; }
  .content { font-size: 16px; }
</style>
</head>
<body>
  <h1>${safeTitle}</h1>
  <div class="date">Дата: ${noteItem.updatedAt || ''}</div>
  <div class="content">${safeContent}</div>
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

  const renderNoteItem = ({ item }) => (
    <TouchableOpacity
      style={[styles.noteCard, theme.card]}
      activeOpacity={0.8}
      onPress={() => openNoteEditor(item)}
    >
      <View style={styles.noteCardHeader}>
        <Text style={[styles.noteTitle, theme.text]} numberOfLines={1}>
          {item.title}
        </Text>
        <View style={styles.noteActions}>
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
      <Text style={[styles.noteDateText, theme.subText]}>{item.updatedAt}</Text>
    </TouchableOpacity>
  );

  return (
    <View style={styles.notesContainer}>
      <FlatList
        data={notes}
        keyExtractor={(item) => item.id}
        renderItem={renderNoteItem}
        contentContainerStyle={styles.list}
        ListEmptyComponent={
          <Text style={[styles.emptyText, theme.subText]}>
            Заметок пока нет. Нажмите «+ Новая заметка»!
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

          <ScrollView style={styles.modalScroll} keyboardShouldPersistTaps="handled">
            <TextInput
              style={[styles.modalTitleInput, theme.text]}
              placeholder="Заголовок заметки"
              placeholderTextColor="#888"
              value={noteTitle}
              onChangeText={setNoteTitle}
            />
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
  list: { paddingHorizontal: 20, paddingBottom: 80, paddingTop: 4 },
  noteCard: { padding: 16, borderRadius: 14, marginBottom: 12, elevation: 2, shadowColor: '#000', shadowOpacity: 0.05, shadowRadius: 5 },
  noteCardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 },
  noteTitle: { fontSize: 17, fontWeight: '700', flex: 1, marginRight: 8 },
  noteActions: { flexDirection: 'row', alignItems: 'center' },
  pdfBtn: { backgroundColor: '#4A90E2', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8, marginRight: 6 },
  pdfBtnText: { color: '#FFF', fontSize: 12, fontWeight: '700' },
  iconActionBtn: { padding: 6, marginLeft: 4 },
  deleteText: { color: '#FF5252', fontSize: 17, fontWeight: 'bold' },
  notePreviewText: { fontSize: 14, lineHeight: 20, marginBottom: 8 },
  noteDateText: { fontSize: 12 },
  emptyText: { textAlign: 'center', marginTop: 40, fontSize: 16 },
  newNoteFab: { position: 'absolute', bottom: 18, alignSelf: 'center', backgroundColor: '#4A90E2', paddingHorizontal: 22, paddingVertical: 14, borderRadius: 28, elevation: 4 },
  newNoteFabText: { color: '#FFF', fontSize: 16, fontWeight: '700' },
  modalContainer: { flex: 1, paddingTop: Platform.OS === 'android' ? StatusBar.currentHeight || 12 : 0 },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 20, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: 'rgba(150,150,150,0.2)' },
  modalHeaderTitle: { fontSize: 17, fontWeight: '700' },
  cancelLinkText: { fontSize: 14, color: '#FF5252', fontWeight: '600' },
  saveLinkText: { fontSize: 15, color: '#4A90E2', fontWeight: '700' },
  modalScroll: { flex: 1, paddingHorizontal: 20, paddingTop: 16 },
  modalTitleInput: { fontSize: 22, fontWeight: 'bold', marginBottom: 16 },
  modalBodyInput: { fontSize: 16, lineHeight: 24, minHeight: 300 },
});
