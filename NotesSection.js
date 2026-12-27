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
  Image,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import * as ImagePicker from 'expo-image-picker';
import * as FileSystem from 'expo-file-system';

export default function NotesSection({ notes, setNotes, theme }) {
  const [noteModalVisible, setNoteModalVisible] = useState(false);
  const [editingNoteId, setEditingNoteId] = useState(null);
  const [noteTitle, setNoteTitle] = useState('');
  const [noteBody, setNoteBody] = useState('');
  const [noteImages, setNoteImages] = useState([]);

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
        { id: Date.now().toString(), title, content, images: noteImages, updatedAt: nowDate },
        ...prev,
      ]);
    }
    setNoteModalVisible(false);
  };
  
