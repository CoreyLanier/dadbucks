import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Copy, Share2 } from 'lucide-react';
import { useToast } from '../../context/ToastContext';

interface QrCodeBoxProps {
  url: string;
  label: string;
  hint?: string;
}

export function QrCodeBox({ url, label, hint }: QrCodeBoxProps) {
  const { showToast } = useToast();
  const [dataUrl, setDataUrl] = useState<string>('');

  useEffect(() => {
    let active = true;
    void QRCode.toDataURL(url, {
      width: 148,
      margin: 1,
      color: { dark: '#065f46', light: '#ffffff' }
    })
      .then((res) => {
        if (active) setDataUrl(res);
      })
      .catch(() => {
        if (active) setDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [url]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      showToast(`${label} link copied!`);
    } catch {
      showToast(url);
    }
  };

  const handleShare = async () => {
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({ title: `Dadbucks — ${label}`, url });
      } catch {
        // user cancelled share sheet
      }
      return;
    }
    await handleCopy();
  };

  return (
    <div className="qr-box">
      {dataUrl ? (
        <img src={dataUrl} alt={`${label} QR code`} className="qr-image" width={120} height={120} />
      ) : (
        <div className="qr-placeholder">QR</div>
      )}
      <div className="qr-meta">
        <div className="font-bold text-xs">{label}</div>
        {hint && <div className="text-xs text-muted">{hint}</div>}
        <div className="flex gap-2 flex-wrap mt-2">
          <button type="button" className="btn btn-sm" onClick={handleCopy}>
            <Copy size={13} aria-hidden="true" /> Copy
          </button>
          {typeof navigator !== 'undefined' && 'share' in navigator && (
            <button type="button" className="btn btn-sm" onClick={handleShare}>
              <Share2 size={13} aria-hidden="true" /> Share
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
