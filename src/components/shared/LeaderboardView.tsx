import { Trophy } from 'lucide-react';
import { computeLeaderboard } from '../../engine/gamification';
import { formatDb } from '../../engine/normalize';
import type { Role, RoomData } from '../../types/dadbucks';
import { FamilyQuestCard } from './FamilyQuestCard';

interface LeaderboardViewProps {
  data: RoomData;
  role: Role;
  currentKidId?: string;
}

export function LeaderboardView({ data, role, currentKidId }: LeaderboardViewProps) {
  const showBalances = role === 'parent' || data.settings.leaderboardShowBalances;
  const rows = computeLeaderboard(data, Date.now(), data.settings.timeZone, showBalances);

  return (
    <div>
      <div className="section-header">
        <div>
          <h2 className="section-title">
            <span className="section-icon gold" aria-hidden="true">
              <Trophy size={16} />
            </span>
            Family Leaderboard
          </h2>
          <p className="section-sub">
            Ranked by chores completed this week &amp; active streaks.
            {!showBalances ? ' Individual balances are kept private.' : ''}
          </p>
        </div>
      </div>

      {rows.length === 0 ? (
        <div className="empty-state">Add kids to see the family leaderboard!</div>
      ) : (
        <>
        <FamilyQuestCard data={data} role={role} />
        {rows.map((row) => {
          const medal = row.rank === 1 ? '🥇' : row.rank === 2 ? '🥈' : row.rank === 3 ? '🥉' : `#${row.rank}`;
          const isMe = role === 'kid' && row.kidId === currentKidId;
          return (
            <div
              key={row.kidId}
              className={`list-row ${row.rank === 1 ? 'card-featured' : ''}`}
              style={isMe ? { borderColor: 'var(--accent)' } : undefined}
            >
              <div className="row-main" style={{ alignItems: 'center' }}>
                <div style={{ fontSize: '1.3rem', fontWeight: 900, minWidth: 32, textAlign: 'center' }}>
                  {medal}
                </div>
                <div className={`row-icon avatar-frame-${row.avatarFrame ?? 'none'}`} style={{ borderColor: row.color }}>
                  {row.avatar}
                </div>
                <div style={{ minWidth: 0 }}>
                  <div className="row-title">
                    {row.name} {isMe && <span className="pill pill-emerald">You</span>}
                  </div>
                  <div className="row-pills">
                    <span className="pill pill-emerald">{row.weeklyChores} chores this week</span>
                    <span className="pill pill-gold">🔥 {row.streakCurrent}d streak</span>
                    <span className="pill pill-purple">🏅 {row.badgeCount} badges</span>
                    <span className="pill pill-muted">{row.totalChores} all-time</span>
                  </div>
                </div>
              </div>
              {showBalances && row.balanceDb !== undefined && (
                <div style={{ textAlign: 'right', flexShrink: 0 }}>
                  <div className="font-bold" style={{ color: 'var(--emerald)' }}>
                    {formatDb(row.balanceDb)}
                  </div>
                  <div className="text-xs text-muted">Available</div>
                </div>
              )}
            </div>
          );
        })}
        </>
      )}
    </div>
  );
}
