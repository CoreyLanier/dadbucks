import { useState } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import { useEscapeKey } from '../../utils/useEscapeKey';
import { CHORE_ICON_PRESETS, dayNameShort } from '../../data/starterTemplates';
import type {
  Chore,
  ChoreAssignmentType,
  ChoreScheduleType,
  DeadlineMode,
  RoomData,
  RoutineSlot
} from '../../types/dadbucks';

interface ChoreEditorModalProps {
  data: RoomData;
  initial?: (Omit<Chore, 'id' | 'createdAt'> & { id?: string; createdAt?: number }) | null;
  onSave: (chore: Omit<Chore, 'id' | 'createdAt'> & { id?: string; createdAt?: number }) => Promise<void>;
  onClose: () => void;
}

export function ChoreEditorModal({ data, initial, onSave, onClose }: ChoreEditorModalProps) {
  const [title, setTitle] = useState(initial?.title ?? '');
  const [description, setDescription] = useState(initial?.description ?? '');
  const [checklist, setChecklist] = useState<string[]>(initial?.checklist ?? []);
  const [newStep, setNewStep] = useState('');
  const [routineSlot, setRoutineSlot] = useState<RoutineSlot | ''>(initial?.routineSlot ?? '');
  const [icon, setIcon] = useState(initial?.icon ?? '🧹');
  const [valueDb, setValueDb] = useState(String(initial?.valueDb ?? 3));
  const [assignmentType, setAssignmentType] = useState<ChoreAssignmentType>(
    initial?.assignmentType ?? 'everyone'
  );
  const [assignedKidIds, setAssignedKidIds] = useState<string[]>(
    initial?.assignedKidIds ?? (data.kidOrder[0] ? [data.kidOrder[0]] : [])
  );
  const [scheduleType, setScheduleType] = useState<ChoreScheduleType>(
    initial?.scheduleType ?? 'daily'
  );
  const [daysOfWeek, setDaysOfWeek] = useState<number[]>(
    initial?.daysOfWeek ?? [1, 2, 3, 4, 5]
  );
  const [deadlineMode, setDeadlineMode] = useState<DeadlineMode>(
    initial?.deadlineMode ?? 'none'
  );
  const [dueDate, setDueDate] = useState(initial?.dueDate ?? '');
  const [dueTime, setDueTime] = useState(initial?.dueTime ?? '18:00');
  const [onTimeBonusDb, setOnTimeBonusDb] = useState(String(initial?.onTimeBonusDb ?? 0));
  const [latePenaltyDb, setLatePenaltyDb] = useState(String(initial?.latePenaltyDb ?? 0));
  const [autoApprove, setAutoApprove] = useState(Boolean(initial?.autoApprove));
  const [requirePhotoProof, setRequirePhotoProof] = useState(Boolean(initial?.requirePhotoProof));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEscapeKey(onClose);

  const toggleKid = (id: string) => {
    setAssignedKidIds((prev) =>
      prev.includes(id) ? prev.filter((k) => k !== id) : [...prev, id]
    );
  };

  const toggleDay = (d: number) => {
    setDaysOfWeek((prev) =>
      prev.includes(d) ? prev.filter((x) => x !== d) : [...prev, d].sort()
    );
  };

  const addChecklistStep = () => {
    const clean = newStep.trim().slice(0, 120);
    if (!clean || checklist.length >= 12) return;
    setChecklist((prev) => [...prev, clean]);
    setNewStep('');
  };

  const removeChecklistStep = (idx: number) => {
    setChecklist((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSubmit = async () => {
    setError(null);
    if (!title.trim()) {
      setError('Enter a chore title.');
      return;
    }
    if (assignmentType === 'specific' && assignedKidIds.length === 0) {
      setError('Select at least one child for this chore.');
      return;
    }
    if (scheduleType === 'custom_days' && daysOfWeek.length === 0) {
      setError('Select at least one day of the week.');
      return;
    }
    if (deadlineMode !== 'none' && scheduleType === 'once' && !dueDate) {
      setError('Choose a due date for this one-time deadline chore.');
      return;
    }
    const parsedVal = parseInt(valueDb, 10);
    const cleanValueDb = Number.isFinite(parsedVal) ? Math.max(0, parsedVal) : 0;
    setBusy(true);
    try {
      await onSave({
        id: initial?.id,
        createdAt: initial?.createdAt,
        title: title.trim(),
        description: description.trim() || undefined,
        checklist: checklist.length > 0 ? checklist : undefined,
        routineSlot: routineSlot || undefined,
        icon,
        valueDb: cleanValueDb,
        assignmentType,
        assignedKidIds: assignmentType === 'specific' ? assignedKidIds : [],
        scheduleType,
        daysOfWeek: scheduleType === 'custom_days' ? daysOfWeek : undefined,
        deadlineMode,
        dueDate: deadlineMode !== 'none' && scheduleType === 'once' ? dueDate : undefined,
        dueTime: deadlineMode !== 'none' ? dueTime : undefined,
        onTimeBonusDb:
          deadlineMode !== 'none' ? Math.max(0, parseInt(onTimeBonusDb, 10) || 0) : 0,
        latePenaltyDb:
          deadlineMode === 'soft' ? Math.max(0, parseInt(latePenaltyDb, 10) || 0) : 0,
        autoApprove,
        requirePhotoProof,
        archived: initial?.archived ?? false
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save chore');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-card"
        role="dialog"
        aria-modal="true"
        aria-label={initial?.id ? 'Edit chore' : 'New chore'}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <h3 className="modal-title">{initial?.id ? 'Edit Chore' : 'New Chore'}</h3>
          <button type="button" className="icon-btn" aria-label="Close" onClick={onClose}>
            <X size={20} />
          </button>
        </div>
        <div className="modal-body">
          <div className="field">
            <label>Icon</label>
            <div className="picker-row">
              {CHORE_ICON_PRESETS.map((ic) => (
                <button
                  key={ic}
                  type="button"
                  className={`emoji-chip ${icon === ic ? 'active' : ''}`}
                  onClick={() => setIcon(ic)}
                >
                  {ic}
                </button>
              ))}
            </div>
          </div>

          <div className="form-row-2">
            <div className="field">
              <label>Chore Title</label>
              <input
                type="text"
                placeholder="e.g. Empty Dishwasher"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </div>
            <div className="field">
              <label>Value (Dadbucks)</label>
              <input
                type="number"
                min={0}
                step={1}
                value={valueDb}
                onChange={(e) => setValueDb(e.target.value)}
              />
              {(parseInt(valueDb, 10) === 0 || valueDb.trim() === '0') && (
                <div className="text-xs text-muted mt-1">
                  0 DB = Graduated Family Habit (tracks daily completion &amp; streaks without minting DB).
                </div>
              )}
            </div>
          </div>

          <div className="field">
            <label>Details / Instructions (optional)</label>
            <input
              type="text"
              placeholder="e.g. Wipe counter too when finished"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>

          <div className="field">
            <label>Sub-Task Checklist (optional — kids check off each step)</label>
            {checklist.length > 0 && (
              <div className="checklist-editor-list mb-2">
                {checklist.map((step, idx) => (
                  <div key={`${idx}-${step}`} className="checklist-editor-row">
                    <span className="text-xs text-muted db-mono">{idx + 1}.</span>
                    <span style={{ flex: 1 }} className="text-sm">
                      {step}
                    </span>
                    <button
                      type="button"
                      className="icon-btn"
                      aria-label={`Remove step ${step}`}
                      onClick={() => removeChecklistStep(idx)}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))}
              </div>
            )}
            <div className="flex gap-2">
              <input
                type="text"
                placeholder="e.g. Make bed, Brush teeth..."
                maxLength={120}
                value={newStep}
                onChange={(e) => setNewStep(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addChecklistStep();
                  }
                }}
              />
              <button
                type="button"
                className="btn btn-sm"
                onClick={addChecklistStep}
                disabled={!newStep.trim() || checklist.length >= 12}
              >
                <Plus size={14} /> Add
              </button>
            </div>
          </div>

          <div className="form-row-2">
            <div className="field">
              <label>Assignment</label>
              <select
                value={assignmentType}
                onChange={(e) => setAssignmentType(e.target.value as ChoreAssignmentType)}
              >
                <option value="everyone">Everyone gets a copy</option>
                <option value="bounty">🏴‍☠️ Up for Grabs Bounty</option>
                <option value="specific">Specific Kid(s)</option>
              </select>
            </div>
            <div className="field">
              <label>Schedule</label>
              <select
                value={scheduleType}
                onChange={(e) => setScheduleType(e.target.value as ChoreScheduleType)}
              >
                <option value="daily">Daily</option>
                <option value="weekly">Weekly</option>
                <option value="custom_days">Custom Days</option>
                <option value="once">One-Time</option>
              </select>
            </div>
          </div>

          {assignmentType === 'specific' && (
            <div className="field">
              <label>Assign To</label>
              <div className="flex flex-wrap gap-2">
                {data.kidOrder.map((id) => {
                  const k = data.kids[id];
                  if (!k) return null;
                  const active = assignedKidIds.includes(id);
                  return (
                    <button
                      key={id}
                      type="button"
                      className={`filter-pill ${active ? 'active' : ''}`}
                      onClick={() => toggleKid(id)}
                    >
                      {k.avatar} {k.name}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {scheduleType === 'custom_days' && (
            <div className="field">
              <label>Active Days</label>
              <div className="flex flex-wrap gap-2">
                {[0, 1, 2, 3, 4, 5, 6].map((d) => (
                  <button
                    key={d}
                    type="button"
                    className={`day-chip ${daysOfWeek.includes(d) ? 'active' : ''}`}
                    onClick={() => toggleDay(d)}
                  >
                    {dayNameShort(d)}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="form-row-2">
            <div className="field">
              <label>Deadline Mode</label>
              <select
                value={deadlineMode}
                onChange={(e) => setDeadlineMode(e.target.value as DeadlineMode)}
              >
                <option value="none">No deadline</option>
                <option value="soft">Soft (flags Overdue, still completable)</option>
                <option value="hard">Hard (auto-expires when missed)</option>
              </select>
            </div>
            <div className="field">
              <label>Routine Runner Slot</label>
              <select
                value={routineSlot}
                onChange={(e) => setRoutineSlot(e.target.value as RoutineSlot | '')}
              >
                <option value="">None (regular chore)</option>
                <option value="morning">🚀 Morning Launch</option>
                <option value="after_school">📚 After-School</option>
                <option value="bedtime">🌙 Bedtime Reset</option>
              </select>
            </div>
          </div>

          {deadlineMode !== 'none' && (
            <>
              <div className="form-row-2">
                {scheduleType === 'once' && (
                  <div className="field">
                    <label>Due Date</label>
                    <input
                      type="date"
                      value={dueDate}
                      onChange={(e) => setDueDate(e.target.value)}
                    />
                  </div>
                )}
                <div className="field">
                  <label>Due Time</label>
                  <input
                    type="time"
                    value={dueTime}
                    onChange={(e) => setDueTime(e.target.value)}
                  />
                </div>
              </div>
              <div className="form-row-2">
                <div className="field">
                  <label>On-Time Bonus (+DB)</label>
                  <input
                    type="number"
                    min={0}
                    step={1}
                    value={onTimeBonusDb}
                    onChange={(e) => setOnTimeBonusDb(e.target.value)}
                  />
                </div>
                {deadlineMode === 'soft' && (
                  <div className="field">
                    <label>Late Reduction (−DB)</label>
                    <input
                      type="number"
                      min={0}
                      step={1}
                      value={latePenaltyDb}
                      onChange={(e) => setLatePenaltyDb(e.target.value)}
                    />
                  </div>
                )}
              </div>
            </>
          )}

          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={autoApprove}
              onChange={(e) => setAutoApprove(e.target.checked)}
            />
            <span>
              <strong>Auto-Approve</strong> (kids earn DB immediately when they tap “I Did It!”)
            </span>
          </label>
          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={requirePhotoProof}
              onChange={(e) => setRequirePhotoProof(e.target.checked)}
            />
            <span>
              <strong>📸 Encourage Photo Proof</strong> (auto-deletes after 14 days to keep storage tiny)
            </span>
          </label>

          {error && <div className="err-box">{error}</div>}
        </div>
        <div className="modal-footer">
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn btn-primary" onClick={handleSubmit} disabled={busy}>
            {busy ? 'Saving...' : 'Save Chore'}
          </button>
        </div>
      </div>
    </div>
  );
}
