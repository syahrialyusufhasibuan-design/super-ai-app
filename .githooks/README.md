# Git hooks

Hook ini menjaga `nexus-100-source` tetap sama dengan aplikasi utama.

- `pre-commit`: menjalankan `scripts/sinkron-nexus.mjs` lalu men-stage `nexus-100-source`.
- `pre-push`: menjalankan `scripts/sinkron-nexus.mjs --check` dan menolak push bila belum sinkron.

Aktifkan sekali per klon:

```sh
npm run hooks:install
```

Perintah ini menjalankan `git config core.hooksPath .githooks`.
