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
  Animated,
  Dimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import * as ImagePicker from 'expo-image-picker';
import * as FileSystem from 'expo-file-system';
import DateTimePicker from '@react-native-community/datetimepicker';
import * as Notifications from 'expo-notifications';

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window');

function ZoomableImageOverlay({ uri, onClose }) {
  const scale = useRef(new Animated.Value(1)).current;
  const translateX = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(0)).current;

  const currentScale = useRef(1);
  const currentTranslate = useRef({ x: 0, y: 0 });
  const initialDistance = useRef(null);
  const initialScale = useRef(1);
  const lastTouch = useRef(null);
  const isPinching = useRef(false);

  useEffect(() => {
    currentScale.current = 1;
    currentTranslate.current = { x: 0, y: 0 };
    initialDistance.current = null;
    lastTouch.current = null;
    isPinching.current = false;
    scale.setValue(1);
    translateX.setValue(0);
    translateY.setValue(0);
  }, [uri]);

  if (!uri) return null;

  const getDistance = (touches) => {
    const dx = touches[0].pageX - touches[1].pageX;
    const dy = touches[0].pageY - touches[1].pageY;
    return Math.sqrt(dx * dx + dy * dy);
  };

  const handleTouchStart = (evt) => {
    const touches = evt.nativeEvent.touches;
    if (touches.length >= 2) {
      isPinching.current = true;
      initialDistance.current = getDistance(touches);
      initialScale.current = currentScale.current;
      lastTouch.current = null;
    } else if (touches.length === 1) {
      isPinching.current = false;
      lastTouch.current = { x: touches[0].pageX, y: touches[0].pageY };
    }
  };

  const handleTouchMove = (evt) => {
    const touches = evt.nativeEvent.touches;
    if (touches.length >= 2) {
      if (!initialDistance.current) {
        initialDistance.current = getDistance(touches);
        initialScale.current = currentScale.current;
      }
      isPinching.current = true;
      const dist = getDistance(touches);
      const nextScale = Math.min(
        Math.max((dist / initialDistance.current) * initialScale.current, 1),
        5
      );
      currentScale.current = nextScale;
      scale.setValue(nextScale);
    } else if (touches.length === 1 && !isPinching.current && currentScale.current > 1) {
      if (!lastTouch.current) {
        lastTouch.current = { x: touches[0].pageX, y: touches[0].pageY };
        return;
      }
      const dx = touches[0].pageX - lastTouch.current.x;
      const dy = touches[0].pageY - lastTouch.current.y;
      lastTouch.current = { x: touches[0].pageX, y: touches[0].pageY };
      currentTranslate.current.x += dx;
      currentTranslate.current.y += dy;
      translateX.setValue(currentTranslate.current.x);
      translateY.setValue(currentTranslate.current.y);
    }
  };

  const handleTouchEnd = (evt) => {
    const touches = evt.nativeEvent.touches;
    if (touches.length === 0) {
      initialDistance.current = null;
      lastTouch.current = null;
      isPinching.current = false;

      if (currentScale.current <= 1.05) {
        currentScale.current = 1;
        currentTranslate.current = { x: 0, y: 0 };
        Animated.parallel([
          Animated.spring(scale, { toValue: 1, useNativeDriver: true }),
          Animated.spring(translateX, { toValue: 0, useNativeDriver: true }),
          Animated.spring(translateY, { toValue: 0, useNativeDriver: true }),
        ]).start();
      }
    } else if (touches.length === 1) {
      initialDistance.current = null;
      lastTouch.current = { x: touches[0].pageX, y: touches[0].pageY };
    }
  };

  return (
    <View style={styles.zoomOverlay}>
      <TouchableOpacity style={styles.zoomCloseBtn} onPress={onClose}>
        <Text style={styles.zoomCloseText}>✕ Закрыть</Text>
      </TouchableOpacity>
      <View
        style={styles.zoomCanvas}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
      >
        <Animated.Image
          source={{ uri }}
          resizeMode="contain"
          style={[
            styles.zoomFullImage,
            {
              transform: [
                { translateX },
                { translateY },
                { scale },
              ],
            },
          ]}
        />
      </View>
      <Text style={styles.zoomHintText}>Сведите или разведите пальцы для масштаба</Text>
    </View>
  );
}

export default function NotesSection({ notes, setNotes, theme }) {
  const [searchQuery, setSearchQuery] = useState('');
  const [noteModalVisible, setNoteModalVisible] = useState(false);
  const [editingNoteId, setEditingNoteId] = useState(null);
  const [noteTitle, setNoteTitle] = useState('');
  const [noteBody, setNoteBody] = useState('');
  const [noteImages, setNoteImages] = useState([]);
  const [previewImageUri, setPreviewImageUri] = useState(null);

  // Состояния будильника для заметки
  const [hasNoteReminder, setHasNoteReminder] = useState(false);
  const [noteReminderDate, setNoteReminderDate] = useState(new Date());
  const [repeatThreeTimes, setRepeatThreeTimes] = useState(false);
  const [showNotePicker, setShowNotePicker] = useState(false);
  const [notePickerMode, setNotePickerMode] = useState('date');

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
      if (noteItem.reminderTimestamp) {
        setHasNoteReminder(true);
        setNoteReminderDate(new Date(noteItem.reminderTimestamp));
        setRepeatThreeTimes(Boolean(noteItem.repeatThreeTimes));
      } else {
        setHasNoteReminder(false);
        setNoteReminderDate(new Date(Date.now() + 60000));
        setRepeatThreeTimes(false);
      }
    } else {
      setEditingNoteId(null);
      setNoteTitle('');
      setNoteBody('');
      setNoteImages([]);
      setHasNoteReminder(false);
      setNoteReminderDate(new Date(Date.now() + 60000));
      setRepeatThreeTimes(false);
    }
    setNoteModalVisible(true);
  };

  const openNoteReminderPicker = () => {
    if (!hasNoteReminder) {
      setNoteReminderDate(new Date(Date.now() + 60000));
      setRepeatThreeTimes(false);
    }
    setNotePickerMode('date');
    setShowNotePicker(true);
  };

  const onNoteDateTimeChange = (event, selectedDate) => {
    if (event.type === 'dismissed') {
      setShowNotePicker(false);
      setNotePickerMode('date');
      return;
    }
    const currentDate = selectedDate || noteReminderDate;
    setNoteReminderDate(currentDate);

    if (Platform.OS === 'android') {
      if (notePickerMode === 'date') {
        setNotePickerMode('time');
      } else {
        setShowNotePicker(false);
        setNotePickerMode('date');
        setHasNoteReminder(true);
      }
    } else {
      setShowNotePicker(false);
      setHasNoteReminder(true);
    }
  };

  const formatNoteReminderLabel = (targetDate, isRepeat3x) => {
    const day = String(targetDate.getDate()).padStart(2, '0');
    const month = String(targetDate.getMonth() + 1).padStart(2, '0');
    const hours = String(targetDate.getHours()).padStart(2, '0');
    const minutes = String(targetDate.getMinutes()).padStart(2, '0');
    const suffix = isRepeat3x ? ' (3 раза каждые 5 мин)' : '';
    return `${day}.${month} в ${hours}:${minutes}${suffix}`;
  };

  const cancelNoteNotifications = async (notificationIds) => {
    if (!notificationIds || !Array.isArray(notificationIds)) return;
    for (const id of notificationIds) {
      try {
        await Notifications.cancelScheduledNotificationAsync(id);
      } catch (e) {}
    }
  };

  const scheduleNoteNotifications = async (titleText, triggerDate, isRepeat3x) => {
    if (triggerDate <= new Date()) {
      Alert.alert('Неверное время', 'Выберите время напоминания в будущем.');
      return null;
    }

    const offsets = isRepeat3x ? [0, 5 * 60 * 1000, 10 * 60 * 1000] : new Array(1).fill(0);
    const scheduledIds = [];

    try {
      for (let i = 0; i < offsets.length; i++) {
        const fireDate = new Date(triggerDate.getTime() + offsets[i]);
        const id = await Notifications.scheduleNotificationAsync({
          content: {
            title: isRepeat3x ? `Напоминание о заметке (${i + 1}/3) ⏰` : 'Напоминание о заметке ⏰',
            body: titleText,
            sound: true,
          },
          trigger: {
            type: Notifications.SchedulableTriggerInputTypes.DATE,
            date: fireDate,
            channelId: 'todo-alarms',
          },
        });
        scheduledIds.push(id);
      }
      return scheduledIds;
    } catch (e) {
      console.error(e);
      await cancelNoteNotifications(scheduledIds);
      Alert.alert('Ошибка', 'Не удалось установить напоминание.');
      return null;
    }
  };

  const saveImagePermanently = async (tempUri) => {
    try {
      const fileName = `note_img_${Date.now()}_${Math.random().toString(36).substring(2, 7)}.jpg`;
      const permanentUri = FileSystem.documentDirectory + fileName;
      await FileSystem.copyAsync({
        from: tempUri,
        to: permanentUri,
      });
      return permanentUri;
    } catch (e) {
      console.warn('Не удалось скопировать фото:', e);
      return tempUri;
    }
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
      const savedUris = await Promise.all(
        result.assets.map((asset) => saveImagePermanently(asset.uri))
      );
      setNoteImages((prev) => [...prev, ...savedUris]);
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
      const savedUri = await saveImagePermanently(result.assets[0].uri);
      setNoteImages((prev) => [...prev, savedUri]);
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
    const saveStandaloneNote = async () => {
    const title = noteTitle.trim() || 'Без названия';
    const content = noteBody.trim();

    if (!content && !noteTitle.trim() && noteImages.length === 0) {
      setNoteModalVisible(false);
      return;
    }

    if (editingNoteId) {
      const oldNote = notes.find((n) => n.id === editingNoteId);
      if (oldNote && oldNote.notificationIds) {
        await cancelNoteNotifications(oldNote.notificationIds);
      }
    }

    let notificationIds = null;
    let reminderText = null;
    let reminderTimestamp = null;

    if (hasNoteReminder) {
      notificationIds = await scheduleNoteNotifications(title, noteReminderDate, repeatThreeTimes);
      if (!notificationIds) return;
      reminderText = formatNoteReminderLabel(noteReminderDate, repeatThreeTimes);
      reminderTimestamp = noteReminderDate.getTime();
    }

    const nowDate = new Date().toLocaleDateString('ru-RU', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });

    if (editingNoteId) {
      setNotes((prev) =>
        prev.map((n) =>
          n.id === editingNoteId
            ? {
                ...n,
                title,
                content,
                images: noteImages,
                updatedAt: nowDate,
                reminderText,
                reminderTimestamp,
                notificationIds,
                repeatThreeTimes: hasNoteReminder ? repeatThreeTimes : false,
              }
            : n
        )
      );
    } else {
      setNotes((prev) => [
        {
          id: Date.now().toString(),
          title,
          content,
          images: noteImages,
          pinned: false,
          updatedAt: nowDate,
          reminderText,
          reminderTimestamp,
          notificationIds,
          repeatThreeTimes: hasNoteReminder ? repeatThreeTimes : false,
        },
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
                  onPress: async () => {
                    if (noteItem.notificationIds) {
                      await cancelNoteNotifications(noteItem.notificationIds);
                    }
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
            <TouchableOpacity key={idx} activeOpacity={0.85} onPress={() => setPreviewImageUri(uri)}>
              <Image source={{ uri }} style={styles.cardThumbImage} />
            </TouchableOpacity>
          ))}
        </ScrollView>
      )}

      {item.reminderText && (
        <Text style={styles.noteReminderBadge}>⏰ {item.reminderText}</Text>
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
            <TouchableOpacity
              style={[styles.photoToolBtn, theme.chip, hasNoteReminder && styles.reminderToolActive]}
              onPress={openNoteReminderPicker}
            >
              <Text style={[styles.photoToolText, theme.text, hasNoteReminder && styles.reminderToolTextActive]}>
                ⏰ Напомнить
              </Text>
            </TouchableOpacity>
          </View>

          {hasNoteReminder && (
            <View style={[styles.noteReminderPanel, theme.card]}>
              <View style={styles.noteReminderTop}>
                <Text style={styles.noteReminderInfo}>
                  ⏰ {formatNoteReminderLabel(noteReminderDate, repeatThreeTimes)}
                </Text>
                <TouchableOpacity onPress={() => { setHasNoteReminder(false); setRepeatThreeTimes(false); }}>
                  <Text style={styles.cancelLinkText}>Убрать</Text>
                </TouchableOpacity>
              </View>

              <TouchableOpacity
                style={styles.repeatCheckRow}
                activeOpacity={0.7}
                onPress={() => setRepeatThreeTimes(!repeatThreeTimes)}
              >
                <View style={[styles.miniCheckbox, repeatThreeTimes && styles.miniCheckboxChecked]}>
                  {repeatThreeTimes && <Text style={styles.miniCheckmark}>✓</Text>}
                </View>
                <Text style={[styles.repeatCheckLabel, theme.text]}>
                  Повторить 3 раза каждые 5 минут
                </Text>
              </TouchableOpacity>
            </View>
          )}

          {showNotePicker && (
            <DateTimePicker
              value={noteReminderDate}
              mode={notePickerMode}
              is24Hour={true}
              display="default"
              onChange={onNoteDateTimeChange}
            />
          )}

          <ScrollView
            ref={scrollViewRef}
            style={styles.modalScroll}
            contentContainerStyle={{ paddingBottom: keyboardHeight + 26 }}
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
                    <TouchableOpacity activeOpacity={0.85} onPress={() => setPreviewImageUri(uri)}>
                      <Image source={{ uri }} style={styles.editorImage} />
                    </TouchableOpacity>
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
          <ZoomableImageOverlay uri={previewImageUri} onClose={() => setPreviewImageUri(null)} />
        </SafeAreaView>
      </Modal>

      {!noteModalVisible && (
        <ZoomableImageOverlay uri={previewImageUri} onClose={() => setPreviewImageUri(null)} />
      )}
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
  noteReminderBadge: { fontSize: 12, color: '#4A90E2', fontWeight: '600', marginBottom: 4 },
  noteDateText: { fontSize: 12 },
  emptyText: { textAlign: 'center', marginTop: 40, fontSize: 16 },
  newNoteFab: { position: 'absolute', bottom: 18, alignSelf: 'center', backgroundColor: '#4A90E2', paddingHorizontal: 22, paddingVertical: 14, borderRadius: 28, elevation: 4 },
  newNoteFabText: { color: '#FFF', fontSize: 16, fontWeight: '700' },
  modalContainer: { flex: 1, paddingTop: Platform.OS === 'android' ? StatusBar.currentHeight || 12 : 0 },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 20, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: 'rgba(150,150,150,0.2)' },
  modalHeaderTitle: { fontSize: 17, fontWeight: '700' },
  cancelLinkText: { fontSize: 14, color: '#FF5252', fontWeight: '600' },
  saveLinkText: { fontSize: 15, color: '#4A90E2', fontWeight: '700' },
  photoToolbar: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 20, paddingVertical: 10, gap: 8, borderBottomWidth: 1, borderBottomColor: 'rgba(150,150,150,0.15)' },
  photoToolBtn: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 12 },
  photoToolText: { fontSize: 13, fontWeight: '600' },
  reminderToolActive: { backgroundColor: '#FFD54F' },
  reminderToolTextActive: { color: '#1A1A1A' },
  noteReminderPanel: { marginHorizontal: 20, marginTop: 10, padding: 12, borderRadius: 12, elevation: 2 },
  noteReminderTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  noteReminderInfo: { fontSize: 13, fontWeight: '600', color: '#4A90E2', flex: 1, marginRight: 8 },
  repeatCheckRow: { flexDirection: 'row', alignItems: 'center', paddingTop: 2 },
  miniCheckbox: { width: 20, height: 20, borderRadius: 5, borderWidth: 2, borderColor: '#4A90E2', alignItems: 'center', justifyContent: 'center', marginRight: 8 },
  miniCheckboxChecked: { backgroundColor: '#4A90E2' },
  miniCheckmark: { color: '#FFF', fontSize: 12, fontWeight: 'bold' },
  repeatCheckLabel: { fontSize: 13, fontWeight: '500' },
  modalScroll: { flex: 1, paddingHorizontal: 20, paddingTop: 16 },
  modalTitleInput: { fontSize: 22, fontWeight: 'bold', marginBottom: 12 },
    editorImagesScroll: { marginBottom: 16 },
  editorImageWrap: { position: 'relative', marginRight: 12 },
  editorImage: { width: 110, height: 110, borderRadius: 12 },
  removeImgBtn: { position: 'absolute', top: 4, right: 4, backgroundColor: 'rgba(0,0,0,0.65)', width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  removeImgText: { color: '#FFF', fontSize: 12, fontWeight: 'bold' },
  modalBodyInput: { fontSize: 16, lineHeight: 24, minHeight: 250 },
    zoomOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.96)',
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 999,
    elevation: 999,
  },
  zoomCloseBtn: {
    position: 'absolute',
    top: 48,
    right: 20,
    zIndex: 1000,
    backgroundColor: 'rgba(255,255,255,0.2)',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
  },
  zoomCloseText: { color: '#FFF', fontSize: 15, fontWeight: '700' },
  zoomCanvas: { width: SCREEN_WIDTH, height: SCREEN_HEIGHT * 0.8, justifyContent: 'center', alignItems: 'center', overflow: 'hidden' },
  zoomFullImage: { width: SCREEN_WIDTH, height: SCREEN_HEIGHT * 0.8 },
  zoomHintText: { position: 'absolute', bottom: 32, color: 'rgba(255,255,255,0.65)', fontSize: 13 },
});
