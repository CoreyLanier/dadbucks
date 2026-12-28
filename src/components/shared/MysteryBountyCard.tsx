import { useState } from 'react';
import { Mail, MailOpen, Shuffle, Sparkles, Trash2, X } from 'lucide-react';
import { MYSTERY_BOUNTY_DECK } from '../../engine/rituals';
import { formatDb } from '../../engine/normalize';
import type { RoomDataAdapter } from '../../services/dataAdapter';
import type { RoomData } from '../../types/dadbucks';
import { useToast } from '../../context/ToastContext';
import { fireConfetti } from '../../utils/celebrate';
import { useEscapeKey } from '../../utils/useEscapeKey';

interface MysteryBountyCardProps {
  data: RoomData;
  role: 'parent' | 'kid';
  kidId?: string;
  adapter: RoomDataAdapter;
}

export function MysteryBountyCard({ data, role, kidId, adapter }: MysteryBountyCardProps) {
  const { showToast } = useToast();
  const [modalOpen, setModalOpen] = useState(false);
  const [draftTitle, setDraftTitle] = useState(MYSTERY_BOUNTY_DECK[0].title);
  const [draftDesc, setDraftDesc] = useState(MYSTERY_BOUNTY_DECK[0].description);
  const [draftIcon, setDraftIcon] = useState(MYSTERY_BOUNTY_DECK[0].icon);
  const [draftValue, setDraftValue] = useState(String(MYSTERY_BOUNTY_DECK[0].valueDb));
  const [busy, setBusy] = useState(false);

  useEscapeKey(() => {
    if (modalOpen) setModalOpen(false);
  });

  const mystery = data.mysteryBounty;

  const drawRandomCard = () => {
    const idx = Math.floor(Math.random() * MYSTERY_BOUNTY_DECK.length);
    const card = MYSTERY_BOUNTY_DECK[idx];
    setDraftTitle(card.title);
    setDraftDesc(card.description);
    setDraftIcon(card.icon);
    setDraftValue(String(card.valueDb));
  };

  const handleDropEnvelope = async () => {
    if (!draftTitle.trim()) {
      showToast('Enter a mystery bounty title.', 'error');
      return;
    }
    setBusy(true);
    try {
      await adapter.setMysteryBounty({
        title: draftTitle.trim(),
        description: draftDesc.trim(),
        icon: draftIcon.trim() || '✉️',
        valueDb: Math.max(1, Math.min(30, parseInt(draftValue, 10) || 5))
      });
      fireConfetti();
      showToast('Golden Envelope dropped for the kids!');
      setModalOpen(false);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not drop Golden Envelope', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleClear = async () => {
    try {
      await adapter.setMysteryBounty(null);
      showToast('Mystery Bounty cleared.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not clear envelope', 'error');
    }
  };

  const handleReveal = async () => {
    if (!kidId) return;
    setBusy(true);
    try {
      const revealed = await adapter.revealMysteryBounty(kidId);
      fireConfetti();
      showToast(`Revealed: ${revealed.icon} ${revealed.title} (+${revealed.valueDb} DB)!`, 'gold');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not open envelope', 'error');
    } finally {
      setBusy(false);
    }
  };

  if (!mystery) {
    if (role !== 'parent') return null;
    return (
      <>
        <div className="golden-envelope-card flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2">
            <span className="section-icon gold" aria-hidden="true">
              <Mail size={16} />
            </span>
            <div>
              <div className="font-bold text-sm">Weekend Mystery Bounty (Golden Envelope)</div>
              <div className="text-xs text-muted">
                Drop a surprise sealed bounty for kids to open and race to claim!
              </div>
            </div>
          </div>
          <button
            type="button"
            className="btn btn-sm btn-gold"
            onClick={() => {
              drawRandomCard();
              setModalOpen(true);
            }}
          >
            <Sparkles size={14} aria-hidden="true" /> Drop Golden Envelope
          </button>
        </div>

        {modalOpen && (
          <div className="modal-backdrop" onClick={() => setModalOpen(false)}>
            <div
              className="modal-card"
              role="dialog"
              aria-modal="true"
              aria-label="Drop Golden Envelope mystery bounty"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="modal-header">
                <h3 className="modal-title">✉️ Drop Golden Envelope</h3>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label="Close"
                  onClick={() => setModalOpen(false)}
                >
                  <X size={20} />
                </button>
              </div>
              <div className="modal-body">
                <div className="flex items-center justify-between gap-2 mb-3">
                  <span className="text-xs text-muted">
                    Kids see a sealed envelope until someone taps to open it!
                  </span>
                  <button type="button" className="btn btn-sm" onClick={drawRandomCard}>
                    <Shuffle size={13} aria-hidden="true" /> Shuffle Idea
                  </button>
                </div>
                <div className="form-row-2">
                  <div className="field">
                    <label>Surprise Mission Title</label>
                    <input value={draftTitle} onChange={(e) => setDraftTitle(e.target.value)} maxLength={80} />
                  </div>
                  <div className="field">
                    <label>Reward (DB)</label>
                    <input
                      type="number"
                      min={1}
                      max={30}
                      step={1}
                      value={draftValue}
                      onChange={(e) => setDraftValue(e.target.value)}
                    />
                  </div>
                </div>
                <div className="form-row-2">
                  <div className="field">
                    <label>Icon</label>
                    <input value={draftIcon} onChange={(e) => setDraftIcon(e.target.value)} maxLength={4} />
                  </div>
                  <div className="field">
                    <label>Details</label>
                    <input value={draftDesc} onChange={(e) => setDraftDesc(e.target.value)} maxLength={180} />
                  </div>
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn" onClick={() => setModalOpen(false)}>
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={busy}
                  onClick={handleDropEnvelope}
                >
                  {busy ? 'Sealing...' : 'Seal & Drop Envelope'}
                </button>
              </div>
            </div>
          </div>
        )}
      </>
    );
  }

  const isRevealed = Boolean(mystery.revealedAt);
  const revealerName = mystery.revealedByKidId
    ? data.kids[mystery.revealedByKidId]?.name ?? 'A sibling'
    : null;

  return (
    <div className={`golden-envelope-card ${isRevealed ? 'revealed' : ''}`}>
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="row-main items-center" style={{ flex: 1, minWidth: 200 }}>
          <div className="row-icon">{isRevealed ? mystery.icon : '✉️'}</div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="pill pill-gold">
                {isRevealed ? 'Golden Envelope Opened!' : 'Golden Envelope Mystery'}
              </span>
              {isRevealed && (
                <span className="pill pill-emerald db-mono">+{formatDb(mystery.valueDb)}</span>
              )}
            </div>
            {isRevealed ? (
              <>
                <div className="font-bold mt-1">{mystery.title}</div>
                <div className="text-xs text-muted">
                  {mystery.description || 'Check Up for Grabs Bounties to claim it!'}
                  {revealerName ? ` · Opened by ${revealerName}` : ''}
                </div>
              </>
            ) : (
              <>
                <div className="font-bold mt-1">
                  {role === 'parent'
                    ? `Sealed: ${mystery.title} (+${mystery.valueDb} DB)`
                    : 'Tap to Open Weekend Mystery Bounty!'}
                </div>
                <div className="text-xs text-muted">
                  {role === 'parent'
                    ? 'Waiting for a kid to tear open the Golden Envelope.'
                    : 'A surprise Up-for-Grabs bonus mission is inside!'}
                </div>
              </>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2">
          {role === 'kid' && !isRevealed && (
            <button
              type="button"
              className="btn btn-gold btn-sm"
              disabled={busy}
              onClick={handleReveal}
            >
              <MailOpen size={14} aria-hidden="true" /> {busy ? 'Opening...' : 'Open Envelope'}
            </button>
          )}
          {role === 'parent' && (
            <button
              type="button"
              className="icon-btn"
              title="Clear Mystery Bounty"
              aria-label="Clear mystery bounty"
              onClick={handleClear}
            >
              <Trash2 size={16} />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
