import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { translate, type Lang } from './i18n';

// All reminders are LOCAL notifications scheduled on the phone (work offline, no server needed).
const CHANNEL = 'reminders';
const HABIT_ID = 'habit-daily';
const safe = async (fn: () => Promise<unknown>) => { try { await fn(); } catch { /* never crash the app over a reminder */ } };

export async function initNotifications() {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false,
    }),
  });
  if (Platform.OS === 'android') {
    await safe(() => Notifications.setNotificationChannelAsync(CHANNEL, {
      name: 'Reminders', importance: Notifications.AndroidImportance.HIGH,
    }));
  }
}

export async function hasPermission(): Promise<boolean> {
  try { return (await Notifications.getPermissionsAsync()).granted; } catch { return false; }
}

export async function ensurePermission(): Promise<boolean> {
  if (await hasPermission()) return true;
  try { return (await Notifications.requestPermissionsAsync()).granted; } catch { return false; }
}

export const scheduleDailyHabit = (hour: number, minute: number, lang: Lang) =>
  safe(() => Notifications.scheduleNotificationAsync({
    identifier: HABIT_ID,
    content: { title: translate(lang, 'rem.habitTitle'), body: translate(lang, 'rem.habitBody') },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.DAILY, hour, minute, channelId: CHANNEL },
  }));

export const cancelDailyHabit = () => safe(() => Notifications.cancelScheduledNotificationAsync(HABIT_ID));

export async function scheduleTask(id: string, title: string, at: Date, lang: Lang) {
  if (at.getTime() <= Date.now() || !(await hasPermission())) return;
  await safe(() => Notifications.scheduleNotificationAsync({
    identifier: `task-${id}`,
    content: { title: translate(lang, 'rem.taskTitle'), body: title },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: at, channelId: CHANNEL },
  }));
}

export const cancelTask = (id: string) => safe(() => Notifications.cancelScheduledNotificationAsync(`task-${id}`));

/** One-time, daily or weekly reminder for a calendar event. */
export async function scheduleEvent(id: string, title: string, at: Date, rule: string | null, lang: Lang) {
  if (!(await hasPermission())) return;
  const T = Notifications.SchedulableTriggerInputTypes;
  const hour = at.getHours();
  const minute = at.getMinutes();
  const trigger =
    rule === 'FREQ=DAILY' ? { type: T.DAILY, hour, minute, channelId: CHANNEL }
    : rule === 'FREQ=WEEKLY' ? { type: T.WEEKLY, weekday: at.getDay() + 1, hour, minute, channelId: CHANNEL }
    : { type: T.DATE, date: at, channelId: CHANNEL };
  if (!rule && at.getTime() <= Date.now()) return;
  await safe(() => Notifications.scheduleNotificationAsync({
    identifier: `event-${id}`,
    content: { title: translate(lang, 'rem.eventTitle'), body: title },
    trigger,
  }));
}
export const cancelEvent = (id: string) => safe(() => Notifications.cancelScheduledNotificationAsync(`event-${id}`));
