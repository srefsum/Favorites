# Favorites OPML Editor

Web editor for a multilevel favorites list stored as OPML XML.

- **Frontend**: pure JavaScript (`index.html`, `js/editor.js`, `css/editor.css`)
- **Backend**: Perl CGI (`cgi/api.cgi`)
- **Document**: `favorites.opml` with timestamped backups in `backups/`

## Features

- Load, edit, and save OPML favorites
- Add folders and items, delete nodes
- Edit `text`, `URL`, `icon`, and `type` attributes
- Icon and URL preview
- Automatic backup before each save

## Local development in Cursor

### Prerequisites

- Python 3 (for the dev server)
- Perl with `XML::LibXML`

Check Perl module:

```bash
perl -MXML::LibXML -e 1
```

Install on Windows (Strawberry Perl):

```bash
cpan XML::LibXML
```

Install on Ubuntu / Raspberry Pi:

```bash
sudo apt install libxml-libxml-perl
```

### Run locally

1. Open this folder in Cursor: `C:\Users\sigref\wrk\Favorites`
2. **Terminal → Run Task → Favorites Editor: dev server**
3. Open http://127.0.0.1:8765/index.html in Simple Browser  
   (`Ctrl+Shift+P` → **Simple Browser: Show**)

Or from a terminal:

```bash
python dev/dev-server.py
```

The dev server serves static files and runs `cgi/api.cgi` via Perl on `127.0.0.1:8765` only.

### Optional sandbox file

Set `FAVORITES_OPML` to use a different OPML file:

```bash
set FAVORITES_OPML=C:\path\to\favorites.opml.dev
python dev/dev-server.py
```

## Deploy on Raspberry Pi (Ubuntu + Apache2)

1. Install packages:

```bash
sudo apt install apache2 libapache2-mod-perl2 libxml-libxml-perl
sudo a2enmod cgi
```

2. Copy the project to `/var/www/favorites`

3. Set permissions:

```bash
sudo chmod +x /var/www/favorites/cgi/api.cgi
sudo chown -R www-data:www-data /var/www/favorites
```

Ensure `favorites.opml` and `backups/` are writable by `www-data`.

4. Enable the site (example config in `apache-favorites.conf`):

```bash
sudo cp apache-favorites.conf /etc/apache2/sites-available/favorites.conf
sudo a2ensite favorites
sudo systemctl reload apache2
```

5. Open `http://<pi-host>/index.html`

## API

| Request | Description |
|---------|-------------|
| `GET cgi/api.cgi?action=load` | Returns `favorites.opml` as XML |
| `POST cgi/api.cgi?action=save` | Body: full OPML XML. Backs up then saves. Returns JSON `{ "ok": true, "backup": "backups/..." }` |

## Icon preview

OPML icon paths (e.g. `html/images/...` or `/imageproxy/...`) are shown as-is. They resolve only if your Apache host or another LAN service serves those assets.
