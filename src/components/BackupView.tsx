import { useCallback, useEffect, useState } from 'react';
import type { ChangeEvent } from 'react';
import type { User } from 'firebase/auth';
import {
  Cloud,
  Download,
  ExternalLink,
  FileJson,
  HardDrive,
  LogIn,
  LogOut,
  RefreshCw,
  RotateCcw,
  Save,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  deleteDeviceSnapshot,
  getDeviceSnapshot,
  listDeviceSnapshots,
  saveDeviceSnapshot,
} from '../db/deviceBackup';
import type { DeviceSnapshotMeta } from '../db/deviceBackup';
import { storage } from '../db/storage';
import { getPendingRecords } from '../db/syncMeta';
import { getStandaloneSignInUrl, isEmbeddedFrame } from '../firebase';
import type { ExportData } from '../types/squash';

interface Props {
  user: User | null;
  authReady: boolean;
  lastSyncedAt: string | null;
  showBrowserSignInLink: boolean;
  onSignIn: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onSyncLocalPending: () => Promise<number>;
  onApplyBackupData: (data: ExportData, mode: 'merge' | 'replace') => Promise<number>;
}

interface PendingImport {
  sourceLabel: string;
  data: ExportData;
}

function formatDateTimeKo(iso: string): string {
  try {
    return new Date(iso).toLocaleString('ko-KR', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

export function BackupView({
  user,
  authReady,
  lastSyncedAt,
  showBrowserSignInLink,
  onSignIn,
  onSignOut,
  onSyncLocalPending,
  onApplyBackupData,
}: Props) {
  const [msg, setMsg] = useState('');
  const [isError, setIsError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [pendingImport, setPendingImport] = useState<PendingImport | null>(null);
  const [importMode, setImportMode] = useState<'merge' | 'replace'>('merge');
  const [pendingSyncCount, setPendingSyncCount] = useState<number>(0);
  const [snapshots, setSnapshots] = useState<DeviceSnapshotMeta[]>([]);

  const showToast = (text: string, error = false) => {
    setMsg(text);
    setIsError(error);
  };

  const reloadMeta = useCallback(async () => {
    const [pending, snaps] = await Promise.all([getPendingRecords(), listDeviceSnapshots()]);
    setPendingSyncCount(
      pending.venues.length +
        pending.opponents.length +
        pending.workouts.length +
        pending.games.length,
    );
    setSnapshots(snaps);
  }, []);

  useEffect(() => {
    void reloadMeta();
  }, [reloadMeta, user, lastSyncedAt]);

  const downloadJson = (json: string, suffix: string) => {
    const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `squash-log-2027-${suffix}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const doExport = async () => {
    try {
      const json = await storage.exportJson();
      downloadJson(json, new Date().toISOString().slice(0, 10));
      showToast('백업 JSON 파일을 내보냈어요.');
    } catch {
      showToast('내보내기에 실패했습니다.', true);
    }
  };

  const doManualSnapshot = async () => {
    setBusy(true);
    try {
      const current = await storage.exportData();
      const total =
        current.venues.length +
        current.opponents.length +
        current.workouts.length +
        current.games.length;
      if (total === 0) {
        showToast('현재 저장된 기록이 없어 스냅샷을 만들지 않았습니다.', true);
        return;
      }
      await saveDeviceSnapshot(current, { kind: 'manual', label: '수동 고정 백업' });
      await reloadMeta();
      showToast('이 기기에 복원용 고정 스냅샷을 저장했어요.');
    } finally {
      setBusy(false);
    }
  };

  const handleFileSelect = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const data = storage.parseExportJson(text);
      setImportMode('merge');
      setPendingImport({ sourceLabel: file.name, data });
      setMsg('');
    } catch (err) {
      showToast(
        `파일 확인 실패: ${err instanceof Error ? err.message : '유효한 백업 파일이 아닙니다.'}`,
        true,
      );
    }
  };

  const openSnapshotRestore = async (snapMeta: DeviceSnapshotMeta) => {
    const full = await getDeviceSnapshot(snapMeta.id);
    if (!full) {
      showToast('스냅샷 데이터를 읽지 못했습니다.', true);
      return;
    }
    setImportMode('merge');
    setPendingImport({
      sourceLabel: `${snapMeta.label} (${formatDateTimeKo(snapMeta.createdAt)})`,
      data: full.payload,
    });
  };

  const downloadSnapshot = async (snapMeta: DeviceSnapshotMeta) => {
    const full = await getDeviceSnapshot(snapMeta.id);
    if (!full) {
      showToast('스냅샷 데이터를 읽지 못했습니다.', true);
      return;
    }
    downloadJson(JSON.stringify(full.payload, null, 2), snapMeta.createdAt.slice(0, 10));
    showToast('선택한 기기 백업 스냅샷을 파일로 저장했어요.');
  };

  const removeSnapshot = async (snapMeta: DeviceSnapshotMeta) => {
    if (!window.confirm('이 기기 백업 스냅샷을 삭제할까요?')) return;
    await deleteDeviceSnapshot(snapMeta.id);
    await reloadMeta();
    showToast('스냅샷을 삭제했어요.');
  };

  const confirmImport = async () => {
    if (!pendingImport) return;
    const { data } = pendingImport;
    const mode = importMode;
    setPendingImport(null);
    setBusy(true);
    try {
      // 복원 직전 현재 상태를 기기 안전 스냅샷으로 먼저 백업
      const before = await storage.exportData();
      await saveDeviceSnapshot(before, { kind: 'auto', label: '복원 직전 자동 백업' });
      const n = await onApplyBackupData(data, mode);
      await reloadMeta();
      showToast(`${mode === 'replace' ? '덮어쓰기' : '병합'} 완료 (${n}건 반영)`);
    } catch (err) {
      showToast(`불러오기 실패: ${err instanceof Error ? err.message : '알 수 없는 오류'}`, true);
    } finally {
      setBusy(false);
    }
  };

  const handleSyncNow = async () => {
    setBusy(true);
    try {
      const uploaded = await onSyncLocalPending();
      await reloadMeta();
      showToast(
        uploaded > 0
          ? `기기에 남아 있던 기록 ${uploaded}건을 클라우드에 업로드했어요.`
          : '모든 기록이 이미 최신 상태입니다.',
      );
    } catch (err) {
      showToast(`동기화 실패: ${err instanceof Error ? err.message : '오류 발생'}`, true);
    } finally {
      setBusy(false);
    }
  };

  const standaloneUrl = getStandaloneSignInUrl();
  const needStandaloneLink = showBrowserSignInLink || isEmbeddedFrame();

  return (
    <section className="view" aria-label="백업">
      <div className="panel">
        <div className="card-head">
          <Cloud size={18} strokeWidth={2} className="head-icon" aria-hidden="true" />
          <h3 className="panel-title">클라우드 동기화</h3>
          <span className="count-pill">
            {!authReady ? '확인 중' : user ? '연결됨' : '미로그인'}
          </span>
        </div>

        {user ? (
          <>
            <p className="hint">
              <strong>{user.displayName || user.email || '내 계정'}</strong>
              {user.displayName && user.email ? ` (${user.email})` : ''} 계정으로 실시간 동기화되며,
              모든 변경 사항은 이 기기에도 자동 이중 백업됩니다.
            </p>
            {lastSyncedAt && (
              <p className="hint">최근 동기화: {formatDateTimeKo(lastSyncedAt)}</p>
            )}
            <div className="field-row">
              <button
                type="button"
                className="btn btn-primary"
                disabled={busy}
                onClick={() => void handleSyncNow()}
              >
                <RefreshCw size={16} aria-hidden="true" />
                {pendingSyncCount > 0
                  ? `미업로드 ${pendingSyncCount}건 동기화`
                  : '동기화 상태 점검'}
              </button>
              <button
                type="button"
                className="btn btn-ghost"
                disabled={busy}
                onClick={() => void onSignOut()}
              >
                <LogOut size={16} aria-hidden="true" />
                로그아웃
              </button>
            </div>
          </>
        ) : (
          <>
            <p className="hint">
              Google 계정으로 로그인하면 기록이 본인 전용 클라우드에 안전하게 동기화되고, 여러 기기에서 이어서 볼 수 있습니다.
            </p>
            <button
              type="button"
              className="btn btn-primary block"
              disabled={busy}
              onClick={() => void onSignIn()}
            >
              <LogIn size={18} aria-hidden="true" />
              Google 계정으로 로그인
            </button>
            {needStandaloneLink && standaloneUrl && (
              <p className="hint">
                팝업 로그인이 차단되면{' '}
                <a
                  className="link-btn inline"
                  href={standaloneUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Open in Browser to Sign In (새 브라우저 탭에서 로그인)
                  <ExternalLink size={13} aria-hidden="true" />
                </a>
              </p>
            )}
          </>
        )}

        {msg && (
          <p className={`toast ${isError ? 'err' : ''}`} role="status">
            {msg}
          </p>
        )}
      </div>

      <div className="panel">
        <div className="card-head">
          <HardDrive size={18} strokeWidth={2} className="head-icon" aria-hidden="true" />
          <h3 className="panel-title">디바이스 자동 백업 금고</h3>
          <span className="count-pill">{snapshots.length}개 보관</span>
        </div>
        <p className="hint">
          오류나 사고로 클라우드 데이터가 유실되더라도 복구할 수 있도록 이 기기 내부에 시점별 스냅샷을 별도 보관합니다.
        </p>
        <button
          type="button"
          className="btn btn-ghost block"
          disabled={busy}
          onClick={() => void doManualSnapshot()}
        >
          <Save size={17} aria-hidden="true" />
          지금 상태를 기기에 고정 백업하기
        </button>

        {snapshots.length === 0 ? (
          <p className="empty-text">기록이 저장되면 자동으로 이 기기에 백업 스냅샷이 생성됩니다.</p>
        ) : (
          <ul className="snapshot-list">
            {snapshots.map((s) => (
              <li key={s.id} className="snapshot-row">
                <div className="snapshot-info">
                  <strong>
                    {s.kind === 'manual' ? '[고정] ' : ''}
                    {formatDateTimeKo(s.createdAt)}
                  </strong>
                  <span className="game-meta">
                    운동 {s.counts.workouts} · 게임 {s.counts.games} · 구장 {s.counts.venues} · 상대{' '}
                    {s.counts.opponents}
                  </span>
                </div>
                <button
                  type="button"
                  className="icon-btn small"
                  aria-label="이 시점으로 복원"
                  title="이 시점으로 복원"
                  onClick={() => void openSnapshotRestore(s)}
                >
                  <RotateCcw size={15} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className="icon-btn small"
                  aria-label="스냅샷 파일 다운로드"
                  title="JSON 다운로드"
                  onClick={() => void downloadSnapshot(s)}
                >
                  <Download size={15} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className="icon-btn small"
                  aria-label="스냅샷 삭제"
                  title="스냅샷 삭제"
                  onClick={() => void removeSnapshot(s)}
                >
                  <Trash2 size={15} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="panel">
        <div className="card-head">
          <FileJson size={18} strokeWidth={2} className="head-icon" aria-hidden="true" />
          <h3 className="panel-title">JSON 파일 백업 / 복원</h3>
        </div>
        <p className="hint">모든 구장·상대·운동·게임 기록을 외부 파일로 내보내거나 가져옵니다.</p>
        <button type="button" className="btn btn-primary block" onClick={() => void doExport()}>
          <Download size={18} aria-hidden="true" />
          전체 데이터 JSON 내보내기
        </button>

        <label className="btn btn-ghost block file-btn">
          <Upload size={18} aria-hidden="true" />
          JSON 파일 불러오기
          <input type="file" accept="application/json,.json" onChange={handleFileSelect} hidden />
        </label>
        <p className="hint">파일을 선택하면 병합 또는 덮어쓰기를 고르는 확인 창이 열립니다.</p>
      </div>

      {pendingImport && (
        <div
          className="modal-backdrop"
          role="presentation"
          onClick={() => setPendingImport(null)}
        >
          <div
            className="modal-card"
            role="dialog"
            aria-modal="true"
            aria-labelledby="import-modal-title"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-head">
              <h4 id="import-modal-title" className="panel-title">
                백업 복원 방식 선택
              </h4>
              <button
                type="button"
                className="icon-btn small"
                aria-label="모달 닫기"
                onClick={() => setPendingImport(null)}
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>
            <p className="hint modal-file">대상: {pendingImport.sourceLabel}</p>

            <div className="mode-options" role="radiogroup" aria-label="불러오기 방식">
              <button
                type="button"
                role="radio"
                aria-checked={importMode === 'merge'}
                className={`mode-card ${importMode === 'merge' ? 'on' : ''}`}
                onClick={() => setImportMode('merge')}
              >
                <strong>병합</strong>
                <span>기존 기록을 유지하고 최신 수정 시각(updatedAt) 기준으로 합칩니다.</span>
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={importMode === 'replace'}
                className={`mode-card danger ${importMode === 'replace' ? 'on' : ''}`}
                onClick={() => setImportMode('replace')}
              >
                <strong>덮어쓰기</strong>
                <span>현재 저장된 모든 데이터를 지우고 선택한 백업 내용으로 교체합니다.</span>
              </button>
            </div>

            <div className="modal-actions">
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => setPendingImport(null)}
              >
                취소
              </button>
              <button
                type="button"
                className={`btn ${importMode === 'replace' ? 'btn-danger' : 'btn-primary'}`}
                onClick={() => void confirmImport()}
              >
                {importMode === 'replace' ? '덮어쓰기 실행' : '병합 실행'}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
