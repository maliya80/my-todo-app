import React, { useState, useEffect, useRef } from 'react';
import {
  StyleSheet,
  Text,
  View,
  TextInput,
  TouchableOpacity,
  FlatList,
  Platform,
  Alert,
  StatusBar,
  ScrollView,
  Modal,
  Keyboard,
  BackHandler,
  AppState,
} from 'react-native';

import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import DateTimePicker from '@react-native-community/datetimepicker';
import * as Notifications from 'expo-notifications';
import NotesSection from './NotesSection';

const STORAGE_KEY = '@my_todo_tasks_v2';
const NOTES_STORAGE_KEY = '@my_standalone_notes_v1';
const CATEGORIES_KEY = '@my_todo_categories_v1';
const THEME_KEY = '@my_todo_theme';
const TASK_SORT_KEY = '@my_todo_task_sort_v1';
const ALARM_CHANNEL_ID = 'todo-alarms-v2';
const WEEKDAYS = ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];

const DEFAULT_CATEGORIES = [
  { id: 'personal', name: 'Личное' },
  { id: 'work', name: 'Работа' },
  { id: 'study', name: 'Учёба' },
];

const REPEAT_OPTIONS = [
  { id: 'once', label: 'Один раз' },
  { id: 'daily', label: 'Каждый день' },
  { id: 'weekly', label: 'Раз в неделю' },
  { id: 'monthly', label: 'Раз в месяц' },
];

const SORT_OPTIONS = [
  { id: 'created', label: 'По созданию' },
  { id: 'alpha', label: 'По алфавиту' },
  { id: 'assigned', label: 'По дате назначения' },
  { id: 'alarm', label: 'По уведомлению' },
];

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

export const computeNextAlarmTimestamp = (baseTimestamp, repeatType, nowMs = Date.now()) => {
  if (!baseTimestamp || typeof baseTimestamp !== 'number') return null;
  if (!repeatType || repeatType === 'once') {
    return baseTimestamp;
  }

  const baseDate = new Date(baseTimestamp);
  const hour = baseDate.getHours();
  const minute = baseDate.getMinutes();
  const candidate = new Date(nowMs);
  candidate.setSeconds(0, 0);
  candidate.setHours(hour, minute, 0, 0);

  if (repeatType === 'daily') {
    if (candidate.getTime() <= nowMs) {
      candidate.setDate(candidate.getDate() + 1);
    }
    return candidate.getTime();
  }

  if (repeatType === 'weekly') {
    const targetDay = baseDate.getDay();
    const diff = (targetDay - candidate.getDay() + 7) % 7;
    candidate.setDate(candidate.getDate() + diff);
    if (candidate.getTime() <= nowMs) {
      candidate.setDate(candidate.getDate() + 7);
    }
    return candidate.getTime();
  }

  if (repeatType === 'monthly') {
    const targetDateNum = baseDate.getDate();
    candidate.setDate(targetDateNum);
    if (candidate.getTime() <= nowMs) {
      candidate.setMonth(candidate.getMonth() + 1);
      candidate.setDate(targetDateNum);
    }
    return candidate.getTime();
  }

  return baseTimestamp;
};

export default function App() {
  const [activeSection, setActiveSection] = useState('tasks');
  const [darkMode, setDarkMode] = useState(false);

  const [task, setTask] = useState('');
  const [taskNote, setTaskNote] = useState('');
  const [showTaskNoteInput, setShowTaskNoteInput] = useState(false);
  const [expandedTaskIds, setExpandedTaskIds] = useState({});
  const [tasks, setTasks] = useState([]);
  const [notes, setNotes] = useState([]);
  const [filter, setFilter] = useState('all');
  const [sortBy, setSortBy] = useState('created');
  const [searchQuery, setSearchQuery] = useState('');

  const [categories, setCategories] = useState(DEFAULT_CATEGORIES);
  const [selectedCategoryFilter, setSelectedCategoryFilter] = useState('all');
  const [taskCategoryId, setTaskCategoryId] = useState(null);
  const [catModalVisible, setCatModalVisible] = useState(false);
  const [editingCatId, setEditingCatId] = useState(null);
  const [catInputName, setCatInputName] = useState('');

  const [date, setDate] = useState(new Date());
  const [hasReminder, setHasReminder] = useState(false);
  const [includeTime, setIncludeTime] = useState(true);
  const [repeatType, setRepeatType] = useState('once');
  const [isImportant, setIsImportant] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [isSavingTask, setIsSavingTask] = useState(false);

  const [showPicker, setShowPicker] = useState(false);
  const [pickerMode, setPickerMode] = useState('date');
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const [isDataLoaded, setIsDataLoaded] = useState(false);

  const isExitDialogOpen = useRef(false);
  const exitDialogTimer = useRef(null);
  const tasksRef = useRef([]);
  const uiStateRef = useRef({
    catModalVisible: false,
    showPicker: false,
    editingId: null,
  });

  useEffect(() => {
    tasksRef.current = tasks;
  }, [tasks]);

  useEffect(() => {
    uiStateRef.current = {
      catModalVisible,
      showPicker,
      editingId,
    };
  }, [catModalVisible, showPicker, editingId]);

  const clearExitGuard = () => {
    isExitDialogOpen.current = false;
    if (exitDialogTimer.current) {
      clearTimeout(exitDialogTimer.current);
      exitDialogTimer.current = null;
    }
  };

  useEffect(() => {
    let isMounted = true;

    const init = async () => {
      await setupNotifications();
      if (isMounted) {
        await loadData();
      }
    };
    init();

    const showSub = Keyboard.addListener('keyboardDidShow', (e) => {
      setKeyboardHeight(e.endCoordinates?.height || 0);
    });
    const hideSub = Keyboard.addListener('keyboardDidHide', () => {
      setKeyboardHeight(0);
    });

    const appStateSub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        clearExitGuard();
        verifyAndRepairTaskAlarms(tasksRef.current);
      }
    });

    const backSub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (uiStateRef.current.showPicker) {
        setShowPicker(false);
        setPickerMode('date');
        return true;
      }
      if (uiStateRef.current.catModalVisible) {
        setCatModalVisible(false);
        return true;
      }
      if (uiStateRef.current.editingId) {
        resetForm();
        return true;
      }

      if (isExitDialogOpen.current) return true;
      isExitDialogOpen.current = true;

      exitDialogTimer.current = setTimeout(() => {
        isExitDialogOpen.current = false;
      }, 6000);

      Alert.alert(
        'Выход из приложения',
        'Вы уверены, что хотите выйти из приложения?',
        [
          {
            text: 'Остаться',
            style: 'cancel',
            onPress: () => clearExitGuard(),
          },
          {
            text: 'Выйти',
            style: 'destructive',
            onPress: () => {
              clearExitGuard();
              Keyboard.dismiss();
              setTimeout(() => {
                BackHandler.exitApp();
              }, 80);
            },
          },
        ],
        {
          cancelable: true,
          onDismiss: () => clearExitGuard(),
        }
      );
      return true;
    });

    return () => {
      isMounted = false;
      clearExitGuard();
      showSub.remove();
      hideSub.remove();
      appStateSub.remove();
      backSub.remove();
    };
  }, []);
      if (Platform.OS === 'android') {
      if (pickerMode === 'date') {
        if (includeTime) {
          setPickerMode('time');
        } else {
          setShowPicker(false);
          setHasReminder(true);
        }
      } else {
        setShowPicker(false);
        setPickerMode('date');
        setIncludeTime(true);
        setHasReminder(true);
      }
    } else {
      setShowPicker(false);
      setHasReminder(true);
    }
  };

  const formatReminderLabel = (targetDate, repeat, withTime = true) => {
    const day = String(targetDate.getDate()).padStart(2, '0');
    const month = String(targetDate.getMonth() + 1).padStart(2, '0');
    const hours = String(targetDate.getHours()).padStart(2, '0');
    const minutes = String(targetDate.getMinutes()).padStart(2, '0');

    if (!withTime) {
      if (repeat === 'daily') return 'Каждый день';
      if (repeat === 'weekly') return `Раз в неделю (${WEEKDAYS[targetDate.getDay()]})`;
      if (repeat === 'monthly') return `Раз в месяц (${targetDate.getDate()}-го)`;
      return `${day}.${month}`;
    }

    if (repeat === 'daily') return `Каждый день в ${hours}:${minutes}`;
    if (repeat === 'weekly') return `Раз в неделю (${WEEKDAYS[targetDate.getDay()]}) в ${hours}:${minutes}`;
    if (repeat === 'monthly') return `Раз в месяц (${targetDate.getDate()}-го) в ${hours}:${minutes}`;
    return `${day}.${month} в ${hours}:${minutes}`;
  };

  const handleSaveTask = async () => {
    if (isSavingTask || task.trim().length === 0) return;
    setIsSavingTask(true);

    try {
      if (editingId) {
        const oldTask = tasks.find((t) => t.id === editingId);
        if (oldTask && oldTask.notificationId) {
          try {
            await Notifications.cancelScheduledNotificationAsync(oldTask.notificationId);
          } catch (e) {}
        }
      }

      let notificationId = null;
      let reminderText = null;
      let reminderTimestamp = null;

      if (hasReminder) {
        const normalizedDate = new Date(date.getTime());
        if (!includeTime) {
          normalizedDate.setHours(9, 0, 0, 0);
        } else {
          normalizedDate.setSeconds(0, 0);
          notificationId = await scheduleNotification(task.trim(), normalizedDate, repeatType);
          if (!notificationId) {
            setIsSavingTask(false);
            return;
          }
        }
        reminderText = formatReminderLabel(normalizedDate, repeatType, includeTime);
        reminderTimestamp = normalizedDate.getTime();
      }

      const trimmedNote = taskNote.trim();
      const finalCatId =
        taskCategoryId !== undefined
          ? taskCategoryId
          : selectedCategoryFilter === 'all'
          ? null
          : selectedCategoryFilter;

      if (editingId) {
        setTasks((prev) =>
          prev.map((item) =>
            item.id === editingId
              ? {
                  ...item,
                  text: task.trim(),
                  note: trimmedNote,
                  categoryId: finalCatId,
                  important: isImportant,
                  reminderText,
                  reminderTimestamp,
                  notificationId,
                  hasTime: hasReminder ? includeTime : false,
                  repeatType: hasReminder ? repeatType : null,
                }
              : item
          )
        );
      } else {
        const now = Date.now();
        setTasks((prev) => [
          {
            id: now.toString(),
            createdAt: now,
            text: task.trim(),
            note: trimmedNote,
            categoryId: finalCatId,
            completed: false,
            important: isImportant,
            reminderText,
            reminderTimestamp,
            notificationId,
            hasTime: hasReminder ? includeTime : false,
            repeatType: hasReminder ? repeatType : null,
          },
          ...prev,
        ]);
      }
      resetForm();
    } finally {
      setIsSavingTask(false);
    }
  };
    const startEditing = (item) => {
    setEditingId(item.id);
    setTask(item.text);
    setTaskNote(item.note || '');
    setTaskCategoryId(item.categoryId || null);
    setShowTaskNoteInput(Boolean(item.note));
    setIsImportant(Boolean(item.important));
    if (item.reminderText) {
      setHasReminder(true);
      setIncludeTime(
        item.hasTime !== undefined
          ? item.hasTime
          : Boolean(item.notificationId || item.reminderText.includes(':'))
      );
      setRepeatType(item.repeatType || 'once');
      setDate(item.reminderTimestamp ? new Date(item.reminderTimestamp) : new Date(Date.now() + 60000));
    } else {
      setHasReminder(false);
      setIncludeTime(true);
      setRepeatType('once');
    }
  };

  const toggleTask = async (id) => {
    const updated = await Promise.all(
      tasks.map(async (item) => {
        if (item.id === id) {
          const nextCompleted = !item.completed;
          if (nextCompleted && item.notificationId && (!item.repeatType || item.repeatType === 'once')) {
            try {
              await Notifications.cancelScheduledNotificationAsync(item.notificationId);
            } catch (e) {}
          }
          return { ...item, completed: nextCompleted };
        }
        return item;
      })
    );
    setTasks(updated);
  };

  const toggleTaskExpand = (id) => {
    setExpandedTaskIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const confirmDeleteTask = (item) => {
    Alert.alert('Удалить задачу?', `Вы уверены, что хотите удалить «${item.text}»?`, [
      { text: 'Отмена', style: 'cancel' },
      {
        text: 'Удалить',
        style: 'destructive',
        onPress: () => {
          Alert.alert(
            'Подтвердите ещё раз',
            `Точно удалить задачу «${item.text}» навсегда?`,
            [
              { text: 'Нет, оставить', style: 'cancel' },
              {
                text: 'Да, удалить навсегда',
                style: 'destructive',
                onPress: async () => {
                  if (editingId === item.id) resetForm();
                  if (item.notificationId) {
                    try {
                      await Notifications.cancelScheduledNotificationAsync(item.notificationId);
                    } catch (e) {}
                  }
                  setTasks((prev) => prev.filter((t) => t.id !== item.id));
                },
              },
            ]
          );
        },
      },
    ]);
  };

  const clearCompleted = () => {
    const completedCount = tasks.filter((t) => t.completed).length;
    if (completedCount === 0) return;

    Alert.alert('Очистить выполненные?', `Удалить завершённые задачи (${completedCount} шт.)?`, [
      { text: 'Отмена', style: 'cancel' },
      {
        text: 'Удалить',
        style: 'destructive',
        onPress: async () => {
          for (const item of tasks) {
            if (item.completed && item.notificationId) {
              try {
                await Notifications.cancelScheduledNotificationAsync(item.notificationId);
              } catch (e) {}
            }
          }
          setTasks((prev) => prev.filter((t) => !t.completed));
        },
      },
    ]);
  };

  const filteredTasks = tasks
    .filter((t) => {
      if (filter === 'active' && t.completed) return false;
      if (filter === 'done' && !t.completed) return false;
      if (selectedCategoryFilter !== 'all' && t.categoryId !== selectedCategoryFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchText = t.text && t.text.toLowerCase().includes(q);
        const matchNote = t.note && t.note.toLowerCase().includes(q);
        if (!matchText && !matchNote) return false;
      }
      return true;
    })
    .sort((a, b) => {
      const impDiff = Number(Boolean(b.important)) - Number(Boolean(a.important));
      if (impDiff !== 0) return impDiff;

      if (sortBy === 'alpha') {
        return (a.text || '').localeCompare(b.text || '', 'ru', { sensitivity: 'base' });
      }

      if (sortBy === 'assigned') {
        const aAssigned = typeof a.reminderTimestamp === 'number' ? a.reminderTimestamp : Number.MAX_SAFE_INTEGER;
        const bAssigned = typeof b.reminderTimestamp === 'number' ? b.reminderTimestamp : Number.MAX_SAFE_INTEGER;
        if (aAssigned !== bAssigned) return aAssigned - bAssigned;
      }

      if (sortBy === 'alarm') {
        const now = Date.now();
        const aHasAlarm =
          a.hasTime !== undefined
            ? a.hasTime
            : Boolean(a.notificationId || (a.reminderText && a.reminderText.includes(':')));
        const bHasAlarm =
          b.hasTime !== undefined
            ? b.hasTime
            : Boolean(b.notificationId || (b.reminderText && b.reminderText.includes(':')));

        const aNext =
          aHasAlarm && typeof a.reminderTimestamp === 'number'
            ? computeNextAlarmTimestamp(a.reminderTimestamp, a.repeatType, now)
            : Number.MAX_SAFE_INTEGER;
        const bNext =
          bHasAlarm && typeof b.reminderTimestamp === 'number'
            ? computeNextAlarmTimestamp(b.reminderTimestamp, b.repeatType, now)
            : Number.MAX_SAFE_INTEGER;

        if (aNext !== bNext) return aNext - bNext;
      }

      const aCreated = typeof a.createdAt === 'number' ? a.createdAt : Number(a.id) || 0;
      const bCreated = typeof b.createdAt === 'number' ? b.createdAt : Number(b.id) || 0;
      return bCreated - aCreated;
    });
      const theme = darkMode ? darkStyles : lightStyles;

  const renderTaskItem = ({ item }) => {
    const isExpanded = Boolean(expandedTaskIds[item.id]);
    const hasNote = Boolean(item.note && item.note.trim().length > 0);
    const catObj = categories.find((c) => c.id === item.categoryId);
    const taskHasTime =
      item.hasTime !== undefined
        ? item.hasTime
        : Boolean(item.notificationId || (item.reminderText && item.reminderText.includes(':')));

    return (
      <View style={[styles.taskCard, theme.card, item.important && styles.importantCardBorder]}>
        <TouchableOpacity style={styles.checkboxHitArea} onPress={() => toggleTask(item.id)}>
          <View style={[styles.checkbox, item.completed && styles.checkboxDone]}>
            {item.completed && <Text style={styles.checkmark}>✓</Text>}
          </View>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.textBlock}
          activeOpacity={0.7}
          onPress={() => (hasNote ? toggleTaskExpand(item.id) : toggleTask(item.id))}
        >
          <Text style={[styles.taskText, theme.text, item.completed && styles.taskTextDone]}>
            {item.important ? '🔥 ' : ''}{item.text}
          </Text>
          {catObj && <Text style={styles.catBadge}>📁 {catObj.name}</Text>}
          {hasNote && (
            <Text style={[styles.taskNotePreview, theme.subText]} numberOfLines={isExpanded ? undefined : 2}>
              📝 {item.note}
            </Text>
          )}
          {item.reminderText && (
            <Text style={styles.reminderBadge}>
              {taskHasTime ? '⏰' : '📅'} {item.reminderText}
            </Text>
          )}
        </TouchableOpacity>

        <TouchableOpacity style={styles.iconActionBtn} onPress={() => startEditing(item)}>
          <Text style={styles.editText}>✏️</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.iconActionBtn} onPress={() => confirmDeleteTask(item)}>
          <Text style={styles.deleteText}>✕</Text>
        </TouchableOpacity>
      </View>
    );
  };

  return (
    <SafeAreaProvider>
      <SafeAreaView style={[styles.container, theme.bg]} edges={['top', 'bottom']}>
        <StatusBar
          barStyle={darkMode ? 'light-content' : 'dark-content'}
          backgroundColor={darkMode ? '#121417' : '#F4F6F9'}
        />

        <View style={styles.headerRow}>
          <View>
            <Text style={[styles.header, theme.text]}>
              {activeSection === 'tasks' ? 'Мои задачи' : 'Мои заметки'}
            </Text>
            <Text style={[styles.counter, theme.subText]}>
              {activeSection === 'tasks'
                ? `Выполнено: ${tasks.filter((t) => t.completed).length} из ${tasks.length}`
                : `Всего заметок: ${notes.length}`}
            </Text>
          </View>
          <TouchableOpacity style={[styles.themeBtn, theme.card]} onPress={() => setDarkMode(!darkMode)}>
            <Text style={styles.themeBtnText}>{darkMode ? '☀️' : '🌙'}</Text>
          </TouchableOpacity>
        </View>

        <View style={[styles.sectionSwitcher, theme.chip]}>
          <TouchableOpacity
            style={[styles.sectionTab, activeSection === 'tasks' && styles.sectionTabActive]}
            onPress={() => setActiveSection('tasks')}
          >
            <Text style={[styles.sectionTabText, theme.text, activeSection === 'tasks' && styles.sectionTabTextActive]}>
              ✅ Задачи
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.sectionTab, activeSection === 'notes' && styles.sectionTabActive]}
            onPress={() => setActiveSection('notes')}
          >
            <Text style={[styles.sectionTabText, theme.text, activeSection === 'notes' && styles.sectionTabTextActive]}>
              📒 Заметки
            </Text>
          </TouchableOpacity>
        </View>

        {activeSection === 'tasks' ? (
          <>
            <View style={[styles.searchBox, theme.card]}>
              <Text style={styles.searchIcon}>🔍</Text>
              <TextInput
                style={[styles.searchInput, theme.text]}
                placeholder="Поиск по задачам..."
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

            <View style={styles.catScrollWrap}>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.catScrollContent}>
                <TouchableOpacity
                  style={[styles.catChip, theme.chip, selectedCategoryFilter === 'all' && styles.catChipActive]}
                  onPress={() => {
                    setSelectedCategoryFilter('all');
                    if (!editingId) setTaskCategoryId(null);
                  }}
                >
                  <Text style={[styles.catChipText, theme.text, selectedCategoryFilter === 'all' && styles.catChipTextActive]}>
                    Все
                  </Text>
                </TouchableOpacity>

                {categories.map((cat) => (
                  <TouchableOpacity
                    key={cat.id}
                    style={[styles.catChip, theme.chip, selectedCategoryFilter === cat.id && styles.catChipActive]}
                    onPress={() => {
                      setSelectedCategoryFilter(cat.id);
                      if (!editingId) setTaskCategoryId(cat.id);
                    }}
                    onLongPress={() => openEditCategoryModal(cat)}
                  >
                    <Text style={[styles.catChipText, theme.text, selectedCategoryFilter === cat.id && styles.catChipTextActive]}>
                      {cat.name}
                    </Text>
                  </TouchableOpacity>
                ))}

                <TouchableOpacity style={[styles.addCatBtn, theme.chip]} onPress={openNewCategoryModal}>
                  <Text style={[styles.addCatBtnText, theme.text]}>+ Категория</Text>
                </TouchableOpacity>
              </ScrollView>
            </View>

            <View style={styles.filterBar}>
              <View style={styles.filterTabs}>
                {[
                  { id: 'all', label: 'Все' },
                  { id: 'active', label: 'Активные' },
                  { id: 'done', label: 'Готовые' },
                ].map((tab) => (
                  <TouchableOpacity
                    key={tab.id}
                    style={[styles.filterTab, theme.chip, filter === tab.id && styles.filterTabActive]}
                    onPress={() => setFilter(tab.id)}
                  >
                    <Text style={[styles.filterTabText, theme.text, filter === tab.id && styles.filterTabTextActive]}>
                      {tab.label}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              {tasks.some((t) => t.completed) && (
                <TouchableOpacity onPress={clearCompleted}>
                  <Text style={styles.clearBtnText}>Очистить</Text>
                </TouchableOpacity>
              )}
            </View>

            <View style={styles.sortScrollWrap}>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.sortScrollContent}>
                <Text style={[styles.sortLabel, theme.subText]}>Сортировка:</Text>
                {SORT_OPTIONS.map((opt) => (
                  <TouchableOpacity
                    key={opt.id}
                    style={[styles.sortChip, theme.chip, sortBy === opt.id && styles.sortChipActive]}
                    onPress={() => setSortBy(opt.id)}
                  >
                    <Text style={[styles.sortChipText, theme.text, sortBy === opt.id && styles.sortChipTextActive]}>
                      {opt.label}
                    </Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            </View>
              sectionTab: { flex: 1, paddingVertical: 8, borderRadius: 10, alignItems: 'center' },
  sectionTabActive: { backgroundColor: '#4A90E2' },
  sectionTabText: { fontSize: 14, fontWeight: '600' },
  sectionTabTextActive: { color: '#FFFFFF' },
  searchBox: { flexDirection: 'row', alignItems: 'center', marginHorizontal: 20, marginTop: 10, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 14, elevation: 2 },
  searchIcon: { fontSize: 15, marginRight: 8 },
  searchInput: { flex: 1, fontSize: 15, paddingVertical: 2 },
  clearSearchText: { fontSize: 16, color: '#888', paddingLeft: 8, fontWeight: 'bold' },
  catScrollWrap: { marginTop: 10, maxHeight: 38 },
  catScrollContent: { paddingHorizontal: 20, gap: 8, alignItems: 'center' },
  catChip: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 16 },
  catChipActive: { backgroundColor: '#4A90E2' },
  catChipText: { fontSize: 13, fontWeight: '600' },
  catChipTextActive: { color: '#FFFFFF' },
  addCatBtn: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 16, borderWidth: 1, borderColor: '#4A90E2', borderStyle: 'dashed' },
  addCatBtnText: { fontSize: 13, fontWeight: '600', color: '#4A90E2' },
  filterBar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 20, marginTop: 10, marginBottom: 6 },
  filterTabs: { flexDirection: 'row', gap: 8 },
  filterTab: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16 },
  filterTabActive: { backgroundColor: '#4A90E2' },
  filterTabText: { fontSize: 13, fontWeight: '500' },
  filterTabTextActive: { color: '#FFFFFF', fontWeight: '600' },
  clearBtnText: { fontSize: 13, color: '#FF5252', fontWeight: '600' },
  sortScrollWrap: { marginBottom: 8, maxHeight: 34 },
  sortScrollContent: { paddingHorizontal: 20, gap: 6, alignItems: 'center' },
  sortLabel: { fontSize: 12, fontWeight: '600', marginRight: 2 },
  sortChip: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 14 },
  sortChipActive: { backgroundColor: '#4A90E2' },
  sortChipText: { fontSize: 12, fontWeight: '500' },
  sortChipTextActive: { color: '#FFFFFF', fontWeight: '600' },
  list: { paddingHorizontal: 20, paddingTop: 4 },
  taskCard: { flexDirection: 'row', alignItems: 'center', padding: 14, borderRadius: 12, marginBottom: 10, elevation: 2, shadowColor: '#000', shadowOpacity: 0.05, shadowRadius: 5 },
  importantCardBorder: { borderLeftWidth: 4, borderLeftColor: '#FF5252' },
  checkboxHitArea: { paddingRight: 12, justifyContent: 'center' },
  checkbox: { width: 24, height: 24, borderRadius: 6, borderWidth: 2, borderColor: '#4A90E2', alignItems: 'center', justifyContent: 'center' },
  checkboxDone: { backgroundColor: '#4A90E2' },
  checkmark: { color: '#FFF', fontWeight: 'bold', fontSize: 14 },
  textBlock: { flex: 1 },
  taskText: { fontSize: 16 },
  taskTextDone: { textDecorationLine: 'line-through', color: '#888' },
  catBadge: { fontSize: 11, color: '#4A90E2', marginTop: 3, fontWeight: '600' },
  taskNotePreview: { fontSize: 13, marginTop: 4, lineHeight: 18 },
  reminderBadge: { fontSize: 12, color: '#4A90E2', marginTop: 4, fontWeight: '600' },
  iconActionBtn: { padding: 6, marginLeft: 4 },
  editText: { fontSize: 15 },
  deleteText: { color: '#FF5252', fontSize: 17, fontWeight: 'bold' },
  emptyText: { textAlign: 'center', marginTop: 40, fontSize: 16 },
  bottomSection: { paddingHorizontal: 14, paddingTop: 6, paddingBottom: 12 },
  editingBanner: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 8, marginBottom: 6 },
  editingBannerText: { fontSize: 13, color: '#4A90E2', fontWeight: '600' },
  assignCatRow: { marginBottom: 8, maxHeight: 32 },
  miniCatChip: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 12, marginRight: 6 },
  miniCatChipActive: { backgroundColor: '#4A90E2' },
  miniCatText: { fontSize: 12, fontWeight: '500' },
  miniCatTextActive: { color: '#FFFFFF', fontWeight: '600' },
  repeatPanel: { borderRadius: 14, padding: 10, marginBottom: 8, elevation: 2 },
  repeatHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  repeatInfoText: { fontSize: 13, fontWeight: '600', color: '#4A90E2' },
  cancelLinkText: { fontSize: 14, color: '#FF5252', fontWeight: '600' },
  timeToggleRow: { flexDirection: 'row', gap: 6, marginBottom: 8 },
  timeModeChip: { flex: 1, paddingHorizontal: 8, paddingVertical: 6, borderRadius: 14, alignItems: 'center' },
  repeatOptionsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  repeatChip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 16 },
  repeatChipActive: { backgroundColor: '#4A90E2' },
  repeatChipText: { fontSize: 12, fontWeight: '500' },
  repeatChipTextActive: { color: '#FFFFFF', fontWeight: '600' },
  taskNoteInput: { borderRadius: 16, paddingHorizontal: 14, paddingVertical: 10, fontSize: 14, marginBottom: 8, maxHeight: 90, elevation: 2 },
  inputWrapper: { flexDirection: 'row', alignItems: 'center' },
  input: { flex: 1, paddingHorizontal: 14, paddingVertical: 11, borderRadius: 24, fontSize: 15, elevation: 3 },
  actionCircleBtn: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', marginLeft: 5, elevation: 2 },
  noteBtnActive: { backgroundColor: '#BBDEFB' },
  fireBtnActive: { backgroundColor: '#FFCDD2' },
  bellBtnActive: { backgroundColor: '#FFD54F' },
  circleBtnIcon: { fontSize: 16 },
  addBtn: { width: 42, height: 42, backgroundColor: '#4A90E2', borderRadius: 21, alignItems: 'center', justifyContent: 'center', marginLeft: 5, elevation: 3 },
  addBtnText: { color: '#FFF', fontSize: 24, lineHeight: 26 },
  catModalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', alignItems: 'center', padding: 24 },
  catModalBox: { width: '100%', borderRadius: 16, padding: 20, elevation: 5 },
  catModalTitle: { fontSize: 18, fontWeight: '700', marginBottom: 14 },
  catModalInput: { borderRadius: 12, paddingHorizontal: 14, paddingVertical: 10, fontSize: 16, marginBottom: 18 },
  catModalButtons: { flexDirection: 'row', alignItems: 'center' },
  catDeleteBtn: { paddingVertical: 6 },
  catCancelText: { fontSize: 15, fontWeight: '600', paddingVertical: 6 },
  catSaveText: { fontSize: 15, fontWeight: '700', color: '#4A90E2', paddingVertical: 6 },
});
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
  AppState,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import * as ImagePicker from 'expo-image-picker';
import * as FileSystem from 'expo-file-system';
import DateTimePicker from '@react-native-community/datetimepicker';
import * as Notifications from 'expo-notifications';

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window');
const ALARM_CHANNEL_ID = 'todo-alarms-v2';
const NOTE_SORT_KEY = '@my_todo_note_sort_v1';

const NOTE_SORT_OPTIONS = [
  { id: 'created', label: 'По созданию' },
  { id: 'alpha', label: 'По алфавиту' },
  { id: 'assigned', label: 'По дате назначения' },
  { id: 'alarm', label: 'По уведомлению' },
];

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
