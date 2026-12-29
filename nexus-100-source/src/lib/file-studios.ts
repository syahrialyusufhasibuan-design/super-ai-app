import { TARGETS, type ForgeKind, type TargetDef } from './file-forge';

export type FileFamilyId = 'word' | 'sheet' | 'slides' | 'image' | 'pdf' | 'audio' | 'text' | 'archive';

export interface FileFamily {
  id: FileFamilyId;
  label: string;
  short: string;
  kinds: ForgeKind[];
  accept: string;
  targets: TargetDef[];
}

const targets = (...kinds: ForgeKind[]): TargetDef[] => {
  const seen = new Set<string>();
  return kinds.flatMap((kind) => TARGETS[kind]).filter((target) => {
    if (seen.has(target.id)) return false;
    seen.add(target.id);
    return true;
  });
};

export const FILE_FAMILIES: FileFamily[] = [
  { id: 'word', label: 'Word Studio', short: 'DOCX, ODT, RTF → teks, PDF, deck', kinds: ['word', 'rtf'], accept: '.docx,.odt,.rtf,.doc', targets: targets('word', 'rtf') },
  { id: 'sheet', label: 'Excel Studio', short: 'Multi-lembar, CSV/JSON, tabel', kinds: ['sheet', 'csv', 'json'], accept: '.xlsx,.ods,.xls,.csv,.tsv,.json', targets: targets('sheet', 'csv', 'json') },
  { id: 'slides', label: 'PPT Studio', short: 'PPTX/ODP → teks, Markdown, deck', kinds: ['slides'], accept: '.pptx,.odp,.ppt', targets: targets('slides') },
  { id: 'image', label: 'Image Studio', short: 'JPG/PNG/WebP → resize, PDF, arsip', kinds: ['image'], accept: 'image/*', targets: targets('image') },
  { id: 'pdf', label: 'PDF Studio', short: 'Teks, Markdown, Word, kompresi', kinds: ['pdf'], accept: '.pdf', targets: targets('pdf') },
  { id: 'audio', label: 'Audio Studio', short: 'WAV, trim, informasi audio', kinds: ['audio'], accept: 'audio/*,.mp3,.m4a,.ogg,.opus,.aac,.webm', targets: targets('audio') },
  { id: 'text', label: 'Text & Data Studio', short: 'TXT/MD/HTML/JSON/CSV/subtitle', kinds: ['markdown', 'html', 'text', 'csv', 'json', 'srt', 'vtt'], accept: '.txt,.md,.markdown,.html,.htm,.csv,.tsv,.json,.srt,.vtt,.log', targets: targets('markdown', 'html', 'text', 'csv', 'json', 'srt', 'vtt') },
  { id: 'archive', label: 'Archive Studio', short: 'ZIP/GZIP/TAR, bongkar, kemas', kinds: ['archive', 'unknown'], accept: '.zip,.tar,.gz,.tgz,*/*', targets: targets('archive', 'unknown') },
];

export function fileFamily(id: FileFamilyId): FileFamily {
  return FILE_FAMILIES.find((family) => family.id === id) ?? FILE_FAMILIES[0];
}
