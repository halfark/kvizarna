FROM node:26-alpine
WORKDIR /app
ENV NODE_ENV=production

# LibreOffice převádí prezentace PowerPoint/Impress na snímky (import prezentací), písma Carlito a Liberation
# mají stejné rozměry jako Calibri, Arial a Times New Roman. Bez LibreOffice (menší obraz) sestavte s
# --build-arg LIBREOFFICE=false – import .pptx pak převezme jen texty a obrázky, import PDF funguje vždy.
# (libreoffice-writer je potřeba i pro převod prezentací – bez něj LibreOffice v Alpine při startu spadne.)
ARG LIBREOFFICE=true
RUN if [ "$LIBREOFFICE" = "true" ]; then \
      apk add --no-cache libreoffice-impress libreoffice-writer font-carlito font-liberation font-dejavu font-noto-emoji && \
      rm -rf /usr/lib/libreoffice/share/gallery /usr/lib/libreoffice/help; \
    fi

COPY package*.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY server ./server
COPY public ./public
COPY scripts/assets-build.mjs ./scripts/
RUN node scripts/assets-build.mjs
ENV DATA_DIR=/data PORT=3000
RUN mkdir -p /data && chown node:node /data
VOLUME /data
EXPOSE 3000
USER node
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://localhost:3000/healthz || exit 1
CMD ["node", "server/index.js"]
