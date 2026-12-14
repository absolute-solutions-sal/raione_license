#!/usr/bin/env bash
# Issues the Let's Encrypt certificate for the API subdomain and installs its
# nginx site (deploy/nginx-licenses-api.conf). Run as root once the DNS A record
# points straight at this server:
#
#   sudo /opt/raione-licenses/backend/deploy/enable-https.sh licenses-api.raione.net
#
# Safe to re-run: an existing certificate is kept, and nginx is only reloaded
# after `nginx -t` accepts the new site (otherwise the previous one is put back).
# Renewal is automatic (certbot's timer, same webroot).
set -euo pipefail

domain="${1:-licenses-api.raione.net}"
if [[ ! "$domain" =~ ^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$ ]]; then
  echo "Not a valid domain name: $domain" >&2; exit 1
fi
if [[ $EUID -ne 0 ]]; then echo "Run as root (sudo)." >&2; exit 1; fi

here="$(dirname "$(readlink -f "$0")")"
webroot=/var/www/certbot
site="/etc/nginx/sites-available/$domain.conf"
link="/etc/nginx/sites-enabled/$domain.conf"

# 1. The name must resolve to this machine directly (not through a proxy).
resolved="$(getent ahostsv4 "$domain" | awk 'NR==1 {print $1}')"
if [[ -z "$resolved" ]]; then
  echo "$domain does not resolve yet. Add a DNS A record pointing at this server first." >&2; exit 1
fi
if ! hostname -I | tr ' ' '\n' | grep -qxF "$resolved"; then
  echo "$domain resolves to $resolved, which is not this server." >&2
  echo "Point the A record at this server's IP (Cloudflare: DNS only, grey cloud)." >&2; exit 1
fi

# Keep the current site so any failure below can put it back.
backup="$(mktemp)"; had_site=0
trap 'rm -f "$backup"' EXIT
if [[ -e "$site" ]]; then cp -p "$site" "$backup"; had_site=1; fi
restore() {
  if [[ $had_site -eq 1 ]]; then cp -p "$backup" "$site"; else rm -f "$site" "$link"; fi
  nginx -t && systemctl reload nginx
}

# 2. Certificate (HTTP-01 challenge through a temporary plain-HTTP site).
if [[ ! -e "/etc/letsencrypt/live/$domain/fullchain.pem" ]]; then
  mkdir -p "$webroot"
  cat > "$site" <<EOF
server {
    listen 80;
    listen [::]:80;
    server_name $domain;
    location /.well-known/acme-challenge/ { root $webroot; }
    location / { return 404; }
}
EOF
  ln -sf "$site" "$link"
  if ! nginx -t; then restore; exit 1; fi
  systemctl reload nginx

  args=(certonly --webroot -w "$webroot" -d "$domain" --non-interactive --agree-tos --keep-until-expiring)
  # Reuse the ACME account most existing certificates on this server use.
  account="$(grep -sh '^account = ' /etc/letsencrypt/renewal/*.conf | sort | uniq -c | sort -rn | awk 'NR==1 {print $4}' || true)"
  if [[ -n "$account" ]]; then args+=(--account "$account")
  elif [[ -n "${CERTBOT_EMAIL:-}" ]]; then args+=(--email "$CERTBOT_EMAIL")
  fi
  if ! certbot "${args[@]}"; then restore; exit 1; fi
fi

# 3. The real site, with this domain substituted in.
sed "s/licenses-api\.raione\.net/$domain/g" "$here/nginx-licenses-api.conf" > "$site"
ln -sf "$site" "$link"
if ! nginx -t; then
  echo "nginx rejected the new site; putting the previous one back." >&2
  restore; exit 1
fi
systemctl reload nginx

# 4. Check it end to end.
sleep 1
if curl -fsS --max-time 10 "https://$domain/api/health"; then
  echo; echo "HTTPS is live: https://$domain"
else
  echo "nginx is configured, but https://$domain/api/health did not answer. Is raione-licenses-api running?" >&2
  exit 1
fi
