import { useEffect, useState } from 'react';
import { Settings, X } from 'lucide-react';
import type { RoomDataAdapter } from '../../services/dataAdapter';
import type {
  ApprovedKidDevice,
  CloudSnapshot,
  KidAccessConfig,
  ParentAccessState,
  PendingDevice,
  RoomData
} from '../../types/dadbucks';
import { useEscapeKey } from '../../utils/useEscapeKey';
import { SettingsBackupsTab } from './settings/SettingsBackupsTab';
import { SettingsDevicesTab } from './settings/SettingsDevicesTab';
import { SettingsFamilyKioskTab } from './settings/SettingsFamilyKioskTab';
import { SettingsGeneralTab } from './settings/SettingsGeneralTab';

interface RoomSettingsModalProps {
  roomId: string;
  data: RoomData;
  snapshots: CloudSnapshot[];
  adapter: RoomDataAdapter;
  onClose: () => void;
  onLaunchKiosk?: () => void;
}

export function RoomSettingsModal({
  roomId,
  data,
  snapshots,
  adapter,
  onClose,
  onLaunchKiosk
}: RoomSettingsModalProps) {
  const [activeTab, setActiveTab] = useState<'general' | 'family' | 'devices' | 'backups'>(
    'general'
  );
  const [pendingDevices, setPendingDevices] = useState<PendingDevice[]>([]);
  const [approvedDevices, setApprovedDevices] = useState<ApprovedKidDevice[]>([]);
  const [kidAccess, setKidAccess] = useState<Record<string, KidAccessConfig>>({});
  const [parentAccess, setParentAccess] = useState<ParentAccessState>({
    ownerUid: null,
    currentUid: null,
    isOwner: false,
    pending: [],
    approved: []
  });

  useEscapeKey(onClose);

  useEffect(() => {
    if (!adapter.subscribeDevices) return;
    return adapter.subscribeDevices((pending, approved) => {
      setPendingDevices(pending);
      setApprovedDevices(approved);
    });
  }, [adapter]);

  useEffect(() => {
    if (!adapter.subscribeParents) return;
    return adapter.subscribeParents((state) => {
      setParentAccess(state);
    });
  }, [adapter]);

  useEffect(() => {
    if (!adapter.subscribeKidAccess) return;
    return adapter.subscribeKidAccess((nextAccess) => {
      setKidAccess(nextAccess);
    });
  }, [adapter]);

  const diag = adapter.getDiagnostics();

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-card"
        role="dialog"
        aria-modal="true"
        aria-label="Room settings and backup"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <h3 className="modal-title flex items-center gap-2">
            <Settings size={18} aria-hidden="true" /> Room Settings &amp; Backup
          </h3>
          <button type="button" className="icon-btn" aria-label="Close" onClick={onClose}>
            <X size={20} />
          </button>
        </div>

        <div className="modal-body">
          <div className="settings-tabs" role="tablist" aria-label="Settings sections">
            {(
              [
                ['general', 'General'],
                ['family', 'Family & Kiosk'],
                ['devices', 'Devices'],
                ['backups', 'Backups']
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={activeTab === id}
                className={`settings-tab ${activeTab === id ? 'active' : ''}`}
                onClick={() => setActiveTab(id)}
              >
                {label}
              </button>
            ))}
          </div>

          {activeTab === 'general' && (
            <SettingsGeneralTab settings={data.settings} adapter={adapter} />
          )}
          {activeTab === 'family' && (
            <SettingsFamilyKioskTab
              roomId={roomId}
              data={data}
              adapter={adapter}
              onLaunchKiosk={onLaunchKiosk}
            />
          )}
          {activeTab === 'devices' && (
            <SettingsDevicesTab
              roomId={roomId}
              data={data}
              adapter={adapter}
              diag={diag}
              parentAccess={parentAccess}
              pendingDevices={pendingDevices}
              approvedDevices={approvedDevices}
              kidAccess={kidAccess}
            />
          )}
          {activeTab === 'backups' && (
            <SettingsBackupsTab
              roomId={roomId}
              snapshots={snapshots}
              adapter={adapter}
              diag={diag}
            />
          )}
        </div>
      </div>
    </div>
  );
}
