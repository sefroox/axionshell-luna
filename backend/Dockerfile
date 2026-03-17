# Backend Dockerfile
FROM node:20-alpine

WORKDIR /app

# Install Chromium and dependencies for whatsapp-web.js
# Plus poppler-utils for PDF to PNG conversion
RUN apk add --no-cache \
    chromium \
    nss \
    freetype \
    harfbuzz \
    ca-certificates \
    ttf-freefont \
    poppler-utils \
    unzip \
    && rm -rf /var/cache/apk/*

# Tell Puppeteer to use installed Chromium
ENV PUPPETEER_SKIP_CHROMIUM_DOWNLOAD=true \
    PUPPETEER_EXECUTABLE_PATH=/usr/bin/chromium-browser

# Package files kopieren
COPY package*.json ./

# Dependencies installieren
RUN npm install --omit=dev

# ALLES kopieren (einfacher und zuverlässiger)
COPY . .

# Nur Basis-Verzeichnisse erstellen (Tenant-Ordner werden dynamisch erstellt)
RUN mkdir -p data uploads .wwebjs_auth

# Port freigeben
EXPOSE 3001

# Health check
HEALTHCHECK --interval=10s --timeout=10s --start-period=60s --retries=5 \
  CMD wget --no-verbose --tries=1 --spider http://localhost:3001/api/health || exit 1

# Server starten
CMD ["node", "server.js"]
