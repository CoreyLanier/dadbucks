import type {
  BadgeId,
  Chore,
  CustomGoal,
  FamilyQuestMetric,
  RewardCategory,
  RewardItem
} from '../types/dadbucks';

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
 * Ordered deliberately so subsidized family outings, treats, and privileges appear first,
 * taxed solo screen time stays lower, and Cash Out sits neutrally at the bottom.
 */
export const REWARD_CATEGORIES: RewardCategoryMeta[] = [
  {
    id: 'outings',
    label: 'Outings & Experiences',
    shortLabel: 'Outings',
    icon: '🎉',
    description: 'Subsidized family trips and 1-on-1 quality time adventures'
  },
  {
    id: 'treats',
    label: 'Treats & Dinner Picks',
    shortLabel: 'Treats',
    icon: '🍦',
    description: 'Favorite desserts, treat runs, and Friday dinner picks'
  },
  {
    id: 'privileges',
    label: 'Privileges & Co-Op Perks',
    shortLabel: 'Privileges',
    icon: '🎟️',
    description: 'Family picks, co-op gaming, passes, and special privileges'
  },
  {
    id: 'other',
    label: 'Other & Named Goals',
    shortLabel: 'Other',
    icon: '🎁',
    description: 'Custom family rewards and parent-approved Named Big Goals'
  },
  {
    id: 'screen_time',
    label: 'Solo Screen Time (Taxed)',
    shortLabel: 'Screen Time',
    icon: '📱',
    description: 'Extra solo gaming or device time (co-op & family time cost less!)'
  },
  {
    id: 'cash_out',
    label: 'Cash Out (20 DB/$1 Floor)',
    shortLabel: 'Cash Out',
    icon: '💵',
    description: 'Family activities & Named Big Goals give 2x–7x more value per Dadbuck!',
    isCashOut: true
  }
];

export type BadgeCategory = 'chores' | 'streaks' | 'economy' | 'teamwork';

export interface BadgeMeta {
  id: BadgeId;
  icon: string;
  name: string;
  hint: string;
  category: BadgeCategory;
}

export const BADGE_CATALOG: BadgeMeta[] = [
  // Chores & Habits
  { id: 'first_chore', icon: '🌱', name: 'First Step', hint: 'Complete your first chore', category: 'chores' },
  { id: 'chore_10', icon: '⚡', name: 'Go-Getter', hint: 'Complete 10 chores', category: 'chores' },
  { id: 'chore_25', icon: '💪', name: 'Helping Hand', hint: 'Complete 25 chores', category: 'chores' },
  { id: 'chore_50', icon: '👑', name: 'Chore Legend', hint: 'Complete 50 chores', category: 'chores' },
  { id: 'chore_100', icon: '🏆', name: 'Centurion', hint: 'Complete 100 chores', category: 'chores' },
  { id: 'early_bird', icon: '⏰', name: 'Early Bird', hint: 'Finish a deadline chore on time', category: 'chores' },
  { id: 'checklist_pro', icon: '📋', name: 'Checklist Pro', hint: 'Finish every step on a chore checklist', category: 'chores' },
  { id: 'habit_hero', icon: '🌟', name: 'Habit Hero', hint: 'Complete a 0 DB graduated family habit', category: 'chores' },
  { id: 'bounty_hunter', icon: '🏴‍☠️', name: 'Bounty Hunter', hint: 'Complete an Up for Grabs bounty', category: 'chores' },
  { id: 'bounty_5', icon: '🗺️', name: 'Ace Hunter', hint: 'Complete 5 Up for Grabs bounties', category: 'chores' },
  { id: 'weekly_10', icon: '🚀', name: 'Busy Bee', hint: 'Finish 10 chores in a single week', category: 'chores' },

  // Streaks & Shields
  { id: 'streak_3', icon: '🔥', name: '3-Day Streak', hint: 'Complete chores 3 days in a row', category: 'streaks' },
  { id: 'streak_7', icon: '🎯', name: 'Week Warrior', hint: 'Complete chores 7 days in a row', category: 'streaks' },
  { id: 'streak_14', icon: '💎', name: 'Unstoppable', hint: 'Complete chores 14 days in a row', category: 'streaks' },
  { id: 'streak_30', icon: '🌠', name: 'Streak Master', hint: 'Complete chores 30 days in a row', category: 'streaks' },
  { id: 'shield_bearer', icon: '🛡️', name: 'Shield Bearer', hint: 'Earn your first Streak Shield', category: 'streaks' },

  // Economy & Saving
  { id: 'saver_50', icon: '🐷', name: 'Smart Saver', hint: 'Hold a balance of 50 DB or more', category: 'economy' },
  { id: 'saver_100', icon: '🏦', name: 'Dadbucks Vault', hint: 'Hold a balance of 100 DB or more', category: 'economy' },
  { id: 'saver_250', icon: '💰', name: 'Big Saver', hint: 'Hold a balance of 250 DB or more', category: 'economy' },
  { id: 'saver_500', icon: '🏛️', name: 'Mint Tycoon', hint: 'Hold a balance of 500 DB or more', category: 'economy' },
  { id: 'family_first', icon: '🎉', name: 'Family First', hint: 'Redeem a family outing or treat reward', category: 'economy' },
  { id: 'goal_crusher', icon: '🎊', name: 'Goal Crusher', hint: 'Complete a parent-approved Named Big Goal', category: 'economy' },

  // Teamwork
  { id: 'coop_champion', icon: '🤝', name: 'Co-Op Champ', hint: 'Help finish a Weekly Family Quest', category: 'teamwork' },
  { id: 'generous_sibling', icon: '💛', name: 'Team Player', hint: 'Send Dadbucks to a sibling', category: 'teamwork' }
];

export interface FamilyQuestPreset {
  title: string;
  icon: string;
  metric: FamilyQuestMetric;
  targetCount: number;
  rewardLabel: string;
  bonusDbPerKid: number;
}

export const FAMILY_QUEST_PRESETS: FamilyQuestPreset[] = [
  {
    title: '20 Family Chores Together',
    icon: '🍕',
    metric: 'chores_completed',
    targetCount: 20,
    rewardLabel: 'Family Pizza & Movie Night',
    bonusDbPerKid: 0
  },
  {
    title: 'Mint 100 Combined DB',
    icon: '🍦',
    metric: 'db_earned',
    targetCount: 100,
    rewardLabel: 'Ice Cream Run (+5 DB bonus)',
    bonusDbPerKid: 5
  },
  {
    title: '15 Morning & Bedtime Wins',
    icon: '🎮',
    metric: 'chores_completed',
    targetCount: 15,
    rewardLabel: 'Weekend Game Marathon',
    bonusDbPerKid: 3
  }
];

export interface SeasonalPresetPack {
  id: 'summer' | 'back_to_school' | 'fall_holiday' | 'winter_snow';
  label: string;
  icon: string;
  description: string;
  chores: Array<Omit<Chore, 'id' | 'createdAt' | 'archived' | 'assignedKidIds'>>;
  rewards: Array<Omit<RewardItem, 'id' | 'createdAt' | 'active'>>;
}

export const SEASONAL_PRESET_PACKS: SeasonalPresetPack[] = [
  {
    id: 'summer',
    label: 'Summer Break',
    icon: '☀️',
    description: 'Outdoor helpers, reading sprints, and backyard summer treats.',
    chores: [
      {
        title: 'Water Garden & Porch Sweep',
        description: 'Water outdoor plants and sweep patio or porch (~15 min).',
        icon: '🌱',
        valueDb: 5,
        assignmentType: 'bounty',
        scheduleType: 'weekly',
        deadlineMode: 'none',
        onTimeBonusDb: 0,
        latePenaltyDb: 0,
        autoApprove: false
      },
      {
        title: 'Summer Reading (20 Min)',
        description: 'Read a book of your choice for 20 minutes.',
        icon: '📖',
        valueDb: 2,
        assignmentType: 'everyone',
        scheduleType: 'daily',
        deadlineMode: 'none',
        onTimeBonusDb: 0,
        latePenaltyDb: 0,
        autoApprove: false
      }
    ],
    rewards: [
      {
        title: 'Water Balloon or Sprinkler Hour',
        description: 'Set up sprinklers or water balloons in the yard together.',
        icon: '💦',
        costDb: 18,
        category: 'outings',
        featured: true,
        cooldownDays: 7
      },
      {
        title: 'Popsicle or Snow-Cone Run',
        description: 'Pick up cold summer treats together (~$10–$15).',
        icon: '🍧',
        costDb: 22,
        category: 'treats',
        featured: true,
        cooldownDays: 7
      }
    ]
  },
  {
    id: 'back_to_school',
    label: 'Back to School',
    icon: '🎒',
    description: 'Smooth weekday prep routines and school-year celebration rewards.',
    chores: [
      {
        title: 'Night-Before School Prep',
        description: 'Pack backpack, set out clothes, and plug in devices.',
        checklist: ['Backpack packed', 'Outfit picked', 'Shoes by door'],
        routineSlot: 'bedtime',
        icon: '🎒',
        valueDb: 1,
        assignmentType: 'everyone',
        scheduleType: 'custom_days',
        daysOfWeek: [0, 1, 2, 3, 4],
        deadlineMode: 'none',
        onTimeBonusDb: 0,
        latePenaltyDb: 0,
        autoApprove: false
      },
      {
        title: 'Lunchbox & Water Bottle Reset',
        description: 'Empty lunchbox, rinse containers, and put water bottle in sink.',
        routineSlot: 'after_school',
        icon: '🥪',
        valueDb: 1,
        assignmentType: 'everyone',
        scheduleType: 'custom_days',
        daysOfWeek: [1, 2, 3, 4, 5],
        deadlineMode: 'none',
        onTimeBonusDb: 0,
        latePenaltyDb: 0,
        autoApprove: false
      }
    ],
    rewards: [
      {
        title: 'Pick After-School Snack',
        description: 'Choose the special snack pack or homemade snack for the week.',
        icon: '🍎',
        costDb: 15,
        category: 'treats',
        featured: true,
        cooldownDays: 7
      },
      {
        title: 'Bookstore or Craft Supply Trip',
        description: 'Pick a new book or art supply (~$15–$20) with a parent.',
        icon: '📚',
        costDb: 40,
        category: 'outings',
        featured: true,
        cooldownDays: 21
      }
    ]
  },
  {
    id: 'fall_holiday',
    label: 'Fall & Holidays',
    icon: '🍂',
    description: 'Leaf raking, hosting prep, and cozy autumn family nights.',
    chores: [
      {
        title: 'Rake Leaves / Porch Cleanup',
        description: 'Help rake yard leaves or clear front steps (~30 min).',
        icon: '🍂',
        valueDb: 9,
        assignmentType: 'bounty',
        scheduleType: 'weekly',
        deadlineMode: 'none',
        onTimeBonusDb: 0,
        latePenaltyDb: 0,
        autoApprove: false
      },
      {
        title: 'Guest-Ready Tidy Sprint',
        description: 'Clear common area clutter and wipe table before family visits.',
        icon: '✨',
        valueDb: 6,
        assignmentType: 'bounty',
        scheduleType: 'once',
        deadlineMode: 'none',
        onTimeBonusDb: 0,
        latePenaltyDb: 0,
        autoApprove: false
      }
    ],
    rewards: [
      {
        title: 'Hot Cocoa & Cozy Movie Night',
        description: 'Make hot cocoa with marshmallows and pick a family movie.',
        icon: '☕',
        costDb: 16,
        category: 'treats',
        featured: true,
        cooldownDays: 7
      },
      {
        title: 'Pumpkin Patch or Fall Festival',
        description: 'Family autumn outing together (~$40–$60).',
        icon: '🎃',
        costDb: 65,
        category: 'outings',
        featured: true,
        cooldownDays: 30
      }
    ]
  },
  {
    id: 'winter_snow',
    label: 'Winter & Snow',
    icon: '❄️',
    description: 'Indoor organizing projects, snow shoveling, and cozy rewards.',
    chores: [
      {
        title: 'Shovel Steps / Clear Entry Rug',
        description: 'Help clear outdoor steps or shake out muddy winter mats.',
        icon: '❄️',
        valueDb: 8,
        assignmentType: 'bounty',
        scheduleType: 'once',
        deadlineMode: 'none',
        onTimeBonusDb: 0,
        latePenaltyDb: 0,
        autoApprove: false
      },
      {
        title: 'Closet or Game Shelf Organize',
        description: 'Sort board games, puzzles, or winter gear neatly (~20 min).',
        icon: '🧩',
        valueDb: 6,
        assignmentType: 'bounty',
        scheduleType: 'once',
        deadlineMode: 'none',
        onTimeBonusDb: 0,
        latePenaltyDb: 0,
        autoApprove: false
      }
    ],
    rewards: [
      {
        title: 'Indoor Blanket Fort & Board Games',
        description: 'Build a living-room blanket fort for an evening family game night.',
        icon: '🏕️',
        costDb: 18,
        category: 'privileges',
        featured: true,
        cooldownDays: 10
      },
      {
        title: 'Bakery & Warm Treats Outing',
        description: 'Cozy winter morning outing for pastries or hot chocolate.',
        icon: '🥐',
        costDb: 28,
        category: 'treats',
        featured: true,
        cooldownDays: 14
      }
    ]
  }
];

export type StarterChoreTemplate = Omit<
  Chore,
  'id' | 'createdAt' | 'archived' | 'assignedKidIds'
> & {
  /**
   * Optional kid index used when seeding 'specific' chores in a new room
   * (0 = first/older kid e.g. age 11-12, 1 = second/younger kid e.g. age 6-7).
   */
  starterKidSlot?: number;
};

/**
 * Balanced family starter catalog calibrated to docs/ECONOMY_ANCHOR_PROMPT.md
 * (50-70 DB/wk target, 85 DB ceiling, <=30 DB/wk habits, effort-for-age parity).
 * All chores launch with autoApprove: false and latePenaltyDb: 0.
 */
export const STARTER_CHORES: StarterChoreTemplate[] = [
  // --- Shared Daily Habits (24 DB/week per kid) ---
  {
    title: 'Morning Launch',
    description: 'Make bed, get dressed, brush teeth, and put pajamas away.',
    checklist: ['Make bed', 'Get dressed', 'Brush teeth', 'Put pajamas away'],
    routineSlot: 'morning',
    icon: '🛏️',
    valueDb: 1,
    assignmentType: 'everyone',
    scheduleType: 'daily',
    deadlineMode: 'none',
    onTimeBonusDb: 0,
    latePenaltyDb: 0,
    autoApprove: false
  },
  {
    title: 'Bedtime Reset',
    description: 'Brush teeth, dirty clothes in hamper, shoes in entryway, and 5-min floor tidy.',
    checklist: ['Brush teeth', 'Dirty clothes in hamper', 'Shoes neatly in entryway', '5-minute floor tidy'],
    routineSlot: 'bedtime',
    icon: '🪥',
    valueDb: 1,
    assignmentType: 'everyone',
    scheduleType: 'daily',
    deadlineMode: 'none',
    onTimeBonusDb: 0,
    latePenaltyDb: 0,
    autoApprove: false
  },
  {
    title: 'School Unpack & Reading/Homework',
    description: 'Unpack backpack/lunchbox and finish homework or 15-20 min reading.',
    checklist: ['Empty backpack & lunchbox', 'Finish homework or 15-20 min reading'],
    routineSlot: 'after_school',
    icon: '📚',
    valueDb: 2,
    assignmentType: 'everyone',
    scheduleType: 'custom_days',
    daysOfWeek: [1, 2, 3, 4, 5],
    deadlineMode: 'none',
    onTimeBonusDb: 0,
    latePenaltyDb: 0,
    autoApprove: false
  },

  // --- Older Kid Core Chores (age 11 -> 12: 42 DB base / 46 DB max) ---
  {
    title: 'Dishwasher & Kitchen Counters',
    description: 'Load/unload dishwasher and wipe kitchen counters clean (Sun, Mon, Wed, Fri).',
    checklist: ['Unload clean dishes', 'Load dirty dishes from sink', 'Wipe down kitchen counters'],
    icon: '🍽️',
    valueDb: 5,
    assignmentType: 'specific',
    starterKidSlot: 0,
    scheduleType: 'custom_days',
    daysOfWeek: [0, 1, 3, 5],
    deadlineMode: 'soft',
    dueTime: '20:30',
    onTimeBonusDb: 1,
    latePenaltyDb: 0,
    autoApprove: false
  },
  {
    title: 'Pet Care (Walk / Litter / Yard)',
    description: 'Walk pet, scoop litter/cage, or do yard cleanup (Tue, Thu, Sat).',
    icon: '🐾',
    valueDb: 3,
    assignmentType: 'specific',
    starterKidSlot: 0,
    scheduleType: 'custom_days',
    daysOfWeek: [2, 4, 6],
    deadlineMode: 'none',
    onTimeBonusDb: 0,
    latePenaltyDb: 0,
    autoApprove: false
  },
  {
    title: 'Trash & Recycling Patrol',
    description: 'Empty indoor bins, tie bags, and haul trash & recycling outside.',
    icon: '🗑️',
    valueDb: 5,
    assignmentType: 'specific',
    starterKidSlot: 0,
    scheduleType: 'weekly',
    deadlineMode: 'none',
    onTimeBonusDb: 0,
    latePenaltyDb: 0,
    autoApprove: false
  },
  {
    title: 'Own Laundry, Room Vacuum & Sink',
    description: 'Wash, fold, and put away own clothes, vacuum bedroom, and wipe bathroom sink.',
    checklist: ['Wash & dry clothes', 'Fold and put away laundry', 'Vacuum bedroom floor', 'Wipe bathroom sink'],
    icon: '🧺',
    valueDb: 8,
    assignmentType: 'specific',
    starterKidSlot: 0,
    scheduleType: 'weekly',
    deadlineMode: 'none',
    onTimeBonusDb: 0,
    latePenaltyDb: 0,
    autoApprove: false
  },

  // --- Younger Kid Core Chores (age 6 -> 7: 41 DB base / 46 DB max) ---
  {
    title: 'Feed & Water Pets',
    description: 'Scoop pet food and refresh the water bowl each day.',
    icon: '🥣',
    valueDb: 2,
    assignmentType: 'specific',
    starterKidSlot: 1,
    scheduleType: 'daily',
    deadlineMode: 'none',
    onTimeBonusDb: 0,
    latePenaltyDb: 0,
    autoApprove: false
  },
  {
    title: 'Dinner Table Helper',
    description: 'Set napkins/utensils before dinner OR clear plates and wipe placemats after (Mon-Fri).',
    icon: '🍴',
    valueDb: 3,
    assignmentType: 'specific',
    starterKidSlot: 1,
    scheduleType: 'custom_days',
    daysOfWeek: [1, 2, 3, 4, 5],
    deadlineMode: 'soft',
    dueTime: '19:30',
    onTimeBonusDb: 1,
    latePenaltyDb: 0,
    autoApprove: false
  },
  {
    title: 'Put Away Folded Laundry',
    description: 'Match socks and put away own folded clothes neatly into drawers/closet.',
    icon: '👕',
    valueDb: 5,
    assignmentType: 'specific',
    starterKidSlot: 1,
    scheduleType: 'weekly',
    deadlineMode: 'none',
    onTimeBonusDb: 0,
    latePenaltyDb: 0,
    autoApprove: false
  },
  {
    title: 'Weekend Bedroom & Toy Reset',
    description: 'Sort toys & books into bins, clear floor, dust low shelves, and help strip sheets.',
    checklist: ['Put toys & books into bins', 'Clear everything off the floor', 'Dust low shelves', 'Help strip bed sheets'],
    icon: '🧸',
    valueDb: 7,
    assignmentType: 'specific',
    starterKidSlot: 1,
    scheduleType: 'weekly',
    deadlineMode: 'none',
    onTimeBonusDb: 0,
    latePenaltyDb: 0,
    autoApprove: false
  },

  // --- Optional "Up for Grabs" Bounties ---
  {
    title: 'Unload & Put Away Groceries',
    description: 'Carry in bags and put groceries away neatly in the pantry and fridge.',
    icon: '🛒',
    valueDb: 4,
    assignmentType: 'bounty',
    scheduleType: 'weekly',
    deadlineMode: 'none',
    onTimeBonusDb: 0,
    latePenaltyDb: 0,
    autoApprove: false
  },
  {
    title: 'Sous-Chef Dinner Helper',
    description: 'Wash produce, stir, measure, or help prep dinner with a parent (~15-20 min).',
    icon: '🍳',
    valueDb: 6,
    assignmentType: 'bounty',
    scheduleType: 'weekly',
    deadlineMode: 'none',
    onTimeBonusDb: 0,
    latePenaltyDb: 0,
    autoApprove: false
  },
  {
    title: 'Vacuum or Sweep Common Areas',
    description: 'Vacuum or sweep the living room, hallway, and entryway (~15-20 min).',
    icon: '🧹',
    valueDb: 7,
    assignmentType: 'bounty',
    scheduleType: 'weekly',
    deadlineMode: 'none',
    onTimeBonusDb: 0,
    latePenaltyDb: 0,
    autoApprove: false
  },
  {
    title: 'Yard & Outdoor Helper',
    description: 'Water plants, pull weeds, rake leaves, or sweep the porch (~30 min).',
    icon: '🌿',
    valueDb: 9,
    assignmentType: 'bounty',
    scheduleType: 'weekly',
    deadlineMode: 'none',
    onTimeBonusDb: 0,
    latePenaltyDb: 0,
    autoApprove: false
  },
  {
    title: 'Vacuum & Tidy Family Car',
    description: 'Clear trash, shake floor mats, and vacuum seats and floors (~30-40 min).',
    icon: '🚗',
    valueDb: 10,
    assignmentType: 'bounty',
    scheduleType: 'weekly',
    deadlineMode: 'none',
    onTimeBonusDb: 0,
    latePenaltyDb: 0,
    autoApprove: false
  },
  {
    title: 'Major Project: Wash Car or Organize Garage',
    description: '60+ min special weekend project: wash & dry the car or organize a garage/closet zone.',
    icon: '✨',
    valueDb: 18,
    assignmentType: 'bounty',
    scheduleType: 'once',
    deadlineMode: 'none',
    onTimeBonusDb: 0,
    latePenaltyDb: 0,
    autoApprove: false
  }
];

/**
 * Predetermined reward store favoring Tier 1 Family Activities & Quality Time,
 * fair Tier 2 privileges, taxed Tier 3 solo screen time, and Tier 4 raw cash floor (20 DB/$1).
 */
export const STARTER_REWARDS: Array<Omit<RewardItem, 'id' | 'createdAt' | 'active'>> = [
  // --- Tier 1: Hero Family Activities & Quality Time (Subsidized, featured: true) ---
  {
    title: 'Sibling Co-Op Gaming (30 Min)',
    description: '30 min true co-op or split-screen gaming with your sibling (good sportsmanship required!).',
    icon: '🤝',
    costDb: 10,
    category: 'privileges',
    featured: true,
    cooldownDays: 4
  },
  {
    title: 'Pick Family Movie or Board Game Night',
    description: 'You choose the family movie (with popcorn!) or board game for family night.',
    icon: '🎬',
    costDb: 14,
    category: 'privileges',
    featured: true,
    cooldownDays: 7
  },
  {
    title: 'Co-Op Gaming with Parent (30-45 Min)',
    description: '30-45 min playing a co-op or multiplayer game together with Mom or Dad.',
    icon: '🎮',
    costDb: 15,
    category: 'privileges',
    featured: true,
    cooldownDays: 4
  },
  {
    title: 'Bake or Cook a Treat Together',
    description: 'Pick a dessert or fun recipe (~$10-$15 ingredients) and make it together.',
    icon: '🍪',
    costDb: 18,
    category: 'treats',
    featured: true,
    cooldownDays: 7
  },
  {
    title: 'Backyard or Living-Room Campout',
    description: "Pitch a tent or build a mega fort with s'mores, flashlights, and stories.",
    icon: '⛺',
    costDb: 25,
    category: 'outings',
    featured: true,
    cooldownDays: 14
  },
  {
    title: 'Ice Cream, Boba, or Donut Run',
    description: 'Special treat run together with a parent (~$20-$25 total).',
    icon: '🍦',
    costDb: 30,
    category: 'treats',
    featured: true,
    cooldownDays: 7
  },
  {
    title: 'Pick Friday Family Dinner',
    description: "You pick Friday's takeout spot or favorite home-cooked dinner (~$25-$35).",
    icon: '🍕',
    costDb: 35,
    category: 'treats',
    featured: true,
    cooldownDays: 7
  },
  {
    title: 'Active Local Outing',
    description: 'Family trip (~$60-$80) to bowling, mini-golf, skating, arcade, or trampoline park.',
    icon: '🎳',
    costDb: 85,
    category: 'outings',
    featured: true,
    cooldownDays: 21
  },
  {
    title: 'Nature & Discovery Outing',
    description: 'Big family trip (~$70-$100) to the zoo, aquarium, museum, or hike/bike + picnic.',
    icon: '🦁',
    costDb: 95,
    category: 'outings',
    featured: true,
    cooldownDays: 30
  },
  {
    title: '1-on-1 Parent-Kid Adventure Date',
    description: 'Plan a dedicated half-day 1-on-1 outing with Mom or Dad (~$60-$80 lunch + activity).',
    icon: '🗺️',
    costDb: 100,
    category: 'outings',
    featured: true,
    cooldownDays: 30
  },

  // --- Tier 2: Standard Privileges ---
  {
    title: 'Car DJ Pass (3 Rides)',
    description: 'Control the music or audiobook playlist for the next 3 family car rides.',
    icon: '🎵',
    costDb: 12,
    category: 'privileges',
    featured: false,
    cooldownDays: 5
  },
  {
    title: 'Stay Up 30 Min Late',
    description: 'Stay up 30 extra minutes on a weekend or non-school night.',
    icon: '🌙',
    costDb: 18,
    category: 'privileges',
    featured: true,
    cooldownDays: 5
  },
  {
    title: 'Skip 1 Small Chore Pass',
    description: 'Skip any single small chore worth <= 4 DB (excludes daily hygiene habits).',
    icon: '🎟️',
    costDb: 20,
    category: 'privileges',
    featured: false,
    cooldownDays: 7
  },
  {
    title: 'Friend Hangout or Sleepover',
    description: 'Host a friend for an afternoon hangout or weekend sleepover (parent-approved date).',
    icon: '🏡',
    costDb: 45,
    category: 'privileges',
    featured: true,
    cooldownDays: 14
  },

  // --- Tier 3: Solo Screen Time (Taxed 1.5x-2x vs. Co-Op, Unfeatured, Cooldown Required) ---
  {
    title: '30 Min Extra Solo Screen Time',
    description: '30 min solo gaming, tablet, or TV after daily habits are done (taxed vs. Co-Op).',
    icon: '📱',
    costDb: 24,
    category: 'screen_time',
    featured: false,
    cooldownDays: 3
  },

  // --- Tier 4: Raw Cash Out (Strictly 20 DB/$1, Unfeatured, Bottom of Store) ---
  {
    title: 'Cash Out $5',
    description: 'Raw cash at standard 20 DB/$1 rate. Pin a Named Big Goal for up to 2x better value!',
    icon: '💵',
    costDb: 100,
    category: 'cash_out',
    featured: false,
    cooldownDays: 7
  },
  {
    title: 'Cash Out $10',
    description: 'Raw cash at standard 20 DB/$1 rate (no bulk discount on raw cash).',
    icon: '💵',
    costDb: 200,
    category: 'cash_out',
    featured: false,
    cooldownDays: 14
  }
];

/**
 * Sample Named Big Goals (The Compromise: $20-$49 at 12 DB/$1, $50+ at 10 DB/$1).
 */
export const STARTER_CUSTOM_GOALS: CustomGoal[] = [
  { title: 'LEGO Set ($25)', icon: '🧱', targetDb: 300 },
  { title: 'Room Decor or Art Kit ($35)', icon: '🎨', targetDb: 420 },
  { title: 'Video Game or Scooter ($50)', icon: '🛴', targetDb: 500 },
  { title: 'Wireless Headphones or Event Ticket ($65)', icon: '🎧', targetDb: 650 }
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
