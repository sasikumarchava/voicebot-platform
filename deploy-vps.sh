#!/bin/bash
# VPS deployment script (Ubuntu 22.04)
# Run this on your server after SSH-ing in
# Usage: bash deploy-vps.sh

set -e

echo "=== Installing system dependencies ==="
apt-get update -y
apt-get install -y python3 python3-pip python3-venv nodejs npm nginx certbot python3-certbot-nginx git

echo "=== Cloning / updating repo ==="
if [ -d "/opt/pipecat-voicebot" ]; then
  cd /opt/pipecat-voicebot && git pull
else
  git clone https://github.com/YOUR_USERNAME/YOUR_REPO.git /opt/pipecat-voicebot
  cd /opt/pipecat-voicebot
fi

echo "=== Building frontend ==="
cd /opt/pipecat-voicebot/frontend
npm install
npm run build

echo "=== Installing Python dependencies ==="
cd /opt/pipecat-voicebot/backend
python3 -m venv venv
source venv/bin/activate
pip install -r requirements.txt

echo "=== Creating systemd service ==="
cat > /etc/systemd/system/pipecat-voicebot.service << 'EOF'
[Unit]
Description=Pipecat VoiceBot Platform
After=network.target

[Service]
Type=simple
User=root
WorkingDirectory=/opt/pipecat-voicebot/backend
Environment=ENVIRONMENT=production
Environment=PORT=8081
ExecStart=/opt/pipecat-voicebot/backend/venv/bin/python main.py
Restart=always
RestartSec=5

[Install]
WantedBy=multi-user.target
EOF

systemctl daemon-reload
systemctl enable pipecat-voicebot
systemctl restart pipecat-voicebot

echo "=== Configuring nginx ==="
# Replace YOUR_DOMAIN with your actual domain
DOMAIN=${1:-"yourdomain.com"}
cat > /etc/nginx/sites-available/pipecat << EOF
server {
    listen 80;
    server_name $DOMAIN;

    location / {
        proxy_pass http://127.0.0.1:8081;
        proxy_http_version 1.1;
        proxy_set_header Upgrade \$http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_read_timeout 86400;   # Keep WebSocket alive for long calls
    }
}
EOF

ln -sf /etc/nginx/sites-available/pipecat /etc/nginx/sites-enabled/
nginx -t && systemctl reload nginx

echo "=== Getting SSL certificate ==="
certbot --nginx -d $DOMAIN --non-interactive --agree-tos -m admin@$DOMAIN

echo ""
echo "=== DONE ==="
echo "Service status: systemctl status pipecat-voicebot"
echo "Logs:           journalctl -u pipecat-voicebot -f"
echo "Your server URL: https://$DOMAIN"
echo "Update Settings → Server URL to: https://$DOMAIN"
