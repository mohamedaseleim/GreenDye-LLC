# Offsite backup to Google Drive

Every night the server copies, encrypted, to the Google Drive of
greendyellc@gmail.com:

| On Drive (names encrypted) | What | Kept |
|---|---|---|
| `database/` | the database backups made at 02:30 UTC by `backend/scripts/backup-database.js` (`backend/backups/backup-*.zip` and their `.sha256`), and any made from the dashboard | 90 days |
| `files/current/` | the uploaded files as they are now: `backend/private_uploads` (network application CVs and certificates, sanctions screening evidence, project documents, issued certificates) and `backend/uploads` (media library) | always |
| `files/archive/<date>/` | files deleted or replaced on that date | 90 days |

The copy is made by `deployment/scripts/offsite-backup.sh` with
[rclone](https://rclone.org): a `crypt` remote (`gdrive-crypt:`) encrypts the
contents and the names on the server, over a Google Drive remote (`gdrive:`)
that may only see the files it creates (scope `drive.file`). Google stores
only encrypted data.

The Backup page of the dashboard shows the last copy (time, number of
database backups on Drive), and warns when it failed or is more than two
days old. A failed run also prints its reason, which cron emails to
`MAILTO`.

Old database copies are removed only while the daily database backup works:
if it stopped, nothing is pruned, and the run is reported as failed.

## The two encryption passwords

The crypt remote has two passwords. **Without them the copies on Drive cannot
be opened**, also by us. They are kept in `~/.config/rclone/rclone.conf` on
the server (obscured, readable by `green` only), and must also be kept
outside it, in a password manager and on paper, because the copy on Drive is
for the day the server is lost. Never send them by email or chat.

## Setup (once, as `green`)

rclone is installed (`rclone version`; Ubuntu: `sudo apt install rclone`).

1. **Google Drive access.** On your computer, open a terminal and connect
   with a tunnel, so the sign-in page can answer the server:

   ```bash
   ssh -L 53682:127.0.0.1:53682 green@186.240.158.204
   ```

   In that SSH session:

   ```bash
   rclone config create gdrive drive scope=drive.file
   ```

   rclone prints a link `http://127.0.0.1:53682/auth?state=...`. Open it in
   the browser of your computer, sign in as greendyellc@gmail.com and allow
   access. The terminal shows the new remote when it is done.

2. **Encryption.** In the same session:

   ```bash
   P1=$(openssl rand -base64 30 | tr -d '/+='); P2=$(openssl rand -base64 30 | tr -d '/+=')
   rclone config create gdrive-crypt crypt remote=gdrive:GreenDye-backups filename_encryption=standard directory_name_encryption=true password="$P1" password2="$P2" >/dev/null
   printf 'GreenDye offsite backup\nPassword 1: %s\nPassword 2: %s\n' "$P1" "$P2"; unset P1 P2
   chmod 600 ~/.config/rclone/rclone.conf
   ```

   Save the two printed passwords now (password manager and paper).

3. **First copy and check:**

   ```bash
   ~/greendye-app/deployment/scripts/offsite-backup.sh && cat ~/greendye-app/backend/backups/offsite-status.json
   rclone lsf gdrive-crypt:database
   rclone lsf gdrive:GreenDye-backups
   ```

   The status says `"ok":true`; `gdrive-crypt:` lists readable names,
   `gdrive:GreenDye-backups` the same files with encrypted names.

4. **Every night** at 03:00 UTC, after the database backup:

   ```bash
   ( crontab -l 2>/dev/null | grep -v 'offsite-backup.sh'; echo "0 3 * * * $HOME/greendye-app/deployment/scripts/offsite-backup.sh" ) | crontab - && crontab -l
   ```

`OFFSITE_KEEP_DAYS` (default 90) and `OFFSITE_REMOTE` (default
`gdrive-crypt:`) can be set on the cron line.

## Restore

On the same server, or on a new one after steps 1 and 2 with **the same two
passwords** (type them instead of generating new ones):

```bash
# A database backup: list, download, check, then restore it from the
# Backup page of the dashboard (or with mongorestore).
rclone lsf gdrive-crypt:database
mkdir -p ~/restore && rclone copy gdrive-crypt:database/backup-auto-2027-01-02T02-30-11-780Z.zip ~/restore/ \
  && rclone copy gdrive-crypt:database/backup-auto-2027-01-02T02-30-11-780Z.zip.sha256 ~/restore/
cd ~/restore && sha256sum -c backup-auto-2027-01-02T02-30-11-780Z.zip.sha256

# The uploaded files, as they were at the last copy:
rclone copy gdrive-crypt:files/current/private_uploads ~/greendye-app/backend/private_uploads
rclone copy gdrive-crypt:files/current/uploads ~/greendye-app/backend/uploads

# A file deleted or replaced on a given day:
rclone lsf -R gdrive-crypt:files/archive/2027-01-05
```
