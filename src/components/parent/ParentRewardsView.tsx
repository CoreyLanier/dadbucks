import { useState } from 'react';
import { Copy, Gift, Pencil, Plus, Sparkles, Star, Trash2 } from 'lucide-react';
import { REWARD_CATEGORIES, SEASONAL_PRESET_PACKS, STARTER_REWARDS } from '../../data/starterTemplates';
import { getRewardUsedCount } from '../../engine/balances';
import { formatDb, formatRelativeTime } from '../../engine/normalize';
import type { RoomDataAdapter } from '../../services/dataAdapter';
import type { RewardItem, RoomData } from '../../types/dadbucks';
import { useToast } from '../../context/ToastContext';
import { RewardEditorModal } from './RewardEditorModal';

interface ParentRewardsViewProps {
  data: RoomData;
  adapter: RoomDataAdapter;
}

export function ParentRewardsView({ data, adapter }: ParentRewardsViewProps) {
  const { showToast } = useToast();
  const [subTab, setSubTab] = useState<'catalog' | 'history'>('catalog');
  const [editing, setEditing] = useState<
    (Omit<RewardItem, 'id' | 'createdAt'> & { id?: string; createdAt?: number }) | null | 'new'
  >(null);
  const [showSeasonal, setShowSeasonal] = useState(false);

  const rewards = Object.values(data.rewards);
  const redemptions = Object.values(data.redemptions).sort((a, b) => b.createdAt - a.createdAt);

  const handleSave = async (
    reward: Omit<RewardItem, 'id' | 'createdAt'> & { id?: string; createdAt?: number }
  ) => {
    await adapter.upsertReward(reward);
    showToast(reward.id ? 'Reward updated!' : 'Reward added to store!');
  };

  const toggleFeatured = async (reward: RewardItem) => {
    await adapter.upsertReward({ ...reward, featured: !reward.featured });
  };

  const addStarterPack = async () => {
    for (const tpl of STARTER_REWARDS) {
      await adapter.upsertReward({ ...tpl, active: true });
    }
    showToast('Added curated starter rewards!');
  };

  const handleAddSeasonalRewardPack = async (packId: string) => {
    const pack = SEASONAL_PRESET_PACKS.find((p) => p.id === packId);
    if (!pack) return;
    for (const r of pack.rewards) {
      await adapter.upsertReward({ ...r, active: true });
    }
    showToast(`Added ${pack.rewards.length} "${pack.label}" rewards!`);
  };

  const handleCloneReward = (reward: RewardItem) => {
    const { id: _id, createdAt: _createdAt, ...rest } = reward;
    void _id;
    void _createdAt;
    setEditing({
      ...rest,
      title: `${reward.title} (Copy)`,
      active: true
    });
  };

  return (
    <div>
      <div className="section-header">
        <div>
          <h2 className="section-title">
            <span className="section-icon" aria-hidden="true">
              <Gift size={16} />
            </span>
            Rewards Store Manager
          </h2>
          <p className="section-sub">
            Star preferred experiences so Cash Out stays tucked at the bottom.
          </p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setShowSeasonal((v) => !v)}
          >
            <Sparkles size={14} /> Seasonal Packs
          </button>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => setEditing('new')}
          >
            <Plus size={14} /> New Reward
          </button>
        </div>
      </div>

      {showSeasonal && (
        <div className="card mb-3">
          <div className="font-bold text-sm mb-1">Seasonal Reward Packs</div>
          <div className="seasonal-pack-grid">
            {SEASONAL_PRESET_PACKS.map((pack) => (
              <div key={pack.id} className="seasonal-pack-card">
                <div className="font-bold text-sm">
                  {pack.icon} {pack.label}
                </div>
                <div className="text-xs text-muted">{pack.description}</div>
                <div className="flex flex-wrap gap-1">
                  {pack.rewards.map((r) => (
                    <button
                      key={r.title}
                      type="button"
                      className="btn btn-sm"
                      onClick={async () => {
                        await adapter.upsertReward({ ...r, active: true });
                        showToast(`Added "${r.title}"!`);
                      }}
                    >
                      {r.icon} {r.title} ({r.costDb} DB)
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  onClick={() => handleAddSeasonalRewardPack(pack.id)}
                >
                  Add Whole Pack ({pack.rewards.length})
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="seg-tabs">
        <button
          type="button"
          className={`seg-tab ${subTab === 'catalog' ? 'active' : ''}`}
          onClick={() => setSubTab('catalog')}
        >
          Store Catalog ({rewards.length})
        </button>
        <button
          type="button"
          className={`seg-tab ${subTab === 'history' ? 'active' : ''}`}
          onClick={() => setSubTab('history')}
        >
          Redemption History ({redemptions.length})
        </button>
      </div>

      {subTab === 'catalog' ? (
        rewards.length === 0 ? (
          <div className="empty-state">
            <p>No rewards yet.</p>
            <button type="button" className="btn btn-primary btn-sm mt-2" onClick={addStarterPack}>
              Load Starter Curated Rewards
            </button>
          </div>
        ) : (
          REWARD_CATEGORIES.map((cat) => {
            const items = rewards
              .filter((r) => r.category === cat.id)
              .sort((a, b) => Number(b.featured) - Number(a.featured) || a.costDb - b.costDb);
            if (items.length === 0) return null;
            return (
              <div key={cat.id} className="mb-3">
                <div className="section-header">
                  <div>
                    <h3 className="section-title" style={{ opacity: cat.isCashOut ? 0.72 : 1 }}>
                      {cat.icon} {cat.label}
                    </h3>
                    <p className="section-sub">{cat.description}</p>
                  </div>
                </div>
                <div className="grid-rewards">
                  {items.map((r) => {
                    const used = getRewardUsedCount(data, r.id);
                    return (
                      <div
                        key={r.id}
                        className={`card ${r.featured ? 'card-featured' : ''} ${
                          cat.isCashOut ? 'card-cashout' : ''
                        }`}
                        style={{ marginBottom: 0, opacity: r.active ? 1 : 0.55 }}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="row-main">
                            <div className="row-icon">{r.icon}</div>
                            <div>
                              <div className="row-title">{r.title}</div>
                              {r.description && <div className="row-meta">{r.description}</div>}
                            </div>
                          </div>
                        </div>
                        <div className="row-pills mt-2">
                          <span className={`pill ${cat.isCashOut ? 'pill-muted' : 'pill-gold'}`}>
                            {formatDb(r.costDb)}
                          </span>
                          {r.featured && <span className="pill pill-gold">⭐ Featured</span>}
                          {r.cooldownDays && (
                            <span className="pill pill-muted">{r.cooldownDays}d cooldown</span>
                          )}
                          {r.maxStock && (
                            <span className="pill pill-blue">
                              {Math.max(0, r.maxStock - used)}/{r.maxStock} left
                            </span>
                          )}
                          {!r.active && <span className="pill pill-danger">Hidden</span>}
                        </div>
                        <div className="flex gap-2 mt-3">
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() => toggleFeatured(r)}
                            title="Toggle Featured"
                          >
                            <Star size={13} fill={r.featured ? 'currentColor' : 'none'} />
                            {r.featured ? 'Unstar' : 'Feature'}
                          </button>
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() => handleCloneReward(r)}
                            title="Clone reward"
                          >
                            <Copy size={13} /> Clone
                          </button>
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() => setEditing(r)}
                          >
                            <Pencil size={13} /> Edit
                          </button>
                          <button
                            type="button"
                            className="btn btn-danger btn-sm"
                            onClick={() => adapter.deleteReward(r.id)}
                            aria-label="Delete reward"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })
        )
      ) : redemptions.length === 0 ? (
        <div className="empty-state">No redemptions requested yet.</div>
      ) : (
        redemptions.map((red) => {
          const kid = data.kids[red.kidId];
          return (
            <div key={red.id} className="list-row">
              <div className="row-main">
                <div className="row-icon">{red.rewardIcon}</div>
                <div>
                  <div className="row-title">
                    {kid?.avatar} {kid?.name} — {red.rewardTitle}
                  </div>
                  <div className="row-meta">
                    {formatDb(red.costDb)} · {formatRelativeTime(red.createdAt)}
                  </div>
                  <div className="row-pills">
                    <span
                      className={`pill ${
                        red.status === 'fulfilled'
                          ? 'pill-emerald'
                          : red.status === 'declined'
                            ? 'pill-danger'
                            : 'pill-gold'
                      }`}
                    >
                      {red.status}
                    </span>
                  </div>
                </div>
              </div>
              {red.status === 'approved' && (
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => adapter.resolveRedemption(red.id, 'fulfill')}
                >
                  Mark Fulfilled
                </button>
              )}
            </div>
          );
        })
      )}

      {editing && (
        <RewardEditorModal
          data={data}
          initial={editing === 'new' ? null : editing}
          onSave={handleSave}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}
