import type { BadgeId, Chore, RewardCategory, RewardItem } from '../types/dadbucks';

export const AVATAR_PRESETS = [
  '🦊',
  '🦖',
  '🐼',
  '🦁',
  '🦄',
  '🐸',
  '🐙',
  '🚀',
  '⚡',
  '🌟',
  '🎮',
  '🎨',
  '⚽',
  '🐱',
  '🐶',
  '🦋'
];

export const ROOM_ICON_PRESETS = [
  '💵',
  '🏦',
  '🏠',
  '⭐',
  '🏆',
  '🚀',
  '🎯',
  '💎'
];

export const CHORE_ICON_PRESETS = [
  '🛏️',
  '🍽️',
  '📚',
  '🧹',
  '🐕',
  '🗑️',
  '🧺',
  '🚿',
  '🌱',
  '🧸',
  '👟',
  '✨'
];

export const REWARD_ICON_PRESETS = [
  '🎮',
  '🎬',
  '🍕',
  '🌙',
  '🍦',
  '🎟️',
  '🎳',
  '🛍️',
  '📱',
  '🎉',
  '⭐',
  '💵'
];

export interface AccentPreset {
  name: string;
  hex: string;
}

export const ACCENT_PRESETS: AccentPreset[] = [
  { name: 'Emerald', hex: '#10b981' },
  { name: 'Gold', hex: '#f59e0b' },
  { name: 'Sky', hex: '#38bdf8' },
  { name: 'Violet', hex: '#8b5cf6' },
  { name: 'Rose', hex: '#f43f5e' },
  { name: 'Teal', hex: '#14b8a6' }
];

export const TIMEZONE_PRESETS = [
  { value: 'America/New_York', label: 'Eastern (New York)' },
  { value: 'America/Chicago', label: 'Central (Chicago)' },
  { value: 'America/Denver', label: 'Mountain (Denver)' },
  { value: 'America/Phoenix', label: 'Mountain no DST (Phoenix)' },
  { value: 'America/Los_Angeles', label: 'Pacific (Los Angeles)' },
  { value: 'America/Anchorage', label: 'Alaska (Anchorage)' },
  { value: 'Pacific/Honolulu', label: 'Hawaii (Honolulu)' },
  { value: 'Europe/London', label: 'UK (London)' },
  { value: 'Europe/Paris', label: 'Central Europe (Paris)' },
  { value: 'Australia/Sydney', label: 'Australia (Sydney)' }
];

export interface RewardCategoryMeta {
  id: RewardCategory;
  label: string;
  shortLabel: string;
  icon: string;
  description: string;
  isCashOut?: boolean;
}

/**
 * Ordered deliberately so experiential & privilege rewards appear first,
 * and Cash Out is placed neutrally at the bottom.
 */
export const REWARD_CATEGORIES: RewardCategoryMeta[] = [
  {
    id: 'privileges',
    label: 'Privileges & Perks',
    shortLabel: 'Privileges',
    icon: '🎟️',
    description: 'Fun choices, passes, and special privileges'
  },
  {
    id: 'screen_time',
    label: 'Screen Time & Gaming',
    shortLabel: 'Screen Time',
    icon: '🎮',
    description: 'Extra gaming, movie picks, or device time'
  },
  {
    id: 'outings',
    label: 'Outings & Experiences',
    shortLabel: 'Outings',
    icon: '🎉',
    description: 'Special trips and quality time adventures'
  },
  {
    id: 'treats',
    label: 'Treats & Dinner Picks',
    shortLabel: 'Treats',
    icon: '🍦',
    description: 'Favorite desserts, snacks, and menu picks'
  },
  {
    id: 'other',
    label: 'Other Rewards',
    shortLabel: 'Other',
    icon: '🎁',
    description: 'Custom family rewards'
  },
  {
    id: 'cash_out',
    label: 'Cash Out (Low Value Rate)',
    shortLabel: 'Cash Out',
    icon: '💵',
    description: 'Curated rewards give way more value per Dadbuck!',
    isCashOut: true
  }
];

export interface BadgeMeta {
  id: BadgeId;
  icon: string;
  name: string;
  hint: string;
}

export const BADGE_CATALOG: BadgeMeta[] = [
  { id: 'first_chore', icon: '🌱', name: 'First Step', hint: 'Complete your first chore' },
  { id: 'chore_10', icon: '⚡', name: 'Go-Getter', hint: 'Complete 10 chores' },
  { id: 'chore_50', icon: '👑', name: 'Chore Legend', hint: 'Complete 50 chores' },
  { id: 'streak_3', icon: '🔥', name: '3-Day Streak', hint: 'Complete chores 3 days in a row' },
  { id: 'streak_7', icon: '🚀', name: 'Week Warrior', hint: 'Complete chores 7 days in a row' },
  { id: 'streak_14', icon: '💎', name: 'Unstoppable', hint: 'Complete chores 14 days in a row' },
  { id: 'early_bird', icon: '⏰', name: 'Early Bird', hint: 'Finish a deadline chore on time' },
  { id: 'bounty_hunter', icon: '🏴‍☠️', name: 'Bounty Hunter', hint: 'Complete an Up for Grabs bounty' },
  { id: 'saver_50', icon: '🐷', name: 'Smart Saver', hint: 'Hold a balance of 50 DB or more' },
  { id: 'saver_100', icon: '🏦', name: 'Dadbucks Vault', hint: 'Hold a balance of 100 DB or more' },
  { id: 'generous_sibling', icon: '💛', name: 'Team Player', hint: 'Send Dadbucks to a sibling' }
];

export const STARTER_CHORES: Array<Omit<Chore, 'id' | 'createdAt' | 'archived' | 'assignedKidIds'>> = [
  {
    title: 'Make Your Bed',
    description: 'Smooth sheets, pillows neat, nothing on the floor.',
    icon: '🛏️',
    valueDb: 2,
    assignmentType: 'everyone',
    scheduleType: 'daily',
    deadlineMode: 'soft',
    dueTime: '09:00',
    onTimeBonusDb: 1,
    latePenaltyDb: 0,
    autoApprove: false
  },
  {
    title: 'Feed the Pet',
    description: 'Scoop kibble and refill fresh water bowl.',
    icon: '🐕',
    valueDb: 2,
    assignmentType: 'bounty',
    scheduleType: 'daily',
    deadlineMode: 'soft',
    dueTime: '18:30',
    onTimeBonusDb: 0,
    latePenaltyDb: 0,
    autoApprove: true
  },
  {
    title: 'Empty the Dishwasher',
    description: 'Put all clean dishes and utensils away neatly.',
    icon: '🍽️',
    valueDb: 5,
    assignmentType: 'bounty',
    scheduleType: 'daily',
    deadlineMode: 'none',
    onTimeBonusDb: 0,
    latePenaltyDb: 0,
    autoApprove: false
  },
  {
    title: 'Homework Before Dinner',
    description: 'Complete daily reading and school assignments.',
    icon: '📚',
    valueDb: 4,
    assignmentType: 'everyone',
    scheduleType: 'custom_days',
    daysOfWeek: [1, 2, 3, 4, 5],
    deadlineMode: 'soft',
    dueTime: '18:00',
    onTimeBonusDb: 1,
    latePenaltyDb: 1,
    autoApprove: false
  },
  {
    title: 'Deep Clean Bedroom',
    description: 'Laundry in hamper, desk clear, floor vacuumed.',
    icon: '🧹',
    valueDb: 10,
    assignmentType: 'everyone',
    scheduleType: 'weekly',
    deadlineMode: 'hard',
    dueTime: '18:00',
    onTimeBonusDb: 2,
    latePenaltyDb: 0,
    autoApprove: false
  },
  {
    title: 'Take Out Trash & Recycling',
    description: 'Bags tied and bins rolled out to the curb.',
    icon: '🗑️',
    valueDb: 6,
    assignmentType: 'bounty',
    scheduleType: 'weekly',
    deadlineMode: 'soft',
    dueTime: '20:00',
    onTimeBonusDb: 0,
    latePenaltyDb: 1,
    autoApprove: false
  }
];

export const STARTER_REWARDS: Array<Omit<RewardItem, 'id' | 'createdAt' | 'active'>> = [
  {
    title: '30 Min Extra Screen Time',
    description: 'Gaming, tablet, or YouTube after homework is done.',
    icon: '🎮',
    costDb: 10,
    category: 'screen_time',
    featured: true,
    cooldownDays: 1
  },
  {
    title: 'Pick Family Movie Night',
    description: 'You control the remote and pick the popcorn snack!',
    icon: '🎬',
    costDb: 15,
    category: 'screen_time',
    featured: true,
    cooldownDays: 5
  },
  {
    title: 'Skip One Small Chore Pass',
    description: 'Trade this pass for a break from any daily chore worth up to 4 DB.',
    icon: '🎟️',
    costDb: 15,
    category: 'privileges',
    featured: true,
    cooldownDays: 3
  },
  {
    title: 'Stay Up 30 Min Late',
    description: 'Weekend bonus bedtime extension.',
    icon: '🌙',
    costDb: 20,
    category: 'privileges',
    featured: true,
    cooldownDays: 6
  },
  {
    title: 'Pick Friday Dinner',
    description: 'Choose takeout or the home-cooked meal for the whole family.',
    icon: '🍕',
    costDb: 25,
    category: 'treats',
    featured: true,
    cooldownDays: 7
  },
  {
    title: 'Ice Cream Trip with Dad',
    description: 'One-on-one outing to your favorite scoop shop.',
    icon: '🍦',
    costDb: 30,
    category: 'outings',
    featured: true
  },
  {
    title: 'Board Game Champion Night',
    description: 'Pick two games everyone has to play with zero complaints.',
    icon: '🎲',
    costDb: 12,
    category: 'privileges',
    featured: false
  },
  {
    title: 'Cash Out ($5)',
    description: 'Real cash trades at a steep rate — curated rewards are a much better deal!',
    icon: '💵',
    costDb: 100,
    category: 'cash_out',
    featured: false
  }
];

export const KID_COLOR_PRESETS = ['#10b981', '#38bdf8', '#f59e0b', '#a78bfa', '#f43f5e', '#14b8a6'];

export function getBrowserTimeZone(): string {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return tz || 'America/Chicago';
  } catch {
    return 'America/Chicago';
  }
}

export function dayNameShort(dayIndex: number): string {
  return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][dayIndex] ?? '';
}
