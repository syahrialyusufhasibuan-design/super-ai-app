import type { WorkspaceTab } from './router';
import type { ModeId } from './types';

export type StudioEngine = Exclude<WorkspaceTab, 'home' | 'catalog' | 'karyawan' | 'artifacts' | 'health' | 'settings'>;

export interface StudioModule {
  id: string;
  number: number;
  title: string;
  description: string;
  categoryId: string;
  categoryLabel: string;
  domainId: string;
  domainLabel: string;
  intentId: string;
  variantId: string;
  engine: StudioEngine;
  mode?: ModeId;
  output: string;
  prompt: string;
  tags: string[];
}

interface Domain {
  id: string;
  label: string;
  context: string;
  tags: string[];
}

interface Category {
  id: string;
  label: string;
  domains: Domain[];
}

interface Intent {
  id: string;
  title: string;
  description: string;
  engine: StudioEngine;
  mode?: ModeId;
  output: string;
  goal: string;
  rule: string;
  tags: string[];
}

const CATEGORIES: Category[] = [
  {
    id: 'pemerintahan', label: 'Pemerintahan & Layanan', domains: [
      { id: 'desa', label: 'Pemerintahan Desa', context: 'layanan warga, musyawarah, APBDes, dan administrasi kampung', tags: ['desa', 'warga', 'layanan'] },
      { id: 'dinas-sosial', label: 'Dinas Sosial', context: 'bantuan sosial, data penerima, pendampingan, dan pelaporan kabupaten', tags: ['sosial', 'bansos', 'kabupaten'] },
      { id: 'kependudukan', label: 'Kependudukan & Catatan Sipil', context: 'KTP, KK, kelahiran, kematian, dan perubahan data', tags: ['kependudukan', 'catatan sipil', 'KTP'] },
      { id: 'keuangan-daerah', label: 'Keuangan Daerah', context: 'anggaran, realisasi,SPJ, transparansi, dan pertanggungjawaban', tags: ['APBD', 'SPJ', 'anggaran'] },
      { id: 'pelayanan-publik', label: 'Pelayanan Publik', context: 'permohonan, antrean, standar layanan, dan umpan balik masyarakat', tags: ['pelayanan', 'antrean', 'masyarakat'] },
      { id: 'perizinan', label: 'Perizinan & Investasi', context: 'izin usaha, persetujuan bangunan, dan kemudahan berinvestasi', tags: ['perizinan', 'izin', 'investasi'] },
      { id: 'pemberdayaan-masyarakat', label: 'Pemberdayaan Masyarakat', context: 'pelatihan warga, kelompok usaha, dan pendampingan komunitas', tags: ['pemberdayaan', 'warga', 'pendampingan'] },
      { id: 'pengadaan-barang', label: 'Pengadaan Barang & Jasa', context: 'spesifikasi, tender, kontrak, dan serah terima pekerjaan', tags: ['pengadaan', 'tender', 'kontrak'] },
      { id: 'hukum-ham', label: 'Hukum & HAM', context: 'peraturan, advokasi, mediasi, dan perlindungan hak warga', tags: ['hukum', 'HAM', 'mediasi'] },
      { id: 'kearsipan', label: 'Kearsipan & Tata Usaha', context: 'penomoran surat, klasifikasi arsip, dan retensi dokumen', tags: ['arsip', 'tata usaha', 'dokumen'] },
    ],
  },
  {
    id: 'pendidikan', label: 'Pendidikan & Penelitian', domains: [
      { id: 'sekolah', label: 'Sekolah Dasar & Menengah', context: 'kurikulum, administrasi kelas, penilaian, dan kegiatan siswa', tags: ['sekolah', 'siswa', 'kurikulum'] },
      { id: 'kampus', label: 'Perguruan Tinggi', context: 'akademik, penelitian, kemahasiswaan, dan publikasi', tags: ['kampus', 'mahasiswa', 'akademik'] },
      { id: 'guru', label: 'Pengembangan Guru', context: 'modul ajar, supervisi, komunitas belajar, dan karier guru', tags: ['guru', 'modul ajar', 'supervisi'] },
      { id: 'pelatihan', label: 'Pelatihan & Sertifikasi', context: 'kurikulum pelatihan, evaluasi, sertifikat, dan peserta', tags: ['pelatihan', 'sertifikasi', 'peserta'] },
      { id: 'riset', label: 'Riset & Publikasi', context: 'metode ilmiah, analisis data, sitasi, dan komunikasi hasil', tags: ['riset', 'publikasi', 'metode'] },
      { id: 'perpustakaan', label: 'Perpustakaan & Literasi', context: 'katalog koleksi, layanan baca, dan program literasi', tags: ['perpustakaan', 'literasi', 'koleksi'] },
      { id: 'bimbingan-konseling', label: 'Bimbingan & Konseling', context: 'pendampingan siswa, karier, dan kesehatan mental sekolah', tags: ['konseling', 'siswa', 'karier'] },
      { id: 'laboratorium', label: 'Laboratorium & Praktikum', context: 'panduan praktikum, keselamatan kerja, dan laporan uji', tags: ['laboratorium', 'praktikum', 'keselamatan'] },
      { id: 'beasiswa', label: 'Beasiswa & Karier Mahasiswa', context: 'pendaftaran beasiswa, magang, dan pengembangan karier', tags: ['beasiswa', 'magang', 'karier'] },
      { id: 'paud', label: 'Pendidikan Anak Usia Dini', context: 'bermain sambil belajar, perkembangan anak, dan kemitraan orang tua', tags: ['PAUD', 'anak', 'orang tua'] },
    ],
  },
  {
    id: 'kesehatan', label: 'Kesehatan & Sosial', domains: [
      { id: 'puskesmas', label: 'Puskesmas & Klinik', context: 'pelayanan pasien, imunisasi, rujukan, dan promosi kesehatan', tags: ['puskesmas', 'klinik', 'pasien'] },
      { id: 'rumah-sakit', label: 'Rumah Sakit', context: 'administrasi medis, mutu, keselamatan pasien, dan operasional', tags: ['rumah sakit', 'medis', 'mutu'] },
      { id: 'kesehatan-masyarakat', label: 'Kesehatan Masyarakat', context: 'surveilans, pencegahan, gizi, dan perilaku sehat', tags: ['kesehatan masyarakat', 'gizi', 'surveilans'] },
      { id: 'kesejahteraan', label: 'Kesejahteraan Sosial', context: 'keluarga rentan, perlindungan sosial, pemberdayaan, dan pemantauan', tags: ['kesejahteraan', 'keluarga', 'pemberdayaan'] },
      { id: 'disabilitas', label: 'Layanan Disabilitas', context: 'aksesibilitas, inklusi, alat bantu, dan pendampingan', tags: ['disabilitas', 'inklusi', 'aksesibilitas'] },
      { id: 'farmasi', label: 'Farmasi & Obat', context: 'stok obat, dosis, informasi obat, dan pelayanan resep', tags: ['farmasi', 'obat', 'resep'] },
      { id: 'gizi-klinis', label: 'Gizi Klinis', context: 'asupan gizi pasien, diet khusus, dan pemantauan tumbuh kembang', tags: ['gizi', 'diet', 'pasien'] },
      { id: 'kesehatan-jiwa', label: 'Kesehatan Jiwa', context: 'deteksi dini, dukungan psikososial, dan rujukan layanan jiwa', tags: ['kesehatan jiwa', 'psikososial', 'dukungan'] },
      { id: 'kebidanan', label: 'Kebidanan & Kesehatan Ibu Anak', context: 'kehamilan, persalinan, imunisasi, dan pemantauan balita', tags: ['kebidanan', 'ibu anak', 'balita'] },
      { id: 'jaminan-kesehatan', label: 'Jaminan Kesehatan', context: 'kepesertaan BPJS, klaim, rujukan, dan edukasi peserta', tags: ['BPJS', 'jaminan', 'klaim'] },
    ],
  },
  {
    id: 'usaha', label: 'Ekonomi & Usaha', domains: [
      { id: 'umkm', label: 'UMKM & Toko', context: 'produk, pemasaran, pencatatan, dan pertumbuhan usaha mikro', tags: ['UMKM', 'toko', 'pemasaran'] },
      { id: 'kuliner', label: 'Kuliner & F&B', context: 'menu, resep, food costing, layanan, dan promosi', tags: ['kuliner', 'F&B', 'menu'] },
      { id: 'keuangan', label: 'Keuangan & Perbankan', context: 'anggaran pribadi, tabungan, kredit, dan literasi keuangan', tags: ['keuangan', 'bank', 'anggaran'] },
      { id: 'koperasi', label: 'Koperasi', context: 'anggota, simpan pinjam, SHU, dan tata kelola', tags: ['koperasi', 'SHU', 'anggota'] },
      { id: 'pemasaran', label: 'Pemasaran & Penjualan', context: 'riset pasar, merek, kampanye, dan hubungan pelanggan', tags: ['pemasaran', 'penjualan', 'merek'] },
      { id: 'e-commerce', label: 'E-commerce & Marketplace', context: 'etika toko online, foto produk, ulasan, dan pengiriman', tags: ['e-commerce', 'marketplace', 'online'] },
      { id: 'waralaba', label: 'Waralaba & Kemitraan', context: 'paket kemitraan, standar gerai, dan pembinaan mitra', tags: ['waralaba', 'kemitraan', 'gerai'] },
      { id: 'agribisnis', label: 'Agribisnis & Rantai Pasok Pangan', context: 'harga panen, pengolahan hasil, dan distribusi pangan', tags: ['agribisnis', 'pangan', 'distribusi'] },
      { id: 'ekspor-impor', label: 'Ekspor & Impor', context: 'dokumen ekspor, bea cukai, dan pembeli luar negeri', tags: ['ekspor', 'impor', 'bea cukai'] },
      { id: 'rencana-bisnis', label: 'Perencanaan Bisnis', context: 'model bisnis, proyeksi keuangan, dan analisis pesaing', tags: ['rencana bisnis', 'proyeksi', 'model bisnis'] },
    ],
  },
  {
    id: 'teknik', label: 'Teknik & Industri', domains: [
      { id: 'perangkat-lunak', label: 'Perangkat Lunak', context: 'kode, arsitektur, pengujian, dan pemeliharaan sistem', tags: ['software', 'kode', 'sistem'] },
      { id: 'jaringan', label: 'Jaringan & Telekomunikasi', context: 'konektivitas, keamanan, pemantauan, dan layanan jaringan', tags: ['jaringan', 'telekomunikasi', 'keamanan'] },
      { id: 'manufaktur', label: 'Manufaktur', context: 'produksi, kualitas, perawatan mesin, dan rantai pasok', tags: ['manufaktur', 'produksi', 'kualitas'] },
      { id: 'konstruksi', label: 'Konstruksi & Bangunan', context: 'rencana kerja, anggaran, keselamatan, dan pengawasan proyek', tags: ['konstruksi', 'proyek', 'keselamatan'] },
      { id: 'energi', label: 'Energi & Kelistrikan', context: 'pemanfaatan energi, pemeliharaan, efisiensi, dan keberlanjutan', tags: ['energi', 'listrik', 'efisiensi'] },
      { id: 'otomasi-industri', label: 'Otomasi & Kendali Industri', context: 'PLC, sensor, robot lini produksi, dan pemantauan mesin', tags: ['otomasi', 'PLC', 'sensor'] },
      { id: 'kimia-industri', label: 'Kimia Industri', context: 'formulasi, keselamatan bahan kimia, dan pengendalian mutu', tags: ['kimia', 'formulasi', 'mutu'] },
      { id: 'sipil-air', label: 'Sumber Daya Air & Pengairan', context: 'irigasi, bendungan, drainase, dan pemeliharaan saluran', tags: ['pengairan', 'irigasi', 'drainase'] },
      { id: 'pertambangan', label: 'Pertambangan & Geologi', context: 'eksplorasi, keselamatan tambang, dan reklamasi lahan', tags: ['tambang', 'geologi', 'reklamasi'] },
      { id: 'robotika', label: 'Robotika & Elektronika', context: 'mikrokontroler, sensor, aktuator, dan pemrograman robot', tags: ['robotika', 'elektronika', 'mikrokontroler'] },
    ],
  },
  {
    id: 'kreatif', label: 'Media & Kreatif', domains: [
      { id: 'jurnalistik', label: 'Jurnalistik', context: 'berita, wawancara, verifikasi, dan penulisan fitur', tags: ['jurnalistik', 'berita', 'wawancara'] },
      { id: 'film', label: 'Film & Video', context: 'naskah, produksi, sinematografi, dan penyuntingan', tags: ['film', 'video', 'sinematografi'] },
      { id: 'animasi', label: 'Animasi & Komik', context: 'karakter, storyboard, gerak, dan serial animasi', tags: ['animasi', 'komik', 'storyboard'] },
      { id: 'musik', label: 'Musik & Audio', context: 'komposisi, aransemen, rekaman, dan produksi audio', tags: ['musik', 'audio', 'komposisi'] },
      { id: 'seni-desain', label: 'Seni & Desain', context: 'identitas visual, ilustrasi, tipografi, dan komunikasi visual', tags: ['seni', 'desain', 'visual'] },
      { id: 'periklanan', label: 'Periklanan & Kampanye Kreatif', context: 'big idea, naskah iklan, media sosial, dan evaluasi kampanye', tags: ['iklan', 'kampanye', 'kreatif'] },
      { id: 'fotografi', label: 'Fotografi', context: 'konsep foto, pencahayaan, komposisi, dan penyuntingan', tags: ['fotografi', 'kamera', 'pencahayaan'] },
      { id: 'podcast', label: 'Podcast & Audio Digital', context: 'riset episode, naskah wawancara, dan distribusi podcast', tags: ['podcast', 'episode', 'audio'] },
      { id: 'penerbitan', label: 'Penerbitan & Editorial', context: 'naskah buku, penyuntingan, tata letak, dan promosi terbitan', tags: ['penerbitan', 'buku', 'editorial'] },
      { id: 'konten-digital', label: 'Konten Digital & Media Sosial', context: 'kalender konten, tren, komunitas, dan analisis jangkauan', tags: ['konten', 'media sosial', 'jangkauan'] },
    ],
  },
  {
    id: 'sains', label: 'Sains & Lingkungan', domains: [
      { id: 'statistika', label: 'Statistika', context: 'pengumpulan data, uji statistik, visualisasi, dan interpretasi', tags: ['statistika', 'data', 'visualisasi'] },
      { id: 'sains-data', label: 'Sains Data', context: 'data, model, validasi, dan komunikasi temuan', tags: ['sains data', 'model', 'validasi'] },
      { id: 'lingkungan', label: 'Lingkungan Hidup', context: 'pengelolaan sampah, polusi, konservasi, dan edukasi', tags: ['lingkungan', 'sampah', 'konservasi'] },
      { id: 'pertanian', label: 'Pertanian & Perkebunan', context: 'tanaman, budidaya, hasil panen, dan kemitraan tani', tags: ['pertanian', 'panen', 'tani'] },
      { id: 'kelautan', label: 'Kelautan & Perikanan', context: 'nelayan, budidaya, pesisir, dan sumber daya laut', tags: ['kelautan', 'perikanan', 'pesisir'] },
      { id: 'astronomi', label: 'Astronomi & Antariksa', context: 'pengamatan langit, kalender, dan edukasi antariksa', tags: ['astronomi', 'langit', 'antariksa'] },
      { id: 'fisika', label: 'Fisika & Pengukuran', context: 'besaran, alat ukur, percobaan, dan analisis galat', tags: ['fisika', 'pengukuran', 'percobaan'] },
      { id: 'kimia', label: 'Kimia & Analisis Zat', context: 'reaksi, larutan, analisis bahan, dan keselamatan laboratorium', tags: ['kimia', 'larutan', 'analisis'] },
      { id: 'biologi', label: 'Biologi & Keanekaragaman Hayati', context: 'ekosistem, klasifikasi makhluk hidup, dan konservasi', tags: ['biologi', 'ekosistem', 'konservasi'] },
      { id: 'kebencanaan', label: 'Kebencanaan & Mitigasi', context: 'peta risiko, peringatan dini, evakuasi, dan rehabilitasi', tags: ['bencana', 'mitigasi', 'evakuasi'] },
    ],
  },
  {
    id: 'sosial-budaya', label: 'Sosial & Budaya', domains: [
      { id: 'budaya', label: 'Budaya & Tradisi', context: 'adat, warisan budaya, festival, dan pelestarian', tags: ['budaya', 'tradisi', 'festival'] },
      { id: 'sejarah', label: 'Sejarah', context: 'kronologi, sumber sejarah, dan interpretasi peristiwa', tags: ['sejarah', 'kronologi', 'sumber'] },
      { id: 'sastra', label: 'Sastra & Bahasa', context: 'karya sastra, bahasa, terjemahan, dan apresiasi', tags: ['sastra', 'bahasa', 'terjemahan'] },
      { id: 'olahraga', label: 'Olahraga', context: 'latihan, kompetisi, pemulihan, dan sportivitas', tags: ['olahraga', 'latihan', 'kompetisi'] },
      { id: 'pariwisata', label: 'Pariwisata', context: 'destinasi, pengalaman wisata, budaya lokal, dan promosi', tags: ['pariwisata', 'destinasi', 'wisata'] },
      { id: 'kuliner-tradisional', label: 'Kuliner Tradisional', context: 'resep warisan, cerita di balik hidangan, dan promosi kuliner daerah', tags: ['kuliner daerah', 'resep', 'warisan'] },
      { id: 'bahasa-daerah', label: 'Bahasa & Aksara Daerah', context: 'kamus, percakapan, pelestarian bahasa, dan aksara lokal', tags: ['bahasa daerah', 'aksara', 'pelestarian'] },
      { id: 'keagamaan', label: 'Kegiatan Keagamaan & Sosial', context: 'kajian, kegiatan rumah ibadah, dan bakti sosial', tags: ['keagamaan', 'kajian', 'sosial'] },
      { id: 'kepemudaan', label: 'Kepemudaan & Organisasi', context: 'kegiatan pemuda, kepengurusan organisasi, dan regenerasi', tags: ['pemuda', 'organisasi', 'regenerasi'] },
      { id: 'filantropi', label: 'Filantropi & Donasi', context: 'penggalangan dana, laporan donasi, dan pengelolaan relawan', tags: ['donasi', 'filantropi', 'penggalangan'] },
    ],
  },
  {
    id: 'infrastruktur', label: 'Infrastruktur & Logistik', domains: [
      { id: 'transportasi', label: 'Transportasi', context: 'rute, keamanan, jadwal, dan layanan perjalanan', tags: ['transportasi', 'rute', 'jadwal'] },
      { id: 'logistik', label: 'Logistik & Pergudangan', context: 'persediaan, pengiriman, gudang, dan distribusi', tags: ['logistik', 'gudang', 'distribusi'] },
      { id: 'otomotif', label: 'Otomotif', context: 'kendaraan, perawatan, keselamatan, dan layanan bengkel', tags: ['otomotif', 'kendaraan', 'bengkel'] },
      { id: 'peternakan', label: 'Peternakan', context: 'ternak, pakan, kesehatan hewan, dan hasil usaha', tags: ['peternakan', 'ternak', 'pakan'] },
      { id: 'kehutanan', label: 'Kehutanan', context: 'hutan, biodiversitas, pemanfaatan, dan konservasi', tags: ['kehutanan', 'hutan', 'biodiversitas'] },
      { id: 'perumahan', label: 'Perumahan & Permukiman', context: 'renovasi rumah, tata permukiman, dan fasilitas umum', tags: ['perumahan', 'permukiman', 'renovasi'] },
      { id: 'perkebunan', label: 'Perkebunan', context: 'budidaya tanaman tahunan, panen, dan pengolahan hasil kebun', tags: ['perkebunan', 'kebun', 'panen'] },
      { id: 'budidaya-ikan', label: 'Budidaya Ikan & Akuakultur', context: 'kolam, pakan, kualitas air, dan pemasaran hasil budidaya', tags: ['budidaya', 'kolam', 'akuakultur'] },
      { id: 'tata-kota', label: 'Tata Kota & Perencanaan Wilayah', context: 'ruang publik, zonasi, transportasi kota, dan partisipasi warga', tags: ['tata kota', 'wilayah', 'zonasi'] },
      { id: 'keselamatan-kerja', label: 'Keselamatan & Kesehatan Kerja', context: 'identifikasi bahaya, APD, prosedur darurat, dan inspeksi', tags: ['K3', 'keselamatan', 'APD'] },
    ],
  },
  {
    id: 'gaya-hidup', label: 'Gaya Hidup & Komunitas', domains: [
      { id: 'mode', label: 'Mode & Busana', context: 'tren, koleksi, produksi, dan bisnis fashion', tags: ['mode', 'busana', 'fashion'] },
      { id: 'kecantikan', label: 'Kecantikan & Perawatan', context: 'produk, perawatan, edukasi, dan layanan', tags: ['kecantikan', 'perawatan', 'produk'] },
      { id: 'rumah-tangga', label: 'Rumah Tangga', context: 'anggaran, keamanan rumah, kebersihan, dan organisasi', tags: ['rumah tangga', 'anggaran', 'keamanan'] },
      { id: 'komunitas', label: 'Komunitas & Relawan', context: 'keanggotaan, kegiatan, relawan, dan kolaborasi', tags: ['komunitas', 'relawan', 'kolaborasi'] },
      { id: 'kehidupan-personal', label: 'Kehidupan Personal', context: 'kebiasaan, perencanaan, motivasi, dan keseimbangan', tags: ['personal', 'kebiasaan', 'perencanaan'] },
      { id: 'kuliner-rumahan', label: 'Kuliner Rumahan', context: 'menu harian, belanja dapur, dan olahan bahan sederhana', tags: ['masakan', 'menu harian', 'dapur'] },
      { id: 'kebugaran', label: 'Kebugaran & Kesehatan Harian', context: 'olahraga rutin, tidur, hidrasi, dan pemulihan tubuh', tags: ['kebugaran', 'olahraga', 'tidur'] },
      { id: 'pengasuhan-anak', label: 'Pengasuhan Anak', context: 'pola asuh, kegiatan belajar di rumah, dan komunikasi keluarga', tags: ['pengasuhan', 'anak', 'keluarga'] },
      { id: 'keuangan-keluarga', label: 'Keuangan Keluarga', context: 'anggaran rumah tangga, dana darurat, dan rencana tabungan', tags: ['keuangan keluarga', 'tabungan', 'anggaran'] },
      { id: 'gaya-hidup-minimalis', label: 'Gaya Hidup Minimalis', context: 'merapikan barang, belanja bijak, dan keseimbangan hidup', tags: ['minimalis', 'rapi', 'bijak'] },
    ],
  },
];

const INTENTS: Intent[] = [
  { id: 'asisten', title: 'Asisten', description: 'Tanya jawab dan pendampingan khusus bidang', engine: 'chat', mode: 'chat', output: 'jawaban terstruktur, langkah, dan contoh', goal: 'Jawab kebutuhan pengguna dengan langkah yang bisa langsung dipakai.', rule: 'Sampaikan batas pengetahuan dan jangan mengarang data.', tags: ['asisten', 'konsultasi'] },
  { id: 'riset', title: 'Riset', description: 'Kumpulkan dan bandingkan sumber terpercaya', engine: 'search', mode: 'research', output: 'ringkasan bersumber dan daftar referensi', goal: 'Riset topik terbaru dan relevan untuk bidang ini.', rule: 'Utamakan sumber resmi, cantumkan tautan, dan bedakan fakta dari opini.', tags: ['riset', 'sumber'] },
  { id: 'laporan', title: 'Studio Laporan', description: 'Susun laporan formal yang siap diedit', engine: 'doc', mode: 'research', output: 'laporan PDF/DOCX dengan ringkasan dan lampiran', goal: 'Susun kerangka laporan lengkap beserta contoh isi.', rule: 'Gunakan bahasa formal, data contoh diberi label, dan sisakan kolom penggantian.', tags: ['laporan', 'dokumen'] },
  { id: 'proposal', title: 'Studio Proposal', description: 'Rancang proposal kegiatan atau pendanaan', engine: 'doc', output: 'proposal dengan latar belakang, tujuan, anggaran, dan jadwal', goal: 'Buat proposal yang logis, terukur, dan mudah ditinjau.', rule: 'Anggaran berupa tabel contoh dan tandai asumsi dengan jelas.', tags: ['proposal', 'kegiatan'] },
  { id: 'surat', title: 'Studio Surat', description: 'Draf surat resmi dengan nada yang tepat', engine: 'surat', output: 'surat resmi siap pratinjau dan ekspor DOCX/PDF', goal: 'Tulis isi surat yang sopan, jelas, dan tidak bertele-tele.', rule: 'Sisakan tanda tangan, tanggal, nomor, dan nama penerima sebagai kolom.', tags: ['surat', 'administrasi'] },
  { id: 'presentasi', title: 'Studio Presentasi', description: 'Ubah topik menjadi deck ringkas', engine: 'slide', output: 'presentasi 8–12 slide dengan poin dan catatan pembicara', goal: 'Buat alur presentasi yang mudah dipahami audiens umum.', rule: 'Satu ide utama per slide, sertakan contoh visual, dan tutup dengan langkah berikutnya.', tags: ['presentasi', 'slide'] },
  { id: 'pelatihan', title: 'Studio Pelatihan', description: 'Rancang modul belajar dan agenda pelatihan', engine: 'slide', output: 'materi pelatihan, latihan, dan evaluasi', goal: 'Susun sesi belajar bertahap dengan tujuan terukur.', rule: 'Bedakan materi, praktik, dan evaluasi; sertakan estimasi waktu.', tags: ['pelatihan', 'modul'] },
  { id: 'aplikasi', title: 'Studio Aplikasi', description: 'Bangun aplikasi web kecil untuk kebutuhan bidang', engine: 'app', mode: 'builder', output: 'aplikasi HTML satu halaman dengan pratinjau hidup', goal: 'Rancang aplikasi praktis yang menyimpan data di perangkat.', rule: 'Responsif 390px, tanpa alert, validasi di halaman, dan ekspor CSV bila memungkinkan.', tags: ['aplikasi', 'web'] },
  { id: 'kode', title: 'Studio Kode', description: 'Prototipe kode TypeScript yang dapat diuji', engine: 'coder', mode: 'coder', output: 'kode modular, pengujian, dan catatan integrasi', goal: 'Buat solusi kode kecil dengan kontrak input/output yang jelas.', rule: 'Jangan mengarang dependensi; sertakan cara menjalankan dan kasus uji.', tags: ['kode', 'TypeScript'] },
  { id: 'vibecoding', title: 'Studio Vibe Coding', description: 'Bangun aplikasi berbasis vibe dan iterasi cepat', engine: 'aicode', mode: 'coder', output: 'kode aplikasi siap pratinjau dengan vibe yang konsisten', goal: 'Bangun aplikasi dari deskripsi singkat dengan iterasi cepat.', rule: 'Tulis kode bersih, uji di pratinjau, dan perbaiki dengan cepat.', tags: ['vibe coding', 'aplikasi', 'iterasi'] },
  { id: 'desain', title: 'Studio Desain', description: 'Cetak biru antarmuka dan sistem visual', engine: 'design', mode: 'design', output: 'cetak biru layar, token desain, dan checklist aksesibilitas', goal: 'Rancang pengalaman pengguna yang sederhana dan inklusif.', rule: 'Sertakan hierarki, state kosong/error, kontras, dan target sentuh.', tags: ['desain', 'UI/UX'] },
  { id: 'game', title: 'Studio Game 3D', description: 'Game edukasi atau simulasi berbasis web', engine: 'game', mode: 'game', output: 'game browser dengan aturan, skor, dan kontrol nyata', goal: 'Buat game yang dapat dimainkan dan mengajarkan topik bidang.', rule: 'Kontrol harus terlihat, aturan kemenangan jelas, dan tidak ada tombol palsu.', tags: ['game', 'edukasi'] },
  { id: 'gambar', title: 'Studio Gambar', description: 'Poster, ilustrasi, atau konsep visual', engine: 'image', mode: 'image', output: 'prompt gambar dan varian visual', goal: 'Ciptakan konsep visual yang sesuai konteks bidang.', rule: 'Sebut subjek, komposisi, cahaya, gaya, dan teks yang harus dibaca; hindari logo palsu.', tags: ['gambar', 'visual'] },
  { id: 'reel', title: 'Studio Reel', description: 'Storyboard video pendek untuk audiens digital', engine: 'video', mode: 'video', output: 'storyboard reel dengan narasi dan keyframe', goal: 'Buat alur video pendek yang informatif dan menarik.', rule: 'Hook di 3 detik pertama, satu pesan utama, dan ajakan bertindak di akhir.', tags: ['reel', 'video pendek'] },
  { id: 'film', title: 'Studio Film', description: 'Naskah, shot list, dan animatik pendek', engine: 'film', mode: 'video', output: 'proyek film dengan adegan, shot, dan prompt visual', goal: 'Ceritakan satu konflik sederhana yang berlatar bidang ini.', rule: 'Tokoh konsisten, lokasi jelas, dan setiap shot memiliki tujuan cerita.', tags: ['film', 'shot list'] },
  { id: 'animasi', title: 'Studio Animasi 2D', description: 'Animatik atau serial animasi edukatif', engine: 'animation', mode: 'video', output: 'proyek animasi dengan adegan dan keyframe demo', goal: 'Jelaskan topik melalui gerakan dan perubahan adegan.', rule: 'Gerakan harus mendukung pemahaman, bukan sekadar dekorasi.', tags: ['animasi', 'animatik'] },
  { id: 'prompt-video', title: 'Studio Prompt Video', description: 'Prompt sinematik dengan kontinuitas lengkap', engine: 'promptvideo', mode: 'video', output: 'prompt per adegan, character bible, dan negative prompt', goal: 'Rancang video sinematik dengan identitas visual yang konsisten.', rule: 'Sertakan karakter, lokasi, kamera, cahaya, audio, dan END FRAME.', tags: ['prompt video', 'sinematik'] },
  { id: 'narasi', title: 'Studio Narasi', description: 'Teks pembacaan untuk suara atau podcast', engine: 'voice', mode: 'audio', output: 'naskah narasi siap dibaca dan diekspor audio', goal: 'Tulis naskah lisan yang enak didengar dan mudah dipahami.', rule: 'Kalimat pendek, jeda ditandai, angka dieja bila perlu, dan tanpa jargon berlebihan.', tags: ['narasi', 'audio'] },
  { id: 'musik', title: 'Studio Musik', description: 'Lagu atau identitas audio untuk bidang', engine: 'music', mode: 'audio', output: 'konsep lagu, lirik, dan spesifikasi audio', goal: 'Ciptakan musik yang sesuai suasana topik.', rule: 'Sebut genre, BPM, nada, suasana, struktur, dan instruksi vokal.', tags: ['musik', 'lagu'] },
  { id: 'dakwah', title: 'Studio Naskah Dakwah', description: 'Naskah pembelajaran dakwah dan ceramah', engine: 'voice', mode: 'audio', output: 'naskah siap dipakai untuk ceramah, podcast, atau video edukasi', goal: 'Tulis naskah yang jelas, logis, dan mudah dipahami audiens.', rule: 'Kalimat pendek, jeda ditandai, angka dieja, dan tanpa jargon berlebihan.', tags: ['dakwah', 'naskah', 'ceramah'] },
  { id: 'appsscript', title: 'Studio Apps Script Live', description: 'Buat konten live streaming dengan integrasi Google Apps Script', engine: 'aicode', mode: 'video', output: 'skrip Apps Script live + testimoni + video preview', goal: 'Rancang sesi live streaming yang interaktif dengan kode Apps Script otomatis.', rule: 'Sertakan diagram ekosistem, testimoni peserta, dan progress bar interaktif.', tags: ['appsscript', 'live', 'streaming'] },
  { id: 'videotrimmer', title: 'Studio Pemotong Video', description: 'Rencana pemotongan video berdasarkan rentang waktu', engine: 'video', mode: 'video', output: 'rencana pemotongan video dengan segmen waktu', goal: 'Potong video pada rentang waktu yang tepat.', rule: 'Tentukan mulai dan selesai dalam detik.', tags: ['video', 'pemotong', 'trim'] },
  { id: 'analisis', title: 'Studio Analisis', description: 'Pecah persoalan dan verifikasi perhitungan', engine: 'reason', mode: 'reason', output: 'rencana analisis, verifier, dan kesimpulan terukur', goal: 'Analisis persoalan dengan asumsi dan langkah verifikasi.', rule: 'Pisahkan fakta, asumsi, dan simpulan; sertakan angka contoh yang bisa dihitung.', tags: ['analisis', 'verifikasi'] },
  { id: 'rencana', title: 'Studio Rencana', description: 'Roadmap, checklist, dan tindak lanjut', engine: 'reason', mode: 'reason', output: 'rencana 30 hari dengan prioritas, penanggung jawab, dan indikator', goal: 'Ubah topik menjadi rencana aksi yang realistis.', rule: 'Urutkan berdasarkan dampak dan usaha, tentukan indikator selesai, dan tandai risiko.', tags: ['rencana', 'roadmap'] },
  { id: 'terjemahan', title: 'Studio Terjemahan', description: 'Terjemahkan teks dan dokumen ke bahasa lain dengan hasil wajar', engine: 'translate', output: 'terjemahan siap sunting dalam TXT/Markdown/Word/PDF/Excel', goal: 'Terjemahkan teks bidang ini ke bahasa yang diminta pengguna dengan makna dan nada yang tetap tepat.', rule: 'Pertahankan format, nama, angka, dan istilah khusus; sebutkan istilah yang sulit dipadankan.', tags: ['terjemahan', 'bahasa'] },
  { id: 'catatan', title: 'Studio Catatan', description: 'Susun catatan dan notulen rapat yang rapi', engine: 'notes', output: 'notulen Markdown dengan poin bahasan, keputusan, dan tindak lanjut', goal: 'Ubah topik atau kegiatan bidang ini menjadi catatan yang mudah dibaca dan ditindaklanjuti.', rule: 'Pakai judul, daftar poin, penanggung jawab, dan tenggat; tandai bagian yang masih perlu diisi.', tags: ['catatan', 'notulen'] },
  { id: 'edit-foto', title: 'Studio Edit Foto', description: 'Rapikan foto kegiatan untuk laporan atau publikasi', engine: 'photo', output: 'foto rapi hasil putar, potong, resize, dan penyesuaian cahaya', goal: 'Siapkan panduan mengedit foto bidang ini: apa yang diputar, dipotong, dan disesuaikan.', rule: 'Jangan mengubah isi foto secara berlebihan; jaga wajah dan dokumen tetap terbaca.', tags: ['foto', 'edit'] },
  { id: 'data', title: 'Studio Data', description: 'Bersihkan dan analisis tabel data lokal', engine: 'data', output: 'tabel bersih, statistik kolom, grafik, dan laporan HTML/CSV/JSON', goal: 'Olah data bidang ini: bersihkan duplikat, periksa kolom penting, dan simpulkan temuan utama.', rule: 'Sebutkan sumber data, jumlah baris, kolom yang kosong, dan batas kesimpulan dari data contoh.', tags: ['data', 'tabel'] },
  { id: 'berkas', title: 'Studio Berkas', description: 'Konversi berkas Word, Excel, gambar, audio, dan arsip di perangkat', engine: 'files', output: 'berkas hasil konversi lokal tanpa mengubah berkas asli', goal: 'Siapkan berkas bidang ini ke format yang diminta: Word/PDF, Excel/CSV, gambar, audio, atau ZIP.', rule: 'Periksa dulu nama, jenis, dan ukuran berkas; jangan menimpa berkas asli.', tags: ['berkas', 'konversi'] },
  { id: 'editor-berkas', title: 'Studio File & Folder', description: 'Rapikan folder kerja dan sunting berkas teks, Word, Excel, atau PDF', engine: 'fileeditor', output: 'workspace rapi: pohon folder, berkas teks yang disunting, ekspor ZIP/DOCX/PDF/XLSX', goal: 'Susun struktur folder bidang ini: berkas apa saja yang perlu ada, nama yang konsisten, dan isi yang perlu disunting.', rule: 'Jelaskan langkah impor, ganti nama, salin, pindah, sunting, dan ekspor; jangan menghapus berkas asli tanpa persetujuan.', tags: ['berkas', 'folder'] },
  { id: 'pdf', title: 'Studio PDF', description: 'Kompres, gabung, pisah, beri nomor, dan watermark PDF', engine: 'pdf', output: 'PDF siap kirim yang lebih ringan atau terpisah per bagian', goal: 'Siapkan langkah mengolah PDF bidang ini: kompres, gabung, pisah, nomor halaman, atau watermark.', rule: 'Sebut urutan halaman dan bagian yang dipisah; periksa hasil sebelum mengirim.', tags: ['pdf', 'dokumen'] },
  { id: 'email', title: 'Studio Email', description: 'Draf email yang jelas dan sopan', engine: 'chat', mode: 'chat', output: 'draf email dengan subjek, isi, dan lampiran yang disarankan', goal: 'Tulis email yang singkat, sopan, dan langsung ke inti.', rule: 'Sertakan subjek, sapaan, isi, dan penutup; tandai bagian yang perlu diisi.', tags: ['email', 'korespondensi'] },
  { id: 'memo', title: 'Studio Memo Internal', description: 'Catatan resmi untuk tim atau atasan', engine: 'chat', mode: 'chat', output: 'memo internal dengan maksud, latar, dan tindakan lanjutan', goal: 'Sampaikan satu keputusan atau permintaan tanpa bertele-tele.', rule: 'Gunakan format kepala memo, ringkas, dan sebutkan penerima serta tenggat.', tags: ['memo', 'internal'] },
  { id: 'pengumuman', title: 'Studio Pengumuman', description: 'Pengumuman acara, aturan, atau perubahan layanan', engine: 'chat', mode: 'chat', output: 'teks pengumuman siap sebar dengan inti dan tenggat yang jelas', goal: 'Buat pengumuman yang mudah dibaca dan tidak menimbulkan salah tafsir.', rule: 'Sebut siapa, apa, kapan, di mana, dan langkah yang harus dilakukan.', tags: ['pengumuman', 'informasi'] },
  { id: 'artikel', title: 'Studio Artikel', description: 'Artikel populer atau blog yang mudah dibaca', engine: 'chat', mode: 'chat', output: 'artikel dengan judul, pembuka, isi, dan penutup', goal: 'Tulis artikel yang informatif untuk pembaca awam.', rule: 'Mulai dari masalah pembaca, gunakan subjudul, dan beri contoh nyata berlabel.', tags: ['artikel', 'tulisan'] },
  { id: 'media-sosial', title: 'Studio Konten Media Sosial', description: 'Caption dan ide unggahan media sosial', engine: 'copywriting', output: 'caption, utas, dan ide unggahan siap tempel', goal: 'Buat konten media sosial yang singkat dan memicu interaksi wajar.', rule: 'Sesuaikan nada dengan kanal, pakai tagar terbatas, dan jangan menjanjikan hal berlebihan.', tags: ['media sosial', 'konten'] },
  { id: 'siaran-pers', title: 'Studio Siaran Pers', description: 'Rilis berita resmi untuk media', engine: 'doc', output: 'siaran pers dengan judul, kutipan, dan informasi kontak', goal: 'Susun rilis berita yang faktual dan mudah dikutip media.', rule: 'Terapkan piramida terbalik, kutipan berlabel contoh, dan cantumkan kontak narahubung.', tags: ['siaran pers', 'media'] },
  { id: 'ringkasan', title: 'Studio Ringkasan', description: 'Ringkas dokumen atau bahan panjang', engine: 'chat', mode: 'chat', output: 'ringkasan bertingkat: inti, poin penting, dan tindak lanjut', goal: 'Ringkas bahan panjang tanpa menghilangkan informasi penting.', rule: 'Pisahkan inti, poin pendukung, angka penting, dan hal yang belum jelas.', tags: ['ringkasan', 'dokumen'] },
  { id: 'faq', title: 'Studio FAQ', description: 'Pertanyaan yang sering diajukan dan jawabannya', engine: 'chat', mode: 'chat', output: 'daftar FAQ dengan jawaban singkat dan rujukan tindakan', goal: 'Kumpulkan pertanyaan wajar pengguna dan jawab dengan bahasa jelas.', rule: 'Kelompokkan per topik, jawab langsung, dan tandai jawaban yang butuh verifikasi.', tags: ['faq', 'layanan'] },
  { id: 'sop', title: 'Studio SOP', description: 'Prosedur standar yang bisa diikuti staf', engine: 'doc', output: 'SOP dengan tujuan, ruang lingkup, langkah, dan catatan mutu', goal: 'Ubah alur kerja menjadi SOP yang jelas dan dapat diperiksa.', rule: 'Sebut penanggung jawab, batas waktu, dan bukti yang harus disimpan.', tags: ['SOP', 'prosedur'] },
  { id: 'checklist', title: 'Studio Checklist', description: 'Daftar periksa kegiatan atau mutu', engine: 'notes', output: 'checklist Markdown yang bisa dicentang dan dibagikan', goal: 'Susun daftar periksa agar kegiatan tidak ada yang terlewat.', rule: 'Bagi per tahap, tulis butir yang bisa diukur, dan beri kolom penanggung jawab.', tags: ['checklist', 'kontrol'] },
  { id: 'formulir', title: 'Studio Formulir', description: 'Formulir isian yang bisa dipakai di browser', engine: 'app', mode: 'builder', output: 'aplikasi formulir HTML dengan validasi dan rekap data', goal: 'Buat formulir praktis yang menyimpan jawaban di perangkat.', rule: 'Label setiap kolom, validasi isian wajib, dan sediakan tombol ekspor data.', tags: ['formulir', 'aplikasi'] },
  { id: 'kuesioner', title: 'Studio Kuesioner', description: 'Pertanyaan survei dengan skala dan cara membaca hasil', engine: 'doc', output: 'kuesioner lengkap dengan skala, petunjuk, dan tabel rekap', goal: 'Susun kuesioner yang pertanyaannya netral dan tidak menggiring.', rule: 'Hindari pertanyaan ganda, sebutkan tujuan survei, dan jaga kerahasiaan responden.', tags: ['kuesioner', 'survei'] },
  { id: 'wawancara', title: 'Studio Panduan Wawancara', description: 'Daftar pertanyaan dan alur wawancara', engine: 'chat', mode: 'chat', output: 'panduan wawancara dengan pertanyaan pembuka, inti, dan penutup', goal: 'Siapkan wawancara yang runtut dan menghargai narasumber.', rule: 'Mulai dari pertanyaan mudah, gali dengan pertanyaan terbuka, dan catat izin kutipan.', tags: ['wawancara', 'pertanyaan'] },
  { id: 'pidato', title: 'Studio Pidato', description: 'Naskah pidato atau sambutan acara', engine: 'chat', mode: 'chat', output: 'naskah pidato dengan pembuka, isi, dan penutup yang berkesan', goal: 'Tulis pidato yang terdengar alami saat dibacakan.', rule: 'Kalimat pendek, sapaan sesuai audiens, dan durasi wajar sesuai permintaan.', tags: ['pidato', 'sambutan'] },
  { id: 'evaluasi', title: 'Studio Evaluasi Program', description: 'Ukur hasil kegiatan dan temukan perbaikan', engine: 'reason', mode: 'reason', output: 'kerangka evaluasi dengan indikator, bukti, dan rekomendasi', goal: 'Nilai program secara jujur berdasarkan bukti yang tersedia.', rule: 'Pisahkan capaian, kendala, dan rekomendasi; tandai data yang masih contoh.', tags: ['evaluasi', 'program'] },
  { id: 'audit', title: 'Studio Audit Internal', description: 'Periksa kesesuaian prosedur dan bukti', engine: 'doc', output: 'rencana dan temuan audit dengan bukti serta tindakan perbaikan', goal: 'Susun langkah audit internal yang rapi dan dapat ditelusuri.', rule: 'Bedakan temuan, kriteria, bukti, dan rekomendasi; jangan menuduh tanpa bukti.', tags: ['audit', 'kepatuhan'] },
  { id: 'risiko', title: 'Studio Analisis Risiko', description: 'Temukan risiko, dampak, dan cara menguranginya', engine: 'reason', mode: 'reason', output: 'daftar risiko dengan peluang, dampak, dan mitigasi', goal: 'Bantu pengguna melihat risiko utama dan rencana pengurangannya.', rule: 'Beri skala peluang dan dampak sederhana, lalu urutkan dari yang terbesar.', tags: ['risiko', 'mitigasi'] },
  { id: 'anggaran', title: 'Studio Anggaran', description: 'Susun anggaran dan rincian biaya', engine: 'doc', output: 'tabel anggaran dengan rincian, total, dan catatan asumsi', goal: 'Buat anggaran yang masuk akal dan mudah diperiksa.', rule: 'Tandai harga sebagai contoh, tampilkan total, dan sebutkan pos tak terduga.', tags: ['anggaran', 'biaya'] },
  { id: 'proyeksi', title: 'Studio Proyeksi', description: 'Hitung perkiraan angka dan skenario', engine: 'data', output: 'tabel proyeksi dengan skenario dan asumsi yang terlihat', goal: 'Susun proyeksi sederhana dari data atau asumsi yang diberikan.', rule: 'Tulis rumus dan asumsi, tampilkan skenario rendah-sedang-tinggi, dan beri batas ketepatan.', tags: ['proyeksi', 'angka'] },
  { id: 'peta-pikiran', title: 'Studio Peta Pikiran', description: 'Susun ide bercabang dalam teks rapi', engine: 'notes', output: 'peta pikiran Markdown bertingkat dengan cabang dan contoh', goal: 'Bantu pengguna memecah satu topik menjadi cabang yang jelas.', rule: 'Satu ide per baris, gunakan indentasi konsisten, dan tandai cabang yang belum pasti.', tags: ['peta pikiran', 'ide'] },
  { id: 'kronologi', title: 'Studio Kronologi', description: 'Urutkan peristiwa dengan tanggal dan bukti', engine: 'notes', output: 'garis waktu Markdown dengan tanggal, peristiwa, dan sumber', goal: 'Rapikan peristiwa menjadi kronologi yang mudah dicek.', rule: 'Tulis tanggal seakurat mungkin, tandai yang masih perkiraan, dan cantumkan sumber.', tags: ['kronologi', 'waktu'] },
  { id: 'daftar-pustaka', title: 'Studio Daftar Pustaka', description: 'Daftar rujukan dengan format konsisten', engine: 'chat', mode: 'chat', output: 'daftar pustaka rapi dengan format seragam', goal: 'Bantu menyusun daftar rujukan dari sumber yang diberikan pengguna.', rule: 'Jangan mengarang buku atau tautan; tandai entri yang belum lengkap datanya.', tags: ['pustaka', 'referensi'] },
  { id: 'perbandingan', title: 'Studio Perbandingan Opsi', description: 'Bandingkan pilihan dengan kriteria jelas', engine: 'reason', mode: 'reason', output: 'tabel perbandingan opsi dengan bobot kriteria dan rekomendasi', goal: 'Bantu memilih opsi dengan alasan yang terbuka.', rule: 'Sebut kriteria, bobot, kelebihan, kekurangan, dan syarat keputusan.', tags: ['perbandingan', 'pilihan'] },
  { id: 'studi-kasus', title: 'Studio Studi Kasus', description: 'Ceritakan masalah, tindakan, dan hasil', engine: 'doc', output: 'studi kasus dengan latar, masalah, tindakan, hasil, dan pelajaran', goal: 'Tulis studi kasus yang jujur dan bisa dipelajari orang lain.', rule: 'Pisahkan fakta dan contoh, tampilkan angka penting, dan sebutkan batas keberhasilan.', tags: ['studi kasus', 'pelajaran'] },
  { id: 'tolok-ukur', title: 'Studio Tolok Ukur', description: 'Bandingkan capaian dengan standar', engine: 'reason', mode: 'reason', output: 'tabel tolok ukur dengan indikator, nilai, dan celah perbaikan', goal: 'Bantu pengguna mengukur posisi dibanding standar yang relevan.', rule: 'Sebut sumber standar bila ada, tandai asumsi, dan fokus pada celah yang bisa ditindak.', tags: ['tolok ukur', 'standar'] },
  { id: 'kurikulum', title: 'Studio Kurikulum', description: 'Susun urutan materi dan capaian belajar', engine: 'slide', output: 'kerangka kurikulum dengan tujuan, materi, dan evaluasi', goal: 'Rancang kurikulum bertahap yang capaiannya terukur.', rule: 'Mulai dari capaian akhir, pecah per pekan atau sesi, dan sertakan cara menilai.', tags: ['kurikulum', 'belajar'] },
  { id: 'modul-ajar', title: 'Studio Modul Ajar', description: 'Modul belajar siap pakai untuk pengajar', engine: 'slide', output: 'modul ajar dengan tujuan, kegiatan, latihan, dan penilaian', goal: 'Buat modul ajar yang mudah diikuti guru atau pelatih.', rule: 'Sertakan pemanasan, materi inti, praktik, dan penutup dengan durasi wajar.', tags: ['modul ajar', 'mengajar'] },
  { id: 'kuis', title: 'Studio Kuis Interaktif', description: 'Kuis atau latihan yang bisa dijalankan di browser', engine: 'app', mode: 'builder', output: 'aplikasi kuis HTML dengan soal, skor, dan pembahasan', goal: 'Buat kuis pendek yang langsung bisa dicoba pengguna.', rule: 'Soal jelas, kunci jawaban benar, skor dihitung nyata, dan tidak memakai alert.', tags: ['kuis', 'latihan'] },
  { id: 'rubrik', title: 'Studio Rubrik Penilaian', description: 'Kriteria penilaian dan level capaian', engine: 'doc', output: 'rubrik penilaian dengan kriteria, bobot, dan level capaian', goal: 'Buat penilaian yang adil dan mudah dipakai banyak penilai.', rule: 'Tiap kriteria punya deskriptor jelas, bobot total 100, dan hindari kata rancu.', tags: ['rubrik', 'penilaian'] },
  { id: 'slogan', title: 'Studio Slogan', description: 'Tagline pendek yang mudah diingat', engine: 'chat', mode: 'chat', output: 'pilihan slogan beserta alasan dan variasi nada', goal: 'Ciptakan slogan pendek yang sesuai pesan utama bidang ini.', rule: 'Beri beberapa pilihan, jelaskan maknanya, dan hindari klaim berlebihan.', tags: ['slogan', 'tagline'] },
  { id: 'nama-merek', title: 'Studio Nama Merek', description: 'Pilihan nama dengan alasan dan cek makna', engine: 'chat', mode: 'chat', output: 'daftar nama kandidat dengan makna, nada, dan catatan risiko', goal: 'Bantu memilih nama yang mudah diingat dan sesuai konteks.', rule: 'Tawarkan variasi gaya, cek kemungkinan salah baca, dan ingatkan cek merek resmi.', tags: ['nama', 'merek'] },
  { id: 'naskah-podcast', title: 'Studio Naskah Podcast', description: 'Naskah episode podcast siap rekam', engine: 'voice', mode: 'audio', output: 'naskah podcast dengan segmen, pertanyaan, dan tanda jeda', goal: 'Susun naskah podcast yang enak didengar dan mengalir.', rule: 'Gunakan bahasa lisan, tandai pergantian pembicara, dan perkirakan durasi.', tags: ['podcast', 'naskah'] },
  { id: 'poster', title: 'Studio Poster', description: 'Poster atau flyer dengan pesan utama', engine: 'image', mode: 'image', output: 'prompt poster dan variasi visual dengan teks yang terbaca', goal: 'Ciptakan konsep poster yang pesannya langsung tertangkap.', rule: 'Sebut teks utama sesingkat mungkin, hierarki visual, dan hindari logo palsu.', tags: ['poster', 'flyer'] },
  { id: 'identitas-merek', title: 'Studio Identitas Merek', description: 'Arah warna, huruf, dan gaya visual', engine: 'design', mode: 'design', output: 'panduan identitas ringkas: palet, tipografi, dan aturan pakai', goal: 'Buat arah visual yang konsisten dan mudah diterapkan.', rule: 'Sertakan warna dengan kode, pasangan huruf, contoh penerapan, dan kontras yang aman.', tags: ['identitas', 'merek'] },
  { id: 'landing-page', title: 'Studio Landing Page', description: 'Halaman penawaran dengan ajakan bertindak', engine: 'landingpage', output: 'landing page HTML siap pratinjau dengan hero, manfaat, dan CTA', goal: 'Susun landing page yang fokus pada satu penawaran utama.', rule: 'Satu pesan utama, bukti yang jujur, tombol CTA jelas, dan tampilan rapi di HP.', tags: ['landing page', 'penawaran'] },
  { id: 'copywriting', title: 'Studio Copywriting', description: 'Teks penjualan dan variasi headline', engine: 'copywriting', output: 'beberapa variasi copy dengan headline, isi, dan CTA', goal: 'Buat copy yang menjual tanpa janji berlebihan.', rule: 'Tulis manfaat, bukan hanya fitur; beri variasi nada dan ajakan yang spesifik.', tags: ['copywriting', 'penjualan'] },
  { id: 'meta-ads', title: 'Studio Kampanye Meta Ads', description: 'Rencana kampanye Facebook dan Instagram', engine: 'metaads', output: 'kampanye Meta Ads dengan ad set, audiens, budget, dan kreatif', goal: 'Rancang kampanye Meta Ads yang terstruktur dan realistis.', rule: 'Sebut tujuan, audiens, penempatan, budget contoh, dan catatan kepatuhan iklan.', tags: ['meta ads', 'iklan'] },
  { id: 'template-whatsapp', title: 'Studio Template WhatsApp', description: 'Template pesan untuk admin', engine: 'whatsappadmin', output: 'template WhatsApp dengan sapaan, isi, CTA, dan quick reply', goal: 'Buat template pesan yang ramah dan mudah dibalas pelanggan.', rule: 'Kalimat singkat, jelas maksudnya, dan sediakan pilihan balasan cepat.', tags: ['whatsapp', 'template'] },
  { id: 'klip-pendek', title: 'Studio Klip Pendek', description: 'Naskah dan potongan video pendek', engine: 'klipper', output: 'rencana klip pendek dengan hook, adegan, caption, dan tagar', goal: 'Buat klip pendek yang menarik dalam tiga detik pertama.', rule: 'Satu pesan utama, adegan ringkas, dan ajakan bertindak di akhir.', tags: ['klip', 'video pendek'] },
  { id: 'rencana-edit', title: 'Studio Rencana Edit Video', description: 'Rencana potongan dan urutan edit', engine: 'videoeditor', output: 'rencana edit dengan urutan segmen, audio, dan catatan ekspor', goal: 'Susun rencana edit yang runtut dari bahan mentah.', rule: 'Sebut urutan segmen, transisi, musik, dan hal yang harus dipotong.', tags: ['edit video', 'rencana'] },
  { id: 'naskah-iklan', title: 'Studio Naskah Iklan', description: 'Naskah iklan pendek untuk berbagai kanal', engine: 'ads', output: 'naskah iklan dengan headline, isi, dan CTA per kanal', goal: 'Buat naskah iklan yang sesuai panjang dan gaya kanalnya.', rule: 'Sebut produk, manfaat utama, dan ajakan bertindak; hindari klaim tanpa dasar.', tags: ['iklan', 'naskah'] },
  { id: 'video-produk', title: 'Studio Video Produk', description: 'Reel atau video singkat produk dan jasa', engine: 'video', mode: 'video', output: 'storyboard video pendek dengan narasi dan keyframe', goal: 'Susun video pendek yang menunjukkan nilai produk secara nyata.', rule: 'Tampilkan masalah, solusi, bukti, dan ajakan; jaga durasi tetap pendek.', tags: ['video produk', 'reel'] },
  { id: 'website', title: 'Studio Website', description: 'Situs ringkas dengan halaman utama', engine: 'website', output: 'situs HTML dengan hero, bagian informasi, dan kontak', goal: 'Buat situs sederhana yang informatif dan cepat dibuka.', rule: 'Struktur jelas, navigasi sederhana, dan tampilan rapi di layar HP.', tags: ['website', 'situs'] },
  { id: 'mockup', title: 'Studio Mockup Produk', description: 'Gambaran visual produk atau kemasan', engine: 'image', mode: 'image', output: 'prompt mockup dengan latar, cahaya, dan sudut pandang', goal: 'Bayangkan tampilan produk yang meyakinkan untuk promosi.', rule: 'Sebut bentuk, bahan, warna, latar, dan gaya foto; hindari teks kecil yang tidak terbaca.', tags: ['mockup', 'produk'] },
  { id: 'infografis', title: 'Studio Infografis', description: 'Data dan pesan utama dalam satu gambar', engine: 'design', mode: 'design', output: 'rancangan infografis dengan urutan data, ikon, dan warna', goal: 'Ubah data penting menjadi infografis yang mudah dicerna.', rule: 'Batasi tiga sampai lima angka kunci, gunakan label jelas, dan jangan memelintir skala.', tags: ['infografis', 'data'] },
  { id: 'komik', title: 'Studio Naskah Komik', description: 'Panel cerita dan dialog bergambar', engine: 'animation', mode: 'video', output: 'naskah komik dengan panel, aksi, dialog, dan catatan visual', goal: 'Susun cerita pendek yang cocok dengan gaya bidang ini.', rule: 'Satu panel satu momen, dialog singkat, dan alur cerita punya awal serta akhir.', tags: ['komik', 'cerita'] },
  { id: 'foto-produk', title: 'Studio Konsep Foto Produk', description: 'Arah foto produk dan pencahayaan', engine: 'photo', output: 'panduan foto: sudut, latar, cahaya, dan penyuntingan', goal: 'Siapkan arah foto yang membuat subjek terlihat jelas dan menarik.', rule: 'Sebut sudut, latar, sumber cahaya, dan potongan yang perlu dirapikan.', tags: ['foto produk', 'pencahayaan'] },
  { id: 'denah', title: 'Studio Denah & Tata Letak', description: 'Tata letak ruang atau acara', engine: 'design', mode: 'design', output: 'denah sederhana dengan zona, jalur, dan catatan keselamatan', goal: 'Rancang tata letak yang aman dan mudah dilalui.', rule: 'Tandai pintu masuk, jalur keluar, area utama, dan perkiraan jumlah orang.', tags: ['denah', 'tata letak'] },
  { id: 'jadwal', title: 'Studio Jadwal', description: 'Jadwal kegiatan dengan penanggung jawab', engine: 'notes', output: 'tabel jadwal Markdown dengan waktu, kegiatan, dan penanggung jawab', goal: 'Susun jadwal yang realistis dan mudah dipantau.', rule: 'Beri tenggat jelas, penanggung jawab, dan tandai kegiatan yang bergantung pada pihak lain.', tags: ['jadwal', 'kalender'] },
  { id: 'daftar-hadir', title: 'Studio Daftar Hadir', description: 'Format daftar hadir dan rekap kehadiran', engine: 'data', output: 'tabel daftar hadir bersih dengan rekap kehadiran', goal: 'Rapikan data kehadiran dan simpulkan angka partisipasi.', rule: 'Sebut jumlah hadir, izin, dan tidak hadir; jangan menebak data yang kosong.', tags: ['kehadiran', 'tabel'] },
  { id: 'rekap-nilai', title: 'Studio Rekap Nilai', description: 'Tabel nilai dan analisis sederhana', engine: 'data', output: 'tabel rekap nilai dengan rata-rata, tertinggi, dan catatan', goal: 'Olah data nilai menjadi rekap yang adil dan mudah dibaca.', rule: 'Periksa nilai kosong dan di luar rentang, tampilkan pembulatan dengan aturan jelas.', tags: ['nilai', 'rekap'] },
  { id: 'inventaris', title: 'Studio Inventaris', description: 'Daftar barang, jumlah, dan kondisi', engine: 'data', output: 'tabel inventaris dengan jumlah, kondisi, dan barang yang perlu dicek', goal: 'Rapikan data barang agar mudah dihitung dan diaudit.', rule: 'Tandai barang rusak atau hilang, hindari duplikat, dan sebutkan tanggal pemeriksaan.', tags: ['inventaris', 'barang'] },
  { id: 'laporan-keuangan', title: 'Studio Laporan Keuangan', description: 'Pemasukan, pengeluaran, dan saldo', engine: 'doc', output: 'laporan keuangan ringkas dengan rincian dan saldo akhir', goal: 'Susun laporan sederhana yang mudah diperiksa.', rule: 'Pisahkan pemasukan dan pengeluaran, tampilkan total, dan tandai angka contoh.', tags: ['keuangan', 'laporan'] },
  { id: 'invoice', title: 'Studio Invoice', description: 'Tagihan dengan rincian dan jatuh tempo', engine: 'doc', output: 'invoice dengan identitas, rincian barang, total, dan jatuh tempo', goal: 'Buat tagihan yang jelas dan profesional.', rule: 'Cantumkan nomor, tanggal, rincian, pajak bila ada, dan cara pembayaran.', tags: ['invoice', 'tagihan'] },
  { id: 'kontrak', title: 'Studio Ringkasan Kontrak', description: 'Poin penting kontrak dan catatan risiko', engine: 'chat', mode: 'chat', output: 'ringkasan kontrak: para pihak, kewajiban, jangka waktu, dan risiko', goal: 'Bantu pengguna memahami isi kontrak dengan bahasa sehari-hari.', rule: 'Kutip pasal penting, tandai klausul yang perlu ditinjau ahli hukum, dan jangan memberi kepastian hukum.', tags: ['kontrak', 'hukum'] },
  { id: 'peraturan', title: 'Studio Ringkasan Peraturan', description: 'Aturan penting dan kewajiban utama', engine: 'chat', mode: 'chat', output: 'ringkasan peraturan: kewajiban, larangan, dan tenggat', goal: 'Bantu memahami aturan penting tanpa istilah rumit.', rule: 'Sebut sumber resmi bila ada, bedakan kewajiban dan saran, dan tandai hal yang perlu dicek ulang.', tags: ['peraturan', 'kepatuhan'] },
  { id: 'tanya-jawab', title: 'Studio Bank Tanya Jawab', description: 'Kumpulan tanya jawab untuk layanan', engine: 'chat', mode: 'chat', output: 'bank pertanyaan dan jawaban siap dipakai petugas', goal: 'Siapkan jawaban konsisten untuk pertanyaan yang sering muncul.', rule: 'Kelompokkan per masalah, jawab singkat, dan beri rujukan bila perlu.', tags: ['tanya jawab', 'layanan'] },
  { id: 'skrip-layanan', title: 'Studio Skrip Layanan', description: 'Panduan kalimat untuk petugas layanan', engine: 'chat', mode: 'chat', output: 'skrip percakapan dengan sapaan, langkah, dan penanganan keluhan', goal: 'Bantu petugas melayani dengan ramah dan konsisten.', rule: 'Gunakan bahasa sopan, tawarkan solusi konkret, dan siapkan langkah bila masalah belum selesai.', tags: ['skrip', 'layanan'] },
  { id: 'cerita-pendek', title: 'Studio Cerita Pendek', description: 'Cerita pendek untuk menyampaikan pesan', engine: 'chat', mode: 'chat', output: 'cerita pendek dengan tokoh, konflik, dan akhir yang jelas', goal: 'Tulis cerita pendek yang relevan dengan bidang ini.', rule: 'Satu konflik utama, tokoh sedikit, dan hindari akhir yang menggantung.', tags: ['cerita', 'kreatif'] },
  { id: 'deskripsi-produk', title: 'Studio Deskripsi Produk', description: 'Teks deskripsi produk untuk katalog dan toko online', engine: 'copywriting', output: 'deskripsi produk dengan manfaat, spesifikasi, dan ajakan', goal: 'Tulis deskripsi yang membantu pembeli memutuskan.', rule: 'Sebut manfaat utama, spesifikasi, dan cara pakai; jangan menambah klaim yang tidak diberikan.', tags: ['deskripsi', 'produk'] },
  { id: 'balasan-ulasan', title: 'Studio Balasan Ulasan', description: 'Balas ulasan pelanggan dengan sopan', engine: 'copywriting', output: 'balasan ulasan positif dan negatif dengan nada tenang', goal: 'Bantu membalas ulang pelanggan secara profesional.', rule: 'Akui masalah tanpa membela diri berlebihan, tawarkan jalan keluar, dan jaga privasi.', tags: ['ulasan', 'pelanggan'] },
  { id: 'negosiasi', title: 'Studio Simulasi Negosiasi', description: 'Latih tawar-menawar dengan peran', engine: 'chat', mode: 'chat', output: 'skenario negosiasi, pihak lawan, dan strategi bertahap', goal: 'Latih pengguna menyiapkan negosiasi yang adil.', rule: 'Sebut kepentingan tiap pihak, batas minimal, dan pertanyaan untuk memahami lawan.', tags: ['negosiasi', 'latihan'] },
  { id: 'studi-kelayakan', title: 'Studio Studi Kelayakan', description: 'Layak atau tidak, dengan alasan', engine: 'reason', mode: 'reason', output: 'kerangka studi kelayakan dengan aspek, bukti, dan simpulan', goal: 'Nilai kelayakan gagasan secara terbuka berdasarkan aspek utama.', rule: 'Pisahkan asumsi dan bukti, beri skala sederhana, dan sebutkan syarat minimum layak.', tags: ['kelayakan', 'keputusan'] },
  { id: 'kalender-konten', title: 'Studio Kalender Konten', description: 'Jadwal konten dan tema unggahan', engine: 'copywriting', output: 'kalender konten dengan tanggal, tema, format, dan ajakan', goal: 'Susun rencana konten yang konsisten dan tidak berulang.', rule: 'Campur edukasi, bukti, dan promosi; sebut kanal serta frekuensi yang wajar.', tags: ['kalender', 'konten'] },
  { id: 'peluncuran', title: 'Studio Rencana Peluncuran', description: 'Rencana memperkenalkan program atau produk', engine: 'reason', mode: 'reason', output: 'rencana peluncuran dengan tahap, kanal, penanggung jawab, dan ukuran', goal: 'Siapkan peluncuran bertahap yang realistis.', rule: 'Bagi sebelum, saat, dan sesudah; tetapkan ukuran berhasil dan risiko utama.', tags: ['peluncuran', 'rencana'] },
  { id: 'kemasan', title: 'Studio Label & Kemasan', description: 'Rancangan label dan kemasan produk', engine: 'design', mode: 'design', output: 'konsep label dan kemasan dengan informasi wajib dan hierarki visual', goal: 'Buat arah kemasan yang menarik dan informatif.', rule: 'Sebut informasi wajib, ukuran huruf yang terbaca, dan hindari klaim kesehatan tanpa dasar.', tags: ['kemasan', 'label'] },
  { id: 'video-tutorial', title: 'Studio Video Tutorial', description: 'Langkah praktik dalam video pendek', engine: 'video', mode: 'video', output: 'storyboard tutorial dengan langkah, demo, dan catatan layar', goal: 'Buat tutorial video yang mudah diikuti sampai selesai.', rule: 'Satu langkah satu adegan, tampilkan hasil tiap langkah, dan ulangi hal yang rawan salah.', tags: ['tutorial', 'video'] },
  { id: 'surat-penawaran', title: 'Studio Surat Penawaran', description: 'Penawaran kerja sama atau barang yang sopan', engine: 'surat', output: 'surat penawaran resmi siap pratinjau dan ekspor', goal: 'Tulis penawaran yang jelas, sopan, dan berorientasi manfaat.', rule: 'Sebut latar, penawaran, nilai, tenggat, dan kontak; sisakan kolom tanggal serta nomor.', tags: ['penawaran', 'surat'] },
  { id: 'daftar-harga', title: 'Studio Daftar Harga', description: 'Rincian harga dan paket layanan', engine: 'doc', output: 'daftar harga dengan paket, rincian, dan catatan biaya', goal: 'Susun daftar harga yang transparan dan mudah dibandingkan.', rule: 'Tandai harga contoh, sebut apa yang termasuk, dan hindari biaya tersembunyi.', tags: ['harga', 'paket'] },
];

interface Variant {
  id: string;
  label: string;
  desc: string;
  tags: string[];
}

const APPROACHES = [
  { id: 'panduan-praktis', label: 'Panduan Praktis', desc: 'langkah sederhana yang bisa langsung diikuti', tags: ['panduan', 'praktis'] },
  { id: 'template-siap-isi', label: 'Template Siap Isi', desc: 'kerangka siap isi dengan bagian yang jelas', tags: ['template', 'siap isi'] },
  { id: 'checklist', label: 'Checklist', desc: 'daftar periksa yang mudah dicentang', tags: ['checklist', 'periksa'] },
  { id: 'sop', label: 'SOP', desc: 'prosedur kerja baku yang rapi dan konsisten', tags: ['SOP', 'prosedur'] },
  { id: 'proposal', label: 'Proposal', desc: 'usulan ringkas dengan tujuan, kebutuhan, dan manfaat', tags: ['proposal', 'usulan'] },
  { id: 'laporan', label: 'Laporan', desc: 'laporan terstruktur dengan temuan dan tindak lanjut', tags: ['laporan', 'temuan'] },
  { id: 'analisis', label: 'Analisis', desc: 'pembahasan sebab-akibat dengan bukti dan simpulan', tags: ['analisis', 'pembahasan'] },
  { id: 'rencana-aksi', label: 'Rencana Aksi', desc: 'rencana kerja bertahap dengan penanggung jawab', tags: ['rencana', 'aksi'] },
  { id: 'peta-konsep', label: 'Peta Konsep', desc: 'bagan ide utama dan hubungan antarbagian', tags: ['peta konsep', 'bagan'] },
  { id: 'naskah', label: 'Naskah', desc: 'naskah siap dibaca atau direkam', tags: ['naskah', 'bacaan'] },
];

const FORMATS = [
  { id: 'ringkas', label: 'Ringkas', desc: 'ringkas dalam satu halaman', tags: ['ringkas'] },
  { id: 'lengkap', label: 'Lengkap', desc: 'lengkap dengan rincian tiap bagian', tags: ['lengkap'] },
  { id: 'visual', label: 'Visual', desc: 'visual dengan tabel dan ikon', tags: ['visual'] },
  { id: 'interaktif', label: 'Interaktif', desc: 'interaktif dengan latihan dan pertanyaan', tags: ['interaktif'] },
  { id: 'harian', label: 'Harian', desc: 'mengikuti ritme kerja harian', tags: ['harian'] },
  { id: 'mingguan', label: 'Mingguan', desc: 'mengikuti ritme kerja mingguan', tags: ['mingguan'] },
  { id: 'bulanan', label: 'Bulanan', desc: 'untuk rencana dan evaluasi bulanan', tags: ['bulanan'] },
  { id: 'profesional', label: 'Profesional', desc: 'profesional untuk pemangku kepentingan', tags: ['profesional'] },
  { id: 'pemula', label: 'Pemula', desc: 'ramah untuk orang baru', tags: ['pemula'] },
  { id: 'lanjutan', label: 'Lanjutan', desc: 'mendalam untuk praktisi berpengalaman', tags: ['lanjutan'] },
];

const CREATIVE_VARIANTS: Variant[] = [
  { id: 'reel-produk', label: 'Reel Produk', desc: 'video pendek produk dengan hook, adegan, dan ajakan bertindak', tags: ['video', 'reel', 'produk'] },
  { id: 'storyboard-iklan', label: 'Storyboard Iklan', desc: 'alur adegan iklan dengan hook, keyframe, dan pesan utama', tags: ['video', 'storyboard', 'iklan'] },
  { id: 'tutorial-layar', label: 'Tutorial Layar', desc: 'demo layar bertahap dengan zoom, teks, dan narasi', tags: ['video', 'tutorial', 'layar'] },
  { id: 'naskah-video-pendek', label: 'Naskah Video Pendek', desc: 'naskah video pendek dengan pembuka kuat, isi, dan ajakan', tags: ['video', 'naskah', 'pendek'] },
  { id: 'poster-kampanye', label: 'Poster Kampanye', desc: 'poster dengan pesan utama, hierarki visual, dan teks yang terbaca', tags: ['gambar', 'poster', 'kampanye'] },
  { id: 'foto-produk-studio', label: 'Foto Produk Studio', desc: 'foto produk dengan latar bersih, cahaya lembut, dan sudut meyakinkan', tags: ['gambar', 'foto produk', 'studio'] },
  { id: 'infografis-data', label: 'Infografis Data', desc: 'ilustrasi data dengan ikon, label singkat, dan warna kontras', tags: ['gambar', 'infografis', 'data'] },
  { id: 'naskah-iklan-singkat', label: 'Naskah Iklan Singkat', desc: 'naskah iklan pendek dengan headline, manfaat, dan ajakan tegas', tags: ['iklan', 'naskah', 'headline'] },
  { id: 'kampanye-meta-ads', label: 'Kampanye Meta Ads', desc: 'rencana iklan Facebook dan Instagram dengan audiens, budget, dan kreatif', tags: ['iklan', 'meta ads', 'kampanye'] },
  { id: 'landing-page-iklan', label: 'Landing Page Iklan', desc: 'halaman penawaran dengan hero, bukti, dan tombol ajakan', tags: ['iklan', 'landing page', 'penawaran'] },
];

const VARIANTS: Variant[] = APPROACHES.flatMap((approach) =>
  FORMATS.map((format) => ({
    id: `${approach.id}-${format.id}`,
    label: `${approach.label} ${format.label}`,
    desc: `${approach.desc}, disajikan ${format.desc}`,
    tags: [...approach.tags, ...format.tags],
  })),
);

VARIANTS.push(...CREATIVE_VARIANTS);

const DOMAINS = CATEGORIES.flatMap((category) =>
  category.domains.map((domain) => ({ ...domain, categoryId: category.id, categoryLabel: category.label })),
);
const DOMAIN_COUNT = DOMAINS.length;
const MODULE_PER_DOMAIN = INTENTS.length * VARIANTS.length;

export const STUDIO_INTENT_COUNT = INTENTS.length;
export const STUDIO_VARIANT_COUNT = VARIANTS.length;
export const STUDIO_DOMAIN_COUNT = DOMAIN_COUNT;
export const STUDIO_TOTAL = DOMAIN_COUNT * MODULE_PER_DOMAIN;
export const STUDIO_MODULE_COUNT = STUDIO_TOTAL;

/**
 * Empat studio khusus di luar matriks 1.100.000 modul, satu studio untuk tiap
 * zip lampiran: cdocx, Qoder, Gameku_Retro_SNES, dan tekken-3-recompiled-2-1.
 */
export const STUDIO_ARSIP_CDOCX: StudioModule = {
  id: 'studio-arsip-cdocx',
  number: STUDIO_TOTAL + 1,
  title: 'Studio cdocx',
  description: 'Lihat, cari, dan pratinjau berkas gambar hasil ekstrak zip cdocx (cdocx/image1.png, cdocx/web/img_rId5.png).',
  categoryId: 'teknik',
  categoryLabel: 'Teknik & Industri',
  domainId: 'perangkat-lunak',
  domainLabel: 'Perangkat Lunak',
  intentId: 'arsip-cdocx',
  variantId: 'panduan-praktis-ringkas',
  engine: 'arsipcdocx',
  mode: 'coder',
  output: 'daftar isi, pratinjau gambar, dan pemeriksaan isi zip cdocx',
  prompt: 'MODUL: Studio cdocx\nBIDANG: Perangkat Lunak\nKONTEKS: berkas hasil ekstrak zip lampiran cdocx, berisi gambar dari dokumen.\nJENIS: Studio cdocx\nMACAM: Panduan Praktis Ringkas\nTUJUAN: Tampilkan daftar isi folder cdocx, cari berkas, lalu buka pratinjau gambar tanpa mengubah berkas asli.\nHASIL AKHIR: daftar berkas cdocx, pratinjau gambar, dan catatan isi folder.\nATURAN: Jangan ubah berkas asli tanpa persetujuan; sebut path tiap berkas dan folder asalnya.\n\nBuat versi awal yang bisa langsung dipakai. Tulis dengan bahasa yang hangat dan mudah dipahami orang awam; jelaskan istilah teknis sekali saja, lalu pakai kata sehari-hari. Jika data belum tersedia, gunakan contoh fiktif dan beri label “contoh”. Jangan mengarang sumber, angka resmi, atau kemampuan yang tidak tersedia.',
  tags: ['arsip', 'zip', 'lampiran', 'cdocx', 'gambar', 'berkas'],
};

export const STUDIO_ARSIP_QODER: StudioModule = {
  id: 'studio-arsip-qoder',
  number: STUDIO_TOTAL + 2,
  title: 'Studio Qoder',
  description: 'Lihat, cari, dan pratinjau skrip, teks, serta dokumen hasil ekstrak zip Qoder.',
  categoryId: 'teknik',
  categoryLabel: 'Teknik & Industri',
  domainId: 'perangkat-lunak',
  domainLabel: 'Perangkat Lunak',
  intentId: 'arsip-qoder',
  variantId: 'panduan-praktis-ringkas',
  engine: 'arsipqoder',
  mode: 'coder',
  output: 'daftar isi, pratinjau teks dan dokumen, dan pencarian berkas Qoder',
  prompt: 'MODUL: Studio Qoder\nBIDANG: Perangkat Lunak\nKONTEKS: berkas hasil ekstrak zip lampiran Qoder, berisi skrip Python, dokumen Word/Excel/PDF, dan teks laporan.\nJENIS: Studio Qoder\nMACAM: Panduan Praktis Ringkas\nTUJUAN: Tampilkan daftar isi folder Qoder, cari berkas, lalu buka pratinjau teks dan dokumen tanpa mengubah berkas asli.\nHASIL AKHIR: daftar berkas Qoder, pratinjau teks, dan catatan isi folder.\nATURAN: Jangan ubah berkas asli tanpa persetujuan; sebut path tiap berkas dan folder asalnya.\n\nBuat versi awal yang bisa langsung dipakai. Tulis dengan bahasa yang hangat dan mudah dipahami orang awam; jelaskan istilah teknis sekali saja, lalu pakai kata sehari-hari. Jika data belum tersedia, gunakan contoh fiktif dan beri label “contoh”. Jangan mengarang sumber, angka resmi, atau kemampuan yang tidak tersedia.',
  tags: ['arsip', 'zip', 'lampiran', 'qoder', 'skrip', 'dokumen'],
};

export const STUDIO_ARSIP_GAMEKU: StudioModule = {
  id: 'studio-arsip-gameku',
  number: STUDIO_TOTAL + 3,
  title: 'Studio Gameku Retro SNES',
  description: 'Lihat, cari, dan pratinjau berkas game web Gameku Retro SNES: halaman, ikon, skrip, dan peluncur.',
  categoryId: 'teknik',
  categoryLabel: 'Teknik & Industri',
  domainId: 'perangkat-lunak',
  domainLabel: 'Perangkat Lunak',
  intentId: 'arsip-gameku',
  variantId: 'panduan-praktis-ringkas',
  engine: 'arsipgameku',
  mode: 'coder',
  output: 'daftar isi, pratinjau halaman dan ikon, dan pencarian berkas Gameku Retro SNES',
  prompt: 'MODUL: Studio Gameku Retro SNES\nBIDANG: Perangkat Lunak\nKONTEKS: berkas hasil ekstrak zip lampiran Gameku_Retro_SNES, berisi halaman game web, ikon, skrip, dan peluncur Windows.\nJENIS: Studio Gameku Retro SNES\nMACAM: Panduan Praktis Ringkas\nTUJUAN: Tampilkan daftar isi folder Gameku_Retro_SNES, cari berkas, lalu buka pratinjau teks dan gambar tanpa mengubah berkas asli.\nHASIL AKHIR: daftar berkas game web, pratinjau teks dan ikon, dan catatan isi folder.\nATURAN: Jangan ubah berkas asli tanpa persetujuan; sebut path tiap berkas dan folder asalnya.\n\nBuat versi awal yang bisa langsung dipakai. Tulis dengan bahasa yang hangat dan mudah dipahami orang awam; jelaskan istilah teknis sekali saja, lalu pakai kata sehari-hari. Jika data belum tersedia, gunakan contoh fiktif dan beri label “contoh”. Jangan mengarang sumber, angka resmi, atau kemampuan yang tidak tersedia.',
  tags: ['arsip', 'zip', 'lampiran', 'gameku', 'snes', 'game', 'web'],
};

export const STUDIO_ARSIP_TEKKEN: StudioModule = {
  id: 'studio-arsip-tekken',
  number: STUDIO_TOTAL + 4,
  title: 'Studio Tekken 3 Recompiled',
  description: 'Lihat, cari, dan pratinjau berkas game Tekken 3 recompiled: peluncur, konfigurasi, dan berkas game.',
  categoryId: 'teknik',
  categoryLabel: 'Teknik & Industri',
  domainId: 'perangkat-lunak',
  domainLabel: 'Perangkat Lunak',
  intentId: 'arsip-tekken',
  variantId: 'panduan-praktis-ringkas',
  engine: 'arsiptekken',
  mode: 'coder',
  output: 'daftar isi, pratinjau teks dan gambar, dan pencarian berkas Tekken 3 recompiled',
  prompt: 'MODUL: Studio Tekken 3 Recompiled\nBIDANG: Perangkat Lunak\nKONTEKS: berkas hasil ekstrak zip lampiran tekken-3-recompiled-2-1, berisi peluncur, konfigurasi, aset, dan berkas game.\nJENIS: Studio Tekken 3 Recompiled\nMACAM: Panduan Praktis Ringkas\nTUJUAN: Tampilkan daftar isi folder tekken-3-recompiled-2-1, cari berkas, lalu buka pratinjau teks dan gambar tanpa mengubah berkas asli.\nHASIL AKHIR: daftar berkas game, pratinjau teks dan gambar, dan catatan isi folder.\nATURAN: Jangan ubah berkas asli tanpa persetujuan; sebut path tiap berkas dan folder asalnya.\n\nBuat versi awal yang bisa langsung dipakai. Tulis dengan bahasa yang hangat dan mudah dipahami orang awam; jelaskan istilah teknis sekali saja, lalu pakai kata sehari-hari. Jika data belum tersedia, gunakan contoh fiktif dan beri label “contoh”. Jangan mengarang sumber, angka resmi, atau kemampuan yang tidak tersedia.',
  tags: ['arsip', 'zip', 'lampiran', 'tekken', 'game', 'peluncur'],
};

export const STUDIO_APP_PRO: StudioModule = {
  id: 'studio-aplikasi-pro',
  number: STUDIO_TOTAL + 5,
  title: 'Studio Aplikasi Pro',
  description: 'Buat aplikasi lengkap ala BukaLapak, Shopee, Claude, Emergen.sh, dan lainnya dengan pratinjau, uji otomatis, serta unduh HTML/PWA.',
  categoryId: 'teknik',
  categoryLabel: 'Teknik & Industri',
  domainId: 'perangkat-lunak',
  domainLabel: 'Perangkat Lunak',
  intentId: 'aplikasi',
  variantId: 'panduan-praktis-ringkas',
  engine: 'apppro',
  mode: 'builder',
  output: 'aplikasi web lengkap dengan pratinjau, uji otomatis, riwayat versi, dan unduhan HTML/PWA',
  prompt: 'MODUL: Studio Aplikasi Pro\nBIDANG: Perangkat Lunak\nKONTEKS: aplikasi web siap pakai ala marketplace (BukaLapak/Shopee), chat AI (Claude), platform AI builder (Emergen.sh), dan jenis lain.\nJENIS: Studio Aplikasi Pro\nMACAM: Panduan Praktis Ringkas\nTUJUAN: Ubah ide menjadi aplikasi web satu berkas yang berjalan, lengkap dengan data contoh, penyimpanan lokal, validasi, dan tata letak rapi di ponsel.\nHASIL AKHIR: berkas HTML lengkap berisi katalog, keranjang, chat, dasbor, atau formulir sesuai ide; pratinjau hidup; dan uji otomatis.\nATURAN: Jangan memakai alert/confirm/prompt, jangan mengarang dependensi atau data resmi, dan pastikan semua tombol berfungsi nyata.\n\nBuat versi awal yang bisa langsung dipakai. Tulis dengan bahasa yang hangat dan mudah dipahami orang awam; jelaskan istilah teknis sekali saja, lalu pakai kata sehari-hari. Jika data belum tersedia, gunakan contoh fiktif dan beri label “contoh”.',
  tags: ['aplikasi', 'marketplace', 'chat ai', 'claude', 'emergen', 'bukalapak', 'shopee', 'pro'],
};

/** Studio tambahan yang tidak dihitung dalam 1.100.000 modul katalog. */
export const STUDIO_TAMBAHAN: StudioModule[] = [
  STUDIO_ARSIP_CDOCX,
  STUDIO_ARSIP_QODER,
  STUDIO_ARSIP_GAMEKU,
  STUDIO_ARSIP_TEKKEN,
  STUDIO_APP_PRO,
];

export const STUDIO_CATEGORIES = CATEGORIES.map(({ id, label, domains }) => ({
  id,
  label,
  count: domains.length * INTENTS.length * VARIANTS.length,
}));

export const STUDIO_DOMAINS = DOMAINS.map((domain) => ({
  id: domain.id,
  label: domain.label,
  categoryId: domain.categoryId,
}));

export const STUDIO_VARIANTS = VARIANTS.map((variant) => ({ id: variant.id, label: variant.label }));

export const STUDIO_WORK_TYPE_IDS = INTENTS.map((intent) => intent.id);
export const STUDIO_INTENT_BY_ID = new Map(INTENTS.map((intent) => [intent.id, intent]));
export const STUDIO_WORK_TYPE_LABELS = INTENTS.reduce<Record<string, string>>((acc, intent) => {
  acc[intent.id] = intent.title;
  return acc;
}, {});

export const STUDIO_ENGINE_COUNTS: Array<{ engine: StudioEngine; count: number }> = (() => {
  const map = new Map<StudioEngine, number>();
  for (const intent of INTENTS) map.set(intent.engine, (map.get(intent.engine) ?? 0) + DOMAIN_COUNT * VARIANTS.length);
  return Array.from(map, ([engine, count]) => ({ engine, count }));
})();

const DOMAIN_BY_ID = new Map(DOMAINS.map((domain, idx) => [domain.id, idx]));
const INTENT_BY_ID = new Map(INTENTS.map((intent, idx) => [intent.id, idx]));
const VARIANT_BY_ID = new Map(VARIANTS.map((variant, idx) => [variant.id, idx]));

/** Rakit satu modul dari indeksnya; hanya dipanggil untuk modul yang benar-benar dibutuhkan. */
function rakitModul(index: number): StudioModule | null {
  if (!Number.isInteger(index) || index < 0 || index >= STUDIO_TOTAL) return null;
  const vIdx = index % VARIANTS.length;
  const pair = (index - vIdx) / VARIANTS.length;
  const iIdx = pair % INTENTS.length;
  const dIdx = (pair - iIdx) / INTENTS.length;
  const domain = DOMAINS[dIdx];
  const intent = INTENTS[iIdx];
  const variant = VARIANTS[vIdx];
  const number = index + 1;
  const title = vIdx === 0 ? `${intent.title} ${domain.label}` : `${intent.title} ${domain.label} — ${variant.label}`;
  return {
    id: `studio-${domain.id}-${intent.id}-${variant.id}`,
    number,
    title,
    description: `${intent.description} untuk ${domain.label}. Macam: ${variant.label} — ${variant.desc}. Hasil: ${intent.output}.`,
    categoryId: domain.categoryId,
    categoryLabel: domain.categoryLabel,
    domainId: domain.id,
    domainLabel: domain.label,
    intentId: intent.id,
    variantId: variant.id,
    engine: intent.engine,
    mode: intent.mode,
    output: intent.output,
    prompt: `MODUL: ${title}\nBIDANG: ${domain.label}\nKONTEKS: ${domain.context}\nJENIS: ${intent.title}\nMACAM: ${variant.label}\nCARA PENYAJIAN: ${variant.desc}\nTUJUAN: ${intent.goal}\nHASIL AKHIR: ${intent.output}\nATURAN: ${intent.rule}\n\nBuat versi awal yang bisa langsung dipakai. Tulis dengan bahasa yang hangat dan mudah dipahami orang awam; jelaskan istilah teknis sekali saja, lalu pakai kata sehari-hari. Jika data belum tersedia, gunakan contoh fiktif dan beri label “contoh”. Jangan mengarang sumber, angka resmi, atau kemampuan yang tidak tersedia.`,
    tags: Array.from(new Set([...domain.categoryLabel.toLowerCase().split(/\s+/), ...domain.tags, ...intent.tags, ...variant.tags])),
  };
}

const MODULE_CACHE = new Map<number, StudioModule>();
const ID_CACHE = new Map<string, StudioModule | null>();
const CACHE_LIMIT = 800;

function simpanCache(cache: Map<number, StudioModule>, key: number, value: StudioModule): void {
  if (cache.size >= CACHE_LIMIT) {
    const first = cache.keys().next().value;
    if (first !== undefined) cache.delete(first);
  }
  cache.set(key, value);
}

/**
 * Ambil modul berdasarkan nomor urut (mulai 0). Nilai bukan bilangan bulat dari 0 sampai 1.100.000
 * tidak menghasilkan modul.
 */
export function studioModuleAt(index: number): StudioModule | null {
  if (typeof index === 'string') {
    const angka = Number(index);
    if (!Number.isInteger(angka)) return null;
    index = angka;
  }
  const cached = MODULE_CACHE.get(index);
  if (cached) return cached;
  const item = rakitModul(index);
  if (item) simpanCache(MODULE_CACHE, index, item);
  return item;
}

/** Cari modul lewat ID baru atau ID lama (tanpa akhiran macam → macam pertama). */
export function studioModule(id: string | null | undefined): StudioModule | null {
  if (!id) return null;
  if (ID_CACHE.has(id)) return ID_CACHE.get(id) ?? null;
  let hasil: StudioModule | null = null;
  if (id.startsWith('studio-')) {
    const rest = id.slice('studio-'.length);
    for (const [domainId, dIdx] of DOMAIN_BY_ID) {
      if (!rest.startsWith(`${domainId}-`)) continue;
      const tail = rest.slice(domainId.length + 1);
      for (const [intentId, iIdx] of INTENT_BY_ID) {
        if (tail === intentId) {
          hasil = studioModuleAt((dIdx * INTENTS.length + iIdx) * VARIANTS.length);
          break;
        }
        if (tail.startsWith(`${intentId}-`)) {
          const vIdx = VARIANT_BY_ID.get(tail.slice(intentId.length + 1));
          if (vIdx !== undefined) {
            hasil = studioModuleAt((dIdx * INTENTS.length + iIdx) * VARIANTS.length + vIdx);
            break;
          }
        }
      }
      if (hasil) break;
    }
  }
  if (ID_CACHE.size >= CACHE_LIMIT) {
    const first = ID_CACHE.keys().next().value;
    if (first !== undefined) ID_CACHE.delete(first);
  }
  ID_CACHE.set(id, hasil);
  return hasil;
}

/**
 * Array malas berisi semua modul.
 * - indeks dan panjang tidak merakit objek.
 * - perintah yang menjumlahkan banyak elemen (slice, map, filter) dibatasi agar tidak merakit
 *   1.100.000 objek tanpa diminta. Pakai queryStudioModules untuk halaman.
 */
const JAM_MAKSIMUM = 1000;

/** Potong array malas berdasarkan indeks awal/akhir, termasuk indeks negatif. */
function sliceStudioModules(mulai = 0, akhir?: number): StudioModule[] {
  const mulaiNorm = Math.trunc(mulai ?? 0);
  const akhirNorm = akhir === undefined ? STUDIO_TOTAL : Math.trunc(akhir);
  const dari = mulaiNorm < 0 ? Math.max(0, STUDIO_TOTAL + mulaiNorm) : Math.min(STUDIO_TOTAL, Math.max(0, mulaiNorm));
  const sampai = akhirNorm < 0 ? Math.max(0, STUDIO_TOTAL + akhirNorm) : Math.min(STUDIO_TOTAL, Math.max(0, akhirNorm));
  const hasil: StudioModule[] = [];
  for (let i = dari; i < sampai; i++) hasil.push(studioModuleAt(i)!);
  return hasil;
}

/** Panggil fungsi untuk tiap modul, dibatasi JAM_MAKSIMUM agar tidak merakit semua objek. */
function mapStudioModulesLazy<T>(fungsi: (item: StudioModule, index: number) => T, batas = JAM_MAKSIMUM): T[] {
  const hasil: T[] = [];
  const sampai = Math.min(STUDIO_TOTAL, Math.max(0, Math.floor(batas)));
  for (let i = 0; i < sampai; i++) {
    hasil.push(fungsi(studioModuleAt(i)!, i));
  }
  return hasil;
}

/** Saring modul, dibatasi JAM_MAKSIMUM agar tidak merakit semua objek. */
function filterStudioModulesLazy(fungsi: (item: StudioModule, index: number) => boolean, batas = JAM_MAKSIMUM): StudioModule[] {
  const hasil: StudioModule[] = [];
  const sampai = Math.min(STUDIO_TOTAL, Math.max(0, Math.floor(batas)));
  for (let i = 0; i < sampai; i++) {
    const item = studioModuleAt(i)!;
    if (fungsi(item, i)) hasil.push(item);
  }
  return hasil;
}

export const STUDIO_MODULES: StudioModule[] = new Proxy([] as StudioModule[], {
  get(target, prop, receiver) {
    if (prop === 'length') return STUDIO_TOTAL;
    if (typeof prop === 'string' && /^(0|[1-9]\d*)$/.test(prop)) return studioModuleAt(Number(prop)) ?? undefined;
    if (prop === Symbol.iterator) {
      return function* () {
        for (let i = 0; i < STUDIO_TOTAL; i++) yield studioModuleAt(i)!;
      };
    }
    if (prop === 'slice') return sliceStudioModules;
    if (prop === 'map') return mapStudioModulesLazy;
    if (prop === 'filter') return filterStudioModulesLazy;
    return Reflect.get(target, prop, receiver);
  },
}) as StudioModule[];

const DOMAIN_SEARCH = DOMAINS.map((domain) =>
  `${domain.id}\n${domain.categoryLabel}\n${domain.label}\n${domain.context}\n${domain.tags.join(' ')}`.toLowerCase(),
);
const INTENT_SEARCH = INTENTS.map((intent) =>
  `${intent.id}\n${intent.title}\n${intent.description}\n${intent.output}\n${intent.goal}\n${intent.rule}\n${intent.tags.join(' ')}`.toLowerCase(),
);
const VARIANT_SEARCH = VARIANTS.map(
  (variant) => `${variant.id}\n${variant.label}\n${variant.desc}\n${variant.tags.join(' ')}`.toLowerCase(),
);

export interface StudioFilterOptions {
  query?: string;
  categoryId?: string;
  domainId?: string;
  engine?: StudioEngine | '';
  engines?: readonly StudioEngine[];
  workTypeIds?: readonly string[];
  variantId?: string;
}

export interface StudioQueryOptions extends StudioFilterOptions {
  offset?: number;
  limit?: number;
}

export interface StudioQueryResult {
  total: number;
  items: StudioModule[];
  workTypeCounts: Record<string, number>;
}

/** Cocokkan satu modul dengan filter; dipakai untuk daftar kecil (favorit/riwayat). */
export function studioModuleMatches(item: StudioModule, filter: StudioFilterOptions): boolean {
  if (filter.categoryId && item.categoryId !== filter.categoryId) return false;
  if (filter.domainId && item.domainId !== filter.domainId) return false;
  if (filter.engine && item.engine !== filter.engine) return false;
  if (filter.engines?.length && !filter.engines.includes(item.engine)) return false;
  if (filter.workTypeIds?.length && !filter.workTypeIds.includes(item.intentId)) return false;
  if (filter.variantId && item.variantId !== filter.variantId) return false;
  const kata = (filter.query ?? '').trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!kata.length) return true;
  const teks = `${item.id}\n${item.title}\n${item.description}\n${item.domainLabel}\n${item.categoryLabel}\n${item.tags.join(' ')}`.toLowerCase();
  return kata.every((k) => teks.includes(k));
}

/** Cari modul hanya untuk halaman yang diminta; total dan hitungan jenis karya dihitung saat memindai. */
export function queryStudioModules(options: StudioQueryOptions = {}): StudioQueryResult {
  const offset = Math.max(0, Math.floor(options.offset ?? 0));
  const limit = Math.max(0, Math.floor(options.limit ?? 24));
  const counts: Record<string, number> = {};
  for (const id of STUDIO_WORK_TYPE_IDS) counts[id] = 0;
  const kosong = (): StudioQueryResult => ({ total: 0, items: [], workTypeCounts: counts });
  if (options.categoryId && !STUDIO_CATEGORIES.some((item) => item.id === options.categoryId)) return kosong();
  if (options.domainId && !DOMAIN_BY_ID.has(options.domainId)) return kosong();

  const kata = (options.query ?? '').trim().toLowerCase().split(/\s+/).filter(Boolean);
  const diDomain = kata.map((k) => DOMAIN_SEARCH.map((text) => text.includes(k)));
  const diIntent = kata.map((k) => INTENT_SEARCH.map((text) => text.includes(k)));
  const diVarian = kata.map((k) => VARIANT_SEARCH.map((text) => text.includes(k)));
  if (options.variantId && !VARIANTS.some((v) => v.id === options.variantId)) return kosong();
  const varianDipilih = options.variantId ? VARIANTS.findIndex((v) => v.id === options.variantId) : -1;
  const engineSet = options.engines?.length ? new Set(options.engines) : null;
  const workSet = options.workTypeIds?.length ? new Set(options.workTypeIds) : null;
  const totalItems: StudioModule[] = [];
  let total = 0;

  for (let dIdx = 0; dIdx < DOMAIN_COUNT; dIdx++) {
    const domain = DOMAINS[dIdx];
    if (options.categoryId && domain.categoryId !== options.categoryId) continue;
    if (options.domainId && domain.id !== options.domainId) continue;
    for (let iIdx = 0; iIdx < INTENTS.length; iIdx++) {
      const intent = INTENTS[iIdx];
      if (options.engine && intent.engine !== options.engine) continue;
      if (engineSet && !engineSet.has(intent.engine)) continue;
      if (workSet && !workSet.has(intent.id)) continue;

      const blockStart = dIdx * MODULE_PER_DOMAIN + iIdx * VARIANTS.length;
      const semuaVarian = (n: number, vMulai = 0) => {
        const sebelum = total;
        total += n;
        counts[intent.id] += n;
        if (!limit) return;
        const dari = Math.max(offset, sebelum);
        const sampai = Math.min(offset + limit, total);
        for (let pos = dari; pos < sampai; pos++) {
          totalItems.push(studioModuleAt(blockStart + (pos - sebelum) + vMulai)!);
        }
      };

      if (!kata.length) {
        semuaVarian(varianDipilih >= 0 ? 1 : VARIANTS.length, varianDipilih >= 0 ? varianDipilih : 0);
        continue;
      }
      const perluVarian: number[] = [];
      for (let t = 0; t < kata.length; t++) {
        if (!diDomain[t][dIdx] && !diIntent[t][iIdx]) perluVarian.push(t);
      }
      if (!perluVarian.length) {
        semuaVarian(varianDipilih >= 0 ? 1 : VARIANTS.length, varianDipilih >= 0 ? varianDipilih : 0);
        continue;
      }
      if (varianDipilih >= 0) {
        let cocok = true;
        for (const t of perluVarian) {
          if (!diVarian[t][varianDipilih]) {
            cocok = false;
            break;
          }
        }
        if (cocok) {
          const pos = total;
          total += 1;
          counts[intent.id] += 1;
          if (limit && pos >= offset && pos < offset + limit) totalItems.push(studioModuleAt(blockStart + varianDipilih)!);
        }
        continue;
      }
      for (let vIdx = 0; vIdx < VARIANTS.length; vIdx++) {
        let cocok = true;
        for (const t of perluVarian) {
          if (!diVarian[t][vIdx]) {
            cocok = false;
            break;
          }
        }
        if (!cocok) continue;
        const pos = total;
        total += 1;
        counts[intent.id] += 1;
        if (limit && pos >= offset && pos < offset + limit) totalItems.push(studioModuleAt(blockStart + vIdx)!);
      }
    }
  }
  return { total, items: totalItems, workTypeCounts: counts };
}

/**
 * API lama: kembalikan modul yang cocok, halaman demi halaman, tanpa menyimpan semuanya.
 * Gunakan batas pada hasil yang besar; tanpa batas, hasil bisa berupa jutaan modul.
 */
export function filterStudioModules(
  query = '',
  categoryId = '',
  engine: StudioEngine | '' = '',
  domainId = '',
  workTypeIds: readonly string[] = [],
  batas = 0,
): StudioModule[] {
  const filter: StudioQueryOptions = { query, categoryId, engine, domainId, workTypeIds };
  const total = queryStudioModules({ ...filter, limit: 0 }).total;
  if (!total) return [];
  const sampai = batas > 0 ? Math.min(total, batas) : total;
  const hasil: StudioModule[] = [];
  for (let offset = 0; offset < sampai; offset += 24) {
    const halaman = queryStudioModules({ ...filter, offset, limit: Math.min(24, sampai - offset) });
    hasil.push(...halaman.items);
  }
  return hasil;
}

export function workTypeCountInList(workTypeIds: readonly string[], list: readonly StudioModule[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const id of workTypeIds) counts[id] = 0;
  for (const item of list) {
    if (counts[item.intentId] !== undefined) counts[item.intentId]++;
  }
  return counts;
}

export function validateStudioCatalog(): string[] {
  const errors: string[] = [];
  const engines = new Set<WorkspaceTab>(['chat', 'search', 'translate', 'notes', 'app', 'apppro', 'website', 'coder', 'aicode', 'reason', 'design', 'game', 'ads', 'image', 'photo', 'database', 'video', 'film', 'dramina', 'animation', 'animation3d', 'animation4d', 'game2d', 'game4d', 'klipper', 'copywriting', 'videoeditor', 'metaads', 'landingpage', 'whatsappadmin', 'promptvideo', 'data', 'files', 'fileeditor', 'arsipcdocx', 'arsipqoder', 'arsipgameku', 'arsiptekken', 'voice', 'music', 'dakwah', 'vibecoding', 'appsscript', 'videotrimmer', 'doc', 'surat', 'slide', 'pdf']);
  if (STUDIO_TOTAL !== 1_100_000) errors.push(`Jumlah modul ${STUDIO_TOTAL}, seharusnya 1.100.000.`);
  if (CATEGORIES.length !== 10) errors.push(`Jumlah kategori ${CATEGORIES.length}, seharusnya 10.`);
  if (DOMAIN_COUNT !== 100) errors.push(`Jumlah bidang ${DOMAIN_COUNT}, seharusnya 100.`);
  if (INTENTS.length !== 100) errors.push(`Jumlah jenis karya ${INTENTS.length}, seharusnya 100.`);
  if (VARIANTS.length !== 110) errors.push(`Jumlah macam ${VARIANTS.length}, seharusnya 110.`);
  for (const [label, list] of [
    ['bidang', DOMAINS],
    ['jenis karya', INTENTS],
    ['macam', VARIANTS],
  ] as const) {
    if (new Set(list.map((item) => item.id)).size !== list.length) errors.push(`ID ${label} duplikat.`);
    if (new Set(list.map((item) => ('label' in item ? item.label : item.title))).size !== list.length) errors.push(`Label ${label} duplikat.`);
  }
  for (const item of STUDIO_TAMBAHAN) {
    if (!item.prompt.trim() || item.prompt.length < 100) errors.push(`Prompt terlalu pendek: ${item.id}`);
    if (!engines.has(item.engine)) errors.push(`Mesin tidak valid: ${item.engine}`);
    if (studioModule(item.id)) errors.push(`ID studio tambahan bentrok: ${item.id}`);
  }
  const contoh = [0, 1, VARIANTS.length - 1, VARIANTS.length, MODULE_PER_DOMAIN - 1, MODULE_PER_DOMAIN, Math.floor(STUDIO_TOTAL / 2), STUDIO_TOTAL - 1];
  for (const idx of contoh) {
    const item = studioModuleAt(idx);
    if (!item) {
      errors.push(`Modul indeks ${idx} tidak dapat dirakit.`);
      continue;
    }
    if (!item.prompt.trim() || item.prompt.length < 100) errors.push(`Prompt terlalu pendek: ${item.id}`);
    if (!engines.has(item.engine)) errors.push(`Mesin tidak valid: ${item.engine}`);
    if (studioModule(item.id)?.number !== item.number) errors.push(`ID tidak dapat dibaca ulang: ${item.id}`);
  }
  const pertama = DOMAINS[0];
  const intentPertama = INTENTS[0];
  const lama = studioModule(`studio-${pertama.id}-${intentPertama.id}`);
  if (!lama || lama.number !== 1) errors.push('ID lama tanpa akhiran macam harus tetap bisa dibuka.');
  return errors;
}
