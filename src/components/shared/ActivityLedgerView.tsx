import { useMemo, useState } from 'react';
import { Pencil, ReceiptText, Search, Trash2, X } from 'lucide-react';
import { computeKidBalances, isCreditType } from '../../engine/balances';
import { formatDb, formatRelativeTime, formatSignedDb } from '../../engine/normalize';
import type { RoomDataAdapter } from '../../services/dataAdapter';
import type { LedgerEntry, LedgerEntryType, Role, RoomData } from '../../types/dadbucks';
import { useToast } from '../../context/ToastContext';

interface ActivityLedgerViewProps {
  data: RoomData;
  role: Role;
  kidId?: string;
  adapter: RoomDataAdapter;
}

const TYPE_META: Record<LedgerEntryType, { label: string; icon: string }> = {
  chore_earned: { label: 'Chore', icon: '✅' },
  bonus: { label: 'Bonus', icon: '⭐' },
  gift: { label: 'Gift', icon: '🎁' },
  fine: { label: 'Fine', icon: '⚠️' },
  redemption: { label: 'Reward', icon: '🎟️' },
  custom_spend: { label: 'Spend', icon: '🛍️' },
  transfer_in: { label: 'From Sibling', icon: '💌' },
  transfer_out: { label: 'To Sibling', icon: '💸' },
  iou_advance: { label: 'IOU Advance', icon: '🤝' },
  iou_repay: { label: 'IOU Repay', icon: '↩️' }
};

export function ActivityLedgerView({ data, role, kidId, adapter }: ActivityLedgerViewProps) {
  const { showToast } = useToast();
  const [filterKid, setFilterKid] = useState<string>(role === 'kid' && kidId ? kidId : 'all');
  const [filterType, setFilterType] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<LedgerEntry | null>(null);
  const [editAmt, setEditAmt] = useState('');
  const [editNote, setEditNote] = useState('');
  const [editType, setEditType] = useState<LedgerEntryType>('bonus');

  const stats = useMemo(() => {
    const targetKids =
      role === 'kid' && kidId
        ? [kidId]
        : filterKid === 'all'
          ? data.kidOrder
          : [filterKid];
    let earned = 0;
    let spent = 0;
    let chores = 0;
    for (const id of targetKids) {
      const b = computeKidBalances(data, id, Date.now(), data.settings.timeZone);
      earned += b.weeklyEarnedDb;
      spent += b.weeklySpentDb;
      chores += b.weeklyChoresCompleted;
    }
    return { earned, spent, chores };
  }, [data, role, kidId, filterKid]);

  const entries = useMemo(() => {
    const q = search.trim().toLowerCase();
    return Object.values(data.ledger)
      .filter((e) => {
        if (role === 'kid' && e.kidId !== kidId) return false;
        if (role === 'parent' && filterKid !== 'all' && e.kidId !== filterKid) return false;
        if (filterType !== 'all' && e.type !== filterType) return false;
        if (q && !e.note.toLowerCase().includes(q)) return false;
        return true;
      })
      .sort((a, b) => b.createdAt - a.createdAt);
  }, [data.ledger, role, kidId, filterKid, filterType, search]);

  const openEdit = (entry: LedgerEntry) => {
    setEditing(entry);
    setEditAmt(String(entry.amountDb));
    setEditNote(entry.note);
    setEditType(entry.type);
  };

  const handleSaveEdit = async () => {
    if (!editing) return;
    try {
      await adapter.editLedgerEntry(editing.id, {
        amountDb: Math.max(1, parseInt(editAmt, 10) || 1),
        note: editNote,
        type: editType
      });
      showToast('Ledger entry updated.');
      setEditing(null);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update', 'error');
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await adapter.deleteLedgerEntry(id);
      showToast('Entry deleted.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to delete', 'error');
    }
  };

  return (
    <div>
      <div className="section-header">
        <div>
          <h2 className="section-title">
            <span className="section-icon" aria-hidden="true">
              <ReceiptText size={16} />
            </span>
            Activity Ledger &amp; Weekly Stats
          </h2>
          <p className="section-sub">Every earned chore, bonus, fine, redemption &amp; transfer.</p>
        </div>
      </div>

      <div className="grid-3 mb-3">
        <div className="stat-box">
          <div className="stat-label">Earned (Wk)</div>
          <div className="stat-value" style={{ color: 'var(--emerald)' }}>
            +{formatDb(stats.earned)}
          </div>
        </div>
        <div className="stat-box">
          <div className="stat-label">Spent (Wk)</div>
          <div className="stat-value" style={{ color: 'var(--danger)' }}>
            {formatDb(stats.spent)}
          </div>
        </div>
        <div className="stat-box">
          <div className="stat-label">Chores (Wk)</div>
          <div className="stat-value" style={{ color: 'var(--gold)' }}>
            {stats.chores}
          </div>
        </div>
      </div>

      <div className="card">
        <div className="form-row-2">
          {role === 'parent' ? (
            <div className="field" style={{ marginBottom: 8 }}>
              <label>Filter by Kid</label>
              <select value={filterKid} onChange={(e) => setFilterKid(e.target.value)}>
                <option value="all">All Kids</option>
                {data.kidOrder.map((id) => (
                  <option key={id} value={id}>
                    {data.kids[id]?.avatar} {data.kids[id]?.name}
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <div className="field" style={{ marginBottom: 8 }}>
              <label>Filter by Type</label>
              <select value={filterType} onChange={(e) => setFilterType(e.target.value)}>
                <option value="all">All Activity</option>
                {Object.entries(TYPE_META).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v.icon} {v.label}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div className="field" style={{ marginBottom: 8 }}>
            <label>Search Note</label>
            <div className="pass-wrap">
              <input
                type="text"
                placeholder="Search..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                style={{ paddingRight: 34 }}
              />
              <Search size={15} style={{ position: 'absolute', right: 10, color: 'var(--muted)' }} />
            </div>
          </div>
        </div>
        {role === 'parent' && (
          <div className="filter-row" style={{ marginBottom: 0 }}>
            <button
              type="button"
              className={`filter-pill ${filterType === 'all' ? 'active' : ''}`}
              onClick={() => setFilterType('all')}
            >
              All Types
            </button>
            {(['chore_earned', 'bonus', 'gift', 'redemption', 'fine', 'transfer_in', 'iou_advance'] as LedgerEntryType[]).map((t) => (
              <button
                key={t}
                type="button"
                className={`filter-pill ${filterType === t ? 'active' : ''}`}
                onClick={() => setFilterType(t)}
              >
                {TYPE_META[t].icon} {TYPE_META[t].label}
              </button>
            ))}
          </div>
        )}
      </div>

      {entries.length === 0 ? (
        <div className="empty-state">No matching transactions yet.</div>
      ) : (
        entries.map((entry) => {
          const meta = TYPE_META[entry.type];
          const credit = isCreditType(entry.type);
          const kid = data.kids[entry.kidId];
          return (
            <div key={entry.id} className="list-row">
              <div className="row-main">
                <div className="row-icon">{meta.icon}</div>
                <div style={{ minWidth: 0 }}>
                  <div className="row-title">{entry.note}</div>
                  <div className="row-meta">
                    {role === 'parent' && kid ? `${kid.avatar} ${kid.name} · ` : ''}
                    {meta.label} · {formatRelativeTime(entry.createdAt)}
                    {role === 'parent' && entry.actorLabel ? ` · by ${entry.actorLabel}` : ''}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2" style={{ flexShrink: 0 }}>
                <span className={`tx-amount ${credit ? 'pos' : 'neg'}`}>
                  {formatSignedDb(credit ? entry.amountDb : -entry.amountDb)}
                </span>
                {role === 'parent' && (
                  <>
                    <button
                      type="button"
                      className="icon-btn"
                      aria-label="Edit entry"
                      onClick={() => openEdit(entry)}
                    >
                      <Pencil size={18} />
                    </button>
                    <button
                      type="button"
                      className="icon-btn"
                      aria-label="Delete entry"
                      onClick={() => handleDelete(entry.id)}
                    >
                      <Trash2 size={18} />
                    </button>
                  </>
                )}
              </div>
            </div>
          );
        })
      )}

      {editing && (
        <div className="modal-backdrop" onClick={() => setEditing(null)}>
          <div
            className="modal-card"
            role="dialog"
            aria-modal="true"
            aria-label="Edit ledger entry"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header">
              <h3 className="modal-title">Edit Ledger Entry</h3>
              <button
                type="button"
                className="icon-btn"
                aria-label="Close"
                onClick={() => setEditing(null)}
              >
                <X size={20} />
              </button>
            </div>
            <div className="modal-body">
              <div className="form-row-2">
                <div className="field">
                  <label>Type</label>
                  <select
                    value={editType}
                    onChange={(e) => setEditType(e.target.value as LedgerEntryType)}
                  >
                    {Object.entries(TYPE_META).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v.icon} {v.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label>Amount (DB)</label>
                  <input
                    type="number"
                    min={1}
                    step={1}
                    value={editAmt}
                    onChange={(e) => setEditAmt(e.target.value)}
                  />
                </div>
              </div>
              <div className="field">
                <label>Note</label>
                <input
                  type="text"
                  value={editNote}
                  onChange={(e) => setEditNote(e.target.value)}
                />
              </div>
            </div>
            <div className="modal-footer">
              <button type="button" className="btn" onClick={() => setEditing(null)}>
                Cancel
              </button>
              <button type="button" className="btn btn-primary" onClick={handleSaveEdit}>
                Save Changes
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
