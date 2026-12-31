/**
 * Multi-Agent Router — nol kuota.
 *
 * Klasifikasi maksud prompt dengan aturan berbobot (tanpa panggilan LLM) lalu sarankan:
 * - mode chat terbaik, atau
 * - pindah tab (Coder Agent / Studio Aplikasi / DocForge / Studio Gambar, …)
 */

import type { ModeId } from './types';

/** Cermin tipe Tab di Sidebar — disimpan di sini agar tidak ada import melingkar. */
export type WorkspaceTab =
  | 'home'
  | 'satu'
  | 'globalsearch'
  | 'catalog'
  | 'manager'
  | 'aistudio'
  | 'karyawan'
  | 'chat'
  | 'chatai'
  | 'bangunapp'
  | 'search'
  | 'translate'
  | 'notes'
  | 'app'
  | 'apppro'
  | 'website'
  | 'tiens'
  | 'coder'
  | 'aicode'
  | 'reason'
  | 'design'
  | 'game'
  | 'klipper'
  | 'copywriting'
  | 'creative'
  | 'videoeditor'
  | 'metaads'
  | 'landingpage'
  | 'whatsappadmin'
  | 'ads'
  | 'image'
  | 'photo'
  | 'database'
  | 'video'
  | 'film'
  | 'dramina'
  | 'animation'
  | 'animation3d'
  | 'animation4d'
  | 'game2d'
  | 'game4d'
  | 'promptvideo'
  | 'data'
  | 'files'
  | 'fileeditor'
  | 'arsipcdocx'
  | 'arsipqoder'
  | 'arsipgameku'
  | 'arsiptekken'
  | 'voice'
  | 'music'
  | 'dakwah'
  | 'vibecoding'
  | 'appsscript'
  | 'videotrimmer'
  | 'doc'
  | 'surat'
  | 'slide'
  | 'pdf'
  | 'wordstudio'
  | 'excelstudio'
  | 'pptstudio'
  | 'accessstudio'
  | 'jpgstudio'
  | 'audiostudio'
  | 'textstudio'
  | 'archivestudio'
  | 'ringkas'
  | 'headline'
  | 'seo'
  | 'json'
  | 'srt'
  | 'palet'
  | 'level'
  | 'tabel'
  | 'daftar'
  | 'sitasi'
  | 'artifacts'
  | 'health'
  | 'settings'
  | 'admin';

export const TAB_SEQUENCE: WorkspaceTab[] = [
  'home', 'satu', 'globalsearch', 'catalog', 'manager', 'aistudio', 'karyawan', 'chat', 'chatai', 'search', 'translate', 'notes', 'app', 'apppro', 'bangunapp', 'website', 'tiens', 'coder', 'aicode', 'reason', 'design', 'game', 'ads', 'image', 'photo', 'database', 'video',   'film', 'dramina', 'animation', 'animation3d', 'animation4d', 'game2d', 'game4d',   'klipper', 'copywriting', 'creative', 'videoeditor', 'metaads', 'landingpage', 'whatsappadmin',
  'promptvideo', 'data', 'files', 'fileeditor', 'arsipcdocx', 'arsipqoder', 'arsipgameku', 'arsiptekken', 'voice', 'music',   'doc', 'dakwah', 'vibecoding', 'appsscript', 'videotrimmer', 'surat', 'slide', 'pdf',
  'wordstudio', 'excelstudio', 'pptstudio', 'accessstudio', 'jpgstudio', 'audiostudio', 'textstudio', 'archivestudio',
  'ringkas', 'headline', 'seo', 'json', 'srt', 'palet', 'level', 'tabel', 'daftar', 'sitasi',
  'artifacts', 'health', 'settings', 'admin',
];

export type RouteTarget =
  | { kind: 'mode'; mode: ModeId; confidence: number; reason: string }
  | { kind: 'tab'; tab: WorkspaceTab; confidence: number; reason: string; mode?: ModeId };

export interface RouteResult {
  primary: RouteTarget;
  alternatives: RouteTarget[];
  signals: string[];
}

interface Rule {
  id: string;
  mode?: ModeId;
  tab?: WorkspaceTab;
  weight: number;
  patterns: RegExp[];
  reason: string;
}

/** Aturan berbobot — urutan tidak penting; skor tiap aturan yang terpicu dijumlah. */
const RULES: Rule[] = [
  {
    id: 'katalog-studio',
    tab: 'catalog',
    weight: 20,
    patterns: [/\b(katalog\s+(?:studio|modul)|(?:1000|2000|2700|10000|1000000|1100000|1\.000\.000|1\.100\.000)\s+(?:studio|modul)|cari\s+studio|daftar\s+studio)\b/i],
    reason: 'Mencari modul studio khusus → Katalog 1.100.000 Studio',
  },
  {
    id: 'studio-kode-ai',
    tab: 'aicode',
    mode: 'coding',
    weight: 12,
    patterns: [/\b(studio kode ai|editor kode ai|ai code editor|ala cursor|seperti cursor|cursor ai)\b/i],
    reason: 'Ingin editor kode dengan asisten AI → Studio Kode AI',
  },
  {
    id: 'coder-agent',
    tab: 'coder',
    mode: 'coder',
    weight: 12,
    patterns: [
      /\b(qoder agent|coder agent|agen koder|multi.?file|banyak berkas|workspace|loop agen)\b/i,
      // Direktif protokol agen ditulis sebagai @@write/@@read — "@" bukan karakter kata, jadi
      // "\\b@@write" tidak pernah cocok. Anchor-nya harus batas non-kata di depan token.
      /(?:^|[^\w@])@@[a-z][\w-]*/i,
      /\b(baca.?tulis.?uji|read.?write.?test|perbaiki lalu uji|refactor seluruh proyek)\b/i,
      /\b(buat aplikasi lengkap.*berkas|pisahkan html css js|modular)\b/i,
    ],
    reason: 'Butuh akses penuh baca/tulis/uji multi-berkas → Coder Agent',
  },
  {
    id: 'app-pro',
    tab: 'apppro',
    mode: 'builder',
    weight: 13,
    patterns: [/\b(bukalapak|shopee|claude|emergen(?:\.sh)?|marketplace|toko online)\b/i],
    reason: 'Ingin aplikasi ala marketplace/AI chat → Studio Aplikasi Pro',
  },
  {
    id: 'app-builder',
    tab: 'app',
    mode: 'builder',
    weight: 11,
    patterns: [
      /\b(buat|bikin|buatkan|bikinkan|bangun|ciptakan|generate|sediakan)\s+(aplikasi|app|web\s?app|halaman|dashboard|tracker|sistem|form|kalkulator|catatan|pencatat|absensi|inventaris|kasir|pos|jadwal|landing\s?page)\b/i,
      /\b(aplikasi|dashboard|sistem|form|tracker)\s+(kasir|absensi|inventaris|stok|catatan|pegawai|warga|penjualan|utang|tabungan)\b/i,
      /\b(studio aplikasi|app builder|prompt to app|generate app|bikin app|web app)\b/i,
      /\b(pratinjau langsung|live preview|satu file html|html lengkap|single file html)\b/i,
      /\b(aplikasi (web|sederhana|kantor|warga|pegawai))\b/i,
    ],
    reason: 'Permintaan bangun aplikasi interaktif → Studio Aplikasi',
  },
  {
    id: 'coding',
    mode: 'coding',
    weight: 9,
    patterns: [
      /\b(kode|coding|program|script|function|fungsi|class|refactor|debug|bug|error|exception)\b/i,
      /\b(python|javascript|typescript|react|next\.?js|sql|regex|api|endpoint|algorithm)\b/i,
      /\b(perbaiki kode|code review|unit test|tes unit|optimize|optimasi)\b/i,
      /```[\s\S]{20,}/,
    ],
    reason: 'Fokus tulis/perbaiki kode → mode Kode & Debug',
  },
  {
    // Enam jalur karier pada lampiran pengguna. Aturan khusus harus di atas aturan umum
    // ("kode", "riset") supaya "aplikasi flutter" tidak direbut mode Kode & Debug.
    id: 'mobile-dev',
    mode: 'mobile',
    weight: 13,
    patterns: [
      /\b(flutter|dart|kotlin|jetpack compose|swiftui|swift|react native|expo|android studio|xcode)\b/i,
      /\b(aplikasi|app)\s+(android|ios|mobile|hp|pocket)\b/i,
      /\b(mobile\s?dev|pengembangan\s?mobile|bikin\s?apk|build\s?apk|apk|ipa|app store|play store)\b/i,
      /\b(izin\s+runtime|permission\s+android|offline.?first|sharedpreferences|room\s?database|core\s?data|asyncstorage)\b/i,
    ],
    reason: 'Kosakata Android/iOS/Flutter → mode Aplikasi Mobile',
  },
  {
    id: 'game-engine-code',
    mode: 'gamecode',
    weight: 13,
    patterns: [
      /\b(unity|unreal|godot|monobehaviour|gdscript|gameobject|prefab|rigidbody|collider|shader\s?graph)\b/i,
      // "blueprint" dan "actor" terlalu mudah tabrakan (Studio Desain memakai "blueprint"), jadi
      // keduanya hanya dihitung bila disebut bersama mesin game-nya.
      /\b(unreal\s+blueprint|blueprint\s+(node|actor|unreal)|actor\s+unreal)\b/i,
      /\b(kode|script|skrip|coding)\s+(game|permainan)\b/i,
      /\b(c#|csharp)\s+(game|unity)\b/i,
      /\b(unity\s+(3d|2d|game|c#)|unreal\s+(4|5|engine)|godot\s+(3|4|engine))\b/i,
      // "unreal c++" berakhir dengan tanda baca sehingga pola ber-\b di atas tidak cocok.
      /\bunreal\s+c\+\+/i,
    ],
    reason: 'Menyebut mesin game komersial → mode Kode Mesin Game (bukan WebGL lokal)',
  },
  {
    id: 'data-science',
    mode: 'data',
    weight: 12,
    patterns: [
      /\b(machine learning|pembelajaran mesin|deep learning|neural network|scikit.?learn|sklearn|tensorflow|pytorch|keras|pandas|numpy|jupyter|notebook)\b/i,
      /\b(data sains|data science|data\s?set|dataset|model\s+prediksi|prediksi\s+(harga|penjualan|cuaca|churn|kelulusan)|klasifikasi|regresi|clustering|k.?means|random forest|xgboost)\b/i,
      /\b(confusion matrix|roc.?auc|akurasi|presisi|recall|f1|validasi silang|cross.?validation|overfitting|training data|latar belakang data)\b/i,
      /\b(rstudio|tidyverse|bahasa r\b|julia|matplotlib|seaborn|tableau|power bi)\b/i,
    ],
    reason: 'Kosakata ML/statistika terapan → mode AI, ML & Data Sains',
  },
  {
    id: 'cyber-security',
    mode: 'security',
    weight: 11,
    patterns: [
      /\b(keamanan siber|cyber\s?security|infosec|security\s+audit|penetration test|pentest|ethical hacking|ctf|bug bounty)\b/i,
      /\b(hardening|firewall|ufw|nftables|iptables|ssh\s+kunci|ssh.?key|fail2ban|auditd|selinux|apparmor|waf)\b/i,
      /\b(kerentanan|vulnerability|cve|exploit|malware|ransomware|phishing|md5|sha256|enkripsi|hashing|salt|two.?factor|2fa|otp)\b/i,
      /\b(log\s+(syslog|auth|apache|nginx)|netstat|nmap|wireshark|tcpdump|port\s+tertutup|insiden keamanan|tanggap insiden)\b/i,
      // Perintah shell berisi spasi/garis miring: \b tidak bisa mengapitnya, jadi dicocokkan apa adanya.
      /(?:\/var\/log|ss\s+-tlnp|fail2ban-client|journalctl\s+)/i,
    ],
    reason: 'Kosakata defensif Linux/jaringan → mode Keamanan Siber',
  },
  {
    id: 'system-design',
    mode: 'sysdesign',
    weight: 11,
    patterns: [
      /\b(desain sistem|system design|arsitektur (sistem|software|perangkat lunak|aplikasi)|scalability|scalab?le|skala besar|beban trafik)\b/i,
      /\b(kompleksitas|big\s?o|struktur data|linked list|binary tree|hash ?map|heap|dijkstra|binary search|dynamic programming)\b/i,
      // Notasi O(n) diawali/akhiri tanda baca — tidak bisa diapit \b, jadi cocok apa adanya.
      /\bO\s*\(\s*n(\^2|\s*log\s*n)?\s*\)/i,
      /\b(wawancara (kerja|teknik|coding)|prep\s?interview|soal algoritma|leetcode|hackerank|codeforces)\b/i,
      /\b(load balancer|microservice|message queue|rabbitmq|kafka|redis|sharding|replica|cdn|cache|basis data (relasional|dokumen)|sql vs nosql)\b/i,
    ],
    reason: 'Pertanyaan algoritma/arsitektur → mode Desain Sistem & Algoritma',
  },
  {
    id: 'web-dev',
    mode: 'webdev',
    weight: 10,
    patterns: [
      /\b(html|css|tailwind|bootstrap|javascript murni|vanilla js|node\.?js|express|nest\.?js|vite|webpack|npm|frontend|front.?end|backend|back.?end)\b/i,
      /\b(aksesibilitas|wcag|aria|kontras warna teks|seo|lighthouse|core web vitals|lcp|cls|inp|render blocking|cache browser)\b/i,
      /\b(responsive|mobile.?first|grid css|flexbox|dark mode|pwa|service worker|caching aset)\b/i,
      /\b(api rest|graphql|cors|cookie|session|jwt|middleware express)\b/i,
    ],
    reason: 'Tumpukan web + mutu front-end → mode Pengembangan Web',
  },
  {
    id: 'research',
    mode: 'research',
    weight: 9,
    patterns: [
      /\b(riset|penelitian|cari sumber|berita terbaru|data (terbaru|202[0-9])|statistik|tinjauan)\b/i,
      /\b(apa itu|jelaskan|bagaimana cara|perbandingan|pro kontra|fakta tentang)\b/i,
      /\b(sumber|referensi|sitasi|kutipan|artikel|paper|jurnal)\b/i,
      /\b(berapa|kapan|di mana|siapa yang|tren|update)\b/i,
    ],
    reason: 'Butuh fakta + sumber web → mode Riset',
  },
  {
    id: 'super',
    mode: 'super',
    weight: 8,
    patterns: [
      /\b(bandingkan|analisis mendalam|rekomendasi strategis|keputusan|skenario|pro\s?kontra)\b/i,
      /\b(super mode|multi.?model|panel ahli|judge)\b/i,
    ],
    reason: 'Keputusan kompleks → Super Mode (multi-model)',
  },
  {
    id: 'agent',
    mode: 'agent',
    weight: 7,
    patterns: [
      /\b(lakukan sendiri|otomatis|langkah demi langkah|kerjakan|hasilkan artefak|buat dokumen lengkap)\b/i,
      /\b(rencanakan lalu|eksekusi|pipeline|workflow)\b/i,
    ],
    reason: 'Perlu rencana + artefak jadi → Agen Otomatis',
  },
  {
    id: 'grok',
    mode: 'grok',
    weight: 6,
    patterns: [
      /\b(blak.?blakan|tanpa basa.?basi|jujur saja|kritik tajam|langsung ke inti)\b/i,
      /\b(mode grok|grok mode)\b/i,
    ],
    reason: 'Gaya langsung & kritis → Mode Blak-blakan',
  },
  {
    id: 'photo-editor-studio',
    tab: 'photo',
    weight: 16,
    patterns: [
      /\b(studio edit foto|foto editor|edit foto|crop foto|putar foto|balik foto|resize foto|kecerahan foto)\b/i,
      /\b(ubah|sunting|edit)\s+(jpg|jpeg|png|webp)\b/i,
    ],
    reason: 'Perlu mengedit gambar langsung di browser → Studio Edit Foto',
  },
  {
    id: 'image',
    tab: 'image',
    mode: 'image',
    weight: 10,
    patterns: [
      /\b(buat|bikin|generate)\s+(gambar|foto|poster|logo|ilustrasi|thumbnail|banner|desain)\b/i,
      /\b(generate image|text to image|image studio|studio gambar)\b/i,
    ],
    reason: 'Permintaan gambar → Studio Gambar',
  },
  {
    id: 'film-studio',
    tab: 'film',
    mode: 'video',
    weight: 16,
    patterns: [
      /\b(studio film|film studio|buat film|bikin film|rancang film|naskah film|screenplay|shot list|adegan film)\b/i,
      /\b(film pendek|short film|film layar lebar|drama film|film dokumenter)\b/i,
    ],
    reason: 'Perlu naskah, shot list, dan animatik film → Studio Film',
  },
  {
    id: 'animation',
    tab: 'animation',
    mode: 'video',
    weight: 14,
    patterns: [
      /\b(buat|bikin|generate|rancang)\s+(animasi|kartun|dracin|drakor|anime|sinetron|paper\s*stop.?motion)\b/i,
      /\b(studio animasi|animation studio|animatik|storyboard animasi|karakter animasi)\b/i,
    ],
    reason: 'Permintaan animasi/kartun/sinetron → Studio Animasi',
  },
  {
    id: 'prompt-video',
    tab: 'promptvideo',
    mode: 'video',
    weight: 15,
    patterns: [
      /\b(prompt video|video prompt|continuity bible|prompt per adegan|end frame|seedance|veo|google flow)\b/i,
      /\b(susun|buat|bikin|rancang)\s+prompt\s+(video|animasi|sinematik|anime|drama)\b/i,
    ],
    reason: 'Perlu rencana dan prompt video konsisten → Studio Prompt Video',
  },
  {
    id: 'data-studio',
    tab: 'data',
    weight: 16,
    patterns: [
      /\b(studio data|data studio|analisis data|profil data|bersihkan data|cleaning data|visualisasi data|grafik data)\b/i,
      /\b(csv|json|xlsx|ods)\b[^\n]{0,28}\b(analisis|profil|bersihkan|duplikat|statistik|grafik|ringkas)\b/i,
    ],
    reason: 'Perlu membersihkan dan menganalisis tabel → Studio Data Lokal',
  },
  {
    id: 'file-editor-studio',
    tab: 'fileeditor',
    weight: 18,
    patterns: [
      /\b(studio editor berkas|editor berkas|file editor|kelola berkas|kelola file|kelola folder|sunting berkas|sunting file|edit file|edit folder|ubah isi file|pohon folder|text editor)\b/i,
      /\b(buat|tambah|hapus|rename|ganti nama|pindahkan)\s+(file|folder|berkas)\b/i,
      /\b(ubah.?ubah|atur|rapikan|organisir)\s+(file|folder|berkas)\b/i,
    ],
    reason: 'Perlu mengimpor, mengubah, dan menyunting file/folder → Studio File & Folder',
  },
  {
    id: 'word-studio',
    tab: 'wordstudio',
    weight: 18,
    patterns: [/\b(word studio|studio word)\b/i],
    reason: 'Berkas Word → Word Studio',
  },
  {
    id: 'excel-studio',
    tab: 'excelstudio',
    weight: 18,
    patterns: [/\b(excel studio|studio excel|spreadsheet studio)\b/i],
    reason: 'Berkas Excel → Excel Studio',
  },
  {
    id: 'ppt-studio',
    tab: 'pptstudio',
    weight: 18,
    patterns: [/\b(ppt studio|powerpoint studio|studio ppt)\b/i],
    reason: 'Berkas PowerPoint → PPT Studio',
  },
  {
    id: 'access-studio',
    tab: 'accessstudio',
    weight: 18,
    patterns: [/\b(access studio|studio access|microsoft access|accdb|mdb)\b/i],
    reason: 'Berkas Access → Access Studio',
  },
  {
    id: 'jpg-studio',
    tab: 'jpgstudio',
    weight: 18,
    patterns: [/\b(jpg studio|jpeg studio|studio jpg|image studio|studio gambar file)\b/i],
    reason: 'Berkas gambar → JPG Studio',
  },
  {
    id: 'audio-studio',
    tab: 'audiostudio',
    weight: 18,
    patterns: [/\b(audio studio|studio audio)\b/i],
    reason: 'Berkas audio → Audio Studio',
  },
  {
    id: 'text-studio',
    tab: 'textstudio',
    weight: 18,
    patterns: [/\b(text studio|studio teks|markdown studio|subtitle studio)\b/i],
    reason: 'Berkas teks → Text Studio',
  },
  {
    id: 'archive-studio',
    tab: 'archivestudio',
    weight: 18,
    patterns: [/\b(archive studio|studio arsip|studio zip|archive berkas)\b/i],
    reason: 'Arsip ZIP/TAR/GZ → Archive Studio',
  },
  {
    id: 'file-studio',
    tab: 'files',
    weight: 14,
    patterns: [
      /\bstudio berkas\b/i,
      /\b(upload|unggah|impor)\s+(file|folder|berkas)\b/i,
      /\b(konversi|convert|ubah)\s+(docx|xlsx|pptx|ods|odt|odp|csv|json|audio|gambar|arsip)\b/i,
      /\b(potong audio|trim audio|foto ke pdf|gambar ke pdf|multi.?lembar|semua lembar)\b/i,
    ],
    reason: 'Pemrosesan berkas lokal → Studio Berkas',
  },
  {
    id: 'video',
    tab: 'video',
    mode: 'video',
    weight: 10,
    patterns: [
      /\b(buat|bikin|generate)\s+(video|klip|reel|storyboard)\b/i,
      /\b(generate video|text to video|video studio|studio video)\b/i,
    ],
    reason: 'Permintaan video → Studio Video',
  },
  {
    id: 'voice',
    tab: 'voice',
    mode: 'audio',
    weight: 9,
    patterns: [
      /\b(teks ke suara|text to speech|tts|narasi|suara ai|transkrip|speech to text)\b/i,
      /\b(studio suara|voice studio)\b/i,
    ],
    reason: 'Permintaan suara/TTS → Studio Suara',
  },
  {
    id: 'music',
    tab: 'music',
    mode: 'agent',
    weight: 10,
    patterns: [
      /\b(buat|bikin|generate|ciptakan|tulis)\s+(lagu|musik|instrumental|beat|backsound|soundtrack|jingle|lirik\s+lagu)\b/i,
      /\b(music lab|studio musik|bikin\s+beat|beat\s+making|chord\s+progression|progresi\s+akor)\b/i,
      /\b(lagu\s+(pop|rock|jaz|gamelan|sinematik|teduh)|komposer|aransemen)\b/i,
    ],
    reason: 'Permintaan musik/lagu -> Music Lab',
  },
  {
    id: 'reason',
    tab: 'reason',
    mode: 'reason',
    weight: 11,
    patterns: [
      /\b(hitung|menghitung|berapa banyak|berapa total|rata.?rata|median|persen|prosentase|presentase|persentase)\b/i,
      /\b(hitung|soal|masalah|kasus|logika|bukti|verifikasi|rumus|perhitungan)\s+(matematika|angka|data|tanggal|usia|hari|biaya|anggaran|bantuan|pembagian)\b/i,
      /\b(pecahkan masalah|break ?down|langkah penalaran|reasoning|chain of thought|sidik kesalahan|cari anomali)\b/i,
      /\b(angsuran|bunga majemuk|cicilan|konversi satuan|urutan|deret|kombinasi|probabilitas)\b/i,
    ],
    reason: 'Soal yang jawabannya harus dihitung dan dibuktikan -> Reason Lab',
  },
  {
    id: 'game-studio',
    tab: 'game',
    mode: 'game',
    weight: 12,
    patterns: [
      /\b(buat|bikin|bangun|rancang|generate|ciptakan)\s+(game|permainan|gameplay)\b/i,
      /\b(game|permainan)\s+(3d|fps|tps|konsol|balapan|lari|petualangan|arkade|online)\b/i,
      /\b(studio game|game studio|mesin game|game engine|game engine 3d|video game|game konsol|ps4|ps5|ps6|xbox|nintendo|steam game)\b/i,
      /\b(dunia 3d|webgl|three ?js|shader|glsl)\b/i,
    ],
    reason: 'Permintaan game 3D → Studio Game (mesin WebGL jalan sungguhan di browser)',
  },
  {
    id: 'design',
    tab: 'design',
    mode: 'design',
    weight: 11,
    patterns: [
      /\b(buat|susun|rancang|desain|disain|tentukan)\s+(desain|tampilan|gaya|tema|palet|warna|katalog|cetak\s+biru|blueprint|design\s+system|panduan\s+gaya|ui|ux)\b/i,
      /\b(desain|tampilan|gaya|warna)\s+(aplikasi|sistem|dashboard|halaman|web|materi\s+presentasi|kartu\s+kunjungan|brosur)\b/i,
      /\b(design system|style guide|token desain|kontras warna|aksesibilitas warna|tipografi|skala huruf)\b/i,
      /\b(wire ?frame|mock ?up|prototipe|mood ?board|cetak biru|panduan gaya)\b/i,
    ],
    reason: 'Perlu rancangan tampilan sebelum dikodekan -> Studio Desain',
  },
  {
    id: 'design-token',
    tab: 'design',
    mode: 'design',
    weight: 14,
    patterns: [
      // Kosakata visual yang eksplisit harus menang dari kata "aplikasi" di kalimat yang sama:
      // "rancang desain palet warna aplikasi kasir" itu tugas desain, bukan tugas bangun aplikasi.
      /\b(palet|palit|palette|tipografi|typography|kontras|kecerahan|saturasi|gradasi|kodal warna)\b/i,
      /\b(design system|style guide|panduan gaya|lembar gaya|style\s?sheet|design\s?token|cetak\s+biru|blueprint)\b/i,
      /\b(wire ?frame|mock ?up|mood ?board|prototipe visual|tampilan (ui|ux)|gaya (ui|ux))\b/i,
    ],
    reason: 'Ada kosakata rancangan visual (palet/tipografi/kontras/cetak biru) → Studio Desain',
  },
  {
    id: 'pdfstudio',
    tab: 'pdf',
    weight: 15,
    patterns: [
      /\b(kompres|compress|perkecil|mengecilkan|memperkecil|hemat)\b[^\n]{0,24}\bpdf\b/i,
      /\bpdf\b[^\n]{0,24}\b(kompres|perkecil|dikecilkan|hemat|ukuran)\b/i,
      /\b(gabung|gabungkan|merge|satukan|uruskan)\b[^\n]{0,20}\bpdf\b|\bpdf\b[^\n]{0,20}\b(gabung|merge|satukan)\b/i,
      /\b(pisah|pisahkan|split|pecah|potong|hapus|buang)\b[^\n]{0,20}\bpdf\b|\bpdf\b[^\n]{0,20}\b(pisah|split|halaman)\b/i,
      /\b(watermark|cap|nomor halaman|page number|putar|rotate|baling)\b[^\n]{0,20}\b(pdf|halaman)\b/i,
      /\b(pdf)\s*(ke|jadi|menjadi|→|->)\s*(word|docx|teks|txt|jpg|png|excel|gambar)/i,
      // "ubah docx laporan jadi pdf" menyisipkan kata di antara format dan "jadi pdf" — pola
      // berdempetan di atas kalah, jadi varian berjarak perlu ikut diakui.
      /\b(word|docx|xlsx|excel|pptx|csv|html|jpg|jpeg|png|markdown|foto|gambar|teks|txt)\b[^\n]{0,24}\b(ke|jadi|menjadi|→|->)\s*pdf\b/i,
      /\b(ubah|konversi|convert)\b[^\n]{0,20}\b(pdf)\b[^\n]{0,20}\b(word|docx|jpg|png|teks|txt|excel|gambar)\b/i,
      /\b(word|docx|excel|xlsx|pptx|jpg|jpeg|png|html|csv|markdown|foto|gambar)\s*(ke|jadi|menjadi|→|->)\s*pdf\b/i,
      /\b(ilovepdf|smallpdf|pdf.?tool|perkakas pdf|alat pdf|ekstrak gambar pdf)\b/i,
    ],
    reason: 'Perkakas PDF sehari-hari → PDF Studio (semua di perangkat)',
  },
  {
    id: 'letter-studio',
    tab: 'surat',
    weight: 16,
    patterns: [
      /\b(studio surat|surat menyurat|surat resmi|nota dinas|surat permohonan|surat undangan|surat pemberitahuan|sertifikat apresiasi)\b/i,
      /\b(buat|tulis|sunting|edit)\s+(surat|undangan|permohonan|pemberitahuan)\b/i,
    ],
    reason: 'Perlu menyusun dan mencetak surat → Studio Surat Menyurat',
  },
  {
    id: 'slide-studio',
    tab: 'slide',
    weight: 16,
    patterns: [
      /\b(studio slide|editor slide|edit slide|buat slide|susun slide|presentasi manual)\b/i,
      /\b(tambah|hapus|duplikat|urutkan)\s+slide\b/i,
    ],
    reason: 'Perlu mengedit presentasi slide per halaman → Studio Slide',
  },
  {
    id: 'docforge',
    tab: 'doc',
    mode: 'agent',
    weight: 10,
    patterns: [
      /\b(buat|bikin|generate|susun|rangkum|buatkan)\s+(ppt|presentasi|slide|deck|laporan|pdf|proposal|brief|makalah|materi)\b/i,
      /\b(docforge|slide deck|power.?point|deck presentasi|laporan kegiatan|pdf laporan)\b/i,
    ],
    reason: 'Permintaan presentasi/laporan → DocForge',
  },
  {
    id: 'search-tab',
    tab: 'search',
    mode: 'research',
    weight: 8,
    patterns: [/\b(cari di web|search web|riset web|sumber online|berita hari ini)\b/i],
    reason: 'Fokus pencarian web → panel Riset Web',
  },
  {
    id: 'notes-studio',
    tab: 'notes',
    weight: 15,
    patterns: [
      /\b(studio catatan|notulen|catatan rapat|buku catatan|notes)\b/i,
      /\b(tulis|buat|susun)\s+catatan\b/i,
    ],
    reason: 'Catatan & notulen rapat → Studio Catatan',
  },
  {
    id: 'translate-studio',
    tab: 'translate',
    weight: 15,
    patterns: [
      /\b(studio terjemah|terjemahkan|menerjemahkan|alih bahasa|penerjemah)\b/i,
      /\b(terjemahan|translate)\b[^\n]{0,30}\b(ke|to)\s+(bahasa\s+)?(inggris|indonesia|arab|mandarin|jepang|korea|spanyol|prancis|jerman|belanda|jawa|sunda|english)\b/i,
    ],
    reason: 'Permintaan terjemahan teks/dokumen → Studio Terjemah',
  },
  {
    id: 'health-studio',
    tab: 'health',
    weight: 12,
    patterns: [
      /\b(periksa|cek|diagnosa?|diagnosis|audit|uji)\s+(kesehatan|aplikasi|aplikasimu|aplikasiku|dirinya?|semua|error|galat|kesalahan)\b/i,
      /\b(self.?heal(auto)?|auto.?repair|perbaikan mandiri|perbaiki otomatis|mesin perbaikan)\b/i,
      /\b(kenapa|mengapa|kenapa sih).{0,24}(rusak|error|galat|gagal|tidak jalan|mati)\b/i,
      /\b(aplikasi|tab|studio|halaman|layar).{0,20}(rusak|blank|putih| error|galat|gagal jalan)\b/i,
    ],
    reason: 'Kondisi aplikasi yang ditanyakan → tab Periksa & Perbaiki (probe + AI penambal)',
  },
];

interface Candidate {
  kind: 'mode' | 'tab';
  mode?: ModeId;
  tab?: WorkspaceTab;
  reason: string;
  score: number;
}

function candidates(prompt: string): { ranked: Candidate[]; signals: string[] } {
  const scores = new Map<string, number>();
  const signals: string[] = [];

  for (const rule of RULES) {
    let matched = false;
    for (const re of rule.patterns) {
      if (re.test(prompt)) {
        matched = true;
        const hit = prompt.match(re);
        if (hit?.[0] && signals.length < 8) signals.push(hit[0].slice(0, 40));
      }
    }
    if (matched) scores.set(rule.id, (scores.get(rule.id) || 0) + rule.weight);
  }

  const ranked: Candidate[] = [];
  for (const rule of RULES) {
    const s = scores.get(rule.id);
    if (!s) continue;
    if (rule.tab) ranked.push({ kind: 'tab', tab: rule.tab, mode: rule.mode, reason: rule.reason, score: s });
    else if (rule.mode) ranked.push({ kind: 'mode', mode: rule.mode, reason: rule.reason, score: s });
  }
  ranked.sort((a, b) => b.score - a.score);
  return { ranked, signals };
}

/**
 * Routing utama. Confidence 0–1; tanpa sinyal → mode 'chat' (keyakinan rendah).
 */
export function routePrompt(prompt: string): RouteResult {
  const text = String(prompt || '').trim();
  const weak = (confidence: number, reason: string): RouteResult => ({
    primary: { kind: 'mode', mode: 'chat', confidence, reason },
    alternatives: [],
    signals: [],
  });

  if (text.length < 8) return weak(0.3, 'Prompt terlalu pendek — mode chat default');

  const { ranked, signals } = candidates(text);
  if (!ranked.length) return weak(0.4, 'Tidak ada sinyal khusus — Chat Umum');

  const maxScore = ranked[0].score || 1;
  const withConf = ranked.map((c) => ({ ...c, confidence: Math.min(0.95, 0.45 + (c.score / maxScore) * 0.5) }));

  const target = (c: (typeof withConf)[number]): RouteTarget =>
    c.kind === 'tab'
      ? { kind: 'tab', tab: c.tab as WorkspaceTab, mode: c.mode, confidence: c.confidence, reason: c.reason }
      : { kind: 'mode', mode: c.mode as ModeId, confidence: c.confidence, reason: c.reason };

  return {
    primary: target(withConf[0]),
    alternatives: withConf.slice(1, 4).map(target),
    signals,
  };
}

/** Mode terbaik untuk prompt; 'chat' bila tidak ada sinyal. */
export function pickMode(prompt: string): ModeId {
  const r = routePrompt(prompt);
  return r.primary.kind === 'mode' ? r.primary.mode : (r.primary.mode ?? 'chat');
}

/** Saran pindah tab (null bila cukup di chat). */
export function suggestTab(prompt: string): { tab: WorkspaceTab; reason: string; confidence: number } | null {
  const r = routePrompt(prompt);
  if (r.primary.kind === 'tab' && r.primary.confidence >= 0.55) {
    return { tab: r.primary.tab, reason: r.primary.reason, confidence: r.primary.confidence };
  }
  for (const a of r.alternatives) {
    if (a.kind === 'tab' && a.confidence >= 0.6) {
      return { tab: a.tab, reason: a.reason, confidence: a.confidence };
    }
  }
  return null;
}

/** Label tab untuk saran router — dipakai chip saran di ChatPanel dan Dasbor. */
export const TAB_LABEL: Record<WorkspaceTab, string> = {
  home: 'Dasbor',
  satu: 'Satu Studio',
  globalsearch: 'Pencarian Global',
  catalog: 'Katalog 1.100.000 Studio',
  manager: 'Studio AI Tool Manager',
  aistudio: 'Studio AI & Agen',
  karyawan: 'Karyawan AI',
  chat: 'Chat',
  chatai: 'Chat AI',
  bangunapp: 'Bangun Aplikasi',
  search: 'Riset Web',
  translate: 'Studio Terjemah',
  notes: 'Studio Catatan',
  app: 'Studio Aplikasi',
  apppro: 'Studio Aplikasi Pro',
  website: 'Studio Website',
  tiens: 'Studio Website Tiens',
  coder: 'Qoder Agent',
  aicode: 'Studio Kode AI',
  reason: 'Reason Lab',
  design: 'Studio Desain',
  game: 'Studio Game 3D',
  klipper: 'Studio Klipper',
  copywriting: 'Studio Copywriting',
  creative: 'Studio Creative',
  videoeditor: 'Studio Video Editor',
  metaads: 'Studio Meta Ads',
  landingpage: 'Studio Landing Page',
  whatsappadmin: 'Studio WhatsApp Admin',
  ads: 'Studio Iklan',
  image: 'Studio Gambar',
  photo: 'Studio Edit Foto',
  database: 'Studio Database',
  video: 'Studio Video',
  film: 'Studio Film',
  dramina: 'Studio Dramina AI',
  animation: 'Studio Animasi 2D',
  animation3d: 'Studio Animasi 3D',
  animation4d: 'Studio Animasi 4D',
  game2d: 'Studio Game 2D',
  game4d: 'Studio Game 4D',
  promptvideo: 'Studio Prompt Video',
  data: 'Studio Data Lokal',
  files: 'Studio Berkas',
  fileeditor: 'Studio File & Folder',
  arsipcdocx: 'Studio cdocx',
  arsipqoder: 'Studio Qoder',
  arsipgameku: 'Studio Gameku Retro SNES',
  arsiptekken: 'Studio Tekken 3 Recompiled',
  voice: 'Studio Suara',
  music: 'Music Lab',
  dakwah: 'Studio Naskah Dakwah',
  vibecoding: 'Studio Vibe Coding',
  appsscript: 'Studio Apps Script Live',
  videotrimmer: 'Studio Pemotong Video',
  doc: 'DocForge',
  surat: 'Studio Surat Menyurat',
  slide: 'Studio Slide',
  pdf: 'PDF Studio',
  wordstudio: 'Word Studio',
  excelstudio: 'Excel Studio',
  pptstudio: 'PPT Studio',
  accessstudio: 'Access Studio',
  jpgstudio: 'JPG Studio',
  audiostudio: 'Audio Studio',
  textstudio: 'Text Studio',
  archivestudio: 'Archive Studio',
  ringkas: 'Studio Ringkas & Poin',
  headline: 'Studio Variasi Headline',
  seo: 'Studio Meta SEO',
  json: 'Studio JSON Rapikan',
  srt: 'Studio Subtitle SRT',
  palet: 'Studio Palet Warna',
  level: 'Studio Peta Level',
  tabel: 'Studio Tabel CSV',
  daftar: 'Studio Daftar Isi',
  sitasi: 'Studio Sitasi',
  artifacts: 'Artefak',
  health: 'Periksa & Perbaiki',
  settings: 'Pengaturan',
  admin: 'Panel Admin',
};

export function describeRoute(r: RouteResult): string {  const p = r.primary;
  const target = p.kind === 'tab' ? `Tab «${p.tab}»${p.mode ? ` (mode ${p.mode})` : ''}` : `Mode «${p.mode}»`;
  return `${target} · keyakinan ${(p.confidence * 100).toFixed(0)}% — ${p.reason}`;
}
