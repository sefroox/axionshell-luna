# Frontend Dockerfile - Multi-stage Build
FROM node:20-alpine AS builder

WORKDIR /app

# Package files kopieren
COPY package*.json ./

# Dependencies installieren
RUN npm install

# Quellcode kopieren
COPY . .

# Build erstellen
RUN npm run build

# Production Stage mit nginx
FROM nginx:alpine

# Nginx Konfiguration
COPY --from=builder /app/dist /usr/share/nginx/html

# WICHTIG: Dateiberechtigungen korrigieren für Nginx
RUN chmod -R 755 /usr/share/nginx/html && \
    chown -R nginx:nginx /usr/share/nginx/html

# Custom nginx config für SPA
RUN echo 'server { \
    listen 80; \
    root /usr/share/nginx/html; \
    index index.html; \
    client_max_body_size 100M; \
    location / { \
        try_files $uri $uri/ /index.html; \
    } \
    location /index.html { \
        add_header Cache-Control "no-cache, no-store, must-revalidate"; \
        add_header Pragma "no-cache"; \
        add_header Expires "0"; \
    } \
    location /assets/ { \
        add_header Cache-Control "public, max-age=31536000, immutable"; \
    } \
    location /api { \
        proxy_pass http://saas-firmenverwaltung-backend:3001; \
        proxy_http_version 1.1; \
        proxy_set_header Upgrade $http_upgrade; \
        proxy_set_header Connection "upgrade"; \
        proxy_set_header Host $host; \
        proxy_set_header X-Real-IP $remote_addr; \
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for; \
        proxy_cache_bypass $http_upgrade; \
        proxy_buffering off; \
        proxy_request_buffering off; \
        proxy_read_timeout 300s; \
    } \
    location /uploads { \
        proxy_pass http://saas-firmenverwaltung-backend:3001; \
        proxy_set_header Host $host; \
        proxy_set_header X-Real-IP $remote_addr; \
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for; \
        add_header Access-Control-Allow-Origin * always; \
        add_header Access-Control-Allow-Methods "GET, OPTIONS" always; \
        add_header Access-Control-Allow-Headers "*" always; \
        if ($request_method = OPTIONS) { \
            return 204; \
        } \
    } \
    location /socket.io { \
        proxy_pass http://saas-firmenverwaltung-backend:3001; \
        proxy_http_version 1.1; \
        proxy_set_header Upgrade $http_upgrade; \
        proxy_set_header Connection "upgrade"; \
        proxy_set_header Host $host; \
    } \
    location /download { \
        proxy_pass http://saas-firmenverwaltung-backend:3001; \
        proxy_set_header Host $host; \
        proxy_set_header X-Real-IP $remote_addr; \
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for; \
    } \
}' > /etc/nginx/conf.d/default.conf

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]
