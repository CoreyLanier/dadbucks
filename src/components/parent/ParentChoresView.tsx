import { useMemo, useState } from 'react';
import { Archive, CheckCircle2, CheckSquare, Copy, Pencil, Plus, Sparkles, Trash2 } from 'lucide-react';
import { SEASONAL_PRESET_PACKS, STARTER_CHORES, dayNameShort } from '../../data/starterTemplates';
import { evaluateDeadline } from '../../engine/chores';
import { formatDb } from '../../engine/normalize';
import type { RoomDataAdapter } from '../../services/dataAdapter';
import type { Chore, RoomData } from '../../types/dadbucks';
import { useToast } from '../../context/ToastContext';
import { fireConfetti } from '../../utils/celebrate';
import { ChoreEditorModal } from './ChoreEditorModal';

interface ParentChoresViewProps {
  data: RoomData;
  adapter: RoomDataAdapter;
}

export function ParentChoresView({ data, adapter }: ParentChoresViewProps) {
  const { showToast } = useToast();
  const [filter, setFilter] = useState<'active' | 'recurring' | 'bounty' | 'archived'>('active');
  const [editing, setEditing] = useState<
    (Omit<Chore, 'id' | 'createdAt'> & { id?: string; createdAt?: number }) | null | 'new'
  >(null);
  const [showTemplates, setShowTemplates] = useState(false);

  const chores = useMemo(() => {
    return Object.values(data.chores)
      .filter((c) => {
        if (filter === 'archived') return c.archived;
        if (c.archived) return false;
        if (filter === 'recurring') return c.scheduleType !== 'once';
        if (filter === 'bounty') return c.assignmentType === 'bounty';
        return true;
      })
      .sort((a, b) => b.createdAt - a.createdAt);
  }, [data.chores, filter]);

  const handleSave = async (
    chore: Omit<Chore, 'id' | 'createdAt'> & { id?: string; createdAt?: number }
  ) => {
    await adapter.upsertChore(chore);
    showToast(chore.id ? 'Chore updated!' : 'Chore created!');
  };

  const handleAddTemplate = async (idx: number) => {
    const tpl = STARTER_CHORES[idx];
    await adapter.upsertChore({
      ...tpl,
      assignedKidIds: tpl.assignmentType === 'specific' && data.kidOrder[0] ? [data.kidOrder[0]] : [],
      archived: false
    });
    showToast(`Added "${tpl.title}"!`);
  };

  const handleAddSeasonalPack = async (packId: string) => {
    const pack = SEASONAL_PRESET_PACKS.find((p) => p.id === packId);
    if (!pack) return;
    for (const c of pack.chores) {
      await adapter.upsertChore({
        ...c,
        assignedKidIds: c.assignmentType === 'specific' && data.kidOrder[0] ? [data.kidOrder[0]] : [],
        archived: false
      });
    }
    showToast(`Added ${pack.chores.length} "${pack.label}" chores!`);
  };

  const handleCloneChore = (chore: Chore) => {
    const { id: _id, createdAt: _createdAt, ...rest } = chore;
    void _id;
    void _createdAt;
    setEditing({
      ...rest,
      title: `${chore.title} (Copy)`,
      archived: false
    });
  };

  const handleAwardNow = async (chore: Chore, kidId: string) => {
    try {
      await adapter.parentDirectCompleteChore(chore.id, kidId);
      fireConfetti();
      showToast(`Credited ${data.kids[kidId]?.name} for ${chore.title}!`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to credit', 'error');
    }
  };

  return (
    <div>
      <div className="section-header">
        <div>
          <h2 className="section-title">
            <span className="section-icon" aria-hidden="true">
              <CheckSquare size={16} />
            </span>
            Chores Manager
          </h2>
          <p className="section-sub">Create recurring chores, bounties, and deadlines.</p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setShowTemplates((v) => !v)}
          >
            <Sparkles size={14} /> Templates
          </button>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => setEditing('new')}
          >
            <Plus size={14} /> New Chore
          </button>
        </div>
      </div>

      {showTemplates && (
        <div className="card mb-3">
          <div className="font-bold text-sm mb-2">Quick-Add Starter Templates</div>
          <div className="flex flex-wrap gap-2">
            {STARTER_CHORES.map((tpl, idx) => (
              <button
                key={tpl.title}
                type="button"
                className="btn btn-sm"
                onClick={() => handleAddTemplate(idx)}
              >
                {tpl.icon} {tpl.title} (+{tpl.valueDb})
              </button>
            ))}
          </div>
          <hr className="divider" />
          <div className="font-bold text-sm mb-1">Seasonal Preset Packs</div>
          <div className="seasonal-pack-grid">
            {SEASONAL_PRESET_PACKS.map((pack) => (
              <div key={pack.id} className="seasonal-pack-card">
                <div className="font-bold text-sm">
                  {pack.icon} {pack.label}
                </div>
                <div className="text-xs text-muted">{pack.description}</div>
                <div className="flex flex-wrap gap-1">
                  {pack.chores.map((c) => (
                    <button
                      key={c.title}
                      type="button"
                      className="btn btn-sm"
                      onClick={async () => {
                        await adapter.upsertChore({
                          ...c,
                          assignedKidIds:
                            c.assignmentType === 'specific' && data.kidOrder[0]
                              ? [data.kidOrder[0]]
                              : [],
                          archived: false
                        });
                        showToast(`Added "${c.title}"!`);
                      }}
                    >
                      {c.icon} {c.title} (+{c.valueDb})
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  onClick={() => handleAddSeasonalPack(pack.id)}
                >
                  Add Whole Pack ({pack.chores.length})
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="filter-row">
        {([
          ['active', 'All Active'],
          ['recurring', 'Recurring'],
          ['bounty', 'Bounties'],
          ['archived', 'Archived']
        ] as const).map(([id, label]) => (
          <button
            key={id}
            type="button"
            className={`filter-pill ${filter === id ? 'active' : ''}`}
            onClick={() => setFilter(id)}
          >
            {label}
          </button>
        ))}
      </div>

      {chores.length === 0 ? (
        <div className="empty-state">No chores in this view yet. Tap “New Chore” to add one!</div>
      ) : (
        <div className="grid-chores">
        {chores.map((chore) => {
          const deadline = evaluateDeadline(chore, Date.now(), data.settings.timeZone);
          const schedLabel =
            chore.scheduleType === 'custom_days'
              ? (chore.daysOfWeek ?? []).map(dayNameShort).join(', ')
              : chore.scheduleType;
          const whoLabel =
            chore.assignmentType === 'bounty'
              ? 'Up for Grabs'
              : chore.assignmentType === 'everyone'
                ? 'Everyone'
                : chore.assignedKidIds.map((id) => data.kids[id]?.name).filter(Boolean).join(', ');
          return (
            <div key={chore.id} className="card">
              <div className="flex items-start justify-between gap-2">
                <div className="row-main">
                  <div className="row-icon">{chore.icon}</div>
                  <div style={{ minWidth: 0 }}>
                    <div className="row-title">{chore.title}</div>
                    {chore.description && <div className="row-meta">{chore.description}</div>}
                    <div className="row-pills">
                      {chore.valueDb === 0 ? (
                        <span className="pill pill-muted">Family Habit (0 DB)</span>
                      ) : (
                        <span className="pill pill-emerald">{formatDb(chore.valueDb)}</span>
                      )}
                      <span className="pill pill-blue">{whoLabel}</span>
                      <span className="pill pill-muted">{schedLabel}</span>
                      {chore.checklist && chore.checklist.length > 0 && (
                        <span className="pill pill-muted">✓ {chore.checklist.length} steps</span>
                      )}
                      {chore.autoApprove && <span className="pill pill-purple">Auto-Approve</span>}
                      {chore.deadlineMode !== 'none' && (
                        <span
                          className={`pill ${
                            deadline.status === 'expired' || deadline.status === 'overdue'
                              ? 'pill-danger'
                              : 'pill-gold'
                          }`}
                        >
                          {chore.deadlineMode === 'hard' ? 'Hard: ' : 'Soft: '}
                          {deadline.countdownLabel || chore.dueTime}
                        </span>
                      )}
                      {(chore.onTimeBonusDb ?? 0) > 0 && (
                        <span className="pill pill-gold">+{chore.onTimeBonusDb} early</span>
                      )}
                    </div>
                  </div>
                </div>
                <div className="flex gap-2" style={{ flexShrink: 0 }}>
                  <button
                    type="button"
                    className="icon-btn"
                    title="Clone chore"
                    aria-label={`Clone ${chore.title}`}
                    onClick={() => handleCloneChore(chore)}
                  >
                    <Copy size={17} />
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    title="Edit chore"
                    aria-label={`Edit ${chore.title}`}
                    onClick={() => setEditing(chore)}
                  >
                    <Pencil size={18} />
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    title={chore.archived ? 'Restore' : 'Archive'}
                    aria-label={chore.archived ? `Restore ${chore.title}` : `Archive ${chore.title}`}
                    onClick={() => adapter.archiveChore(chore.id, !chore.archived)}
                  >
                    <Archive size={18} />
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    title="Delete chore"
                    aria-label={`Delete ${chore.title}`}
                    onClick={() => adapter.deleteChore(chore.id)}
                  >
                    <Trash2 size={18} />
                  </button>
                </div>
              </div>

              {!chore.archived && data.kidOrder.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 mt-3">
                  <span className="text-xs text-muted font-bold">Award now:</span>
                  {data.kidOrder.map((kidId) => {
                    const k = data.kids[kidId];
                    if (!k) return null;
                    return (
                      <button
                        key={kidId}
                        type="button"
                        className="btn btn-sm"
                        onClick={() => handleAwardNow(chore, kidId)}
                      >
                        <CheckCircle2 size={13} /> {k.avatar} {k.name}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
        </div>
      )}

      {editing && (
        <ChoreEditorModal
          data={data}
          initial={editing === 'new' ? null : editing}
          onSave={handleSave}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}
