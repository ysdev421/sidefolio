import { useState } from 'react';
import { Download } from 'lucide-react';
import { collection, getDocs, query, where } from 'firebase/firestore';
import { auth, db } from '@/lib/firebase';

// pokeso移行用: ログイン済みユーザーが自分の全データを生JSONでダウンロードする（読み取りのみ）
// Firestoreルールは所有者限定のため、userIdで絞り込む（既存アプリと同じ読み方）。
// jan_masterだけはuserIdを持たない共有マスターなので絞り込まない。
const USER_COLLECTIONS = [
  'products',
  'sale_batches',
  'sales',
  'gift_cards',
  'expenses',
  'point_site_redemptions',
  'keikoji_contracts',
  'product_masters',
  'product_templates',
  'kaitoriPriceHistory',
  'status_batch_logs',
  'user_jan_usage',
] as const;
const SHARED_COLLECTIONS = ['jan_master'] as const;

function serialize(value: unknown): unknown {
  if (value === null || value === undefined) return value;
  if (Array.isArray(value)) return value.map(serialize);
  if (typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    if (typeof obj.toDate === 'function') {
      return { __timestamp: (obj.toDate as () => Date)().toISOString() };
    }
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(obj)) out[k] = serialize(v);
    return out;
  }
  return value;
}

export function ExportAllDataButton() {
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');

  const handleExport = async () => {
    if (busy) return;
    const uid = auth.currentUser?.uid;
    if (!uid) {
      setStatus('失敗: ログインしていません');
      return;
    }
    setBusy(true);
    setStatus('取り出し中…');
    const out: Record<string, unknown> = {};
    const counts: string[] = [];
    const failures: string[] = [];
    const fetchCollection = async (name: string, ownOnly: boolean) => {
      try {
        const ref = ownOnly
          ? query(collection(db, name), where('userId', '==', uid))
          : collection(db, name);
        const snap = await getDocs(ref);
        out[name] = snap.docs.map((d: { id: string; data: () => Record<string, unknown> }) => ({
          _id: d.id,
          ...(serialize(d.data()) as Record<string, unknown>),
        }));
        counts.push(`${name}:${snap.size}`);
      } catch (e) {
        const reason = e instanceof Error ? e.message : String(e);
        out[name] = { error: reason };
        failures.push(`${name}(${reason})`);
      }
    };
    for (const name of USER_COLLECTIONS) await fetchCollection(name, true);
    for (const name of SHARED_COLLECTIONS) await fetchCollection(name, false);
    try {
      const blob = new Blob([JSON.stringify(out)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'sidefolio_firestore_export.json';
      a.click();
      URL.revokeObjectURL(a.href);
      setStatus(
        failures.length === 0
          ? `完了 ${counts.join(' ')}`
          : `完了(一部失敗) ${counts.join(' ')} 失敗:${failures.join(' ')}`
      );
    } catch (e) {
      setStatus(`失敗: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <span className="flex items-center gap-2">
      {status && <span className="hidden lg:block text-xs text-slate-500 max-w-[320px] truncate" title={status}>{status}</span>}
      <button
        onClick={handleExport}
        disabled={busy}
        className="glass-panel p-2.5 text-slate-700 hover:bg-white/95 transition disabled:opacity-50"
        title="全データをJSONでダウンロード（pokeso移行用）"
      >
        <Download className="w-5 h-5" />
      </button>
    </span>
  );
}
