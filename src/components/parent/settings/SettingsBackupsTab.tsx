import { useState } from 'react';
import { Download, Upload } from 'lucide-react';
import type { DiagnosticsInfo, RoomDataAdapter } from '../../../services/dataAdapter';
import type { CloudSnapshot } from '../../../types/dadbucks';
import { useToast } from '../../../context/ToastContext';

interface SettingsBackupsTabProps {
  roomId: string;
  snapshots: CloudSnapshot[];
  adapter: RoomDataAdapter;
  diag: DiagnosticsInfo;
}

export function SettingsBackupsTab({
  roomId,
  snapshots,
  adapter,
  diag
}: SettingsBackupsTabProps) {
  const { showToast } = useToast();
  const [backupJson, setBackupJson] = useState('');

  const handleExport = async () => {
    const json = await adapter.exportRoomJson();
    setBackupJson(json);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `dadbucks-backup-${roomId.toLowerCase()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Backup exported!');
  };

  const handleImport = async () => {
    if (!backupJson.trim()) {
      showToast('Paste backup JSON first.', 'error');
      return;
    }
    try {
      await adapter.importRoomJson(backupJson);
      showToast('Backup imported successfully!');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Invalid JSON', 'error');
    }
  };

  return (
    <>
      <div className="font-bold text-sm mb-2">Cloud Snapshots &amp; JSON Backup</div>
      <button
        type="button"
        className="btn btn-block mb-2"
        onClick={async () => {
          await adapter.saveCloudSnapshot(`Manual Backup (${new Date().toLocaleDateString()})`);
          showToast('Snapshot saved!');
        }}
      >
        📸 Save Snapshot Now
      </button>
      {snapshots.slice(0, 5).map((sn) => (
        <div key={sn.id} className="list-row">
          <div>
            <div className="row-title text-sm">{sn.label}</div>
            <div className="row-meta">
              {sn.summary} · {new Date(sn.createdAt).toLocaleString()}
            </div>
          </div>
          <button
            type="button"
            className="btn btn-sm"
            onClick={async () => {
              await adapter.restoreCloudSnapshot(sn.id);
              showToast('Snapshot restored!');
            }}
          >
            Restore
          </button>
        </div>
      ))}

      <div className="field mt-3">
        <label>JSON Export / Import</label>
        <textarea
          rows={3}
          placeholder="Paste Dadbucks JSON backup here to restore..."
          value={backupJson}
          onChange={(e) => setBackupJson(e.target.value)}
        />
      </div>
      <div className="form-row-2">
        <button type="button" className="btn btn-sm" onClick={handleExport}>
          <Download size={14} /> Export JSON
        </button>
        <button type="button" className="btn btn-sm" onClick={handleImport}>
          <Upload size={14} /> Import JSON
        </button>
      </div>

      <hr className="divider" />
      <div className="font-bold text-sm mb-2">Diagnostics</div>
      <div className="card-subtle text-xs">
        <div>
          Version:{' '}
          <strong>
            v{__APP_VERSION__} · {__APP_COMMIT__}
          </strong>
        </div>
        <div>
          Mode: <strong>{diag.mode}</strong>
        </div>
        <div>
          Online: <strong>{diag.online ? 'Yes' : 'No'}</strong>
        </div>
        <div>
          Auth: <strong>{diag.auth}</strong>
        </div>
        <div>
          App Check: <strong>{diag.appCheck}</strong>
        </div>
        <div>
          Queued offline writes: <strong>{diag.pendingQueueCount}</strong>
        </div>
        {diag.lastError && <div style={{ color: 'var(--danger)' }}>Error: {diag.lastError}</div>}
      </div>
    </>
  );
}
