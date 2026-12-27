import React, { useState, useEffect } from 'react';
import {
  StyleSheet,
  Text,
  View,
  TextInput,
  TouchableOpacity,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Alert,
  StatusBar,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import DateTimePicker from '@react-native-community/datetimepicker';
import * as Notifications from 'expo-notifications';
import NotesSection from './NotesSection';

const STORAGE_KEY = '@my_todo_tasks_v2';
const NOTES_STORAGE_KEY = '@my_standalone_notes_v1';
const THEME_KEY = '@my_todo_theme';
const WEEKDAYS = ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];

const REPEAT_OPTIONS = [
  { id: 'once', label: 'Один раз' },
  { id: 'daily', label: 'Каждый день' },
  { id: 'weekly', label: 'Раз в неделю' },
  { id: 'monthly', label: 'Раз в месяц' },
];

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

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

  const [date, setDate] = useState(new Date());
  const [hasReminder, setHasReminder] = useState(false);
  const [repeatType, setRepeatType] = useState('once');
  const [isImportant, setIsImportant] = useState(false);
  const [editingId, setEditingId] = useState(null);

  const [showPicker, setShowPicker] = useState(false);
  const [pickerMode, setPickerMode] = useState('date');

  useEffect(() => {
    setupNotifications();
    loadData();
  }, []);

  useEffect(() => {
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(tasks)).catch(() => {});
  }, [tasks]);

  useEffect(() => {
    AsyncStorage.setItem(NOTES_STORAGE_KEY, JSON.stringify(notes)).catch(() => {});
  }, [notes]);

  useEffect(() => {
    AsyncStorage.setItem(THEME_KEY, JSON.stringify(darkMode)).catch(() => {});
  }, [darkMode]);

  const setupNotifications = async () => {
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('todo-alarms', {
        name: 'Напоминания о задачах',
        importance: Notifications.AndroidImportance.MAX,
        lightColor: '#4A90E2',
        sound: 'default',
      });
    }
    const { status } = await Notifications.requestPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert('Разрешите уведомления', 'Без этого разрешения будильник не сможет напомнить о задаче.');
    }
  };

  const loadData = async () => {
    try {
      const savedTasks = await AsyncStorage.getItem(STORAGE_KEY);
      if (savedTasks !== null) {
        setTasks(JSON.parse(savedTasks));
      } else {
        setTasks([
          { id: '1', text: 'Сделать первое приложение', note: '', completed: true, important: false },
          { id: '2', text: 'Проверить работу офлайн-будильника', note: 'Убедиться, что звук срабатывает без интернета.', completed: false, important: true },
        ]);
      }

      const savedNotes = await AsyncStorage.getItem(NOTES_STORAGE_KEY);
      if (savedNotes !== null) {
        setNotes(JSON.parse(savedNotes));
      } else {
        setNotes([
          {
            id: 'note-1',
            title: 'Добро пожаловать в заметки',
            content: 'Здесь можно записывать идеи, конспекты и списки, а затем экспортировать их в PDF одним нажатием.',
            updatedAt: new Date().toLocaleDateString('ru-RU'),
          },
        ]);
      }

      const savedTheme = await AsyncStorage.getItem(THEME_KEY);
      if (savedTheme !== null) setDarkMode(JSON.parse(savedTheme));
    } catch (e) {
      console.error(e);
    }
  };
    const openDateTimePicker = () => {
    if (!hasReminder) setDate(new Date(Date.now() + 60000));
    setPickerMode('date');
    setShowPicker(true);
  };

  const resetForm = () => {
    setTask('');
    setTaskNote('');
    setShowTaskNoteInput(false);
    setHasReminder(false);
    setRepeatType('once');
    setIsImportant(false);
    setEditingId(null);
  };

  const onDateTimeChange = (event, selectedDate) => {
    if (event.type === 'dismissed') {
      setShowPicker(false);
      return;
    }
    const currentDate = selectedDate || date;
    setDate(currentDate);

    if (Platform.OS === 'android') {
      if (pickerMode === 'date') {
        setPickerMode('time');
      } else {
        setShowPicker(false);
        setPickerMode('date');
        setHasReminder(true);
      }
    } else {
      setShowPicker(false);
      setHasReminder(true);
    }
  };

  const formatReminderLabel = (targetDate, repeat) => {
    const day = String(targetDate.getDate()).padStart(2, '0');
    const month = String(targetDate.getMonth() + 1).padStart(2, '0');
    const hours = String(targetDate.getHours()).padStart(2, '0');
    const minutes = String(targetDate.getMinutes()).padStart(2, '0');

    if (repeat === 'daily') return `Каждый день в ${hours}:${minutes}`;
    if (repeat === 'weekly') return `Раз в неделю (${WEEKDAYS[targetDate.getDay()]}) в ${hours}:${minutes}`;
    if (repeat === 'monthly') return `Раз в месяц (${targetDate.getDate()}-го) в ${hours}:${minutes}`;
    return `${day}.${month} в ${hours}:${minutes}`;
  };

  const scheduleNotification = async (taskText, triggerDate, repeat) => {
    if (repeat === 'once' && triggerDate <= new Date()) {
      Alert.alert('Неверное время', 'Для разового напоминания выберите время в будущем.');
      return null;
    }
    const hour = triggerDate.getHours();
    const minute = triggerDate.getMinutes();
    let trigger;

    if (repeat === 'daily') {
      trigger = { type: Notifications.SchedulableTriggerInputTypes.DAILY, hour, minute, channelId: 'todo-alarms' };
    } else if (repeat === 'weekly') {
      trigger = { type: Notifications.SchedulableTriggerInputTypes.WEEKLY, weekday: triggerDate.getDay() + 1, hour, minute, channelId: 'todo-alarms' };
    } else if (repeat === 'monthly') {
      trigger = { type: Notifications.SchedulableTriggerInputTypes.MONTHLY, day: triggerDate.getDate(), hour, minute, channelId: 'todo-alarms' };
    } else {
      trigger = { type: Notifications.SchedulableTriggerInputTypes.DATE, date: triggerDate, channelId: 'todo-alarms' };
    }

    try {
      return await Notifications.scheduleNotificationAsync({
        content: { title: 'Напоминание о задаче ⏰', body: taskText, sound: true },
        trigger,
      });
    } catch (e) {
      console.error(e);
      Alert.alert('Ошибка', 'Не удалось установить напоминание.');
      return null;
    }
  };

  const handleSaveTask = async () => {
    if (task.trim().length === 0) return;

    if (editingId) {
      const oldTask = tasks.find((t) => t.id === editingId);
      if (oldTask && oldTask.notificationId) {
        await Notifications.cancelScheduledNotificationAsync(oldTask.notificationId);
      }
    }

    let notificationId = null;
    let reminderText = null;
    let reminderTimestamp = null;

    if (hasReminder) {
      notificationId = await scheduleNotification(task.trim(), date, repeatType);
      if (!notificationId) return;
      reminderText = formatReminderLabel(date, repeatType);
      reminderTimestamp = date.getTime();
    }

    const trimmedNote = taskNote.trim();

    if (editingId) {
      setTasks(
        tasks.map((item) =>
          item.id === editingId
            ? { ...item, text: task.trim(), note: trimmedNote, important: isImportant, reminderText, reminderTimestamp, notificationId, repeatType: hasReminder ? repeatType : null }
            : item
        )
      );
    } else {
      setTasks([
        { id: Date.now().toString(), text: task.trim(), note: trimmedNote, completed: false, important: isImportant, reminderText, reminderTimestamp, notificationId, repeatType: hasReminder ? repeatType : null },
        ...tasks,
      ]);
    }
    resetForm();
  };

  const startEditing = (item) => {
    setEditingId(item.id);
    setTask(item.text);
    setTaskNote(item.note || '');
    setShowTaskNoteInput(Boolean(item.note));
    setIsImportant(Boolean(item.important));
    if (item.reminderText) {
      setHasReminder(true);
      setRepeatType(item.repeatType || 'once');
      setDate(item.reminderTimestamp ? new Date(item.reminderTimestamp) : new Date(Date.now() + 60000));
    } else {
      setHasReminder(false);
      setRepeatType('once');
    }
  };

  const toggleTask = async (id) => {
    const updated = await Promise.all(
      tasks.map(async (item) => {
        if (item.id === id) {
          if (!item.completed && item.notificationId && (!item.repeatType || item.repeatType === 'once')) {
            await Notifications.cancelScheduledNotificationAsync(item.notificationId);
          }
          return { ...item, completed: !item.completed };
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
        onPress: async () => {
          if (editingId === item.id) resetForm();
          if (item.notificationId) await Notifications.cancelScheduledNotificationAsync(item.notificationId);
          setTasks((prev) => prev.filter((t) => t.id !== item.id));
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
              await Notifications.cancelScheduledNotificationAsync(item.notificationId);
            }
          }
          setTasks(tasks.filter((t) => !t.completed));
        },
      },
    ]);
  };
    const filteredTasks = tasks
    .filter((t) => {
      if (filter === 'active') return !t.completed;
      if (filter === 'done') return t.completed;
      return true;
    })
    .sort((a, b) => Number(Boolean(b.important)) - Number(Boolean(a.important)));

  const theme = darkMode ? darkStyles : lightStyles;

  const renderTaskItem = ({ item }) => {
    const isExpanded = Boolean(expandedTaskIds[item.id]);
    const hasNote = Boolean(item.note && item.note.trim().length > 0);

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
          {hasNote && (
            <Text style={[styles.taskNotePreview, theme.subText]} numberOfLines={isExpanded ? undefined : 2}>
              📝 {item.note}
            </Text>
          )}
          {item.reminderText && <Text style={styles.reminderBadge}>⏰ {item.reminderText}</Text>}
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
        <StatusBar barStyle={darkMode ? 'light-content' : 'dark-content'} backgroundColor={darkMode ? '#121417' : '#F4F6F9'} />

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

            <FlatList
              data={filteredTasks}
              keyExtractor={(item) => item.id}
              renderItem={renderTaskItem}
              contentContainerStyle={styles.list}
              ListEmptyComponent={
                <Text style={[styles.emptyText, theme.subText]}>
                  {filter === 'all' ? 'Список пуст. Добавьте задачу!' : 'В этом разделе задач нет'}
                </Text>
              }
            />

            {showPicker && (
              <DateTimePicker value={date} mode={pickerMode} is24Hour={true} display="default" onChange={onDateTimeChange} />
            )}

            <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={[styles.bottomSection, theme.bg]}>
              {editingId && (
                <View style={styles.editingBanner}>
                  <Text style={styles.editingBannerText}>✏️ Редактирование задачи</Text>
                  <TouchableOpacity onPress={resetForm}>
                    <Text style={styles.cancelLinkText}>Отмена</Text>
                  </TouchableOpacity>
                </View>
              )}

              {hasReminder && (
                <View style={[styles.repeatPanel, theme.card]}>
                  <View style={styles.repeatHeader}>
                    <Text style={styles.repeatInfoText}>⏰ {formatReminderLabel(date, repeatType)}</Text>
                    <TouchableOpacity onPress={() => { setHasReminder(false); setRepeatType('once'); }}>
                      <Text style={styles.cancelLinkText}>Убрать</Text>
                    </TouchableOpacity>
                  </View>

                  <View style={styles.repeatOptionsRow}>
                    {REPEAT_OPTIONS.map((opt) => (
                      <TouchableOpacity
                        key={opt.id}
                        style={[styles.repeatChip, theme.chip, repeatType === opt.id && styles.repeatChipActive]}
                        onPress={() => setRepeatType(opt.id)}
                      >
                        <Text style={[styles.repeatChipText, theme.text, repeatType === opt.id && styles.repeatChipTextActive]}>
                          {opt.label}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </View>
              )}

              {showTaskNoteInput && (
                <TextInput
                  style={[styles.taskNoteInput, theme.card, theme.text]}
                  placeholder="Заметка или описание к задаче..."
                  placeholderTextColor="#888"
                  value={taskNote}
                  onChangeText={setTaskNote}
                  multiline
                />
              )}

              <View style={styles.inputWrapper}>
                <TextInput
                  style={[styles.input, theme.card, theme.text]}
                  placeholder="Что нужно сделать?"
                  placeholderTextColor="#888"
                  value={task}
                  onChangeText={setTask}
                  onSubmitEditing={handleSaveTask}
                />

                <TouchableOpacity
                  style={[styles.actionCircleBtn, theme.chip, (showTaskNoteInput || taskNote.length > 0) && styles.noteBtnActive]}
                  onPress={() => setShowTaskNoteInput(!showTaskNoteInput)}
                >
                  <Text style={styles.circleBtnIcon}>📝</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.actionCircleBtn, theme.chip, isImportant && styles.fireBtnActive]}
                  onPress={() => setIsImportant(!isImportant)}
                >
                  <Text style={styles.circleBtnIcon}>🔥</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.actionCircleBtn, theme.chip, hasReminder && styles.bellBtnActive]}
                  onPress={openDateTimePicker}
                >
                  <Text style={styles.circleBtnIcon}>⏰</Text>
                </TouchableOpacity>

                <TouchableOpacity style={styles.addBtn} onPress={handleSaveTask}>
                  <Text style={styles.addBtnText}>{editingId ? '✓' : '+'}</Text>
                </TouchableOpacity>
              </View>
            </KeyboardAvoidingView>
          </>
        ) : (
          <NotesSection notes={notes} setNotes={setNotes} theme={theme} />
        )}
      </SafeAreaView>
    </SafeAreaProvider>
  );
}
const lightStyles = StyleSheet.create({
  bg: { backgroundColor: '#F4F6F9' },
  card: { backgroundColor: '#FFFFFF' },
  text: { color: '#1A1A1A' },
  subText: { color: '#666666' },
  chip: { backgroundColor: '#E1E8F0' },
});

const darkStyles = StyleSheet.create({
  bg: { backgroundColor: '#121417' },
  card: { backgroundColor: '#1E2229' },
  text: { color: '#F1F3F5' },
  subText: { color: '#9BA1A6' },
  chip: { backgroundColor: '#2B303B' },
});

const styles = StyleSheet.create({
  container: { flex: 1, paddingTop: Platform.OS === 'android' ? StatusBar.currentHeight || 12 : 0 },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 20, marginTop: 8 },
  header: { fontSize: 28, fontWeight: 'bold' },
  counter: { fontSize: 14, marginTop: 2 },
  themeBtn: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center', elevation: 2 },
  themeBtnText: { fontSize: 18 },
  sectionSwitcher: { flexDirection: 'row', marginHorizontal: 20, marginTop: 12, borderRadius: 14, padding: 4 },
  sectionTab: { flex: 1, paddingVertical: 8, borderRadius: 10, alignItems: 'center' },
  sectionTabActive: { backgroundColor: '#4A90E2' },
  sectionTabText: { fontSize: 14, fontWeight: '600' },
  sectionTabTextActive: { color: '#FFFFFF' },
  filterBar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 20, marginVertical: 12 },
  filterTabs: { flexDirection: 'row', gap: 8 },
  filterTab: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16 },
  filterTabActive: { backgroundColor: '#4A90E2' },
  filterTabText: { fontSize: 13, fontWeight: '500' },
  filterTabTextActive: { color: '#FFFFFF', fontWeight: '600' },
  clearBtnText: { fontSize: 13, color: '#FF5252', fontWeight: '600' },
  list: { paddingHorizontal: 20, paddingBottom: 80, paddingTop: 4 },
  taskCard: { flexDirection: 'row', alignItems: 'center', padding: 14, borderRadius: 12, marginBottom: 10, elevation: 2, shadowColor: '#000', shadowOpacity: 0.05, shadowRadius: 5 },
  importantCardBorder: { borderLeftWidth: 4, borderLeftColor: '#FF5252' },
  checkboxHitArea: { paddingRight: 12, justifyContent: 'center' },
  checkbox: { width: 24, height: 24, borderRadius: 6, borderWidth: 2, borderColor: '#4A90E2', alignItems: 'center', justifyContent: 'center' },
  checkboxDone: { backgroundColor: '#4A90E2' },
  checkmark: { color: '#FFF', fontWeight: 'bold', fontSize: 14 },
  textBlock: { flex: 1 },
  taskText: { fontSize: 16 },
  taskTextDone: { textDecorationLine: 'line-through', color: '#888' },
  taskNotePreview: { fontSize: 13, marginTop: 4, lineHeight: 18 },
  reminderBadge: { fontSize: 12, color: '#4A90E2', marginTop: 4, fontWeight: '600' },
  iconActionBtn: { padding: 6, marginLeft: 4 },
  editText: { fontSize: 15 },
  deleteText: { color: '#FF5252', fontSize: 17, fontWeight: 'bold' },
  emptyText: { textAlign: 'center', marginTop: 40, fontSize: 16 },
  bottomSection: { paddingHorizontal: 14, paddingTop: 6, paddingBottom: 12 },
  editingBanner: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 8, marginBottom: 6 },
  editingBannerText: { fontSize: 13, color: '#4A90E2', fontWeight: '600' },
  repeatPanel: { borderRadius: 14, padding: 10, marginBottom: 8, elevation: 2 },
  repeatHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  repeatInfoText: { fontSize: 13, fontWeight: '600', color: '#4A90E2' },
  cancelLinkText: { fontSize: 14, color: '#FF5252', fontWeight: '600' },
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
});




        
  
