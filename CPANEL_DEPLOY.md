# Panduan Deploy Our Space ke cPanel (Git™ Version Control) 🚀

Panduan ini memandu setup dan update aplikasi **Our Space** langsung di **cPanel** menggunakan **Git™ Version Control** dan **Setup Node.js App** (Phusion Passenger) tanpa perlu upload file ZIP secara manual.

---

## 🌟 Arsitektur cPanel
- **Entry Point**: `app.js` (Phusion Passenger)
- **Auto-Deploy & Auto-Restart**: `.cpanel.yml` otomatis membuat folder `uploads/` & me-restart Node.js via `tmp/restart.txt`
- **Media Storage**: Tersimpan permanen secara lokal di folder `./uploads/`
- **Frontend Build**: Pre-built di `client/dist/` sehingga tidak membebani RAM shared hosting saat deploy
- **Database**: PostgreSQL Cloud (misal Neon.tech gratis atau Supabase)

---

## ⚙️ Langkah 1: Clone Repository di cPanel
1. Buka **Git™ Version Control** di cPanel.
2. Klik **Create** → aktifkan **Clone a Repository**.
3. Masukkan Clone URL repository GitHub Anda (`https://github.com/ahmadhafi/Our_Space.git`).
4. Tentukan **Repository Path** (misal: `/home/username/ourspace`).
5. Klik **Create**.

---

## ⚙️ Langkah 2: Setup Node.js App di cPanel
1. Buka menu **Setup Node.js App** di cPanel → klik **Create Application**.
2. Isi pengaturan:
   - **Node.js version**: `20.x` atau `22.x`
   - **Application mode**: `Production`
   - **Application root**: folder repository Anda (misal `ourspace`)
   - **Application URL**: domain/subdomain Anda (misal `ourverse.my.id`)
   - **Application startup file**: `app.js`
3. Klik **Create**, lalu klik **Run NPM Install**.

---

## 🔐 Langkah 3: Konfigurasi `.env`
Buat file `.env` di dalam folder repository (salin dari `.env.example`):

```env
NODE_ENV=production
PORT=3001
JWT_SECRET=<random-64-char-hex>
JWT_REFRESH_SECRET=<different-random-64-char-hex>
CORS_ORIGIN=https://ourverse.my.id
DATABASE_URL=postgresql://user:password@host/dbname?sslmode=require
UPLOADS_PATH=
```

*(Opsional: tambahkan konfigurasi `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` di `.env` jika ingin menggunakan SMTP khusus untuk email Forgot Password; jika dikosongkan, cPanel otomatis menggunakan local `sendmail`.)*

---

## 🔄 Langkah 4: Update & Deploy Perubahan Baru
Setiap kali ada commit baru di GitHub (`main`):
1. Buka **Git™ Version Control** di cPanel → **Manage** → tab **Pull or Deploy**.
2. Klik **Update from Remote**.
3. Klik **Deploy HEAD Commit** (otomatis menjalankan `.cpanel.yml` dan me-restart aplikasi).

Jika ada penambahan package baru di `package.json`, klik **Run NPM Install** di menu **Setup Node.js App** lalu **Restart**.

---

## 🔑 Reset Password & Recovery CLI
Jika perlu mereset password akun secara langsung lewat **Terminal** cPanel:
```bash
node server/reset_passwords.js hafi password_baru email@domain.com
```
