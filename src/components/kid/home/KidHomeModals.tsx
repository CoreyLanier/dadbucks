import { Palette, X } from 'lucide-react';
import { STARTER_CUSTOM_GOALS } from '../../../data/starterTemplates';
import { priceNamedBigGoal } from '../../../engine/economy';
import { formatDb } from '../../../engine/normalize';
import type { getKidCosmeticUnlocks } from '../../../engine/rituals';
import type {
  AvatarFrameId,
  BanknoteThemeId,
  KidProfile,
  RedemptionRequest,
  RoomData
} from '../../../types/dadbucks';

interface KidHomeModalsProps {
  data: RoomData;
  kid: KidProfile;
  siblings: string[];

  goalModal: boolean;
  hasActiveGoal: boolean;
  customTitle: string;
  customIcon: string;
  customTarget: string;
  customUsd: string;
  onChangeCustomTitle: (val: string) => void;
  onChangeCustomIcon: (val: string) => void;
  onChangeCustomTarget: (val: string) => void;
  onChangeCustomUsd: (val: string) => void;
  onCloseGoalModal: () => void;
  onSaveCustomGoal: () => void;
  onClearGoal: () => void;

  reqModal: 'transfer' | 'iou' | null;
  reqToKid: string;
  reqAmt: string;
  reqNote: string;
  maxIouDb: number;
  currentAndPendingIouDb: number;
  remainingIouHeadroom: number;
  onChangeReqToKid: (val: string) => void;
  onChangeReqAmt: (val: string) => void;
  onChangeReqNote: (val: string) => void;
  onCloseReqModal: () => void;
  onSubmitKidRequest: () => void;

  activeTicket: RedemptionRequest | null;
  onCloseActiveTicket: () => void;

  wardrobeOpen: boolean;
  cosmetics: ReturnType<typeof getKidCosmeticUnlocks>;
  activeFoil: BanknoteThemeId;
  activeFrame: AvatarFrameId;
  onCloseWardrobe: () => void;
  onEquipCosmetic: (patch: {
    banknoteTheme?: BanknoteThemeId;
    avatarFrame?: AvatarFrameId;
  }) => void;
}

export function KidHomeModals({
  data,
  kid,
  siblings,
  goalModal,
  hasActiveGoal,
  customTitle,
  customIcon,
  customTarget,
  customUsd,
  onChangeCustomTitle,
  onChangeCustomIcon,
  onChangeCustomTarget,
  onChangeCustomUsd,
  onCloseGoalModal,
  onSaveCustomGoal,
  onClearGoal,
  reqModal,
  reqToKid,
  reqAmt,
  reqNote,
  maxIouDb,
  currentAndPendingIouDb,
  remainingIouHeadroom,
  onChangeReqToKid,
  onChangeReqAmt,
  onChangeReqNote,
  onCloseReqModal,
  onSubmitKidRequest,
  activeTicket,
  onCloseActiveTicket,
  wardrobeOpen,
  cosmetics,
  activeFoil,
  activeFrame,
  onCloseWardrobe,
  onEquipCosmetic
}: KidHomeModalsProps) {
  const parsedUsd = parseFloat(customUsd);
  const goalPricing =
    Number.isFinite(parsedUsd) && parsedUsd > 0 ? priceNamedBigGoal(parsedUsd) : null;

  return (
    <>
      {goalModal && (
        <div className="modal-backdrop" onClick={onCloseGoalModal}>
          <div
            className="modal-card"
            role="dialog"
            aria-modal="true"
            aria-label="Custom savings goal"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header">
              <h3 className="modal-title">🎯 Custom Savings Goal</h3>
              <button
                type="button"
                className="icon-btn"
                aria-label="Close"
                onClick={onCloseGoalModal}
              >
                <X size={20} />
              </button>
            </div>
            <div className="modal-body">
              <div className="field">
                <label>Quick Ideas</label>
                <div className="flex flex-wrap gap-2">
                  {STARTER_CUSTOM_GOALS.map((sg) => (
                    <button
                      key={sg.title}
                      type="button"
                      className="filter-pill"
                      onClick={() => {
                        onChangeCustomTitle(sg.title);
                        onChangeCustomIcon(sg.icon);
                        onChangeCustomTarget(String(sg.targetDb));
                        const matchUsd = /\$([0-9]+)/.exec(sg.title);
                        onChangeCustomUsd(matchUsd ? matchUsd[1] : '');
                      }}
                    >
                      {sg.icon} {sg.title}
                    </button>
                  ))}
                </div>
              </div>

              <div className="goal-pricer-box">
                <div className="font-bold text-xs mb-1">Guided Named Big Goal Pricer</div>
                <div className="text-xs text-muted mb-2">
                  Better rates than raw cash (20 DB/$1): <strong>$20–$49 = 12 DB/$1</strong> ·{' '}
                  <strong>$50+ = 10 DB/$1</strong>
                </div>
                <div className="field" style={{ marginBottom: 0 }}>
                  <label>Store Price in USD (optional — auto-calculates DB)</label>
                  <input
                    type="number"
                    min={1}
                    step={1}
                    placeholder="e.g. 50"
                    value={customUsd}
                    onChange={(e) => {
                      const val = e.target.value;
                      onChangeCustomUsd(val);
                      const num = parseFloat(val);
                      if (Number.isFinite(num) && num > 0) {
                        onChangeCustomTarget(String(priceNamedBigGoal(num).targetDb));
                      }
                    }}
                  />
                </div>
                {goalPricing && (
                  <>
                    <div className="goal-pricer-summary">
                      <span className="pill pill-gold db-mono">
                        {goalPricing.rateDbPerUsd} DB/$1 → {formatDb(goalPricing.targetDb)}
                      </span>
                      <span className="text-xs text-muted">
                        ~{goalPricing.estimatedWeeks} wks at 60 DB/wk
                        {goalPricing.savingsVsCashDb > 0
                          ? ` · Saves ${goalPricing.savingsVsCashDb} DB vs. raw cash!`
                          : ''}
                      </span>
                    </div>
                    {goalPricing.warning && (
                      <div className="text-xs mt-2" style={{ color: 'var(--gold)' }}>
                        ⚠️ {goalPricing.warning}
                      </div>
                    )}
                  </>
                )}
              </div>

              <div className="form-row-2">
                <div className="field">
                  <label>Goal Name</label>
                  <input
                    type="text"
                    placeholder="e.g. Lego Set"
                    value={customTitle}
                    onChange={(e) => onChangeCustomTitle(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label>Target (DB)</label>
                  <input
                    type="number"
                    min={1}
                    step={1}
                    value={customTarget}
                    onChange={(e) => onChangeCustomTarget(e.target.value)}
                  />
                </div>
              </div>
              <div className="field">
                <label>Emoji Icon</label>
                <input
                  type="text"
                  maxLength={4}
                  value={customIcon}
                  onChange={(e) => onChangeCustomIcon(e.target.value)}
                />
              </div>
            </div>
            <div className="modal-footer">
              {hasActiveGoal && (
                <button type="button" className="btn btn-danger" onClick={onClearGoal}>
                  Clear Goal
                </button>
              )}
              <button type="button" className="btn btn-primary" onClick={onSaveCustomGoal}>
                Save Goal
              </button>
            </div>
          </div>
        </div>
      )}

      {reqModal && (
        <div className="modal-backdrop" onClick={onCloseReqModal}>
          <div
            className="modal-card"
            role="dialog"
            aria-modal="true"
            aria-label={
              reqModal === 'transfer' ? 'Send Dadbucks to sibling' : 'Ask parent for an IOU'
            }
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header">
              <h3 className="modal-title">
                {reqModal === 'transfer' ? '💸 Send DB to Sibling' : '🤝 Ask Parent for an IOU'}
              </h3>
              <button
                type="button"
                className="icon-btn"
                aria-label="Close"
                onClick={onCloseReqModal}
              >
                <X size={20} />
              </button>
            </div>
            <div className="modal-body">
              {reqModal === 'iou' && (
                <div className="hint-box mb-2 text-xs">
                  IOU Limit: <strong>{formatDb(maxIouDb)}</strong> · Current + pending:{' '}
                  <strong>{formatDb(currentAndPendingIouDb)}</strong> · Available to borrow:{' '}
                  <strong>{formatDb(remainingIouHeadroom)}</strong>
                </div>
              )}
              {reqModal === 'transfer' && (
                <div className="field">
                  <label>Send To</label>
                  <select value={reqToKid} onChange={(e) => onChangeReqToKid(e.target.value)}>
                    {siblings.map((id) => (
                      <option key={id} value={id}>
                        {data.kids[id]?.avatar} {data.kids[id]?.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div className="field">
                <label>Amount (DB)</label>
                <input
                  type="number"
                  min={1}
                  step={1}
                  value={reqAmt}
                  onChange={(e) => onChangeReqAmt(e.target.value)}
                />
              </div>
              <div className="field">
                <label>Note</label>
                <input
                  type="text"
                  placeholder={reqModal === 'transfer' ? 'Why are you sharing?' : 'What is it for?'}
                  value={reqNote}
                  onChange={(e) => onChangeReqNote(e.target.value)}
                />
              </div>
            </div>
            <div className="modal-footer">
              <button type="button" className="btn" onClick={onCloseReqModal}>
                Cancel
              </button>
              <button type="button" className="btn btn-primary" onClick={onSubmitKidRequest}>
                Send Request
              </button>
            </div>
          </div>
        </div>
      )}

      {activeTicket && (
        <div className="modal-backdrop" onClick={onCloseActiveTicket}>
          <div
            className="modal-card"
            role="dialog"
            aria-modal="true"
            aria-label={`Active ticket ${activeTicket.rewardTitle}`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header">
              <h3 className="modal-title">🎟️ Active Reward Ticket</h3>
              <button
                type="button"
                className="icon-btn"
                aria-label="Close"
                onClick={onCloseActiveTicket}
              >
                <X size={20} />
              </button>
            </div>
            <div className="modal-body" style={{ textAlign: 'center' }}>
              <div className="banknote-card" style={{ textAlign: 'center', marginBottom: 12 }}>
                <div style={{ fontSize: '3rem' }}>{activeTicket.rewardIcon}</div>
                <div className="font-bold" style={{ fontSize: '1.35rem', marginTop: 6 }}>
                  {activeTicket.rewardTitle}
                </div>
                <div className="banknote-label mt-2">
                  Approved for {kid.name} · {formatDb(activeTicket.costDb)} paid
                </div>
              </div>
              <p className="text-sm text-muted">
                Show this golden pass to a parent when you&apos;re ready to redeem it!
              </p>
            </div>
            <div className="modal-footer">
              <button
                type="button"
                className="btn btn-primary btn-block"
                onClick={onCloseActiveTicket}
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {wardrobeOpen && (
        <div className="modal-backdrop" onClick={onCloseWardrobe}>
          <div
            className="modal-card"
            role="dialog"
            aria-modal="true"
            aria-label="Mint Wardrobe: Banknote Themes and Avatar Frames"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header">
              <h3 className="modal-title flex items-center gap-2">
                <Palette size={18} aria-hidden="true" /> Mint Wardrobe
              </h3>
              <button
                type="button"
                className="icon-btn"
                aria-label="Close"
                onClick={onCloseWardrobe}
              >
                <X size={20} />
              </button>
            </div>
            <div className="modal-body">
              <div className="font-bold text-sm mb-2">Banknote Foil Themes</div>
              <div className="wardrobe-grid mb-3">
                {cosmetics.themes.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    disabled={!t.unlocked}
                    aria-pressed={activeFoil === t.id}
                    className={`wardrobe-tile ${activeFoil === t.id ? 'active' : ''} ${
                      !t.unlocked ? 'locked' : ''
                    }`}
                    onClick={() => onEquipCosmetic({ banknoteTheme: t.id })}
                  >
                    <div className={`wardrobe-swatch foil-${t.id}`} />
                    <div className="font-bold text-xs">
                      {t.icon} {t.name}
                    </div>
                    <div className="text-xs text-muted">
                      {t.unlocked
                        ? activeFoil === t.id
                          ? 'Equipped ✓'
                          : 'Unlocked'
                        : `🔒 ${t.unlockHint}`}
                    </div>
                  </button>
                ))}
              </div>

              <div className="font-bold text-sm mb-2">Avatar Frames</div>
              <div className="wardrobe-grid">
                {cosmetics.frames.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    disabled={!f.unlocked}
                    aria-pressed={activeFrame === f.id}
                    className={`wardrobe-tile ${activeFrame === f.id ? 'active' : ''} ${
                      !f.unlocked ? 'locked' : ''
                    }`}
                    onClick={() => onEquipCosmetic({ avatarFrame: f.id })}
                  >
                    <div
                      className={`row-icon avatar-frame-${f.id}`}
                      style={{ width: 34, height: 34 }}
                    >
                      {kid.avatar}
                    </div>
                    <div className="font-bold text-xs">
                      {f.icon} {f.name}
                    </div>
                    <div className="text-xs text-muted">
                      {f.unlocked
                        ? activeFrame === f.id
                          ? 'Equipped ✓'
                          : 'Unlocked'
                        : `🔒 ${f.unlockHint}`}
                    </div>
                  </button>
                ))}
              </div>
            </div>
            <div className="modal-footer">
              <button
                type="button"
                className="btn btn-primary btn-block"
                onClick={onCloseWardrobe}
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
