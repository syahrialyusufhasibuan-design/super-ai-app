'use client';

import { useState } from 'react';
import { FileText } from 'lucide-react';
import { useWorkspaceAttachments } from '@/components/WorkspaceAttachments';
import { attachmentName, type PickedAttachment } from '@/lib/attachments';

/** Rangkai isi lampiran menjadi satu teks; berkas tanpa teks tetap disebut namanya. */
export function isiLampiran(attachments: PickedAttachment[], max = 12_000): string {
  return attachments
    .map((item) => (item.text?.trim() ? `[${attachmentName(item)}]\n${item.text}` : attachmentName(item)))
    .join('\n\n')
    .slice(0, max);
}

/** Tombol bersama untuk memakai isi lampiran studio sebagai bahan input. */
export default function AttachmentUseButton({
  onUse,
  onUsed,
  label = 'Pakai lampiran',
  onlyText = false,
  max = 12_000,
}: {
  onUse: (text: string, count: number) => void;
  onUsed?: (count: number) => void;
  label?: string;
  onlyText?: boolean;
  max?: number;
}) {
  const { attachments } = useWorkspaceAttachments();
  const [pengumuman, setPengumuman] = useState({ teks: '', seq: 0 });
  const usable = onlyText ? attachments.filter((item) => item.text?.trim()) : attachments;

  const pakai = () => {
    onUse(isiLampiran(usable, max), usable.length);
    onUsed?.(usable.length);
    setPengumuman((p) => ({ teks: `Isi ${usable.length} lampiran dimuat`, seq: p.seq + 1 }));
  };

  return (
    <>
      <button
        type="button"
        onClick={pakai}
        disabled={!usable.length}
        title="Pakai isi berkas dari lampiran"
        className="btn btn-ghost text-xs disabled:opacity-50"
      >
        <FileText className="h-3.5 w-3.5" /> {label} {usable.length ? `(${usable.length})` : ''}
      </button>
      <span key={pengumuman.seq} role="status" aria-live="polite" className="sr-only">
        {pengumuman.teks}
      </span>
    </>
  );
}
